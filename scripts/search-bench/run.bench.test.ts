// The search benchmark: every labeled question (questions.json) through each search variant, on
// saved pages served by a stand-in for the web (tests/helpers/fakeWeb.ts), so it runs offline and
// gives the same numbers every time.
//
//   npm run bench:search                      variants A and B, no network delay
//   BENCH_LATENCY_MS=150 BENCH_HOST_GAP_MS=1000 npm run bench:search
//                                             with a round trip per request and the fetcher's
//                                             real one-second gap between requests to a site
//   BENCH_VARIANTS=B,C BENCH_MODEL=<gguf> npm run bench:search
//                                             with a small model refining search words (model.ts)
//
// A: GameMate's search before this work (assistant.ts up to the first model call).
// B: the rules-first pipeline (src/main/search).
// C: B, with a small model for unsure kinds of question and untranslated search words.
// Results go to out/search-bench/.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, describe, it, vi } from 'vitest'
import { corpusIds, fakeWeb, loadCorpus } from '../../tests/helpers/fakeWeb'
import {
  breakdown,
  failureModes,
  score,
  summarize,
  table,
  type Observed,
  type Question,
  type Scored,
  type Summary
} from './metrics'

const userData = mkdtempSync(join(tmpdir(), 'gamemate-search-bench-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..', '..') },
  BrowserWindow: { getAllWindows: () => [] },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
  net: {},
  screen: {},
  desktopCapturer: {}
}))
vi.mock('koffi', () => ({ default: {} }))
// Variant A: the first call to the AI is where search has finished; what it was given is read
// from that call. The AI's answer itself is not part of search.
const seen = vi.hoisted(() => ({
  messages: null as { role: string; content: string }[] | null,
  at: 0,
  requests: 0,
  count: (): number => 0
}))
vi.mock('../../src/main/ai/llm', () => ({
  complete: async (_engine: unknown, messages: { role: string; content: string }[]) => {
    if (!seen.messages) {
      seen.messages = messages.map((m) => ({ role: m.role, content: m.content }))
      seen.at = performance.now()
      seen.requests = seen.count()
    }
    return { content: 'Answer.', toolCalls: [] }
  }
}))
vi.mock('../../src/main/ai/gemini', () => ({
  searchWeb: async () => {
    throw new Error('web search is off in the benchmark')
  },
  webSearchPaused: () => true
}))

const { ask } = await import('../../src/main/ai/assistant')
const { detectIntent, selectPassages } = await import('../../src/main/ai/searchPipeline')
const { gameContext } = await import('../../src/main/games/current')
const settings = await import('../../src/main/system/settings')
const { resetFetcher, timing } = await import('../../src/main/net/fetcher')
const { clearOfficialCache } = await import('../../src/main/games/officialCache')
const { clearWikiCaches, findPages, findWikiForGame } = await import('../../src/main/games/wiki')
const { readOfficial } = await import('../../src/main/games/official')
const { officialSourcesFor } = await import('../../src/main/games/officialSources')
const { search, clearSearchCache } = await import('../../src/main/search/pipeline')
const { knownGames, nameKey } = await import('../../src/main/search/games')
type Sources = Parameters<typeof search>[1]

const env = process.env
const variants = (env.BENCH_VARIANTS ?? 'A,B').split(',').map((v) => v.trim())
const latencyMs = Number(env.BENCH_LATENCY_MS ?? 0)
const hostGapMs = Number(env.BENCH_HOST_GAP_MS ?? 0)
const only = env.BENCH_ONLY ? new Set(env.BENCH_ONLY.split(',')) : null
const outDir = env.BENCH_OUT ?? join(__dirname, '..', '..', 'out', 'search-bench')
const net = latencyMs || hostGapMs ? `net${latencyMs}-gap${hostGapMs}` : 'instant'
const NOW = Date.parse('2026-11-28T12:00:00Z')
const modeOf = (): string => (set === 'main' ? net : `${set}-${net}`)

const corpus = loadCorpus()
const ids = corpusIds(corpus)
// BENCH_QUESTIONS=questions-holdout.json runs the second set.
const questionFile = env.BENCH_QUESTIONS ?? 'questions.json'
const questions = (
  JSON.parse(readFileSync(join(__dirname, questionFile), 'utf8')) as { questions: Question[] }
).questions.filter((q) => !only || only.has(q.id))
const set = questionFile.replace(/^questions-?|\.json$/g, '') || 'main'
const mode = modeOf()
const web = fakeWeb(corpus, { latencyMs })
seen.count = () => web.requests.length
vi.stubGlobal('fetch', web.fetch)
// The date is fixed (the fixtures' posts are dated around it) but keeps running, so the
// fetcher's waits between requests to a site pass as they would.
vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true })
vi.setSystemTime(NOW)

// The player's games: the fixture games they have, with their wikis.
const saved = corpus.filter((g) => g.saved && g.saved.id !== 'minecraft')
settings.resetSettings()
settings.updateSettings({
  deviceConsent: true,
  webLookup: true,
  officialLookups: true,
  autoDetectGame: false
})
settings.setGames(
  saved.map((g) => ({
    id: g.saved!.id,
    name: g.name,
    launcher: (g.saved!.launcher ?? 'steam') as 'steam',
    ...(g.wiki ? { wiki: g.wiki.site } : {})
  }))
)
const savedId = (key: string): string => corpus.find((g) => g.key === key)?.saved?.id ?? 'minecraft'
const games = knownGames(
  corpus.filter((g) => g.saved).map((g) => ({ id: g.saved!.id, name: g.name }))
)
const knownByKey = (key: string): (typeof games)[number] | null =>
  games.find((g) => g.id === savedId(key)) ?? null
const keyOf = (name: string | null | undefined): string | null => {
  if (!name) return null
  const k = nameKey(name)
  const game = corpus.find(
    (g) =>
      nameKey(g.name) === k ||
      games.find((kg) => nameKey(kg.name) === nameKey(g.name))?.aliases.includes(k)
  )
  return game?.key ?? `other:${k}`
}
const idOf = (url: string): string => ids.get(url) ?? url

// Each question gets its own stop, pressed once it is done: lookups that ran out of time stop
// there, instead of holding a site's turn for the next question.
let questionStop = new AbortController()

function cold(): void {
  questionStop.abort(new Error('next question'))
  questionStop = new AbortController()
  resetFetcher()
  timing.hostGapMs = hostGapMs
  timing.backoffMs = 1
  clearOfficialCache()
  clearWikiCaches()
  clearSearchCache()
}

// ── Variant A: GameMate before this work ───────────────────────────────────────────────────────

async function runA(q: Question): Promise<Observed> {
  cold()
  settings.updateSettings({ currentGame: savedId(q.current) })
  seen.messages = null
  const before = web.requests.length
  const started = performance.now()
  const game = await gameContext(q.question)
  await ask(
    {
      engine: { provider: 'ollama', model: 'bench' },
      game,
      webLookup: true,
      officialLookups: true,
      language: 'en',
      signal: questionStop.signal
    },
    [{ role: 'user', content: q.question }]
  )
  // Set by the AI stand-in during ask().
  const messages = seen.messages as { role: string; content: string }[] | null
  const material = (messages ?? []).find(
    (m) => m.role === 'system' && m.content.includes('GameMate looked these up for this question')
  )
  const about = material
    ? /this question about (.+?) \(the player/.exec(material.content)?.[1]
    : null
  const urls = material ? [...material.content.matchAll(/^Link: (\S+)$/gm)].map((m) => m[1]) : []
  const intent = detectIntent(q.question) as string
  return {
    id: q.id,
    intent: intent === 'meta' ? 'build_meta' : intent,
    game: keyOf(about ?? game.name),
    results: urls.map(idOf),
    ms: seen.at - started,
    requests: seen.requests - before
  }
}

// ── Variant B (and C): the rules-first pipeline ────────────────────────────────────────────────

const otherWikis = new Map<string, Promise<Awaited<ReturnType<typeof findWikiForGame>>>>()
const sources = (refine?: Sources['refine']): Sources => ({
  wikiOf: (g) => {
    if (g.id) {
      const own = corpus.find((c) => c.saved?.id === g.id)
      return own?.wiki?.site ?? null
    }
    // A game the player doesn't have: its wiki is found by name, once.
    const key = nameKey(g.name)
    if (!otherWikis.has(key))
      otherWikis.set(
        key,
        findWikiForGame(g.name).catch(() => null)
      )
    return otherWikis.get(key)!
  },
  pages: (site, query, name, signal) => findPages(site, query, name, signal),
  officialOf: (g) => officialSourcesFor({ id: g.id ?? undefined, name: g.name }),
  readOfficial: (g, signal) => readOfficial(g, { signal }),
  refine
})

async function runB(q: Question, refine?: Sources['refine']): Promise<Observed> {
  cold()
  otherWikis.clear()
  const before = web.requests.length
  const started = performance.now()
  // The model counts its own calls: a refinement that decides it isn't needed asks nothing.
  const calls = { n: 0, ms: 0 }
  const counted: Sources['refine'] = refine
    ? async (draft, signal) => {
        const out = await refine(draft, signal)
        const used = (out as { modelMs?: number } | null)?.modelMs
        if (used !== undefined) {
          calls.n++
          calls.ms += used
        }
        return out
      }
    : undefined
  const result = await search(
    {
      question: q.question,
      current: knownByKey(q.current),
      games,
      wikiLookups: true,
      officialLookups: true,
      now: NOW,
      refineMs: Number(env.BENCH_REFINE_MS ?? 4_000),
      signal: questionStop.signal
    },
    sources(counted)
  )
  const selection = selectPassages(
    result.ranked.map((r) => r.passage),
    result.query.focus
  )
  return {
    id: q.id,
    intent: result.intent.intent,
    game: keyOf(result.game.game?.name),
    results: selection.passages.map((p) => idOf(p.url)),
    ms: performance.now() - started,
    requests: web.requests.length - before,
    status: result.status,
    modelCalls: calls.n,
    modelMs: calls.ms
  }
}

// ── Running and reporting ──────────────────────────────────────────────────────────────────────

const runs: Record<string, Scored[]> = {}
const summaries: Record<string, Summary> = {}
const heap: Record<string, number> = {}

async function runVariant(name: string, run: (q: Question) => Promise<Observed>): Promise<void> {
  const gc = (globalThis as { gc?: () => void }).gc
  gc?.()
  const startHeap = process.memoryUsage().heapUsed
  const scored: Scored[] = []
  for (const q of questions) scored.push(score(q, await run(q)))
  gc?.()
  heap[name] = (process.memoryUsage().heapUsed - startHeap) / 1e6
  runs[name] = scored
  summaries[name] = summarize(scored)
}

describe(`search benchmark (${mode})`, () => {
  if (variants.includes('A')) it('A: before', () => runVariant('A', runA))
  if (variants.includes('B')) it('B: rules first', () => runVariant('B', (q) => runB(q)))
  if (variants.includes('C')) {
    it('C: rules first and a small model', async () => {
      const { startModel } = await import('./model')
      const model = await startModel()
      try {
        await runVariant(`C (${model.label})`, (q) => runB(q, model.refine))
        await model.afterRun()
      } finally {
        await model.stop()
        mkdirSync(outDir, { recursive: true })
        writeFileSync(join(outDir, `model-${mode}.json`), JSON.stringify(model.report(), null, 2))
      }
    })
  }

  afterAll(() => {
    mkdirSync(outDir, { recursive: true })
    const report = {
      mode,
      latencyMs,
      hostGapMs,
      at: new Date(NOW).toISOString(),
      summaries,
      heapMb: heap,
      byLanguage: Object.fromEntries(
        Object.entries(runs).map(([v, s]) => [v, breakdown(s, (x) => x.lang)])
      ),
      byGame: Object.fromEntries(
        Object.entries(runs).map(([v, s]) => [v, breakdown(s, (x) => x.expectedGame)])
      ),
      failures: failureModes(runs, 'B'),
      runs
    }
    writeFileSync(join(outDir, `results-${mode}.json`), JSON.stringify(report, null, 2))
    const text = [
      `Search benchmark, ${questions.length} questions, ${mode}`,
      '',
      table(summaries),
      '',
      `Heap change over the run (MB): ${JSON.stringify(heap)}`
    ].join('\n')
    writeFileSync(join(outDir, `summary-${mode}.md`), text)
    console.log(text)
  })
})

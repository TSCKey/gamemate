import { mkdtempSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { corpusIds, fakeWeb, loadCorpus } from './helpers/fakeWeb'
import { score, summarize, type Question, type Scored } from '../scripts/search-bench/metrics'

// The search benchmark's questions (scripts/search-bench) through the rules-first search, as a
// guard: a change to the rules that finds the right pages less often fails here.
const userData = mkdtempSync(join(tmpdir(), 'gamemate-search-quality-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] },
  net: {}
}))

const { search, clearSearchCache } = await import('../src/main/search/pipeline')
const { knownGames, nameKey } = await import('../src/main/search/games')
const { findPages, findWikiForGame, clearWikiCaches } = await import('../src/main/games/wiki')
const { readOfficial } = await import('../src/main/games/official')
const { officialSourcesFor } = await import('../src/main/games/officialSources')
const { selectPassages } = await import('../src/main/ai/searchPipeline')
const { resetFetcher, timing } = await import('../src/main/net/fetcher')

const corpus = loadCorpus()
const ids = corpusIds(corpus)
const games = knownGames(
  corpus.filter((g) => g.saved).map((g) => ({ id: g.saved!.id, name: g.name }))
)
const NOW = Date.parse('2026-11-28T12:00:00Z')
const read = (file: string): Question[] =>
  (
    JSON.parse(readFileSync(join(__dirname, '..', 'scripts', 'search-bench', file), 'utf8')) as {
      questions: Question[]
    }
  ).questions
const keyOf = (name?: string): string | null =>
  corpus.find((g) => nameKey(g.name) === nameKey(name ?? ''))?.key ?? null

async function run(questions: Question[]): Promise<ReturnType<typeof summarize>> {
  const scored: Scored[] = []
  for (const q of questions) {
    resetFetcher()
    clearWikiCaches()
    clearSearchCache()
    const current = games.find(
      (g) => g.id === (corpus.find((c) => c.key === q.current)?.saved?.id ?? 'minecraft')
    )!
    const result = await search(
      { question: q.question, current, games, wikiLookups: true, officialLookups: true, now: NOW },
      {
        wikiOf: (g) =>
          g.id
            ? (corpus.find((c) => c.saved?.id === g.id)?.wiki?.site ?? null)
            : findWikiForGame(g.name).catch(() => null),
        pages: findPages,
        officialOf: (g) => officialSourcesFor({ id: g.id ?? undefined, name: g.name }),
        readOfficial: (g, signal) => readOfficial(g, { signal })
      }
    )
    const selection = selectPassages(
      result.ranked.map((r) => r.passage),
      result.query.focus
    )
    scored.push(
      score(q, {
        id: q.id,
        intent: result.intent.intent,
        game: keyOf(result.game.game?.name),
        results: selection.passages.map((p) => ids.get(p.url) ?? p.url),
        ms: result.ms,
        requests: 0
      })
    )
  }
  return summarize(scored)
}

beforeAll(() => {
  vi.stubGlobal('fetch', fakeWeb(corpus).fetch)
  timing.hostGapMs = 0
  timing.backoffMs = 1
})

describe('search quality on the benchmark questions', () => {
  it('finds the right pages for the main set', async () => {
    const s = await run(read('questions.json'))
    expect(s.top3).toBeGreaterThanOrEqual(0.95)
    expect(s.top1).toBeGreaterThanOrEqual(0.9)
    expect(s.game).toBeGreaterThanOrEqual(0.98)
    expect(s.route).toBeGreaterThanOrEqual(0.95)
    expect(s.abstain).toBe(1)
  }, 60_000)

  it('finds the right pages for the held-out set', async () => {
    const s = await run(read('questions-holdout.json'))
    expect(s.top3).toBeGreaterThanOrEqual(0.9)
    expect(s.game).toBeGreaterThanOrEqual(0.95)
    expect(s.abstain).toBe(1)
  }, 60_000)
})

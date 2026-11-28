// GameMate's search, rules first: which game a question is about, what kind of question it is,
// what to search for, which sources to read, and which few passages go to the AI. Lookups run at
// the same time, each within a time limit, and the player's stop ends them. Offline, or with
// nothing found, it says so instead of failing. A model may refine the search words (see
// SearchSources.refine); everything else is rules.
import { BoundedCache } from '../../shared/boundedCache'
import type { OfficialPost, OfficialResult } from '../games/official'
import type { OfficialGame } from '../games/officialSources'
import type { PageQuery, WikiLookup, WikiSite } from '../games/wiki'
import { resolveGame, type GameResolution, type KnownGame } from './games'
import { classifyIntent, type IntentResult } from './intent'
import { buildQuery, type BuiltQuery } from './query'
import { rank, titleNames, type Passage, type Ranked } from './rank'
import { planSources, type SourceKind, type SourcePlan } from './route'
import { fold, wholePhrases } from './text'

// Where search reads from: given, so it can be tested with saved pages and run without Electron.
export interface SearchSources {
  // The game's wiki, if it has one.
  wikiOf: (game: KnownGame, signal: AbortSignal) => Promise<WikiSite | null> | WikiSite | null
  pages: (
    site: WikiSite,
    query: PageQuery,
    gameName: string,
    signal: AbortSignal
  ) => Promise<WikiLookup[]>
  // The game's official news and patch-note sources, if GameMate knows any.
  officialOf: (game: KnownGame) => OfficialGame | null
  readOfficial: (game: OfficialGame, signal: AbortSignal) => Promise<OfficialResult>
  // Optional: better search words or kind of question from a model, for drafts the rules are
  // unsure about. Never needed: search goes on with the rules' draft when it fails or is slow.
  refine?: (draft: Draft, signal: AbortSignal) => Promise<Refinement | null>
}

export interface Draft {
  question: string
  game: GameResolution
  intent: IntentResult
  query: BuiltQuery
}

export interface Refinement {
  intent?: IntentResult['intent']
  // English topic and page titles.
  topic?: string
  titles?: string[]
}

export interface SearchRequest {
  question: string
  // The game GameMate is helping with, and every game a question may name.
  current: KnownGame | null
  games: KnownGame[]
  // The player's settings: online lookups, and official posts with them.
  wikiLookups: boolean
  officialLookups: boolean
  signal?: AbortSignal
  now?: number
  // At most how long a refinement may take.
  refineMs?: number
}

export interface SearchResult {
  // 'offline': no source could be reached and nothing was saved. 'nothing_found': the sources
  // answered, but nothing fits the question.
  status: 'ok' | 'nothing_found' | 'offline'
  game: GameResolution
  intent: IntentResult
  query: BuiltQuery
  plan: SourcePlan
  // Everything found, best first and without duplicates.
  ranked: Ranked[]
  // What the official sources gave (for dates and "may be out of date" notes), and the game's
  // official sources (null when GameMate knows none).
  official: OfficialResult | null
  officialGame: OfficialGame | null
  // The wiki pages read, with their sources for the player.
  pages: WikiLookup[]
  // Sources that failed or ran out of time (names only, never the question).
  failed: string[]
  // The search words were refined by a model.
  refined: boolean
  ms: number
}

export const passageOfPost = (post: OfficialPost): Passage => ({
  origin: 'official',
  title: post.title,
  url: post.url,
  site: post.source,
  published: post.published,
  version: post.version,
  patchNotes: post.kind === 'patch_notes',
  priority: post.priority,
  text: post.text
})

export function passageOfPage(page: WikiLookup): Passage | null {
  if (!page.source) return null
  return {
    origin: 'wiki',
    title: page.source.title,
    url: page.source.url,
    site: page.source.wiki,
    published: null,
    version: null,
    patchNotes: false,
    priority: 3,
    // Without the "From the … page" line: the source is named separately.
    text: page.text.replace(/^From the .*? page ".*?":\n\n/, '')
  }
}

// Results for the same question, for a little while: news changes within minutes, wikis slowly.
const results = new BoundedCache<SearchResult>(40, 30 * 60_000, {
  maxSize: 400_000,
  sizeOf: (r) => r.ranked.reduce((sum, item) => sum + item.passage.text.length, 0)
})
const FRESH_MS = { timely: 5 * 60_000, stable: 30 * 60_000 }

export function clearSearchCache(): void {
  results.clear()
}

type Outcome<T> =
  | { kind: 'done'; value: T }
  | { kind: 'late' }
  | { kind: 'failed'; offline: boolean; error: unknown }

const isOffline = (error: unknown): boolean =>
  error instanceof TypeError ||
  (error instanceof Error &&
    /fetch failed|couldn't be reached|ENOTFOUND|ECONN|EAI_AGAIN/i.test(error.message))

// A lookup within its time limit. The player's stop rejects at once; running out of time or
// failing only leaves this source out.
function within<T>(work: () => Promise<T>, ms: number, signal: AbortSignal): Promise<Outcome<T>> {
  if (signal.aborted) return Promise.reject(signal.reason)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup()
      resolve({ kind: 'late' })
    }, ms)
    const stop = (): void => {
      cleanup()
      reject(signal.reason)
    }
    const cleanup = (): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
    }
    signal.addEventListener('abort', stop, { once: true })
    work().then(
      (value) => {
        cleanup()
        resolve({ kind: 'done', value })
      },
      (error: unknown) => {
        cleanup()
        if (signal.aborted) reject(signal.reason)
        else resolve({ kind: 'failed', offline: isOffline(error), error })
      }
    )
  })
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// The question without the game's name, so "Counter-Strike" doesn't read as "counters".
function withoutGame(question: string, game: GameResolution): string {
  if (!game.matched.length) return question
  return fold(question)
    .replace(wholePhrases(game.matched.map(escape), 'gu'), ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function draftFor(request: SearchRequest): Draft {
  const game = resolveGame(request.question, request.current, request.games)
  const intent = classifyIntent(withoutGame(request.question, game))
  const query = buildQuery(request.question, {
    intent: intent.intent,
    gameName: game.game?.name ?? '',
    gameWords: [...game.matched, ...(game.game?.aliases ?? [])]
  })
  return { question: request.question, game, intent, query }
}

function applyRefinement(draft: Draft, refinement: Refinement): Draft {
  const intent = refinement.intent
    ? {
        intent: refinement.intent,
        confidence: Math.max(draft.intent.confidence, 0.5),
        guess: refinement.intent
      }
    : draft.intent
  const topic = refinement.topic?.trim().toLowerCase() || draft.query.topic
  const titles = [...new Set([...(refinement.titles ?? []), ...draft.query.titles])].slice(0, 50)
  const focus = [
    ...new Set([
      ...fold(topic)
        .split(/\s+/)
        .filter((w) => w.length > 1),
      ...draft.query.focus
    ])
  ]
  return {
    ...draft,
    intent,
    query: {
      ...draft.query,
      topic,
      titles,
      focus,
      queries: [...new Set([topic, ...draft.query.queries])].filter(Boolean).slice(0, 3)
    }
  }
}

export async function search(
  request: SearchRequest,
  sources: SearchSources
): Promise<SearchResult> {
  const started = Date.now()
  const signal = request.signal ?? new AbortController().signal
  if (signal.aborted) throw signal.reason
  let draft = draftFor(request)
  let refined = false
  if (sources.refine) {
    const outcome = await within(
      () => sources.refine!(draft, signal),
      request.refineMs ?? 1_500,
      signal
    )
    if (outcome.kind === 'done' && outcome.value) {
      draft = applyRefinement(draft, outcome.value)
      refined = true
    }
  }
  const { game, intent, query } = draft
  const plan = planSources(intent.intent)
  const key = [
    game.game?.name ?? '',
    intent.intent,
    query.topic,
    query.version ?? '',
    query.titles.slice(0, 8).join('|'),
    request.wikiLookups,
    request.officialLookups
  ].join('\n')
  const hit = results.get(key)
  if (hit) return { ...hit, game, intent, query, refined, ms: Date.now() - started }

  const target = game.game
  const officialGame =
    target && request.officialLookups && request.wikiLookups ? sources.officialOf(target) : null
  const failed: string[] = []

  // null: the game has no wiki to read (or lookups are off).
  const readWiki = async (): Promise<WikiLookup[] | null> => {
    if (!target || !request.wikiLookups) return null
    const site = await sources.wikiOf(target, signal)
    if (!site) return null
    // Hints pick sections by name; topic words by their first letters ("drop" → Drops).
    const focus = [...query.hints, ...query.focus.map((w) => w.slice(0, 5))]
    return sources.pages(
      site,
      { titles: query.titles, topic: query.topic, focus },
      target.name,
      signal
    )
  }
  const [wiki, official] = await Promise.all([
    within(readWiki, plan.waitMs.wiki, signal),
    officialGame?.sources.length
      ? within(() => sources.readOfficial(officialGame, signal), plan.waitMs.official, signal)
      : Promise.resolve(null)
  ])
  if (signal.aborted) throw signal.reason
  const pages = wiki.kind === 'done' ? (wiki.value ?? []) : []
  const officialResult = official?.kind === 'done' ? official.value : null

  // Which sources were asked, and whether each could be reached at all.
  const asked: { kind: SourceKind; down: boolean }[] = []
  const note = (kind: SourceKind, outcome: Outcome<unknown>): void => {
    if (outcome.kind === 'late') failed.push(`${kind}: too slow`)
    if (outcome.kind === 'failed') failed.push(`${kind}: ${outcome.offline ? 'offline' : 'failed'}`)
  }
  if (!(wiki.kind === 'done' && wiki.value === null)) {
    note('wiki', wiki)
    asked.push({ kind: 'wiki', down: wiki.kind === 'failed' && wiki.offline })
  }
  if (official) {
    note('official', official)
    // The official reader keeps going when a site fails, and says which failed.
    const unreachable =
      officialResult !== null &&
      !officialResult.posts.length &&
      officialResult.failed.length > 0 &&
      officialResult.failed.every((f) => /reached|offline|fetch failed/i.test(f))
    asked.push({
      kind: 'official',
      down: (official.kind === 'failed' && official.offline) || unreachable
    })
    if (officialResult?.failed.length) {
      failed.push(...officialResult.failed.map((f) => `official: ${f}`))
    }
  }

  const passages = [
    ...(officialResult?.posts ?? []).map(passageOfPost),
    ...pages.map(passageOfPage).filter((p): p is Passage => p !== null)
  ]
  const ranked = rank(passages, {
    intent: intent.intent,
    focus: query.focus,
    version: query.version,
    wantsPreview: query.wantsPreview,
    now: request.now
  }).filter((r) =>
    r.passage.origin === 'official'
      ? // For how things work, lore or a general question, official posts count only when they
        // are about the thing asked about; for the meta too, when it names something ("weapons"
        // leaves out an anti-cheat report).
        (!plan.officialAboutTopic && !(intent.intent === 'build_meta' && query.focus.length)) ||
        r.relevance > 0
      : // For patch notes and news, a wiki page counts only when it is about the thing asked
        // about ("Jett" for "Jett changes"), not for sharing a word ("season").
        !['patch_notes', 'latest_update'].includes(intent.intent) ||
        titleNames(r.passage.title, query.focus)
  )

  // Offline: every source that was asked couldn't be reached, and nothing was saved from before.
  const offline = !passages.length && asked.length > 0 && asked.every((a) => a.down)
  const status: SearchResult['status'] = ranked.length
    ? 'ok'
    : offline
      ? 'offline'
      : 'nothing_found'
  const result: SearchResult = {
    status,
    game,
    intent,
    query,
    plan,
    ranked,
    official: officialResult,
    officialGame,
    pages,
    failed,
    refined,
    ms: Date.now() - started
  }
  // Nothing is kept from a search that was offline or too slow: the next one tries again.
  if (status !== 'offline' && !failed.some((f) => /too slow|offline/.test(f))) {
    results.set(key, result, plan.order[0] === 'official' ? FRESH_MS.timely : FRESH_MS.stable)
  }
  return result
}

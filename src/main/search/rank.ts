// Ranks what search read for a question: the game's official posts and its wiki pages. Each is
// scored by how well its words match the question (BM25, the usual lexical measure), plus what
// fits the kind of question: the studio's own posts and recent dates for what is current, the
// wiki for how things work, a title that names the topic, the version asked about, a trusted
// site. Near-identical results are dropped, keeping the better one. No model is involved.
import type { SearchIntent } from './intent'
import { TIME_SENSITIVE } from './intent'
import { fold, words } from './text'

export interface Passage {
  origin: 'official' | 'wiki'
  title: string
  url: string
  // e.g. "VALORANT patch notes" or "Minecraft Wiki"
  site: string
  published: string | null
  version: string | null
  // Official posts: whether it is patch notes, news or a dev blog.
  patchNotes: boolean
  // 1 = the studio's own patch notes.
  priority: number
  text: string
}

export interface RankOptions {
  intent: SearchIntent
  // The question's topic words, folded (buildQuery's focus).
  focus: string[]
  // A version the question names: its notes go first.
  version?: string | null
  // The question is about a test version (snapshot, PTR), so those aren't ranked down.
  wantsPreview?: boolean
  now?: number
  // Extra trust for a page's site (0-1), for example the game's own sites.
  trust?: (url: string) => number
}

export interface Ranked {
  passage: Passage
  score: number
  // 0-1: how well its words match the question's topic.
  relevance: number
}

// A test version most players don't have: a snapshot, pre-release, beta or test server.
export const PREVIEW =
  /\b(snapshot|pre-?release|release candidate|beta|ptr|public test|experimental|test server)\b/i

const DAY_MS = 24 * 60 * 60_000

export function ageInDays(iso: string | null, now: number): number | null {
  if (!iso) return null
  const at = Date.parse(iso)
  return Number.isNaN(at) ? null : Math.max(0, Math.floor((now - at) / DAY_MS))
}

// Words that say nothing about what a page is about.
const NOISE = new Set(
  'a an the of to in on at for with and or is are was were be by it its this that from as'.split(
    ' '
  )
)

// A word as it is counted: folded, English plurals made singular ("diamonds" → "diamond").
export function stem(word: string): string {
  if (!/^[a-z]+$/.test(word) || word.length < 4) return word
  return word
    .replace(/ies$/, 'y')
    .replace(/(ch|sh|x|ss)es$/, '$1')
    .replace(/(?<=[^s])s$/, '')
}

const terms = (text: string): string[] =>
  words(text)
    .filter((w) => w.length > 1 && !NOISE.has(w))
    .map(stem)

interface Counted {
  length: number
  counts: Map<string, number>
}

// A page's words, its title counting three times: a page named for the topic is about it.
function count(passage: Passage): Counted {
  const all = [...Array(3).fill(terms(passage.title)).flat(), ...terms(passage.text)]
  const counts = new Map<string, number>()
  for (const t of all) counts.set(t, (counts.get(t) ?? 0) + 1)
  return { length: all.length, counts }
}

const K1 = 1.2
const B = 0.75

// BM25 over the pages found for this one question (they are their own small collection).
export function bm25(passages: Passage[], focus: string[]): number[] {
  const query = [...new Set(focus.flatMap((f) => terms(f)))]
  const docs = passages.map(count)
  if (!query.length || !docs.length) return docs.map(() => 0)
  const average = docs.reduce((sum, d) => sum + d.length, 0) / docs.length || 1
  const idf = new Map(
    query.map((q) => {
      const n = docs.filter((d) => d.counts.has(q)).length
      return [q, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))]
    })
  )
  return docs.map((d) =>
    query.reduce((sum, q) => {
      const tf = d.counts.get(q) ?? 0
      if (!tf) return sum
      return sum + idf.get(q)! * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * d.length) / average)))
    }, 0)
  )
}

const RELEVANCE_WEIGHT = 5

// How well a passage fits the question, given its BM25 score among the pages found.
function scoreOne(passage: Passage, raw: number, options: RankOptions): Ranked {
  const { intent, focus } = options
  const now = options.now ?? Date.now()
  const timely = TIME_SENSITIVE.has(intent)
  const age = ageInDays(passage.published, now)
  // Builds and the meta depend on recent patches and on how things work alike: official posts and
  // wiki pages start even, and what they say about the topic decides.
  const meta = intent === 'build_meta'
  let score: number
  if (passage.origin === 'official') {
    score = meta ? 3 : timely ? 5 : intent === 'general' ? 1.5 : 0.5
    score += (3 - passage.priority) * 0.5
    if (timely) {
      // Recent posts first: a month-old post loses one point, a three-month-old one all three.
      const recency = age === null ? 0 : Math.max(0, 3 - Math.min(3, age / 30))
      score += meta ? recency / 2 : recency
      if (intent === 'patch_notes' && passage.patchNotes) score += 2
      // Patch notes name their version; a post about an update to come ("arrives in 2027")
      // doesn't. Only for recent posts: an old patch doesn't beat this week's news.
      const preview = PREVIEW.test(passage.title)
      if (intent === 'patch_notes' && passage.version && (!preview || options.wantsPreview)) {
        score += recency / 2
      }
      if (intent !== 'patch_notes' && !passage.patchNotes) score += 0.5
      // The release players have beats a newer test version, unless the question asks for one.
      if (preview) score += options.wantsPreview ? 2 : -3
    }
  } else {
    // The wiki for how things work; for builds, strategy pages count as much as the patch notes.
    score = meta ? 3 : timely ? 1.5 : 5
  }
  // How much of the question's topic the passage covers.
  const relevance = raw / (raw + 1)
  score += RELEVANCE_WEIGHT * relevance
  if (focus.length && raw === 0) score -= meta ? 2 : 1
  // A title that names the topic: the page is about it ("Ender Dragon" for "ender dragon").
  const title = new Set(terms(passage.title))
  const wanted = [...new Set(focus.flatMap((f) => terms(f)))]
  if (wanted.length) {
    const share = wanted.filter((w) => title.has(w)).length / wanted.length
    score += 2.5 * share
  }
  // The version asked about.
  if (options.version) {
    const named =
      passage.version === options.version ||
      new RegExp(`(?<![\\d.])${options.version.replace(/\./g, '\\.')}(?![\\d.]*\\d)`).test(
        passage.title
      )
    if (named) score += 4
    else if (passage.version) score -= 1
  }
  score += options.trust?.(passage.url) ?? 0
  return { passage, score, relevance }
}

// Whether a title names any of the topic's words ("Battle Pass" doesn't name "season").
export function titleNames(title: string, focus: string[]): boolean {
  const named = new Set(terms(title))
  return focus.flatMap((f) => terms(f)).some((w) => named.has(w))
}

export function scorePassages(passages: Passage[], options: RankOptions): Ranked[] {
  const raw = bm25(passages, options.focus)
  return passages.map((p, i) => scoreOne(p, raw[i], options))
}

// ── Duplicates ──────────────────────────────────────────────────────────────────────────────

// An address as compared: without "www.", a trailing slash or tracking parameters.
export function canonicalUrl(url: string): string {
  try {
    const u = new URL(url)
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|ref$|fbclid$|gclid$)/i.test(key)) u.searchParams.delete(key)
    }
    const host = u.host.toLowerCase().replace(/^www\./, '')
    const path = u.pathname.replace(/\/+$/, '')
    return `${host}${path}${u.search}${u.hash}`
  } catch {
    return url
  }
}

const normalTitle = (title: string): string =>
  fold(title)
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .trim()

// Word triples of a text, to tell near-identical texts apart from merely similar ones.
function shingles(text: string): Set<string> {
  const w = words(text)
  const out = new Set<string>()
  for (let i = 0; i + 3 <= w.length; i++) out.add(w.slice(i, i + 3).join(' '))
  return out
}

function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let shared = 0
  for (const s of a) if (b.has(s)) shared++
  return shared / (a.size + b.size - shared)
}

const days = (a: string | null, b: string | null): number =>
  a && b ? Math.abs(Date.parse(a) - Date.parse(b)) / DAY_MS : 0

// Whether two passages say the same: the same page, the same patch from two official sources
// (a studio's site and its Steam post), the same title on the same day, or nearly the same text.
// Two posts titled "Counter-Strike 2 Update" from different weeks are different posts.
export function isDuplicate(a: Passage, b: Passage): boolean {
  if (canonicalUrl(a.url) === canonicalUrl(b.url)) return true
  if (
    a.origin === 'official' &&
    b.origin === 'official' &&
    a.version !== null &&
    a.version === b.version &&
    a.patchNotes &&
    b.patchNotes
  ) {
    return true
  }
  if (normalTitle(a.title) === normalTitle(b.title) && days(a.published, b.published) <= 2) {
    return true
  }
  return (
    a.text.length > 200 && b.text.length > 200 && overlap(shingles(a.text), shingles(b.text)) >= 0.8
  )
}

// Passages best first, without duplicates.
export function rank(passages: Passage[], options: RankOptions): Ranked[] {
  const scored = scorePassages(passages, options).sort(
    (a, b) =>
      b.score - a.score || (b.passage.published ?? '').localeCompare(a.passage.published ?? '')
  )
  const kept: Ranked[] = []
  for (const item of scored) {
    if (!kept.some((k) => isDuplicate(k.passage, item.passage))) kept.push(item)
  }
  return kept
}

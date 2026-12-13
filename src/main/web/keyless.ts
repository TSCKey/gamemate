// Web search without Gemini: one or two short searches on DuckDuckGo, results ranked with the
// game's official sites and wikis first (and recent ones first for what's current), the best
// reviewed pages read by GameMate's own page reader, and only the parts about the question kept
// for the AI. Every step can fail on its own: a page that can't be read leaves its search
// snippet, a failed search leaves nothing but an honest "couldn't search".
import { fold, words } from '../search/text'
import { canonicalUrl } from '../search/rank'
import { searchDuckDuckGo, SearchUnavailable, type SearchHit } from './duckduckgo'
import { readPage, type ReadPage } from './pageReader'
import { policyFor } from './sitePolicy'

export interface WebPassage {
  title: string
  url: string
  site: string
  published: string | null
  text: string
  // 'page': read by GameMate; 'snippet': only the search engine's short summary.
  kind: 'page' | 'snippet'
  tier: number
}

export interface KeylessResult {
  // 'unavailable': the search couldn't be made (offline, or DuckDuckGo asked GameMate to wait).
  status: 'ok' | 'nothing' | 'unavailable'
  passages: WebPassage[]
  queries: string[]
  // Why pages were skipped or searches failed (names and reasons only, never the question).
  notes: string[]
  ms: number
}

export interface KeylessRequest {
  queries: string[]
  // The topic's words, folded, for ranking.
  focus: string[]
  // Questions about what's current: recent pages and official sites count more.
  timely: boolean
  language?: string
  game?: string
  signal?: AbortSignal
  // How long the whole search may take, and how many pages are read.
  budgetMs?: number
  readPages?: number
  // For tests.
  search?: typeof searchDuckDuckGo
  read?: typeof readPage
}

const YEAR = /\b(20\d\d)\b/g

// How well a result fits: the source's tier, the question's words in its title and snippet,
// and (for what's current) a recent year in it.
export function scoreHit(
  hit: SearchHit,
  focus: string[],
  timely: boolean,
  now = Date.now()
): number {
  const policy = policyFor(hit.url)
  const title = new Set(words(hit.title))
  const snippet = new Set(words(hit.snippet))
  const terms = focus.map(fold).filter((t) => t.length > 1)
  const inTitle = terms.filter((t) => title.has(t)).length
  const inSnippet = terms.filter((t) => snippet.has(t) && !title.has(t)).length
  const match = terms.length ? (inTitle * 1.5 + inSnippet * 0.7) / terms.length : 0.5
  let score = policy.tier * (timely ? 1.2 : 1) + match * 4
  if (timely) {
    const thisYear = new Date(now).getUTCFullYear()
    const years = [...`${hit.title} ${hit.snippet}`.matchAll(YEAR)].map((m) => Number(m[1]))
    const newest = years.length ? Math.max(...years) : null
    if (newest !== null) score += newest >= thisYear ? 1.5 : newest === thisYear - 1 ? 0.5 : -1
  }
  return score
}

// The parts of a page about the question, at most maxChars.
export function relevantText(page: ReadPage, focus: string[], maxChars = 1_500): string {
  const terms = focus.map(fold).filter((t) => t.length > 1)
  const scored = page.sections.map((s, i) => {
    const text = new Set(words(`${s.heading} ${s.text}`))
    const hits = terms.filter((t) => text.has(t)).length
    // The first section (the intro) is usually worth keeping.
    return { s, score: hits + (i === 0 ? 0.5 : 0) }
  })
  const chosen = scored.sort((a, b) => b.score - a.score)
  let out = ''
  for (const { s, score } of chosen) {
    if (score <= 0 && out) break
    const part = `${s.heading ? `== ${s.heading} ==\n` : ''}${s.text}`
    if (out.length + part.length > maxChars) {
      if (!out) out = part.slice(0, maxChars)
      break
    }
    out += (out ? '\n\n' : '') + part
  }
  return out.trim()
}

export async function keylessSearch(request: KeylessRequest): Promise<KeylessResult> {
  const started = Date.now()
  const search = request.search ?? searchDuckDuckGo
  const read = request.read ?? readPage
  const budget = request.budgetMs ?? 9_000
  const notes: string[] = []
  const hits: SearchHit[] = []
  const asked: string[] = []
  let unavailable = false
  for (const query of request.queries.slice(0, 2)) {
    // A second search only when the first found little, and there is time.
    if (asked.length && (hits.length >= 4 || Date.now() - started > budget / 2)) break
    try {
      asked.push(query)
      for (const hit of await search(query, {
        language: request.language,
        signal: request.signal
      })) {
        if (!hits.some((h) => canonicalUrl(h.url) === canonicalUrl(hit.url))) hits.push(hit)
      }
    } catch (error) {
      if (request.signal?.aborted) throw request.signal.reason
      notes.push(`search: ${error instanceof SearchUnavailable ? error.reason : 'failed'}`)
      if (error instanceof SearchUnavailable) {
        unavailable = true
        break
      }
    }
  }
  const allowed = hits.filter((h) => policyFor(h.url).access !== 'never')
  const ranked = allowed
    .map((hit) => ({ hit, score: scoreHit(hit, request.focus, request.timely) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)

  // The best reviewed pages are read at the same time (each site is still asked politely).
  const readable = ranked
    .filter(({ hit }) => policyFor(hit.url).access === 'read')
    .slice(0, request.readPages ?? 2)
  const left = Math.max(1_500, budget - (Date.now() - started))
  const reads = await Promise.all(
    readable.map(
      ({ hit }) =>
        new Promise<ReadPage | null>((resolve, reject) => {
          const timer = setTimeout(() => {
            notes.push(`${hit.host}: too slow`)
            resolve(null)
          }, left)
          read(hit.url, { signal: request.signal, game: request.game }).then(
            (page) => {
              clearTimeout(timer)
              resolve(page)
            },
            (error: unknown) => {
              clearTimeout(timer)
              if (request.signal?.aborted) return reject(request.signal.reason)
              notes.push(`${hit.host}: ${error instanceof Error ? error.message : 'unreadable'}`)
              resolve(null)
            }
          )
        })
    )
  )
  const pagesByUrl = new Map<string, ReadPage>()
  readable.forEach(({ hit }, i) => {
    const page = reads[i]
    if (page) pagesByUrl.set(hit.url, page)
  })

  const passages: WebPassage[] = []
  for (const { hit } of ranked) {
    const page = pagesByUrl.get(hit.url)
    const tier = policyFor(hit.url).tier
    const text = page ? relevantText(page, request.focus) : ''
    if (page && text.length > 80) {
      passages.push({
        title: page.title || hit.title,
        // The publisher's own address is the citation.
        url: page.url,
        site: page.sourceDomain.replace(/^www\./, ''),
        published: page.publishedAt,
        text,
        kind: 'page',
        tier
      })
    } else if (hit.snippet) {
      passages.push({
        title: hit.title,
        url: hit.url,
        site: hit.host,
        published: null,
        text: hit.snippet,
        kind: 'snippet',
        tier
      })
    }
  }
  // For what's current, a page found to be over a year old goes after the rest: it may be the
  // studio's own, but it isn't the latest.
  if (request.timely) {
    const yearAgo = Date.now() - 365 * 86_400_000
    const old = (p: WebPassage): boolean =>
      p.published !== null && Date.parse(p.published) < yearAgo
    passages.sort((a, b) => Number(old(a)) - Number(old(b)))
  }
  return {
    status: passages.length ? 'ok' : unavailable ? 'unavailable' : 'nothing',
    passages,
    queries: asked,
    notes,
    ms: Date.now() - started
  }
}

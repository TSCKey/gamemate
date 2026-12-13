// Web search without an API key: DuckDuckGo's plain HTML results page (html.duckduckgo.com,
// whose robots.txt allows it). It is not an API and comes with no promise: GameMate asks rarely
// (one search every few seconds at most, results kept for hours), stops for a while when
// DuckDuckGo shows a challenge or slows it down instead of trying again, and never works around
// one. Only the search words are sent, from GameMate's main process.
import { BoundedCache } from '../../shared/boundedCache'
import { USER_AGENT } from '../net/fetcher'
import { decode, find, parseHtml, textOf } from './html'

export interface SearchHit {
  title: string
  url: string
  snippet: string
  // The site's name as shown ("playvalorant.com").
  host: string
}

export class SearchUnavailable extends Error {
  constructor(
    message: string,
    // 'blocked': a challenge or rate limit; 'offline'; 'failed': anything else.
    readonly reason: 'blocked' | 'offline' | 'failed'
  ) {
    super(message)
  }
}

const ENDPOINT = 'https://html.duckduckgo.com/html/'
// At most one search every so often; after a challenge or rate limit, none for a while.
// (Measured on 29 November 2026: searches sent as a form 4 s apart were challenged on the second;
// plain GETs 20 s apart were not.)
export const pacing = {
  gapMs: 10_000,
  maxWaitMs: 3_000,
  perWindow: 6,
  windowMs: 10 * 60_000,
  pauseMs: 15 * 60_000,
  timeoutMs: 8_000
}
const recent: number[] = []
const results = new BoundedCache<SearchHit[]>(200, 6 * 60 * 60_000)
let nextAt = 0
let pausedUntil = 0
let running: Promise<unknown> = Promise.resolve()

// DuckDuckGo's region for a language, so a German question finds German pages too.
const REGION: Record<string, string> = {
  de: 'de-de',
  fr: 'fr-fr',
  ar: 'xa-ar',
  es: 'es-es',
  pt: 'br-pt',
  it: 'it-it',
  hi: 'in-en'
}

export function resetDuckDuckGo(): void {
  results.clear()
  nextAt = 0
  pausedUntil = 0
  recent.length = 0
}

export const searchPaused = (): boolean => Date.now() < pausedUntil

// The result's real address: DuckDuckGo links through //duckduckgo.com/l/?uddg=<address>.
export function resultUrl(href: string): string | null {
  try {
    const url = new URL(href, 'https://duckduckgo.com')
    const target =
      url.hostname.endsWith('duckduckgo.com') && url.pathname === '/l/'
        ? url.searchParams.get('uddg')
        : url.toString()
    if (!target) return null
    const final = new URL(target)
    // Ads go through DuckDuckGo's own click tracker.
    if (final.hostname.endsWith('duckduckgo.com') || final.protocol !== 'https:') return null
    return final.toString()
  } catch {
    return null
  }
}

// The results on DuckDuckGo's HTML page. A challenge page or an empty one gives no results; the
// caller tells them apart with isChallenge.
export function parseResults(html: string, max = 10): SearchHit[] {
  const root = parseHtml(html)
  const hits: SearchHit[] = []
  for (const block of find(
    root,
    (e) => /\bresult\b/.test(e.attrs.class ?? '') && e.tag === 'div'
  )) {
    if (/result--ad|result--no-result/.test(block.attrs.class ?? '')) continue
    const link = find(block, (e) => e.tag === 'a' && /\bresult__a\b/.test(e.attrs.class ?? ''))[0]
    if (!link) continue
    const url = resultUrl(decode(link.attrs.href ?? ''))
    if (!url || hits.some((h) => h.url === url)) continue
    const snippet = find(block, (e) => /\bresult__snippet\b/.test(e.attrs.class ?? ''))[0]
    hits.push({
      title: textOf(link).trim().slice(0, 200),
      url,
      snippet: snippet ? textOf(snippet).trim().slice(0, 400) : '',
      host: new URL(url).hostname.replace(/^www\./, '')
    })
    if (hits.length >= max) break
  }
  return hits
}

export function isChallenge(status: number, html: string): boolean {
  return (
    status === 202 ||
    status === 403 ||
    status === 429 ||
    /anomaly-modal|challenge-form|captcha|unusual traffic|bots use DuckDuckGo/i.test(html)
  )
}

const wait = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (ms <= 0) return resolve()
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true }
    )
  })

// Searches once. Results are kept for hours, so a repeated question doesn't ask again.
export async function searchDuckDuckGo(
  query: string,
  options: { language?: string; signal?: AbortSignal; fetcher?: typeof fetch } = {}
): Promise<SearchHit[]> {
  const q = query.replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!q) return []
  const region = REGION[options.language ?? ''] ?? 'wt-wt'
  const key = `${region}\n${q.toLowerCase()}`
  const saved = results.get(key)
  if (saved) return saved
  if (searchPaused()) throw new SearchUnavailable('DuckDuckGo asked GameMate to wait', 'blocked')
  // A few searches in a while at most, so a talkative session can't add up to a burst.
  const now = Date.now()
  while (recent.length && recent[0] < now - pacing.windowMs) recent.shift()
  if (recent.length >= pacing.perWindow) {
    throw new SearchUnavailable('GameMate searched a lot just now', 'blocked')
  }
  // One search at a time, spaced out; an answer doesn't wait long for its turn.
  if (nextAt - now > pacing.maxWaitMs) {
    throw new SearchUnavailable('the last search was too recent', 'blocked')
  }
  const turn = running.then(async () => {
    await wait(nextAt - Date.now(), options.signal)
    nextAt = Date.now() + pacing.gapMs
    recent.push(Date.now())
  })
  running = turn.catch(() => undefined)
  await turn
  const timeout = AbortSignal.timeout(pacing.timeoutMs)
  let res: Response
  try {
    // A plain GET, like a browser's address bar: searches sent as a form were challenged at once.
    res = await (options.fetcher ?? fetch)(
      `${ENDPOINT}?${new URLSearchParams({ q, kl: region })}`,
      {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
        redirect: 'error',
        signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
      }
    )
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason
    throw new SearchUnavailable(
      error instanceof Error ? error.message : 'DuckDuckGo could not be reached',
      'offline'
    )
  }
  const reader = res.body?.getReader()
  let html = ''
  if (reader) {
    const decoder = new TextDecoder()
    while (html.length < 600_000) {
      const { done, value } = await reader.read()
      if (done) break
      html += decoder.decode(value, { stream: true })
    }
    await reader.cancel().catch(() => undefined)
  }
  if (isChallenge(res.status, html)) {
    // Never answered with a second try: GameMate waits a good while instead.
    pausedUntil = Date.now() + pacing.pauseMs
    throw new SearchUnavailable('DuckDuckGo asked GameMate to slow down', 'blocked')
  }
  if (!res.ok) throw new SearchUnavailable(`DuckDuckGo returned ${res.status}`, 'failed')
  const hits = parseResults(html)
  results.set(key, hits)
  return hits
}

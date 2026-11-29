// How GameMate fetches pages from game sites (official news, patch notes): politely and so that
// a stopped answer stops its downloads. Each request has a time limit, the same site is asked at
// most once every so often, failed requests are tried again a little later, robots.txt is
// respected, and a copy is kept so a page that hasn't changed isn't downloaded again (ETag and
// Last-Modified). Only the address is sent, with a User-Agent that names GameMate and nothing
// about the player.
import { BoundedCache } from '../../shared/boundedCache'
import { checkPublicUrl, UnsafeUrlError, type Resolver } from './safeUrl'

export const USER_AGENT = 'GameMate/1.0 (https://github.com/TSCKey/gamemate)'
// The name robots.txt files can use for GameMate.
const ROBOTS_NAME = 'gamemate'
const TIMEOUT_MS = 8_000
const RETRIES = 2
// A site that asks GameMate to wait longer than this is skipped for now.
const MAX_RETRY_AFTER_MS = 5_000
// Requests to one site are spaced at least hostGapMs apart; a failed one is tried again after
// backoffMs, then twice that. (Tests shorten them.)
export const timing = { hostGapMs: 1_000, backoffMs: 500 }
const MAX_BYTES = 2 * 1024 * 1024
const ROBOTS_MS = 24 * 60 * 60_000
// A robots.txt that couldn't be read is asked again soon.
const ROBOTS_RETRY_MS = 60_000

export class FetchError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message)
  }
}

// A copy of a page kept for the next request, with what the site said to check it is current.
export interface StoredPage {
  text: string
  at: number
  etag?: string
  lastModified?: string
}

export interface PageStore {
  get(url: string): StoredPage | undefined
  set(url: string, page: StoredPage): void
}

export interface FetchOptions {
  // The player's stop (■): cancels the request, the wait for its turn and any retry.
  signal?: AbortSignal
  timeoutMs?: number
  retries?: number
  accept?: string
  maxBytes?: number
  // A stored copy younger than this is used without asking the site.
  freshMs?: number
  store?: PageStore
  // Off only for robots.txt itself.
  robots?: boolean
  // For addresses GameMate didn't choose itself (search results): the address and every redirect
  // must be a public HTTPS page (net/safeUrl.ts) that robots.txt allows.
  guard?: boolean
  // For tests: how host names are looked up when guarding.
  resolve?: Resolver
}

const MAX_REDIRECTS = 5

export interface Fetched {
  url: string
  text: string
  // When the text was downloaded (or last confirmed unchanged).
  fetchedAt: number
  fromCache: boolean
  // The site couldn't be reached, so this is an older copy.
  stale: boolean
}

// At most 200 pages and about 8 million characters of them: one page can be up to 2 MB.
const memory = new BoundedCache<StoredPage>(200, 7 * 24 * 60 * 60_000, {
  maxSize: 8_000_000,
  sizeOf: (page) => page.text.length
})
export const memoryStore: PageStore = {
  get: (url) => memory.get(url),
  set: (url, page) => memory.set(url, page)
}

// When each site may be asked next.
const nextTurn = new Map<string, number>()

function abortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return signal?.aborted ? Promise.reject(signal.reason) : Promise.resolve()
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      resolve()
    }, ms)
    const stop = (): void => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', stop, { once: true })
  })
}

// Waits for this site's turn, so one site is never asked in quick succession.
async function waitTurn(host: string, signal?: AbortSignal): Promise<void> {
  const now = Date.now()
  const turn = Math.max(now, nextTurn.get(host) ?? 0)
  nextTurn.set(host, turn + timing.hostGapMs)
  if (nextTurn.size > 500) nextTurn.delete(nextTurn.keys().next().value as string)
  await abortable(turn - now, signal)
}

// Reads at most maxBytes of a response, so a huge page can't fill memory.
async function readText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return ''
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (size < maxBytes) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.byteLength
  }
  await reader.cancel().catch(() => undefined)
  const all = new Uint8Array(Math.min(size, maxBytes))
  let at = 0
  for (const chunk of chunks) {
    const part = chunk.subarray(0, all.length - at)
    all.set(part, at)
    at += part.length
    if (at >= all.length) break
  }
  return new TextDecoder().decode(all)
}

const retryable = (status: number): boolean => status === 429 || status >= 500

function retryAfter(res: Response): number | null {
  const value = res.headers.get('retry-after')
  if (!value) return null
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return seconds * 1000
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null
}

const stopped = (signal?: AbortSignal): boolean => Boolean(signal?.aborted)

// Fetches a page as text. Throws FetchError when the site refuses (robots.txt, 4xx) or can't be
// reached and there is no stored copy; with a stored copy, returns it marked stale instead.
export async function politeFetch(url: string, options: FetchOptions = {}): Promise<Fetched> {
  const { signal, store = memoryStore } = options
  const target = new URL(url)
  if (target.protocol !== 'https:') throw new FetchError('only https pages are fetched')
  if (options.guard) await checkPublicUrl(url, options.resolve)
  const stored = store.get(url)
  if (stored && options.freshMs && Date.now() - stored.at < options.freshMs) {
    return { url, text: stored.text, fetchedAt: stored.at, fromCache: true, stale: false }
  }
  if (options.robots !== false) {
    const allowed = await robotsAllow(target, signal)
    // Offline (robots.txt couldn't be read either): an older copy is better than nothing.
    if (allowed === 'unreachable') {
      if (stored) {
        return { url, text: stored.text, fetchedAt: stored.at, fromCache: true, stale: true }
      }
      throw new FetchError(`${target.host} couldn't be reached`)
    }
    if (!allowed) throw new FetchError(`robots.txt of ${target.host} doesn't allow this page`)
  }
  const headers: Record<string, string> = { 'User-Agent': USER_AGENT }
  if (options.accept) headers.Accept = options.accept
  if (stored?.etag) headers['If-None-Match'] = stored.etag
  if (stored?.lastModified) headers['If-Modified-Since'] = stored.lastModified

  const retries = options.retries ?? RETRIES
  let lastError: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    await waitTurn(target.host, signal)
    const timeout = AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS)
    let res: Response
    try {
      res = options.guard
        ? await guardedFetch(
            url,
            headers,
            signal ? AbortSignal.any([timeout, signal]) : timeout,
            options
          )
        : await fetch(url, {
            headers,
            signal: signal ? AbortSignal.any([timeout, signal]) : timeout
          })
    } catch (error) {
      if (stopped(signal)) throw signal?.reason
      // A refused address or redirect is final.
      if (error instanceof UnsafeUrlError || error instanceof FetchError) throw error
      lastError = error
      await abortable(timing.backoffMs * 2 ** attempt, signal)
      continue
    }
    if (res.status === 304 && stored) {
      const page = { ...stored, at: Date.now() }
      store.set(url, page)
      await res.body?.cancel().catch(() => undefined)
      return { url, text: page.text, fetchedAt: page.at, fromCache: true, stale: false }
    }
    if (res.ok) {
      const text = await readText(res, options.maxBytes ?? MAX_BYTES)
      const page: StoredPage = {
        text,
        at: Date.now(),
        ...(res.headers.get('etag') ? { etag: res.headers.get('etag')! } : {}),
        ...(res.headers.get('last-modified')
          ? { lastModified: res.headers.get('last-modified')! }
          : {})
      }
      store.set(url, page)
      // After redirects, the page's own address.
      return { url: res.url || url, text, fetchedAt: page.at, fromCache: false, stale: false }
    }
    await res.body?.cancel().catch(() => undefined)
    lastError = new FetchError(`${target.host} returned ${res.status}`, res.status)
    if (!retryable(res.status) || attempt === retries) break
    const wait = retryAfter(res) ?? timing.backoffMs * 2 ** attempt
    if (wait > MAX_RETRY_AFTER_MS) break
    await abortable(wait, signal)
  }
  if (stopped(signal)) throw signal?.reason
  // Offline or the site is down: an older copy is better than nothing, and says how old it is.
  if (stored) return { url, text: stored.text, fetchedAt: stored.at, fromCache: true, stale: true }
  throw lastError instanceof FetchError
    ? lastError
    : new FetchError(`${target.host} couldn't be reached`)
}

// Follows redirects one by one, checking each new address like the first: public, HTTPS, and
// allowed by its site's robots.txt. A redirect to anywhere else ends the fetch.
async function guardedFetch(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  options: FetchOptions
): Promise<Response> {
  let current = url
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(current, { headers, signal, redirect: 'manual' })
    if (res.status < 300 || res.status >= 400 || res.status === 304) return res
    await res.body?.cancel().catch(() => undefined)
    const location = res.headers.get('location')
    if (!location) return res
    const next = await checkPublicUrl(new URL(location, current).toString(), options.resolve)
    if ((await robotsAllow(next, options.signal)) !== true) {
      throw new FetchError(`robots.txt of ${next.host} doesn't allow the page it redirects to`)
    }
    current = next.toString()
  }
  throw new FetchError('too many redirects')
}

// ── robots.txt ──────────────────────────────────────────────────────────────────────────────

interface RobotsRule {
  allow: boolean
  path: string
}

// 'unreachable': robots.txt couldn't be read (offline); asked again soon.
type RobotsEntry = { rules: RobotsRule[] | 'all' | 'none' | 'unreachable'; until: number }
const robotsCache = new BoundedCache<RobotsEntry>(100)

// The rules in a robots.txt for GameMate: its own group if there is one, else the one for all
// robots ("*"). Groups can name several robots before their rules.
export function robotsRules(text: string, name = ROBOTS_NAME): RobotsRule[] {
  const groups: { agents: string[]; rules: RobotsRule[] }[] = []
  let current: { agents: string[]; rules: RobotsRule[] } | null = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    const match = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line)
    if (!match) continue
    const field = match[1].toLowerCase()
    const value = match[2].trim()
    if (field === 'user-agent') {
      if (!current || current.rules.length) groups.push((current = { agents: [], rules: [] }))
      current.agents.push(value.toLowerCase())
    } else if ((field === 'allow' || field === 'disallow') && current) {
      // An empty Disallow allows everything.
      if (value) current.rules.push({ allow: field === 'allow', path: value })
      else current.rules.push({ allow: true, path: '/' })
    }
  }
  const own = groups.filter((g) => g.agents.some((a) => a !== '*' && name.includes(a)))
  const chosen = own.length ? own : groups.filter((g) => g.agents.includes('*'))
  return chosen.flatMap((g) => g.rules)
}

function ruleMatches(rule: string, path: string): boolean {
  const pattern = rule
    .replace(/[.+?^${}()|[\]\\]/g, (c) => (c === '$' ? c : `\\${c}`))
    .replace(/\*/g, '.*')
  return new RegExp(`^${pattern}`).test(path)
}

// Whether the rules allow a path: the longest matching rule decides, Allow winning a tie.
export function robotsAllowPath(rules: RobotsRule[], path: string): boolean {
  let best: RobotsRule | null = null
  for (const rule of rules) {
    if (!ruleMatches(rule.path, path)) continue
    if (
      !best ||
      rule.path.length > best.path.length ||
      (rule.path.length === best.path.length && rule.allow)
    ) {
      best = rule
    }
  }
  return best ? best.allow : true
}

async function robotsAllow(target: URL, signal?: AbortSignal): Promise<boolean | 'unreachable'> {
  const origin = target.origin
  let entry = robotsCache.get(origin)
  if (!entry || entry.until < Date.now()) {
    entry = await readRobots(origin, signal)
    robotsCache.set(origin, entry)
  }
  if (entry.rules === 'unreachable') return 'unreachable'
  if (entry.rules === 'all') return true
  if (entry.rules === 'none') return false
  return robotsAllowPath(entry.rules, target.pathname + target.search)
}

async function readRobots(origin: string, signal?: AbortSignal): Promise<RobotsEntry> {
  try {
    const res = await politeFetch(`${origin}/robots.txt`, {
      signal,
      robots: false,
      retries: 1,
      maxBytes: 500_000
    })
    return { rules: robotsRules(res.text), until: Date.now() + ROBOTS_MS }
  } catch (error) {
    if (stopped(signal)) throw signal?.reason
    // No robots.txt (4xx): everything is allowed. A server error: nothing, for now (RFC 9309).
    // Not reachable at all: nothing is fetched, but saved copies may still be used.
    const status = error instanceof FetchError ? error.status : undefined
    if (status && status >= 400 && status < 500)
      return { rules: 'all', until: Date.now() + ROBOTS_MS }
    return {
      rules: status ? 'none' : 'unreachable',
      until: Date.now() + ROBOTS_RETRY_MS
    }
  }
}

// For tests: forget robots.txt files and site turns.
export function resetFetcher(): void {
  nextTurn.clear()
  robotsCache.clear()
  memory.clear()
}

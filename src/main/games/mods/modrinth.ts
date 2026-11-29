// A small client for Modrinth's public API (docs.modrinth.com): projects, search, and versions
// by file fingerprint. It names GameMate in its User-Agent as Modrinth asks (with the project's
// address as contact, never anything about the player), keeps to the rate limit Modrinth sends
// back, saves answers for a while, and stops when the player stops the answer.
import { BoundedCache } from '../../../shared/boundedCache'

export const MODRINTH_API = 'https://api.modrinth.com/v2'
export const MODRINTH_USER_AGENT = 'TSCKey/gamemate/1.0 (https://github.com/TSCKey/gamemate)'

export class ModrinthError extends Error {
  constructor(
    message: string,
    readonly status = 0
  ) {
    super(message)
  }
}

export interface ModrinthProject {
  id: string
  slug: string
  title: string
  description: string
  body?: string
  wiki_url?: string | null
  source_url?: string | null
  issues_url?: string | null
}

export interface ModrinthVersion {
  id: string
  project_id: string
  version_number: string
  name?: string
  changelog?: string | null
  game_versions?: string[]
  loaders?: string[]
}

const cache = new BoundedCache<unknown>(300, 60 * 60_000, {
  maxSize: 4_000_000,
  sizeOf: (v) => JSON.stringify(v).length
})
// What Modrinth said about the rate limit last time: requests left, and when the window resets.
const limit = { remaining: Infinity, resetAt: 0 }
// The longest GameMate waits for the rate limit before giving up on a lookup.
const MAX_WAIT_MS = 10_000

export function resetModrinth(): void {
  cache.clear()
  limit.remaining = Infinity
  limit.resetAt = 0
}

const wait = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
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

export async function modrinth<T>(
  path: string,
  options: { signal?: AbortSignal; body?: unknown; ttlMs?: number; fetcher?: typeof fetch } = {}
): Promise<T> {
  const key = `${path}\n${options.body === undefined ? '' : JSON.stringify(options.body)}`
  const saved = cache.get(key)
  if (saved !== undefined) return saved as T
  const now = Date.now()
  if (limit.remaining <= 1 && limit.resetAt > now) {
    const ms = limit.resetAt - now
    if (ms > MAX_WAIT_MS) throw new ModrinthError('Modrinth rate limit reached', 429)
    await wait(ms, options.signal)
  }
  const timeout = AbortSignal.timeout(8_000)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  const res = await (options.fetcher ?? fetch)(`${MODRINTH_API}${path}`, {
    method: options.body === undefined ? 'GET' : 'POST',
    headers: {
      'User-Agent': MODRINTH_USER_AGENT,
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    signal
  })
  const remaining = Number(res.headers.get('x-ratelimit-remaining'))
  const reset = Number(res.headers.get('x-ratelimit-reset'))
  if (Number.isFinite(remaining) && res.headers.has('x-ratelimit-remaining'))
    limit.remaining = remaining
  if (Number.isFinite(reset) && res.headers.has('x-ratelimit-reset'))
    limit.resetAt = Date.now() + reset * 1000
  if (res.status === 429) {
    const after = Number(res.headers.get('retry-after') ?? reset)
    limit.remaining = 0
    limit.resetAt = Date.now() + (Number.isFinite(after) ? after : 60) * 1000
    throw new ModrinthError('Modrinth rate limit reached', 429)
  }
  if (!res.ok) throw new ModrinthError(`Modrinth returned ${res.status}`, res.status)
  const json = (await res.json()) as T
  cache.set(key, json, options.ttlMs)
  return json
}

export function project(idOrSlug: string, signal?: AbortSignal): Promise<ModrinthProject> {
  return modrinth<ModrinthProject>(`/project/${encodeURIComponent(idOrSlug)}`, { signal })
}

export async function searchProjects(
  query: string,
  signal?: AbortSignal
): Promise<{ project_id: string; title: string; slug: string }[]> {
  const facets = encodeURIComponent('[["project_type:mod"]]')
  const result = await modrinth<{ hits: { project_id: string; title: string; slug: string }[] }>(
    `/search?query=${encodeURIComponent(query.slice(0, 100))}&limit=5&facets=${facets}`,
    { signal }
  )
  return result.hits ?? []
}

// The Modrinth versions of files, by their SHA-1 fingerprints: one request for a whole pack.
// Only the fingerprints are sent.
export async function versionsByHash(
  sha1s: string[],
  signal?: AbortSignal
): Promise<Record<string, ModrinthVersion>> {
  const hashes = [...new Set(sha1s.filter((h) => /^[0-9a-f]{40}$/.test(h)))]
  const out: Record<string, ModrinthVersion> = {}
  for (let i = 0; i < hashes.length; i += 500) {
    const part = await modrinth<Record<string, ModrinthVersion>>('/version_files', {
      body: { hashes: hashes.slice(i, i + 500), algorithm: 'sha1' },
      signal,
      ttlMs: 24 * 60 * 60_000
    })
    Object.assign(out, part)
  }
  return out
}

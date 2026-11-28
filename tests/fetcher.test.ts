import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  politeFetch,
  resetFetcher,
  robotsAllowPath,
  robotsRules,
  timing,
  USER_AGENT,
  type PageStore,
  type StoredPage
} from '../src/main/net/fetcher'

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>

// A stand-in for the web: robots.txt allows everything unless a test says otherwise.
function web(handler: Handler, robots = 'User-agent: *\nAllow: /\n'): ReturnType<typeof vi.fn> {
  const fake = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/robots.txt')) return new Response(robots)
    return handler(url, init)
  })
  vi.stubGlobal('fetch', fake)
  return fake
}

const pageCalls = (fake: ReturnType<typeof vi.fn>): [string, RequestInit][] =>
  (fake.mock.calls as [string, RequestInit][]).filter(([url]) => !url.endsWith('/robots.txt'))

function store(): PageStore & { pages: Map<string, StoredPage> } {
  const pages = new Map<string, StoredPage>()
  return { pages, get: (u) => pages.get(u), set: (u, p) => void pages.set(u, p) }
}

beforeEach(() => {
  resetFetcher()
  timing.hostGapMs = 0
  timing.backoffMs = 1
})
afterEach(() => vi.unstubAllGlobals())

describe('robots.txt', () => {
  const text = [
    '# comment',
    'User-agent: BadBot',
    'Disallow: /',
    '',
    'User-agent: *',
    'Disallow: /private/',
    'Disallow: /*?format=json',
    'Allow: /private/news',
    ''
  ].join('\n')

  it('uses the group for all robots when none names GameMate', () => {
    const rules = robotsRules(text)
    expect(robotsAllowPath(rules, '/blog')).toBe(true)
    expect(robotsAllowPath(rules, '/private/x')).toBe(false)
    // The longer rule wins.
    expect(robotsAllowPath(rules, '/private/news/1')).toBe(true)
    expect(robotsAllowPath(rules, '/blog?format=json')).toBe(false)
    expect(robotsAllowPath(rules, '/blog?format=rss')).toBe(true)
  })

  it("uses GameMate's own group when there is one", () => {
    const rules = robotsRules('User-agent: *\nAllow: /\n\nUser-agent: GameMate\nDisallow: /\n')
    expect(robotsAllowPath(rules, '/anything')).toBe(false)
  })

  it('reads a group that names several robots', () => {
    const rules = robotsRules('User-agent: a\nUser-agent: *\nDisallow: /api/\n')
    expect(robotsAllowPath(rules, '/api/x')).toBe(false)
  })

  it('refuses a page robots.txt disallows, without asking for it', async () => {
    const fake = web(() => new Response('page'), 'User-agent: *\nDisallow: /\n')
    await expect(politeFetch('https://site.test/news')).rejects.toThrow(/robots\.txt/)
    expect(pageCalls(fake)).toHaveLength(0)
  })

  it('allows everything when the site has no robots.txt', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/robots.txt')
          ? new Response('missing', { status: 404 })
          : new Response('page')
      )
    )
    expect((await politeFetch('https://site.test/news')).text).toBe('page')
  })
})

describe('fetching', () => {
  it('sends a User-Agent that names GameMate and nothing else about the player', async () => {
    const fake = web(() => new Response('ok'))
    await politeFetch('https://site.test/a')
    const [, init] = pageCalls(fake)[0]
    expect(init.headers).toEqual({ 'User-Agent': USER_AGENT })
    expect(USER_AGENT).not.toMatch(/@/)
  })

  it('refuses plain http', async () => {
    web(() => new Response('ok'))
    await expect(politeFetch('http://site.test/a')).rejects.toThrow(/https/)
  })

  it('tries again after a server error', async () => {
    let n = 0
    const fake = web(() => (n++ ? new Response('ok') : new Response('busy', { status: 503 })))
    expect((await politeFetch('https://site.test/a')).text).toBe('ok')
    expect(pageCalls(fake)).toHaveLength(2)
  })

  it("doesn't try again when the site asks to wait too long", async () => {
    const fake = web(
      () => new Response('slow down', { status: 429, headers: { 'Retry-After': '120' } })
    )
    await expect(politeFetch('https://site.test/a')).rejects.toThrow(/429/)
    expect(pageCalls(fake)).toHaveLength(1)
  })

  it("doesn't try again after a 404", async () => {
    const fake = web(() => new Response('gone', { status: 404 }))
    await expect(politeFetch('https://site.test/a')).rejects.toThrow(/404/)
    expect(pageCalls(fake)).toHaveLength(1)
  })

  it('keeps the text within the size limit', async () => {
    web(() => new Response('x'.repeat(5000)))
    expect((await politeFetch('https://site.test/a', { maxBytes: 100 })).text).toHaveLength(100)
  })

  it('spaces requests to the same site', async () => {
    timing.hostGapMs = 60
    web(() => new Response('ok'))
    const started = Date.now()
    await Promise.all([
      politeFetch('https://site.test/a'),
      politeFetch('https://site.test/b'),
      politeFetch('https://site.test/c')
    ])
    // robots.txt, then three pages: at least three gaps.
    expect(Date.now() - started).toBeGreaterThanOrEqual(170)
  })
})

describe('stored copies', () => {
  it('uses a fresh copy without asking the site', async () => {
    const pages = store()
    const fake = web(() => new Response('new'))
    await politeFetch('https://site.test/a', { store: pages, freshMs: 60_000 })
    const again = await politeFetch('https://site.test/a', { store: pages, freshMs: 60_000 })
    expect(again.fromCache).toBe(true)
    expect(pageCalls(fake)).toHaveLength(1)
  })

  it('asks with the ETag and Last-Modified, and keeps the copy on 304', async () => {
    const pages = store()
    pages.set('https://site.test/a', {
      text: 'old',
      at: Date.now() - 3_600_000,
      etag: '"v1"',
      lastModified: 'Wed, 25 Nov 2026 10:00:00 GMT'
    })
    const fake = web(() => new Response(null, { status: 304 }))
    const result = await politeFetch('https://site.test/a', { store: pages, freshMs: 60_000 })
    const [, init] = pageCalls(fake)[0]
    expect(init.headers).toMatchObject({
      'If-None-Match': '"v1"',
      'If-Modified-Since': 'Wed, 25 Nov 2026 10:00:00 GMT'
    })
    expect(result.text).toBe('old')
    expect(result.stale).toBe(false)
    // Confirmed current just now.
    expect(Date.now() - pages.get('https://site.test/a')!.at).toBeLessThan(1000)
  })

  it('saves the ETag the site sends', async () => {
    const pages = store()
    web(() => new Response('body', { headers: { ETag: '"v2"' } }))
    await politeFetch('https://site.test/a', { store: pages })
    expect(pages.get('https://site.test/a')?.etag).toBe('"v2"')
  })

  it('falls back to an older copy when offline, marked stale', async () => {
    const pages = store()
    pages.set('https://site.test/a', { text: 'yesterday', at: Date.now() - 86_400_000 })
    web(() => {
      throw new TypeError('fetch failed')
    })
    const result = await politeFetch('https://site.test/a', { store: pages, freshMs: 60_000 })
    expect(result).toMatchObject({ text: 'yesterday', stale: true, fromCache: true })
  })

  it('uses the older copy offline even when robots.txt cannot be read either', async () => {
    // After a restart nothing about the site is remembered but the saved copy.
    const pages = store()
    pages.set('https://site.test/a', { text: 'last week', at: Date.now() - 7 * 86_400_000 })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      })
    )
    const result = await politeFetch('https://site.test/a', { store: pages, freshMs: 60_000 })
    expect(result).toMatchObject({ text: 'last week', stale: true })
    // Without a copy it says the site couldn't be reached, not that robots.txt refused.
    await expect(politeFetch('https://site.test/b', { store: pages })).rejects.toThrow(
      /couldn't be reached/
    )
  })
})

describe('stopping', () => {
  it('stops a request in flight when the player stops the answer', async () => {
    const controller = new AbortController()
    web(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })
    )
    const request = politeFetch('https://site.test/a', { signal: controller.signal })
    setTimeout(() => controller.abort(new Error('stopped')), 10)
    await expect(request).rejects.toThrow('stopped')
  })

  it('stops while waiting for its turn, without asking the site', async () => {
    const fake = web(() => new Response('ok'))
    await politeFetch('https://site.test/a')
    timing.hostGapMs = 10_000
    await politeFetch('https://site.test/a2').catch(() => undefined)
    const controller = new AbortController()
    const waiting = politeFetch('https://site.test/b', { signal: controller.signal })
    setTimeout(() => controller.abort(new Error('stopped')), 10)
    await expect(waiting).rejects.toThrow('stopped')
    expect(pageCalls(fake)).toHaveLength(2)
  })

  it("doesn't start when already stopped", async () => {
    const fake = web(() => new Response('ok'))
    const controller = new AbortController()
    controller.abort(new Error('stopped'))
    await expect(politeFetch('https://site.test/a', { signal: controller.signal })).rejects.toThrow(
      'stopped'
    )
    expect(pageCalls(fake)).toHaveLength(0)
  })
})

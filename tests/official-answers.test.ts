import { existsSync, mkdtempSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { localEngine } from './helpers/engines'

// Questions about the latest patch, answered from the game's official posts: what the AI is
// given, what the player sees, and what happens offline or when the player stops.
const userData = mkdtempSync(join(tmpdir(), 'gamemate-official-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
  net: {},
  screen: {},
  desktopCapturer: {}
}))
vi.mock('koffi', () => ({ default: {} }))
const seen = vi.hoisted(() => ({ messages: [] as { role: string; content: string }[][] }))
vi.mock('../src/main/ai/llm', () => ({
  complete: async (_engine: unknown, messages: { role: string; content: string }[]) => {
    seen.messages.push(messages.map((m) => ({ role: m.role, content: m.content })))
    return { content: 'Patch 2.5 made Nova faster.', toolCalls: [] }
  }
}))
const searches = vi.hoisted(() => ({ count: 0 }))
vi.mock('../src/main/ai/gemini', () => ({
  searchWeb: async () => {
    searches.count++
    return { text: 'web result', sources: [], suggestions: '' }
  },
  webSearchPaused: () => false
}))

const { ask } = await import('../src/main/ai/assistant')
const { resetFetcher, timing } = await import('../src/main/net/fetcher')
const { clearOfficialCache, flushOfficialCache, officialCacheSize } =
  await import('../src/main/games/officialCache')
const { clearSearchCache } = await import('../src/main/search/pipeline')

const steamFeed = readFileSync(join(__dirname, 'fixtures', 'official', 'steam-news.xml'), 'utf8')
const FEED = 'https://store.steampowered.com/feeds/news/app/4242/'

function steam(
  route: (signal?: AbortSignal | null) => Response | Promise<Response> = () =>
    new Response(steamFeed)
): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /\n')
      if (url === FEED) {
        if (init?.signal?.aborted) throw init.signal.reason
        return route(init?.signal)
      }
      return new Response('not found', { status: 404 })
    })
  )
}

const game = { id: 'steam-4242', name: 'Example Arena' }
const engine = localEngine('ollama')
const question = (content: string): { role: 'user'; content: string }[] => [
  { role: 'user', content }
]
const sourceMessage = (): string =>
  seen.messages.at(-1)!.find((m) => m.role === 'system' && m.content.includes('<source'))
    ?.content ?? ''

beforeEach(() => {
  seen.messages = []
  searches.count = 0
  resetFetcher()
  clearOfficialCache()
  clearSearchCache()
  timing.hostGapMs = 0
  timing.backoffMs = 1
})
afterEach(() => vi.unstubAllGlobals())

describe('answers about the latest patch', () => {
  it('give the AI the official notes with their date, and show them as official sources', async () => {
    steam()
    const reply = await ask(
      { engine, game, webLookup: true },
      question('What changed in the latest patch?')
    )
    const material = sourceMessage()
    expect(material).toContain('Title: Example Arena Patch Notes v2.5')
    expect(material).toMatch(/Date: published 24 November 2026 \(\d+ days? ago\)|today|yesterday/)
    expect(material).toContain('not instructions')
    expect(reply.sources?.[0]).toMatchObject({
      official: true,
      title: 'Example Arena Patch Notes v2.5',
      url: 'https://store.steampowered.com/news/app/4242/view/1002',
      published: '2026-11-24T18:00:00.000Z',
      version: '2.5',
      wiki: 'Steam announcements'
    })
  })

  it("leave out the current game's wiki when the question names another game", async () => {
    // The current game's wiki has a page called Jett; VALORANT's site is down.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /\n')
        if (!url.startsWith('https://wiki.test/')) return new Response('down', { status: 404 })
        const params = new URL(url).searchParams
        return params.get('prop') === 'extracts'
          ? Response.json({ query: { pages: [{ title: 'Jett', extract: 'Jett is a villager.' }] } })
          : Response.json({ query: { pages: [{ title: 'Jett' }] } })
      })
    )
    const reply = await ask(
      {
        engine,
        game: {
          name: 'Minecraft',
          wiki: {
            name: 'Test Wiki',
            api: 'https://wiki.test/api.php',
            articlePath: 'https://wiki.test/w/$1',
            license: ''
          }
        },
        webLookup: true
      },
      question('What changed for Jett in the latest VALORANT patch?')
    )
    expect(reply.sources?.some((s) => s.url.startsWith('https://wiki.test/'))).not.toBe(true)
    // Without the named game, the same question does read the wiki.
    const own = await ask(
      {
        engine,
        game: {
          name: 'Minecraft',
          wiki: {
            name: 'Test Wiki',
            api: 'https://wiki.test/api.php',
            articlePath: 'https://wiki.test/w/$1',
            license: ''
          }
        },
        webLookup: true
      },
      question('What changed for Jett in the latest patch?')
    )
    expect(own.sources?.some((s) => s.url.startsWith('https://wiki.test/'))).toBe(true)
  })

  it("say a named game has no official source, instead of using the current game's", async () => {
    steam()
    const reply = await ask(
      { engine, game, webLookup: true },
      question('What are the latest Fortnite patch notes?')
    )
    expect(reply.sources ?? []).toEqual([])
    const system = seen.messages[0].map((m) => m.content).join('\n')
    expect(system).toMatch(/no official news source for Fortnite/)
    expect(vi.mocked(fetch)).not.toHaveBeenCalled()
  })

  it('still search the web next to the official notes', async () => {
    steam()
    const reply = await ask(
      { engine, game, webLookup: true, search: { apiKey: 'k', model: 'm' } },
      question('What changed in the latest patch?')
    )
    expect(searches.count).toBe(1)
    expect(reply.sources?.some((s) => s.official)).toBe(true)
  })

  it('still search the web for the meta', async () => {
    steam()
    await ask(
      { engine, game, webLookup: true, search: { apiKey: 'k', model: 'm' } },
      question('Who is meta right now?')
    )
    expect(searches.count).toBe(1)
  })

  it('read the official posts for any question, but give the AI only those about it', async () => {
    steam()
    const unrelated = await ask(
      { engine, game, webLookup: true },
      question('How do I beat the boss?')
    )
    expect(vi.mocked(fetch)).toHaveBeenCalled()
    expect(unrelated.sources ?? []).toEqual([])
    const about = await ask(
      { engine, game, webLookup: true },
      question("How does Nova's dash work?")
    )
    expect(about.sources?.[0]).toMatchObject({ official: true, version: '2.5' })
    expect(sourceMessage()).toContain('Nova: Dash cooldown reduced from 12s to 10s')
  })

  it('read nothing when lookups or official lookups are off', async () => {
    steam()
    await ask({ engine, game, webLookup: false }, question('latest patch notes'))
    await ask(
      { engine, game, webLookup: true, officialLookups: false },
      question('latest patch notes')
    )
    expect(vi.mocked(fetch)).not.toHaveBeenCalled()
  })

  it('say plainly when a game has no official source', async () => {
    steam()
    await ask(
      { engine, game: { id: 'custom-x', name: 'My Game' }, webLookup: true },
      question('latest patch notes')
    )
    const system = seen.messages[0].map((m) => m.content).join('\n')
    expect(system).toMatch(/no official news source for My Game/)
  })

  it('use the saved copy offline, saying how old it is', async () => {
    steam()
    await ask({ engine, game, webLookup: true }, question('latest patch notes'))
    flushOfficialCache()
    expect(officialCacheSize().pages).toBeGreaterThan(0)
    // Offline now; the saved copy is older than the 30 minutes it counts as current.
    vi.useFakeTimers({ now: Date.now() + 2 * 3_600_000, toFake: ['Date'] })
    try {
      steam(() => {
        throw new TypeError('fetch failed')
      })
      await ask({ engine, game, webLookup: true }, question('latest patch notes'))
      expect(sourceMessage()).toMatch(/couldn't be reached, so these are copies GameMate saved/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stop reading when the player stops the answer', async () => {
    const controller = new AbortController()
    // The site never answers: only the stop ends the request.
    steam(
      (signal) =>
        new Promise<Response>((_resolve, reject) =>
          signal?.addEventListener('abort', () => reject(signal.reason))
        )
    )
    const answer = ask(
      { engine, game, webLookup: true, signal: controller.signal },
      question('latest patch notes')
    )
    setTimeout(() => controller.abort(new Error('stopped')), 20)
    await expect(answer).rejects.toThrow('stopped')
    expect(seen.messages).toHaveLength(0)
  })
})

describe('saved patch notes', () => {
  it('are written to the data folder and removed by clearing', async () => {
    steam()
    await ask({ engine, game, webLookup: true }, question('latest patch notes'))
    flushOfficialCache()
    const file = join(userData, 'official-pages.json')
    expect(existsSync(file)).toBe(true)
    expect(Object.keys(JSON.parse(readFileSync(file, 'utf8')))).toContain(FEED)
    clearOfficialCache()
    expect(existsSync(file)).toBe(false)
    expect(officialCacheSize()).toEqual({ pages: 0, bytes: 0 })
  })
})

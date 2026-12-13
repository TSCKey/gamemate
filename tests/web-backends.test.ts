import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cloudEngine, localEngine } from './helpers/engines'

// Web search is its own tool: whichever AI answers, the ways to search the player turned on are
// asked in order. Nothing here goes online.
const userData = mkdtempSync(join(tmpdir(), 'gamemate-web-backends-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
  net: {},
  screen: {},
  desktopCapturer: {}
}))
vi.mock('koffi', () => ({ default: {} }))

const seen = vi.hoisted(() => ({
  messages: [] as { role: string; content: string }[][],
  tools: [] as string[][],
  toolFirst: false
}))
vi.mock('../src/main/ai/llm', () => ({
  complete: async (
    _engine: unknown,
    messages: { role: string; content: string }[],
    options: { tools?: { name: string }[] }
  ) => {
    seen.messages.push(messages.map((m) => ({ role: m.role, content: m.content })))
    seen.tools.push((options.tools ?? []).map((tool) => tool.name))
    if (seen.toolFirst && !messages.some((m) => m.role === 'tool')) {
      return {
        content: '',
        toolCalls: [{ id: '1', name: 'web_search', arguments: { query: 'valorant jett nerf' } }]
      }
    }
    return { content: 'Jett is still strong.', toolCalls: [] }
  }
}))
const google = vi.hoisted(() => ({
  searches: [] as string[],
  paused: false,
  fails: false,
  hangs: false
}))
vi.mock('../src/main/ai/gemini', () => ({
  searchWeb: async (_key: string, _model: string, query: string) => {
    google.searches.push(query)
    if (google.hangs) await new Promise(() => {})
    if (google.fails) throw new Error('Gemini is busy')
    return {
      text: 'Google says Jett is strong.',
      sources: [{ title: 'Google page', url: 'https://example.com/google' }],
      suggestions: '<b>chips</b>'
    }
  },
  webSearchPaused: () => google.paused
}))
const duck = vi.hoisted(() => ({ searches: [] as string[][], unavailable: false }))
vi.mock('../src/main/web/keyless', () => ({
  keylessSearch: async ({ queries }: { queries: string[] }) => {
    duck.searches.push(queries)
    const passage = {
      title: 'Duck page',
      url: 'https://example.com/duck',
      site: 'example.com',
      published: null,
      text: 'DuckDuckGo found Jett is strong.',
      kind: 'page',
      tier: 1
    }
    return {
      status: duck.unavailable ? 'unavailable' : 'ok',
      passages: duck.unavailable ? [] : [passage],
      queries,
      notes: [],
      ms: 1
    }
  }
}))

const { ask } = await import('../src/main/ai/assistant')
const { searchInOrder, withLimit } = await import('../src/main/ai/webSearch')
type Context = Parameters<typeof ask>[0]

const search = { apiKey: 'gemini-key', model: 'gemini-3.5-flash' }
const openRouter = cloudEngine('openrouter', 'some/model')
const context = (more: Partial<Context>): Context => ({
  engine: openRouter,
  game: { id: 'valorant', name: 'VALORANT' },
  webLookup: true,
  officialLookups: false,
  ...more
})
const askAbout = (
  more: Partial<Context>,
  content = 'Is Jett meta right now?'
): ReturnType<typeof ask> => ask(context(more), [{ role: 'user', content }])
const given = (): string => seen.messages[0].map((m) => m.content).join('\n')

beforeEach(() => {
  seen.messages = []
  seen.tools = []
  seen.toolFirst = false
  google.searches = []
  google.paused = google.fails = google.hangs = false
  duck.searches = []
  duck.unavailable = false
})

describe('web search with any AI', () => {
  it('uses Google through Gemini while another online AI answers', async () => {
    const reply = await askAbout({ search })
    expect(google.searches).toHaveLength(1)
    expect(given()).toContain('Google says Jett is strong.')
    expect(reply.sources?.map((s) => s.url)).toContain('https://example.com/google')
    expect(reply.searchSuggestions).toBe('<b>chips</b>')
    expect(reply.answeredBy?.provider).toBe('openrouter')
  })

  it('needs no Gemini at all: DuckDuckGo works for online and local AIs', async () => {
    for (const engine of [openRouter, cloudEngine('openai', 'gpt-6-luna'), localEngine()]) {
      seen.messages = []
      await askAbout({ engine, keylessSearch: true })
      expect(given()).toContain('DuckDuckGo found Jett is strong.')
    }
    expect(google.searches).toHaveLength(0)
  })

  it('asks DuckDuckGo when Google fails, and shows only what was used', async () => {
    google.fails = true
    const reply = await askAbout({ search, keylessSearch: true })
    expect(google.searches).toHaveLength(1)
    expect(duck.searches).toHaveLength(1)
    expect(given()).toContain('DuckDuckGo found Jett is strong.')
    expect(reply.sources?.map((s) => s.url)).toEqual(['https://example.com/duck'])
    expect(reply.searchSuggestions).toBeUndefined()
  })

  it('doesn’t ask DuckDuckGo when Google answered, or when the player didn’t turn it on', async () => {
    await askAbout({ search, keylessSearch: true })
    google.fails = true
    await askAbout({ search })
    expect(duck.searches).toHaveLength(0)
  })

  it('says so when every way to search failed', async () => {
    google.fails = true
    duck.unavailable = true
    const reply = await askAbout({ search, keylessSearch: true })
    expect(given()).toContain("couldn't just now")
    expect(reply.content).toBe('Jett is still strong.')
    expect(reply.sources ?? []).toHaveLength(0)
  })

  it('searches nothing and offers no search when no way to search is on', async () => {
    await askAbout({})
    await askAbout({ keylessSearch: true, webLookup: false })
    expect(google.searches).toHaveLength(0)
    expect(duck.searches).toHaveLength(0)
    expect(seen.tools.flat()).not.toContain('web_search')
  })

  it('goes on to DuckDuckGo when the AI’s own search fails with Google', async () => {
    seen.toolFirst = true
    google.fails = true
    await askAbout({ search, keylessSearch: true }, 'hello there')
    expect(seen.tools[0]).toContain('web_search')
    const tool = seen.messages.at(-1)!.find((m) => m.role === 'tool')!.content
    expect(tool).toContain('DuckDuckGo found Jett is strong.')
    expect(duck.searches.at(-1)).toEqual(['valorant jett nerf'])
  })
})

describe('asking search backends in order', () => {
  const request = { queries: ['jett'], focus: [], timely: false }
  const outcome = (
    status: 'ok' | 'nothing'
  ): { backend: 'google'; status: 'ok' | 'nothing'; text: string; sources: never[] } => ({
    backend: 'google',
    status,
    text: '',
    sources: []
  })

  it('doesn’t send the question to a second company when the first found nothing', async () => {
    const second = vi.fn(async () => outcome('ok'))
    const result = await searchInOrder(
      [
        { id: 'google', available: () => true, search: async () => outcome('nothing') },
        { id: 'duckduckgo', available: () => true, search: second }
      ],
      request
    )
    expect(result?.status).toBe('nothing')
    expect(second).not.toHaveBeenCalled()
  })

  it('gives up a search that takes too long', async () => {
    const slow = withLimit(
      { id: 'google', available: () => true, search: () => new Promise(() => {}) },
      5
    )
    expect((await searchInOrder([slow], request))?.status).toBe('unavailable')
  })

  it('stops with the player’s stop instead of asking the next one', async () => {
    const stop = new AbortController()
    const second = vi.fn(async () => outcome('ok'))
    await expect(
      searchInOrder(
        [
          {
            id: 'google',
            available: () => true,
            search: async () => {
              stop.abort(new Error('stopped'))
              throw new Error('closed')
            }
          },
          { id: 'duckduckgo', available: () => true, search: second }
        ],
        { ...request, signal: stop.signal }
      )
    ).rejects.toThrow('stopped')
    expect(second).not.toHaveBeenCalled()
  })
})

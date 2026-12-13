import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { localEngine } from './helpers/engines'

// Answers with web search but without Gemini: when it runs, what the AI is given and what the
// player sees. Every request is answered by a stub; nothing goes online.
const userData = mkdtempSync(join(tmpdir(), 'gamemate-keyless-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
  net: {},
  screen: {},
  desktopCapturer: {}
}))
vi.mock('koffi', () => ({ default: {} }))
vi.mock('dns/promises', () => ({
  lookup: async () => [{ address: '93.184.215.14', family: 4 }]
}))
const seen = vi.hoisted(() => ({
  messages: [] as { role: string; content: string }[][],
  toolFirst: false
}))
vi.mock('../src/main/ai/llm', () => ({
  complete: async (_engine: unknown, messages: { role: string; content: string }[]) => {
    seen.messages.push(messages.map((m) => ({ role: m.role, content: m.content })))
    if (seen.toolFirst && !messages.some((m) => m.role === 'tool')) {
      return {
        content: '',
        toolCalls: [{ id: '1', name: 'web_search', arguments: { query: 'valorant jett nerf' } }]
      }
    }
    return { content: 'Jett’s dash window was cut to 7.5 seconds in 13.10.', toolCalls: [] }
  }
}))
const gemini = vi.hoisted(() => ({ searches: 0 }))
vi.mock('../src/main/ai/gemini', () => ({
  searchWeb: async () => {
    gemini.searches++
    return { text: 'google', sources: [], suggestions: '' }
  },
  webSearchPaused: () => false
}))

const { ask } = await import('../src/main/ai/assistant')
const { resetFetcher, timing } = await import('../src/main/net/fetcher')
const ddg = await import('../src/main/web/duckduckgo')
const { resetPageReader } = await import('../src/main/web/pageReader')

const RESULTS = `<div class="result results_links web-result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fplayvalorant.com%2Fen-us%2Fnews%2Fpatch-notes-13-10%2F">VALORANT Patch Notes 13.10</a><a class="result__snippet">Jett Tailwind changes.</a></div>
<div class="result results_links web-result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.reddit.com%2Fr%2FValorant%2Fx%2F">Is Jett still meta? : r/Valorant</a><a class="result__snippet">Most players think Jett is still meta after 13.10.</a></div>`
const ARTICLE = `<html><head><meta property="og:title" content="VALORANT Patch Notes 13.10"><meta property="article:published_time" content="2026-11-10T17:00:00Z"></head><body><nav>Menu</nav><article><p>This patch focuses on duelists, with changes to several agents across the roster.</p><h2>Jett</h2><p>Tailwind dash window reduced from 12 to 7.5 seconds after activation.</p><p>Updraft cost increased from 150 to 200 credits for every round.</p></article></body></html>`

let ddgCalls = 0
let ddgMode: 'ok' | 'blocked' = 'ok'
const engine = localEngine('ollama')
const game = { id: 'valorant', name: 'VALORANT' }
const question = (content: string): { role: 'user'; content: string }[] => [
  { role: 'user', content }
]
const webMessage = (): string =>
  seen.messages[0].find(
    (m) => m.role === 'system' && /DuckDuckGo|couldn't just now/.test(m.content)
  )?.content ?? ''

beforeEach(() => {
  seen.messages = []
  seen.toolFirst = false
  gemini.searches = 0
  ddgCalls = 0
  ddgMode = 'ok'
  resetFetcher()
  resetPageReader()
  ddg.resetDuckDuckGo()
  ddg.pacing.gapMs = 0
  ddg.pacing.perWindow = 1_000
  timing.hostGapMs = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url.startsWith('https://html.duckduckgo.com/')) {
        ddgCalls++
        return ddgMode === 'ok'
          ? new Response(RESULTS)
          : new Response('<div class="anomaly-modal"></div>', { status: 202 })
      }
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /\n')
      if (url.startsWith('https://playvalorant.com/en-us/news/patch-notes-13-10/')) {
        return new Response(ARTICLE)
      }
      return new Response('not found', { status: 404 })
    })
  )
})
afterEach(() => vi.unstubAllGlobals())

describe('answers with web search but without Gemini', () => {
  it('search DuckDuckGo, read the official page and show both sources', async () => {
    const reply = await ask(
      { engine, game, webLookup: true, officialLookups: false, keylessSearch: true },
      question('Is Jett still meta right now?')
    )
    expect(ddgCalls).toBeGreaterThan(0)
    const material = webMessage()
    expect(material).toContain('searched the web with DuckDuckGo')
    expect(material).toContain('<source id="1">')
    expect(material).toContain('Tailwind dash window reduced from 12 to 7.5 seconds')
    expect(material).toContain('only the search engine')
    expect(material).not.toContain('Menu')
    expect(reply.sources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          url: 'https://playvalorant.com/en-us/news/patch-notes-13-10/',
          wiki: 'playvalorant.com'
        }),
        expect.objectContaining({ url: 'https://www.reddit.com/r/Valorant/x/', wiki: 'reddit.com' })
      ])
    )
    expect(gemini.searches).toBe(0)
  })

  it('don’t search when it’s off, or when online lookups are off', async () => {
    await ask(
      { engine, game, webLookup: true, keylessSearch: false },
      question('Is Jett meta right now?')
    )
    await ask(
      { engine, game, webLookup: false, keylessSearch: true },
      question('Is Jett meta right now?')
    )
    expect(ddgCalls).toBe(0)
  })

  it('leave it to Gemini when Gemini’s web search is set up', async () => {
    await ask(
      { engine, game, webLookup: true, keylessSearch: true, search: { apiKey: 'k', model: 'm' } },
      question('Is Jett meta right now?')
    )
    expect(ddgCalls).toBe(0)
    expect(gemini.searches).toBe(1)
  })

  it('say plainly when the search engine asks GameMate to wait', async () => {
    ddgMode = 'blocked'
    const reply = await ask(
      { engine, game, webLookup: true, officialLookups: false, keylessSearch: true },
      question('Is Jett meta right now?')
    )
    expect(webMessage()).toContain("couldn't just now")
    expect(reply.content).toBeTruthy()
  })

  it('let the AI search when it needs to', async () => {
    seen.toolFirst = true
    const reply = await ask(
      { engine, game, webLookup: true, officialLookups: false, keylessSearch: true },
      question('hello there')
    )
    const tool = seen.messages.at(-1)!.find((m) => m.role === 'tool')!.content
    expect(tool).toContain('searched the web with DuckDuckGo for "valorant jett nerf"')
    expect(reply.sources?.length).toBeGreaterThan(0)
  })
})

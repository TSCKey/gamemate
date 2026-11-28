import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { corpusIds, fakeWeb, loadCorpus, type FakeWeb } from './helpers/fakeWeb'

// The rules-first search, end to end on saved pages (scripts/search-bench/fixtures): which game,
// which kind of question, which sources, which passages; and what happens offline, when a source
// is slow, when the player stops, and on a second ask.
const userData = mkdtempSync(join(tmpdir(), 'gamemate-search-rules-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] },
  net: {}
}))

const { search, clearSearchCache } = await import('../src/main/search/pipeline')
const { knownGames } = await import('../src/main/search/games')
const { findPages } = await import('../src/main/games/wiki')
const { readOfficial } = await import('../src/main/games/official')
const { officialSourcesFor } = await import('../src/main/games/officialSources')
const { resetFetcher, timing } = await import('../src/main/net/fetcher')
type Sources = Parameters<typeof search>[1]
type Request = Parameters<typeof search>[0]

const corpus = loadCorpus()
const ids = corpusIds(corpus)
const games = knownGames(
  corpus.filter((g) => g.saved).map((g) => ({ id: g.saved!.id, name: g.name }))
)
const game = (key: string): (typeof games)[number] => {
  const name = corpus.find((g) => g.key === key)!.name
  return games.find((g) => g.name === name)!
}
const sources = (): Sources => ({
  wikiOf: (g) => corpus.find((c) => c.name === g.name)?.wiki?.site ?? null,
  pages: (site, query, name, signal) => findPages(site, query, name, signal),
  officialOf: (g) => officialSourcesFor({ id: g.id ?? undefined, name: g.name }),
  readOfficial: (g, signal) => readOfficial(g, { signal })
})
const NOW = Date.parse('2026-11-28T12:00:00Z')
const ask = (question: string, current = 'minecraft', more: Partial<Request> = {}): Request => ({
  question,
  current: game(current),
  games,
  wikiLookups: true,
  officialLookups: true,
  now: NOW,
  ...more
})
const top = (result: Awaited<ReturnType<typeof search>>): string[] =>
  result.ranked.map((r) => ids.get(r.passage.url) ?? r.passage.url)

let web: FakeWeb
const useWeb = (options: Parameters<typeof fakeWeb>[1] = {}): FakeWeb => {
  web = fakeWeb(corpus, options)
  vi.stubGlobal('fetch', web.fetch)
  return web
}

beforeEach(() => {
  resetFetcher()
  clearSearchCache()
  timing.hostGapMs = 0
  timing.backoffMs = 1
  useWeb()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('rules-first search', () => {
  it('reads the wiki page a how-to question is about, first', async () => {
    const result = await search(ask('how do I beat the ender dragon'), sources())
    expect(result.status).toBe('ok')
    expect(result.intent.intent).toBe('how_to')
    expect(result.game.by).toBe('current')
    expect(top(result)[0]).toBe('minecraft:wiki:Ender Dragon')
    // One request to find the page among the likely titles, one to read it, and the official
    // feed (with its robots.txt); no full-text search was needed.
    expect(web.requests.some((u) => u.includes('list=search'))).toBe(false)
  })

  it('finds a page by the wiki’s own search when no title fits', async () => {
    const result = await search(ask('how to get more masks', 'silksong'), sources())
    expect(top(result)[0]).toBe('silksong:wiki:Mask Shard')
  })

  it('puts the newest official patch notes first, without the same notes from Steam', async () => {
    const result = await search(ask('overwatch patch notes today', 'overwatch'), sources())
    expect(result.intent.intent).toBe('patch_notes')
    const found = top(result)
    expect(found[0]).toBe('overwatch:official:2026-11-25')
    expect(found).not.toContain('overwatch:official:steam-2026-11-25')
  })

  it('follows a game the question names, in another script too', async () => {
    const named = await search(ask('what changed for Jett in the latest valorant patch'), sources())
    expect(named.game).toMatchObject({ by: 'name', other: true })
    expect(top(named)[0]).toBe('valorant:official:11.10')
    const arabic = await search(ask('كيف أجد الألماس في ماين كرافت؟', 'terraria'), sources())
    expect(arabic.game.game?.name).toBe('Minecraft')
    expect(top(arabic).slice(0, 2)).toContain('minecraft:wiki:Diamond')
  })

  it('puts the notes for the version asked about first', async () => {
    const result = await search(ask('terraria 1.4.5 patch notes', 'terraria'), sources())
    expect(top(result)[0]).toBe('terraria:official:1.4.5')
  })

  it('says nothing was found when nothing fits, without failing', async () => {
    const result = await search(ask('tell me a joke'), sources())
    expect(result.status).toBe('nothing_found')
    expect(result.ranked).toEqual([])
  })

  it('says it is offline, without failing, when no site can be reached', async () => {
    useWeb({ offline: true })
    const result = await search(ask('how do I find diamonds'), sources())
    expect(result.status).toBe('offline')
    expect(result.ranked).toEqual([])
    expect(result.failed.join(' ')).toMatch(/offline|reached/)
  })

  it('still answers from the wiki when only the official site is down', async () => {
    useWeb({ down: (host) => host === 'launchercontent.mojang.com' })
    const result = await search(ask('how does enchanting work'), sources())
    expect(result.status).toBe('ok')
    expect(top(result)[0]).toBe('minecraft:wiki:Enchanting')
  })

  it('goes on without a source that is too slow', async () => {
    useWeb({ latencyMs: 30 })
    const slow: Sources = {
      ...sources(),
      readOfficial: () => new Promise(() => undefined)
    }
    const started = Date.now()
    const result = await search(ask('how do I find diamonds'), slow)
    expect(Date.now() - started).toBeLessThan(4_000)
    expect(result.failed).toContain('official: too slow')
    expect(top(result)[0]).toMatch(/minecraft:wiki:Diamond/)
  })

  it('stops at once when the player stops, and asks for nothing more', async () => {
    useWeb({ latencyMs: 200 })
    const controller = new AbortController()
    const searching = search(
      ask('how do I find diamonds', 'minecraft', { signal: controller.signal }),
      sources()
    )
    await new Promise((r) => setTimeout(r, 50))
    const asked = web.requests.length
    controller.abort(new Error('stopped'))
    const started = Date.now()
    await expect(searching).rejects.toThrow('stopped')
    expect(Date.now() - started).toBeLessThan(100)
    await new Promise((r) => setTimeout(r, 300))
    expect(web.requests.length).toBe(asked)
  })

  it('remembers a result for a while: minutes for news, longer for the wiki', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    await search(ask('valorant patch notes', 'valorant'), sources())
    const first = web.requests.length
    await search(ask('valorant patch notes', 'valorant'), sources())
    expect(web.requests.length).toBe(first)
    vi.setSystemTime(NOW + 6 * 60_000)
    resetFetcher()
    await search(ask('valorant patch notes', 'valorant'), sources())
    expect(web.requests.length).toBeGreaterThan(first)
    // A how-to answer is still remembered after six minutes.
    await search(ask('how do I play Jett', 'valorant'), sources())
    const after = web.requests.length
    vi.setSystemTime(NOW + 12 * 60_000)
    await search(ask('how do I play Jett', 'valorant'), sources())
    expect(web.requests.length).toBe(after)
  })

  it('uses better search words from a model when given, and does without them otherwise', async () => {
    const refine = vi.fn(async () => ({ topic: 'last judge', titles: ['Last Judge'] }))
    const helped = await search(ask('Wie besiege ich den Letzten Richter?', 'silksong'), {
      ...sources(),
      refine
    })
    expect(refine).toHaveBeenCalledOnce()
    expect(helped.refined).toBe(true)
    expect(top(helped)[0]).toBe('silksong:wiki:Last Judge')

    clearSearchCache()
    const broken = await search(ask('how do I find diamonds'), {
      ...sources(),
      refine: async () => {
        throw new Error('model failed to load')
      }
    })
    expect(broken.refined).toBe(false)
    expect(top(broken)[0]).toMatch(/minecraft:wiki:Diamond/)

    clearSearchCache()
    const slow = await search(ask('how do I find diamonds', 'minecraft', { refineMs: 50 }), {
      ...sources(),
      refine: () => new Promise(() => undefined)
    })
    expect(slow.refined).toBe(false)
    expect(slow.status).toBe('ok')
  })

  it('reads nothing online with online lookups off', async () => {
    const result = await search(
      ask('how do I find diamonds', 'minecraft', { wikiLookups: false }),
      sources()
    )
    expect(result.status).toBe('nothing_found')
    expect(web.requests).toEqual([])
  })
})

import { readFileSync } from 'fs'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  articleLinks,
  extractArticle,
  extractEntries,
  parseFeed,
  parsePatchNotes,
  parseSitemap,
  postText,
  readOfficial,
  versionOf
} from '../src/main/games/official'
import {
  OFFICIAL_GAMES,
  officialGameNamed,
  officialOrigins,
  officialSourcesFor,
  type OfficialGame
} from '../src/main/games/officialSources'
import { resetFetcher, timing, type PageStore, type StoredPage } from '../src/main/net/fetcher'

// Saved feeds and pages shaped like the real ones (the text is made up); never the live sites.
const fixture = (name: string): string =>
  readFileSync(join(__dirname, 'fixtures', 'official', name), 'utf8')

function store(): PageStore {
  const pages = new Map<string, StoredPage>()
  return { get: (u) => pages.get(u), set: (u, p) => void pages.set(u, p) }
}

// A stand-in for the official sites: each address answers with a fixture.
function sites(routes: Record<string, string | (() => Response)>): ReturnType<typeof vi.fn> {
  const fake = vi.fn(async (url: string) => {
    if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /\n')
    const route = routes[url]
    if (route === undefined) return new Response('not found', { status: 404 })
    return typeof route === 'string' ? new Response(route) : route()
  })
  vi.stubGlobal('fetch', fake)
  return fake
}

beforeEach(() => {
  resetFetcher()
  timing.hostGapMs = 0
  timing.backoffMs = 1
})
afterEach(() => vi.unstubAllGlobals())

describe('feeds', () => {
  it("reads Steam's announcements RSS", () => {
    const items = parseFeed(fixture('steam-news.xml'))
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({
      title: 'Example Arena Patch Notes v2.5',
      url: 'https://store.steampowered.com/news/app/4242/view/1002',
      published: '2026-11-24T18:00:00.000Z'
    })
    expect(items[0].html).toContain('<div class="bb_h2">')
  })

  it('reads an Atom feed', () => {
    const [entry] = parseFeed(fixture('dev-blog.atom'))
    expect(entry).toMatchObject({
      title: 'Hotfix & roadmap',
      url: 'https://studio.test/blog/hotfix-and-roadmap',
      published: '2026-11-02T09:30:00.000Z'
    })
    expect(postText(entry.html)).toBe('We fixed the save bug.')
  })

  it('reads the newest matching pages of a sitemap', () => {
    const pages = parseSitemap(fixture('sitemap.xml'), /^\/news\//)
    expect(pages.map((p) => p.url)).toEqual([
      'https://example-arena.test/news/patch-2-5',
      'https://example-arena.test/news/patch-2-4'
    ])
  })
})

describe('pages', () => {
  it("reads an article's title, date and main text without menus, scripts or ads", () => {
    const article = extractArticle(fixture('patch-article.html'))
    expect(article.title).toBe('Example Arena Patch Notes 2.5')
    expect(article.published).toBe('2026-11-10T14:00:00.000Z')
    expect(article.text).toContain('Dash cooldown reduced from 12s to 10s')
    for (const junk of ['tracking', 'color: red', 'Log in', 'Game info', 'battle pass', '©']) {
      expect(article.text).not.toContain(junk)
    }
    // What follows "Related Articles" is the site, not the post.
    expect(article.text).not.toContain('Patch 2.4')
  })

  it("finds a listing's article links on the same site, once each, in page order", () => {
    const links = articleLinks(
      fixture('patch-listing.html'),
      'https://example-arena.test/en-us/news/tags/patch-notes/',
      /^\/en-us\/news\/game-updates\/[a-z0-9-]+\/?$/
    )
    expect(links).toEqual([
      'https://example-arena.test/en-us/news/game-updates/example-patch-notes-2-5/',
      'https://example-arena.test/en-us/news/game-updates/example-patch-notes-2-4/'
    ])
  })

  it('splits a page with many posts into posts', () => {
    const entries = extractEntries(fixture('patch-entries.html'), {
      entry: 'PatchNotes-patch',
      title: 'PatchNotes-patchTitle',
      date: 'PatchNotes-date'
    })
    expect(entries.map((e) => e.title)).toEqual([
      'Example Retail Patch Notes – November 16, 2026',
      'Example Retail Patch Notes – November 5, 2026'
    ])
    // The day the page gives, wherever the player is.
    expect(entries[0].published).toBe('2026-11-16T00:00:00.000Z')
    expect(entries[0].anchor).toBe('patch-2026-11-16')
    expect(entries[1].anchor).toBeNull()
    expect(entries[0].text).toContain('Nova: Dash cooldown reduced to 10s')
    expect(entries[0].text).not.toContain('Fixed a crash')
  })
})

describe('patch notes', () => {
  it.each([
    ['VALORANT Patch Notes 13.10', '13.10'],
    ['League of Legends Patch 26.23 Notes', '26.23'],
    ['Rocket League S24 Patch Notes v2.76', '2.76'],
    ['7.42a Gameplay Patch', '7.42a'],
    ["Y11S4 DESIGNER'S NOTES", 'Y11S4'],
    ['Marvel Rivals Version 20261126 Patch Notes', '20261126'],
    ['Hotfix #36 Now Live!', '36'],
    ['league-of-legends-patch-26-23-notes', '26.23'],
    ['Winter Festival starts December 10!', null]
  ])('finds the version in "%s"', (title, version) => {
    expect(versionOf(title)).toBe(version)
  })

  it('splits Steam patch notes into buffs, nerfs and bug fixes', () => {
    const [item] = parseFeed(fixture('steam-news.xml'))
    const notes = parsePatchNotes(item.title, postText(item.html), item.published)
    expect(notes.version).toBe('2.5')
    expect(notes.published).toBe('2026-11-24T18:00:00.000Z')
    const byKind = Object.fromEntries(notes.sections.map((s) => [s.kind, s.lines]))
    expect(byKind.buffs).toEqual([
      'Nova: Dash cooldown reduced from 12s to 10s',
      'Brick: Shield health increased from 400 to 450'
    ])
    expect(byKind.nerfs).toEqual(['Vex: Ultimate damage reduced from 300 to 260'])
    expect(byKind.fixes).toHaveLength(2)
  })

  it('keeps per-hero headings in their section', () => {
    const article = extractArticle(fixture('patch-article.html'))
    const notes = parsePatchNotes(article.title, article.text)
    const nova = notes.sections.find((s) => s.heading === 'Nova')
    expect(nova).toMatchObject({
      kind: 'balance',
      lines: ['Dash cooldown reduced from 12s to 10s']
    })
    expect(notes.sections.find((s) => s.heading === 'BUG FIXES')?.kind).toBe('fixes')
  })

  it('reads Steam-style "[ MAPS ]" headings', () => {
    const notes = parsePatchNotes(
      'Counter-Strike 2 Update',
      '[ MAPS ]\nCobblestone\nFixed a spot\n[ MISC ]\nFixed a crash'
    )
    expect(notes.sections.map((s) => s.heading)).toEqual(['MAPS', 'MISC'])
  })
})

describe('the registry', () => {
  it('finds a game by the name launchers give it', () => {
    expect(officialSourcesFor({ name: 'VALORANT' })?.sources[0].kind).toBe('patch_notes')
    expect(officialSourcesFor({ name: 'Counter-Strike 2' })?.steamAppId).toBe(730)
    expect(officialSourcesFor({ name: 'Hollow Knight: Silksong' })?.sources).toHaveLength(2)
  })

  it('gives any Steam game its Steam announcements', () => {
    const game = officialSourcesFor({ id: 'steam-999999', name: 'Some Indie Game' })
    expect(game?.sources).toEqual([
      expect.objectContaining({ method: { type: 'steam', appId: 999999 } })
    ])
  })

  it('has nothing for a game without official sources, so the wiki stays the source', () => {
    expect(officialSourcesFor({ id: 'epic-Fortnite', name: 'Fortnite' })).toBeNull()
    expect(officialSourcesFor({ id: 'custom-my-game', name: 'My Game' })).toBeNull()
  })

  it('finds the game a question names', () => {
    expect(officialGameNamed('what changed in the latest valorant patch?')?.name).toBe('valorant')
    expect(officialGameNamed('CS2? no: Counter-Strike 2 update')?.game.steamAppId).toBe(730)
    expect(officialGameNamed('latest Rainbow Six Siege patch')?.game.steamAppId).toBe(359550)
    expect(officialGameNamed('how do I beat this boss')).toBeNull()
  })

  it('lists only https sources with a known kind and language', () => {
    for (const game of OFFICIAL_GAMES) {
      expect(game.patchEveryDays).toBeGreaterThan(0)
      for (const source of game.sources) {
        expect(['patch_notes', 'news', 'wiki', 'dev_blog']).toContain(source.kind)
        expect(source.language).toMatch(/^[a-z]{2}$/)
        if ('url' in source.method) expect(source.method.url).toMatch(/^https:\/\//)
      }
    }
    expect(officialOrigins()).toContain('https://store.steampowered.com')
  })
})

describe('reading a game', () => {
  const game: OfficialGame = {
    names: /^example arena$/i,
    patchEveryDays: 14,
    sources: [
      {
        name: 'Example patch notes',
        kind: 'patch_notes',
        method: {
          type: 'html',
          url: 'https://example-arena.test/en-us/news/tags/patch-notes/',
          links: /^\/en-us\/news\/game-updates\/[a-z0-9-]+\/?$/
        },
        language: 'en',
        priority: 1
      },
      {
        name: 'Steam announcements',
        kind: 'news',
        method: { type: 'steam', appId: 4242 },
        language: 'en',
        priority: 2
      }
    ]
  }

  it('reads every source, newest first, with kinds, versions and dates', async () => {
    sites({
      'https://example-arena.test/en-us/news/tags/patch-notes/': fixture('patch-listing.html'),
      'https://example-arena.test/en-us/news/game-updates/example-patch-notes-2-5/':
        fixture('patch-article.html'),
      'https://store.steampowered.com/feeds/news/app/4242/': fixture('steam-news.xml')
    })
    const result = await readOfficial(game, { store: store() })
    expect(result.posts.map((p) => [p.title, p.kind, p.version])).toEqual([
      ['Example Arena Patch Notes v2.5', 'patch_notes', '2.5'],
      ['Winter Festival starts December 10!', 'news', null],
      ['Example Arena Patch Notes 2.5', 'patch_notes', '2.5']
    ])
    // The second article's page is missing: that source still gives the first.
    expect(result.failed).toEqual([])
    expect(result.stale).toBe(false)
  })

  it('leaves out a source that fails and keeps the others', async () => {
    sites({ 'https://store.steampowered.com/feeds/news/app/4242/': fixture('steam-news.xml') })
    const result = await readOfficial(game, { store: store() })
    expect(result.posts).toHaveLength(2)
    expect(result.failed[0]).toMatch(/^Example patch notes: .*404/)
  })

  it("reads Minecraft's patch notes, the newest release in full", async () => {
    const minecraft = officialSourcesFor({ name: 'Minecraft' })!
    const fake = sites({
      'https://launchercontent.mojang.com/v2/javaPatchNotes.json': fixture('minecraft-java.json'),
      'https://launchercontent.mojang.com/v2/javaPatchNotes/26-3.json':
        fixture('minecraft-26-3.json')
    })
    const result = await readOfficial(minecraft, { store: store() })
    expect(result.posts.map((p) => p.version)).toEqual(['26.4-pre-2', '26.3', '26.2'])
    const release = result.posts.find((p) => p.version === '26.3')!
    expect(release.text).toContain('Copper golems now sort items faster')
    expect(release.url).toBe('https://launchercontent.mojang.com/v2/javaPatchNotes/26-3.json')
    // The older release keeps its summary: no extra request.
    expect(result.posts.find((p) => p.version === '26.2')?.text).toBe('An older release.')
    const asked = fake.mock.calls.map(([url]) => url as string)
    expect(asked).not.toContain('https://launchercontent.mojang.com/v2/javaPatchNotes/26-2.json')
  })

  it('keeps the newest Minecraft release even behind many snapshots', async () => {
    const minecraft = officialSourcesFor({ name: 'Minecraft' })!
    const snapshots = Array.from({ length: 8 }, (_, i) => ({
      title: `Minecraft 26.4 Snapshot ${i + 1}`,
      version: `26.4-snap-${i + 1}`,
      type: 'snapshot',
      contentPath: `javaPatchNotes/snap-${i + 1}.json`,
      date: `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00.000Z`
    }))
    const release = {
      title: 'Minecraft: Java Edition 26.3',
      version: '26.3',
      type: 'release',
      contentPath: 'javaPatchNotes/26-3.json',
      date: '2026-09-15T11:23:02.000Z'
    }
    sites({
      'https://launchercontent.mojang.com/v2/javaPatchNotes.json': JSON.stringify({
        entries: [...snapshots, release]
      })
    })
    const result = await readOfficial(minecraft, { store: store() })
    expect(result.posts.map((p) => p.version)).toContain('26.3')
    expect(result.posts.length).toBeLessThanOrEqual(6)
  })

  it("reads Dota 2's patch list, newest first, skipping odd names", async () => {
    const dota = officialSourcesFor({ name: 'Dota 2' })!
    sites({
      'https://www.dota2.com/datafeed/patchnoteslist?language=english': fixture('dota-patches.json')
    })
    const result = await readOfficial(dota, { store: store() })
    const patches = result.posts.filter((p) => p.source === 'Dota 2 gameplay patches')
    expect(patches.map((p) => p.version)).toEqual(['7.42a', '7.42', '7.41f'])
    expect(patches[0].url).toBe('https://www.dota2.com/patches/7.42a')
  })

  it('stops every request when the player stops the answer', async () => {
    const controller = new AbortController()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) =>
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
          )
      )
    )
    const reading = readOfficial(game, { store: store(), signal: controller.signal })
    setTimeout(() => controller.abort(new Error('stopped')), 10)
    await expect(reading).rejects.toThrow('stopped')
  })
})

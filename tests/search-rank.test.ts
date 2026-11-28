import { describe, expect, it } from 'vitest'
import { bm25, canonicalUrl, isDuplicate, rank, stem, type Passage } from '../src/main/search/rank'

const NOW = Date.parse('2026-11-28T12:00:00Z')
const daysAgo = (days: number): string => new Date(NOW - days * 86_400_000).toISOString()

const wiki = (title: string, text: string): Passage => ({
  origin: 'wiki',
  title,
  url: `https://wiki.test/w/${title.replace(/ /g, '_')}`,
  site: 'Test Wiki',
  published: null,
  version: null,
  patchNotes: false,
  priority: 3,
  text
})
const post = (over: Partial<Passage>): Passage => ({
  origin: 'official',
  title: 'Patch 2.5',
  url: 'https://game.test/patch-2-5',
  site: 'Game patch notes',
  published: daysAgo(3),
  version: '2.5',
  patchNotes: true,
  priority: 1,
  text: 'Nova: dash cooldown reduced.',
  ...over
})

const titles = (ranked: { passage: Passage }[]): string[] => ranked.map((r) => r.passage.title)

describe('how well a page matches the question', () => {
  it('scores pages about the topic above pages that mention it in passing', () => {
    const about = wiki(
      'Diamond',
      'Diamonds are rare. Diamond ore is found deep. Mine diamonds with iron.'
    )
    const passing = wiki(
      'Enchanting',
      'An enchanting table needs a book, obsidian and one diamond.'
    )
    const other = wiki('Creeper', 'A creeper explodes.')
    const [a, b, c] = bm25([about, passing, other], ['diamond'])
    expect(a).toBeGreaterThan(b)
    expect(b).toBeGreaterThan(0)
    expect(c).toBe(0)
  })

  it('counts plurals as the same word', () => {
    expect(stem('diamonds')).toBe('diamond')
    expect(stem('abilities')).toBe('ability')
    expect(stem('boss')).toBe('boss')
  })

  it('puts the wiki first for how things work and official posts first for what is current', () => {
    const page = wiki('Nova', 'Nova is a duelist. Her dash moves her forward.')
    const notes = post({})
    expect(titles(rank([notes, page], { intent: 'how_to', focus: ['nova'], now: NOW }))[0]).toBe(
      'Nova'
    )
    expect(
      titles(rank([page, notes], { intent: 'patch_notes', focus: ['nova'], now: NOW }))[0]
    ).toBe('Patch 2.5')
  })

  it('prefers a title that names the topic', () => {
    const named = wiki('Moon Lord', 'The final boss. Summon it with a sigil.')
    const mention = wiki(
      'Hardmode',
      'After Hardmode comes the Moon Lord, the last boss, then more.'
    )
    const ranked = rank([mention, named], { intent: 'how_to', focus: ['moon', 'lord'], now: NOW })
    expect(titles(ranked)[0]).toBe('Moon Lord')
  })

  it('puts the version asked about first, even when a newer hotfix exists', () => {
    const release = post({
      title: 'Game 1.4.5: the big update',
      url: 'https://game.test/1-4-5',
      version: '1.4.5',
      published: daysAgo(44)
    })
    const hotfix = post({
      title: 'Game 1.4.5.2 Hotfix',
      url: 'https://game.test/1-4-5-2',
      version: '1.4.5.2',
      published: daysAgo(18)
    })
    const ranked = rank([hotfix, release], {
      intent: 'patch_notes',
      focus: ['1.4.5'],
      version: '1.4.5',
      now: NOW
    })
    expect(titles(ranked)[0]).toBe('Game 1.4.5: the big update')
  })

  it('ranks test versions down, unless the question asks for them', () => {
    const release = post({
      title: 'Game 26.3',
      url: 'https://game.test/26-3',
      version: '26.3',
      published: daysAgo(70)
    })
    const snapshot = post({
      title: 'Game 26.4 Snapshot 10',
      url: 'https://game.test/s10',
      version: '26.4-s10',
      published: daysAgo(10)
    })
    const options = { intent: 'patch_notes' as const, focus: [], now: NOW }
    expect(titles(rank([snapshot, release], options))[0]).toBe('Game 26.3')
    expect(titles(rank([release, snapshot], { ...options, wantsPreview: true }))[0]).toBe(
      'Game 26.4 Snapshot 10'
    )
  })

  it('adds the trust given to a site', () => {
    const a = wiki('Nova A', 'Nova text')
    const b = { ...wiki('Nova B', 'Nova text'), url: 'https://trusted.test/w/Nova_B' }
    const ranked = rank([a, b], {
      intent: 'how_to',
      focus: ['nova'],
      now: NOW,
      trust: (url) => (url.startsWith('https://trusted.test') ? 1 : 0)
    })
    expect(titles(ranked)[0]).toBe('Nova B')
  })
})

describe('near-identical results', () => {
  it('are the same page whatever the address details', () => {
    expect(canonicalUrl('https://www.game.test/news/1/?utm_source=x')).toBe(
      canonicalUrl('https://game.test/news/1')
    )
    expect(canonicalUrl('https://game.test/notes#patch-2')).not.toBe(
      canonicalUrl('https://game.test/notes#patch-1')
    )
  })

  it('are the same patch from the studio and its Steam post', () => {
    const steam = post({
      url: 'https://store.test/news/7',
      title: 'Game Patch Notes v2.5',
      priority: 2
    })
    expect(isDuplicate(post({}), steam)).toBe(true)
    const kept = rank([steam, post({})], { intent: 'patch_notes', focus: [], now: NOW })
    expect(kept.map((k) => k.passage.url)).toEqual(['https://game.test/patch-2-5'])
  })

  it('are the same title on the same day, but not the same title weeks apart', () => {
    const a = post({
      title: 'Counter-Strike 2 Update',
      version: null,
      url: 'https://s.test/1',
      published: daysAgo(7)
    })
    const sameDay = { ...a, url: 'https://s.test/2', published: daysAgo(6.9) }
    const later = {
      ...a,
      url: 'https://s.test/3',
      published: daysAgo(21),
      text: 'Overpass is back.'
    }
    expect(isDuplicate(a, sameDay)).toBe(true)
    expect(isDuplicate(a, later)).toBe(false)
  })

  it('are nearly the same long text', () => {
    const text = Array.from(
      { length: 40 },
      (_, i) => `Change number ${i} to the hero roster.`
    ).join(' ')
    const a = post({ version: null, title: 'Patch notes', url: 'https://a.test/1', text })
    const b = post({
      version: null,
      title: 'Notes for the patch',
      url: 'https://b.test/2',
      text: `${text} Thanks!`,
      published: daysAgo(20)
    })
    expect(isDuplicate(a, b)).toBe(true)
  })
})

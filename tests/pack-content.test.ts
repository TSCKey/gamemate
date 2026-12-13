import { mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { makePack, PACK_FILES, QUEST_FILE, writeFiles } from './fixtures/pack'
import { parseSnbt } from '../src/main/games/mods/snbt'
import {
  buildPackIndex,
  isCurrent,
  loadJarIndex,
  loadPackManifest,
  type PackSummary
} from '../src/main/games/mods/packIndex'
import { PackSearch } from '../src/main/games/mods/modSearch'
import { excerpt, FindingWriter, type Finding } from '../src/main/games/mods/modAnswer'
import { matchName, matchTerm, typosFor } from '../src/main/search/fuzzy'
import { isLookup } from '../src/main/search/lookup'
import { packSearchName, readModpack, searchMods } from '../src/main/games/modpacks'

// What a modpack itself defines: read from its own files, found with typos, and written up with
// the file it is from. All from a made-up pack on disk; nothing goes online.

const cache = (): string => mkdtempSync(join(tmpdir(), 'gamemate-pack-cache-'))

async function index(
  extra: Record<string, string | Buffer> = {},
  language = 'en_us'
): Promise<{ summary: PackSummary; search: PackSearch; cacheDir: string; instance: string }> {
  const instance = makePack(extra)
  const cacheDir = cache()
  const summary = await buildPackIndex({ instance, cacheDir, language })
  return { summary, search: new PackSearch(summary), cacheDir, instance }
}

describe('SNBT', () => {
  it('reads quest files: unquoted keys, typed numbers, lists without commas, escapes', () => {
    expect(
      parseSnbt(`{
	a: 1.5d
	b: [1b, 2L
		3s]
	"quoted key": 'it\\'s'
	c.d.title: "say \\"hi\\""
	flag: true
	e: { }
}`)
    ).toMatchObject({ a: 1.5, b: [1, 2, 3], 'c.d.title': 'say "hi"', flag: true, e: {} })
  })

  it('survives damaged and very deep files', () => {
    expect(() => {
      try {
        parseSnbt('{ a: [')
      } catch (error) {
        // A damaged file may be refused, but only with an ordinary error.
        expect(error).toBeInstanceOf(Error)
      }
    }).not.toThrow()
    expect(() => {
      try {
        parseSnbt('['.repeat(100_000))
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect(error).not.toBeInstanceOf(RangeError)
      }
    }).not.toThrow()
  })

  it('never reaches an object’s prototype', () => {
    parseSnbt('{ __proto__: { polluted: 1b } }')
    expect(({} as { polluted?: number }).polluted).toBeUndefined()
  })
})

describe('the pack’s own files', () => {
  it('are indexed with their kind, text, file, and the pack’s name and version', async () => {
    const { summary } = await index()
    expect(summary.content.name).toBe('FTB Pebble Block 4')
    expect(summary.content.version).toBe('1.2.0')
    const entry = (title: string): PackSummary['content']['entries'][number] | undefined =>
      summary.content.entries.find((e) => e.title === title)

    expect(entry('First Steps')).toMatchObject({ type: 'chapter', from: 'quests' })
    const quest = entry('Meet The Machinist')!
    expect(quest).toMatchObject({
      type: 'quest',
      from: 'quests',
      source: QUEST_FILE,
      group: 'First Steps',
      after: ['A Pinch of Dust'],
      rewards: ['arcana:chalk']
    })
    // Colour codes are gone, the text is there.
    expect(quest.text).toContain('trades Iron Cogs for a Void Lens')
    expect(quest.text).toContain('Someone waits in the lobby')
    expect(entry('A Pinch of Dust')?.items).toEqual(['arcana:star_dust'])

    expect(entry('Echo of The Machinist')).toMatchObject({
      type: 'npc',
      id: 'pebbleechoes:machinist',
      from: 'data',
      source: 'datapacks/pebble/data/pebbleechoes/echo_definitions/machinist.json'
    })
    expect(entry('Echo of The Machinist')?.text).toContain('Bring me ten Iron Cogs')

    // Items the pack adds: named in its texts or scripts.
    const name = (n: string): PackSummary['names'][number] | undefined =>
      summary.names.find((x) => x.name === n)
    expect(name('Iron Cog')).toMatchObject({
      type: 'item',
      from: 'lang',
      source: 'kubejs/assets/pebble/lang/en_us.json'
    })
    expect(name('Moon Wrench')).toMatchObject({ from: 'scripts' })
  })

  it('never runs a pack’s scripts', async () => {
    await index()
    expect((globalThis as { PACK_SCRIPT_RAN?: boolean }).PACK_SCRIPT_RAN).toBeUndefined()
  })

  it('keep the name in the player’s language too', async () => {
    const { summary, search } = await index({}, 'de_de')
    const echo = summary.content.entries.find((e) => e.id === 'pebbleechoes:machinist')
    expect(echo).toMatchObject({ title: 'Echo of The Machinist', local: 'Echo des Maschinisten' })
    expect(search.find('wer ist das echo des maschinisten').chosen[0]?.doc.id).toBe(
      'pebbleechoes:machinist'
    )
  })

  it('are read again only when they changed, without reading the jars again', async () => {
    const { cacheDir, instance } = await index()
    const manifest = async (): Promise<NonNullable<Awaited<ReturnType<typeof loadPackManifest>>>> =>
      (await loadPackManifest(cacheDir, instance))!
    const first = await manifest()
    expect(await isCurrent(first)).toBe(true)

    const path = join(instance, 'config/ftbquests/quests/lang/en_us.snbt')
    const text = readFileSync(path, 'utf8').replace('Meet The Machinist', 'Greet The Machinist')
    writeFileSync(path, text)
    const later = new Date(statSync(path).mtimeMs + 5_000)
    utimesSync(path, later, later)
    expect(await isCurrent(first)).toBe(false)

    // The jar's saved index is used as it is: a marker in it survives the rebuild.
    const summary = await buildPackIndex({ instance, cacheDir, language: 'en_us' })
    const titles = summary.content.entries.map((e) => e.title)
    expect(titles).toContain('Greet The Machinist')
    expect(titles).not.toContain('Meet The Machinist')
    const second = await manifest()
    expect(second.content.quests).not.toBe(first.content.quests)
    expect(second.content.pack).toBe(first.content.pack)
    expect(await isCurrent(second)).toBe(true)
  })

  it('that are damaged are left out, and the rest still counts', async () => {
    const { summary } = await index({
      'config/ftbquests/quests/chapters/broken.snbt': '{ quests: [ { id: ',
      'kubejs/assets/pebble/lang/fr_fr.json': 'not json'
    })
    expect(summary.content.entries.some((e) => e.title === 'Meet The Machinist')).toBe(true)
  })

  it('may be missing altogether', async () => {
    const files = Object.fromEntries(Object.keys(PACK_FILES).map((f) => [f, '']))
    const { summary } = await index(files)
    expect(summary.content.entries).toEqual([])
    expect(summary.names.length).toBeGreaterThan(0)
  })
})

describe('finding a name', () => {
  const first = async (question: string): Promise<string | undefined> =>
    (await packed).search.find(question).chosen[0]?.doc.title
  const packed = index()

  it('allows typos, more of them in longer words', () => {
    expect([3, 4, 7, 8, 11, 12].map(typosFor)).toEqual([0, 1, 1, 2, 2, 3])
    expect(matchTerm('mechanist', 'machinist')?.how).toBe('typo')
    expect(matchTerm('cat', 'bat')).toBeNull()
  })

  it.each([
    ['echo of mechanist', 'Echo of The Machinist'],
    ['what is the echo of mechanist', 'Echo of The Machinist'],
    ['Who is the MACHINIST echo?', 'Echo of The Machinist'],
    ['machinist echo', 'Echo of The Machinist'],
    ['the quatermaster', 'Echo of The Quartermaster'],
    ['where do I find the quarter master', 'Echo of The Quartermaster'],
    ['how do I make a shadow plte', 'Shadow Plate'],
    ['meet the machinist quest', 'Meet The Machinist'],
    ['skyanvil', 'Sky Anvil'],
    ['what is a moon wrench', 'Moon Wrench']
  ])('"%s" finds %s', async (question, title) => {
    expect(await first(question)).toBe(title)
  })

  it('puts the exact name before close ones', async () => {
    const { search } = await index({
      'kubejs/assets/pebble/lang/en_us.json': JSON.stringify({
        'item.pebble.a': 'Iron Cogs Crate',
        'item.pebble.b': 'Iron Cob',
        'item.pebble.c': 'Iron Cog'
      })
    })
    const found = search.find('iron cog')
    expect(found.hits[0].doc.title).toBe('Iron Cog')
    expect(found.hits[0].exact).toBe(true)
    expect(found.meant).toBeNull()
  })

  it('says which name is meant only when it was written differently', async () => {
    const { search } = await packed
    expect(search.find('echo of mechanist').meant).toBe('Echo of The Machinist')
    expect(search.find('who is the echo of the machinist').meant).toBeNull()
    expect(search.find('what is star dust').meant).toBeNull()
  })

  it('doesn’t give the nearest thing for a name nobody has', async () => {
    const { search } = await packed
    const found = search.find('who is the echo of zorblaxian')
    expect(found.chosen).toEqual([])
    expect(found.unknown).toEqual(['zorblaxian'])
    expect(found.topic).toBe('echo of zorblaxian')
    expect(found.closest.length).toBeGreaterThan(0)
  })
})

describe('what is written about it', () => {
  const write = async (question: string): Promise<Finding> => {
    const { summary, search, cacheDir } = await index()
    const writer = new FindingWriter(summary, search, {
      jar: (i) => loadJarIndex(cacheDir, summary.jars[i].cache)
    })
    return writer.write(search.find(question).chosen[0], () => null)
  }

  it('is the pack’s own text, its file and the quests about it', async () => {
    const finding = await write('echo of mechanist')
    expect(finding).toMatchObject({
      kind: 'npc',
      title: 'Echo of The Machinist',
      mod: null,
      match: 'close',
      hasSteps: true,
      origin: {
        from: 'data',
        file: 'datapacks/pebble/data/pebbleechoes/echo_definitions/machinist.json'
      }
    })
    expect(finding.text).toContain('FTB Pebble Block 4 1.2.0')
    expect(finding.text).toContain('Bring me ten Iron Cogs')
    expect(finding.text).toContain('The pack\'s quest "Meet The Machinist"')
  })

  it('for an item includes the pack’s quests that mention it', async () => {
    const finding = await write('how do I get a void lens')
    expect(finding.mod?.name).toBe('Arcana')
    expect(finding.text).toContain('Meet The Machinist')
  })

  it('says plainly when the pack only names a thing', async () => {
    const finding = await write('what is a sky anvil')
    expect(finding.hasSteps).toBe(false)
    expect(finding.origin?.from).toBe('lang')
    expect(finding.text).toMatch(/Don't make up/)
  })

  it('quotes the part of a long text that names the thing', () => {
    const text = `${'Other words here.\n'.repeat(80)}Bring the Sun Key to the gate.\n${'More.\n'.repeat(80)}`
    expect(excerpt(text, 'sun key', 300)).toContain('Bring the Sun Key')
    expect(excerpt('short', 'x', 300)).toBe('short')
  })
})

describe('the list of installed mods', () => {
  const pack = {
    name: 'Pack',
    path: '',
    minecraftVersion: '',
    loader: '',
    mods: [{ name: 'Applied Energistics 2' }, { name: 'Mekanism' }, { name: "Tinkers' Construct" }]
  }
  it.each([
    ['mechanism', 'Mekanism'],
    ['tinkers construct', "Tinkers' Construct"],
    ['energistics applied', 'Applied Energistics 2'],
    ['aplied energistics', 'Applied Energistics 2']
  ])('finds "%s"', (query, name) => expect(searchMods(pack, query)).toContain(name))

  it('never says a mod doesn’t exist', () => {
    const text = searchMods(pack, 'zorblax')
    expect(text).toContain('zorblax')
    expect(text).toContain("couldn't find it, not that it doesn't exist")
  })

  it('ranks an exact name over a longer one', () => {
    const exact = matchName('create', 'Create')!
    const longer = matchName('create', 'Create Crafts & Additions')!
    expect(exact.exact).toBe(true)
    expect(exact.score).toBeGreaterThan(longer.score)
  })
})

describe('a pack’s name for searches online', () => {
  it.each([
    ['FTB StoneBlock 4', 'StoneBlock 4'],
    ['All the Mods 10 - ATM10', 'All the Mods 10'],
    ["FTB Presents Architect's Exodus", "Architect's Exodus"],
    ['Craft to Exile 2 (VR Support)', 'Craft to Exile 2'],
    ['Prominence_ II: Hasturian Era v4.1.5hf', 'Prominence II: Hasturian Era'],
    ['Vault Hunters', 'Vault Hunters']
  ])('%s → %s', (name, short) => expect(packSearchName(name)).toBe(short))

  it('is left out for a pack the player put together, whose name is their own', async () => {
    const own = makePack({
      'minecraftinstance.json': JSON.stringify({ name: 'Sam and Alex', projectID: 0 })
    })
    expect((await readModpack(own))?.searchName).toBe('')
    expect((await readModpack(makePack()))?.searchName).toBe('Pebble Block 4')
  })
})

describe('a question that looks something up', () => {
  it.each([
    'echo of mechanist',
    'who is the quartermaster',
    'wo finde ich den Maschinisten',
    'où est le machiniste',
    'كيف أصنع السندان',
    'मशीनिस्ट कौन है'
  ])('%s', (q) => expect(isLookup(q)).toBe(true))
  it.each([
    'thanks that worked',
    'hi',
    'why does my game crash',
    'how much ram should I give it',
    ''
  ])('not: %s', (q) => expect(isLookup(q)).toBe(false))
})

// Keeps the helper used above honest: files are written where a pack has them.
it('the made-up pack is complete', () => {
  const dir = makePack()
  writeFiles(dir, { 'extra.txt': 'x' })
  expect(readFileSync(join(dir, QUEST_FILE), 'utf8')).toContain('first_steps')
})

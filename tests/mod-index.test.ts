import { mkdtempSync, mkdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { deflateRawSync } from 'zlib'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeZip } from './helpers/zipFixture'
import { ARCANA, GEARWORKS, KUBE_SCRIPT, MYSTERY } from './fixtures/mods'
import {
  bufferSource,
  listEntries,
  readEntries,
  readEntry,
  type ZipEntry
} from '../src/main/games/mods/zip'
import {
  classifyPath,
  cleanText,
  isMechanicType,
  namesFromLang,
  parseRecipe,
  scanJar
} from '../src/main/games/mods/jarScan'
import { lenientJson, readToml, tomlMeta } from '../src/main/games/mods/metadata'
import {
  buildPackIndex,
  isCurrent,
  jarCacheName,
  launcherInfo,
  loadJarIndex,
  loadPackManifest,
  loadPackSummary,
  type PackSummary
} from '../src/main/games/mods/packIndex'
import {
  overrideNote,
  patternMatches,
  readKubeScript,
  readZenScript,
  noOverrides
} from '../src/main/games/mods/overrides'
import { PackSearch, recipesFor, termOf } from '../src/main/games/mods/modSearch'
import { FindingWriter } from '../src/main/games/mods/modAnswer'
import {
  asWikiSite,
  GENERAL_MOD_WIKI,
  MOD_WIKIS,
  modWikiFor
} from '../src/main/games/mods/modWikis'

describe('reading jars', () => {
  it('lists and reads stored and deflated files', async () => {
    for (const deflate of [true, false]) {
      const zip = bufferSource(makeZip({ 'a.txt': 'hello', 'dir/b.json': { x: 1 } }, { deflate }))
      const entries = await listEntries(zip)
      expect(entries.map((e) => e.name)).toEqual(['a.txt', 'dir/b.json'])
      expect((await readEntry(zip, entries[0]))?.toString()).toBe('hello')
      expect(JSON.parse((await readEntry(zip, entries[1]))!.toString())).toEqual({ x: 1 })
    }
  })

  it('reads many small files in few reads', async () => {
    const files: Record<string, string> = {}
    for (let i = 0; i < 200; i++) files[`data/m/recipe/r${i}.json`] = `{"n":${i}}`
    const buffer = makeZip(files)
    let reads = 0
    const source = bufferSource(buffer)
    const counted = { ...source, read: (p: number, l: number) => (reads++, source.read(p, l)) }
    const entries = await listEntries(counted)
    reads = 0
    const seen: number[] = []
    await readEntries(counted, entries, (_e, data) => {
      seen.push(JSON.parse(data.toString()).n)
    })
    expect(seen).toHaveLength(200)
    expect(reads).toBeLessThan(5)
  })

  it('refuses a file that inflates past its stated size, and a damaged archive', async () => {
    const zip = makeZip({ 'big.txt': 'x'.repeat(10_000) })
    const source = bufferSource(zip)
    const [entry] = await listEntries(source)
    // The directory claims 10 bytes; the data inflates to 10,000.
    expect(await readEntry(source, { ...entry, size: 10 } as ZipEntry)).toBeNull()
    expect(await readEntry(source, entry, 100)).toBeNull()
    await expect(listEntries(bufferSource(Buffer.from('not a zip at all')))).rejects.toThrow()
    // Unknown compression is skipped.
    expect(await readEntry(source, { ...entry, method: 12 })).toBeNull()
    expect(deflateRawSync('ok').length).toBeGreaterThan(0)
  })
})

describe('what a jar says', () => {
  it('reads metadata, names, recipes, advancements, tags, guides and multiblocks', async () => {
    const s = await scanJar(bufferSource(makeZip(ARCANA)), { jar: 'arcana.jar', language: 'de_de' })
    expect(s.mods).toEqual([
      expect.objectContaining({
        id: 'arcana',
        name: 'Arcana',
        version: '2.4.1',
        loader: 'neoforge',
        links: {
          homepage: 'https://example.test/arcana',
          issues: 'https://example.test/arcana/issues'
        }
      })
    ])
    const chalk = s.names.find((n) => n.id === 'arcana:chalk')
    expect(chalk).toMatchObject({ type: 'item', name: 'Glowing Chalk', local: 'Leuchtende Kreide' })
    const dummy = s.names.find((n) => n.id === 'arcana:ritual_dummy/summon_wisp_miner')
    expect(dummy?.desc).toBe('The miner digs up ores in another world.')
    // Tooltips and messages aren't things of their own.
    expect(s.names.some((n) => /auto_tooltip|started/.test(n.id))).toBe(false)
    const ritual = s.recipes.find((r) => r.id === 'arcana:ritual/summon_wisp_miner')!
    expect(ritual).toMatchObject({
      type: 'arcana:ritual',
      result: 'arcana:spawn_egg/wisp',
      inputs: ['arcana:bound_book', 'arcana:star_dust', '#c:gems/amethyst', 'minecraft:gold_ingot']
    })
    expect(ritual.mentions).toEqual(
      expect.arrayContaining([
        'arcana:wisp',
        'arcana:lantern_circle',
        'arcana:ritual_dummy/summon_wisp_miner'
      ])
    )
    expect(ritual.extra).toContain('duration: 120')
    const chalkRecipe = s.recipes.find((r) => r.id === 'arcana:chalk')!
    expect(chalkRecipe).toMatchObject({ count: 4, pattern: ['SDS', ' S '] })
    expect(chalkRecipe.inputs).toHaveLength(4)
    expect(s.advancements).toEqual([
      {
        id: 'arcana:first_ritual',
        title: 'First Ritual',
        desc: 'Perform any ritual at a golden bowl.',
        icon: 'arcana:golden_bowl'
      }
    ])
    expect(s.tags['arcana:chalks']).toEqual(['arcana:chalk'])
    const guide = s.guides.find((g) => g.format === 'Modonomicon')!
    expect(guide).toMatchObject({
      title: 'Summon Wisp Miner',
      recipes: ['arcana:ritual/summon_wisp_miner']
    })
    expect(guide.text).toContain('Draw the Lantern Circle with Glowing Chalk')
    expect(s.multiblocks).toEqual([
      {
        id: 'arcana:lantern_circle',
        blocks: { 'arcana:chalk': 8, 'arcana:golden_bowl': 1 },
        size: '3×2×3'
      }
    ])
  })

  it('reads Patchouli books, plural folders (1.20) and bundled jars', async () => {
    const s = await scanJar(bufferSource(makeZip(GEARWORKS)), {
      jar: 'gearworks.jar',
      language: 'en_us'
    })
    expect(s.mods.map((m) => m.id)).toEqual(['gearworks', 'gearworks_addon'])
    expect(s.mods[0].links.wiki).toBe('https://example.test/gearworks/wiki')
    expect(s.nested).toEqual(['gearworks-addon.jar'])
    expect(s.names.map((n) => n.id)).toContain('gearworks_addon:cog')
    expect(s.recipes.find((r) => r.id === 'gearworks:crushing/iron')).toMatchObject({
      type: 'gearworks:crushing',
      result: 'gearworks:crushed_ore',
      count: 2,
      extra: ['processingTime: 200']
    })
    const book = s.guides.find((g) => g.format === 'Patchouli')!
    expect(book.title).toBe('The Crushing Press')
    expect(book.text).toBe('Power it with a shaft.\nIt crushes ores.')
    expect(book.recipes).toEqual(['gearworks:crushing_press'])
  })

  it('tells a mod mechanic from crafting', () => {
    expect(isMechanicType('minecraft:crafting_shaped')).toBe(false)
    expect(isMechanicType('minecraft:smelting')).toBe(false)
    expect(isMechanicType('kubejs:shaped')).toBe(false)
    expect(isMechanicType('occultism:ritual')).toBe(true)
    expect(isMechanicType('create:mixing')).toBe(true)
  })

  it('finds what each file is, and only the languages wanted', () => {
    expect(classifyPath('data/x/recipes/a.json', 'de_de')).toEqual({ kind: 'recipe', id: 'x:a' })
    expect(classifyPath('data/x/recipe/b/c.json', 'de_de')).toEqual({ kind: 'recipe', id: 'x:b/c' })
    expect(classifyPath('assets/x/lang/fr_fr.json', 'de_de')).toBeNull()
    expect(classifyPath('assets/x/lang/de_de.json', 'de_de')).toEqual({ kind: 'lang', local: true })
    expect(classifyPath('data/x/advancements/recipes/a.json', 'en_us')).toBeNull()
    expect(classifyPath('assets/x/textures/a.png', 'en_us')).toBeNull()
  })

  it('cleans guide-book markup', () => {
    expect(
      cleanText('§aGreen$(br)next $(l:a/b)link$(/l) [#](AA00AA)Afrit[#]() [Read](entry://x)')
    ).toBe('Green\nnext link Afrit Read')
  })

  it('reads metadata files as mods write them', () => {
    expect(lenientJson('﻿{"id": "a", // comment\n "name": "A",}')).toEqual({ id: 'a', name: 'A' })
    const toml = readToml(
      `[[mods]]\nmodId="m"\ndescription='''two\nlines'''\n[[dependencies.m]]\nmodId="dep"`
    )
    expect(toml.tables[0].values).toEqual({ modId: 'm', description: 'two\nlines' })
    expect(tomlMeta('[[mods]]\nmodId="m"\nversion="1.0"', 'forge')[0]).toMatchObject({
      id: 'm',
      version: '1.0'
    })
    expect(parseRecipe('m:x', '{"type": 5}')).toBeNull()
    expect(namesFromLang(new Map([['item.m.a.b', 'Deep Thing']]), new Map())[0].id).toBe('m:a/b')
  })
})

describe('a pack index', () => {
  let instance: string
  let cacheDir: string
  beforeEach(() => {
    const root = mkdtempSync(join(tmpdir(), 'gamemate-modpack-'))
    instance = join(root, 'My Pack')
    cacheDir = join(root, 'cache')
    mkdirSync(join(instance, 'mods'), { recursive: true })
    writeFileSync(join(instance, 'mods', 'arcana-2.4.1.jar'), makeZip(ARCANA))
    writeFileSync(join(instance, 'mods', 'gearworks-1.3.0.jar'), makeZip(GEARWORKS))
    writeFileSync(join(instance, 'mods', 'mystery-0.9.jar'), makeZip(MYSTERY))
    writeFileSync(join(instance, 'mods', 'broken.jar'), 'this is not a zip')
    mkdirSync(join(instance, 'kubejs', 'server_scripts'), { recursive: true })
    writeFileSync(join(instance, 'kubejs', 'server_scripts', 'recipes.js'), KUBE_SCRIPT)
    mkdirSync(join(instance, 'kubejs', 'data', 'gearworks', 'recipe'), { recursive: true })
    writeFileSync(
      join(instance, 'kubejs', 'data', 'gearworks', 'recipe', 'brass.json'),
      JSON.stringify({
        type: 'minecraft:smelting',
        ingredient: { item: 'minecraft:copper_ingot' },
        result: { id: 'gearworks:brass_ingot' }
      })
    )
    mkdirSync(join(instance, 'datapacks'), { recursive: true })
    writeFileSync(
      join(instance, 'datapacks', 'tweaks.zip'),
      makeZip({
        'data/arcana/recipe/ritual/summon_wisp_miner.json': {
          type: 'arcana:ritual',
          conditions: [{ type: 'forge:false' }]
        }
      })
    )
    writeFileSync(
      join(instance, 'minecraftinstance.json'),
      JSON.stringify({
        installedAddons: [
          {
            name: 'Arcana',
            addonID: 4242,
            webSiteURL: 'https://www.curseforge.com/minecraft/mc-mods/arcana',
            wikiURL: 'https://arcana.fandom.com/wiki/',
            installedFile: { fileNameOnDisk: 'arcana-2.4.1.jar' }
          }
        ]
      })
    )
  })

  const build = (): Promise<PackSummary> =>
    buildPackIndex({ instance, cacheDir, language: 'de_de' })

  it('reads every jar, skips one that is not a jar, and reads the pack’s changes', async () => {
    const s = await build()
    expect(s.jars.map((j) => j.file)).toEqual([
      'arcana-2.4.1.jar',
      'gearworks-1.3.0.jar',
      'mystery-0.9.jar'
    ])
    expect(s.failed).toEqual([expect.stringMatching(/^broken\.jar/)])
    expect(s.mods.find((m) => m.id === 'arcana')?.launcher).toMatchObject({
      site: 'curseforge',
      projectId: 4242,
      wiki: 'https://arcana.fandom.com/wiki/'
    })
    expect(s.overrides.kinds).toEqual(['KubeJS', 'datapacks'])
    expect(s.overrides.removedIds).toEqual(
      expect.arrayContaining(['arcana:chalk', 'arcana:ritual/summon_wisp_miner'])
    )
    expect(s.overrides.recipes.map((r) => r.id)).toEqual(['gearworks:brass'])
    expect(await loadPackSummary(cacheDir, instance)).toMatchObject({ recipeCount: s.recipeCount })
    expect(await isCurrent((await loadPackManifest(cacheDir, instance))!)).toBe(true)
  })

  it('reads again only the jars that changed', async () => {
    const first = await build()
    const arcanaCache = join(cacheDir, 'jars', first.jars[0].cache)
    const savedAt = statSync(arcanaCache).mtimeMs
    // Gearworks is updated: same name, new date.
    const gear = join(instance, 'mods', 'gearworks-1.3.0.jar')
    utimesSync(gear, new Date(), new Date(Date.now() + 60_000))
    expect(await isCurrent((await loadPackManifest(cacheDir, instance))!)).toBe(false)
    const second = await build()
    expect(second.jars[1].cache).not.toBe(first.jars[1].cache)
    expect(second.jars[0].cache).toBe(first.jars[0].cache)
    expect(statSync(arcanaCache).mtimeMs).toBe(savedAt)
    expect(jarCacheName({ name: 'a.jar', size: 1, mtime: 2 }, 'en_us')).not.toBe(
      jarCacheName({ name: 'a.jar', size: 1, mtime: 2 }, 'de_de')
    )
  })

  it('reads the launcher’s links from a Modrinth pack too', async () => {
    writeFileSync(
      join(instance, 'modrinth.index.json'),
      JSON.stringify({
        files: [
          {
            path: 'mods/mystery-0.9.jar',
            downloads: ['https://cdn.modrinth.com/data/AbCd1234/versions/x/mystery.jar']
          }
        ]
      })
    )
    expect((await launcherInfo(instance)).get('mystery-0.9.jar')).toMatchObject({
      site: 'modrinth',
      url: 'https://modrinth.com/mod/AbCd1234'
    })
  })

  describe('search', () => {
    let s: PackSummary
    let search: PackSearch
    let writer: FindingWriter
    beforeEach(async () => {
      s = await build()
      search = new PackSearch(s)
      writer = new FindingWriter(s, search, {
        jar: (i) => loadJarIndex(cacheDir, s.jars[i].cache)
      })
    })
    const wiki = (): null => null

    it('matches words with typos, in any order and in the player’s language', () => {
      expect(search.search('how do i do the wisp miner summoning ritual')[0].doc.id).toBe(
        'arcana:ritual_dummy/summon_wisp_miner'
      )
      // In another order: the ritual, or the guide page named exactly so.
      expect(['arcana:ritual_dummy/summon_wisp_miner', 'arcana:rituals/wisp_miner']).toContain(
        search.search('miner wisp summon')[0].doc.id
      )
      expect(search.search('how is the crushng pres made')[0].doc.id).toBe(
        'gearworks:crushing_press'
      )
      expect(search.search('wie stelle ich leuchtende kreide her')[0].doc.id).toBe('arcana:chalk')
      expect(search.search('what is the lantern circle')[0].doc.kind).toBe('multiblock')
      expect(search.search('how do I get started with gearworks')[0].doc).toMatchObject({
        kind: 'mod',
        id: 'gearworks'
      })
      expect(search.search('how do i')).toEqual([])
      expect(termOf('summoning')).toBe('summon')
    })

    it('finds the recipes that make or name a thing', () => {
      expect(recipesFor(s, 'gearworks:crushed_ore', 'result').map((r) => r.id)).toEqual([
        'gearworks:crushing/iron'
      ])
      const named = recipesFor(s, 'arcana:ritual_dummy/summon_wisp_miner', 'any')
      expect(named).toEqual([
        expect.objectContaining({ id: 'arcana:ritual/summon_wisp_miner', as: 'mention' })
      ])
      expect(recipesFor(s, 'arcana:star_dust', 'any').map((r) => r.as)).toEqual(['input', 'input'])
    })

    it('answers a ritual with its recipe, pentacle and guide page, and says the pack removes it', async () => {
      const hit = search.search('how do i do the wisp miner ritual')[0]
      const f = await writer.write(hit, wiki)
      expect(f.kind).toBe('ritual')
      expect(f.hasSteps).toBe(true)
      expect(f.text).toContain(
        'From the installed mod Arcana 2.4.1 (neoforge), file arcana-2.4.1.jar'
      )
      expect(f.text).toContain(
        'takes: Book of Binding: Wisp, Star Dust, any Amethyst (#c:gems/amethyst), Gold Ingot'
      )
      expect(f.text).toContain('Multiblock arcana:lantern_circle')
      expect(f.text).toContain('8× Leuchtende Kreide')
      expect(f.text).toContain('Guide book page "Summon Wisp Miner"')
      // The datapack switches the ritual off.
      expect(f.changedByPack).toBe(true)
      expect(f.text).toContain('the pack removes arcana:ritual/summon_wisp_miner')
      expect(f.links[0]).toEqual({
        label: 'Arcana wiki',
        url: 'https://arcana.fandom.com/wiki/',
        kind: 'wiki'
      })
    })

    it('answers an item with its crafting grid, and a machine process with its numbers', async () => {
      const press = await writer.write(search.search('crushing press recipe')[0], wiki)
      expect(press.kind).toBe('block')
      expect(press.text).toContain('grid: [BBB] [B·B]')
      // The pack's KubeJS script makes its own recipe for it.
      expect(press.text).toContain(
        "the pack's scripts add a recipe for it (kubejs/server_scripts/recipes.js)"
      )
      const ore = await writer.write(search.search('crushed ore')[0], wiki)
      expect(ore.text).toContain('Gearworks crushing recipe gearworks:crushing/iron')
      expect(ore.text).toContain('makes: 2× Crushed Ore')
      expect(ore.text).toContain('processingTime: 200')
    })

    it('says plainly when the files only name a thing', async () => {
      const f = await writer.write(search.search('how do i get the echo shard of dawn')[0], wiki)
      expect(f.hasSteps).toBe(false)
      expect(f.mod?.name).toBe('Mystery Mod')
      expect(f.text).toContain("decided in the mod's code. Don't make up steps")
    })
  })
})

describe('what a pack changes', () => {
  it('reads KubeJS scripts as text', () => {
    const out = noOverrides()
    readKubeScript(KUBE_SCRIPT, 'kubejs/server_scripts/recipes.js', out)
    expect(out.removedIds).toEqual(['arcana:chalk'])
    expect(out.removedPatterns).toEqual(['^gearworks:crushing\\/.*'])
    expect(out.added).toEqual([
      { output: 'gearworks:crushing_press', file: 'kubejs/server_scripts/recipes.js' }
    ])
    expect(out.touched).toEqual(
      expect.arrayContaining(['arcana:star_dust', 'minecraft:glowstone_dust'])
    )
    const note = overrideNote(out, {
      recipeIds: ['gearworks:crushing/iron'],
      item: 'arcana:star_dust'
    })
    expect(note).toMatchObject({ removed: ['gearworks:crushing/iron'], scripted: true })
  })

  it('reads CraftTweaker scripts as text', () => {
    const out = noOverrides()
    readZenScript(
      'craftingTable.remove(<item:arcana:chalk>);\ncraftingTable.removeByName("gearworks:crushing_press");\ncraftingTable.addShaped("x", <item:arcana:void_lens>, []);',
      'scripts/a.zs',
      out
    )
    expect(out.removedOutputs).toEqual(['arcana:chalk'])
    expect(out.removedIds).toEqual(['gearworks:crushing_press'])
    expect(out.added).toEqual([{ output: 'arcana:void_lens', file: 'scripts/a.zs' }])
  })

  it('tests a script’s pattern without trusting it', () => {
    expect(patternMatches('^a:b', 'a:b/c')).toBe(true)
    expect(patternMatches('([', 'a:b')).toBe(false)
    expect(patternMatches('a'.repeat(400), 'a')).toBe(false)
  })
})

describe('mod wikis', () => {
  it('uses a wiki page only when its title names the thing', async () => {
    vi.doMock('electron', () => ({ app: { getPath: () => tmpdir() } }))
    const { pageFits } = await import('../src/main/games/mods/service')
    expect(pageFits('Afrit Crystallizer', 'Summon Afrit Crystallizer')).toBe(true)
    expect(pageFits('Summon Unbound Afrit', 'Summon Afrit Crystallizer')).toBe(false)
    expect(pageFits('Mechanical Press', 'Mechanical Press')).toBe(true)
    expect(pageFits('Getting started', 'Mechanical Press')).toBe(false)
  })

  it('knows checked wikis by mod id, and only MediaWikis can be searched', () => {
    expect(modWikiFor('create')?.kind).toBe('mediawiki')
    expect(asWikiSite(modWikiFor('create')!)).toEqual({
      name: 'Create Wiki',
      api: 'https://create.fandom.com/api.php',
      articlePath: 'https://create.fandom.com/wiki/$1',
      license: 'CC BY-SA'
    })
    expect(asWikiSite(modWikiFor('ae2')!)).toBeNull()
    expect(modWikiFor('not_a_mod')).toBeNull()
    expect(asWikiSite(GENERAL_MOD_WIKI)?.articlePath).toBe('https://ftbwiki.org/$1')
    for (const wiki of Object.values(MOD_WIKIS)) expect(wiki.url).toMatch(/^https:\/\//)
  })
})

it('keeps the fixtures readable', () => {
  expect(readFileSync(__filename, 'utf8')).toContain('made-up')
})

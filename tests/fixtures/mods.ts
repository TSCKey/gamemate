// A small made-up modpack for the mod index tests: a magic mod with a ritual, its pentacle and
// guide book (in the style of Occultism and Modonomicon), a tech mod with a machine and a
// Patchouli book, a mod known only by name, and the files a pack adds on top (KubeJS, a
// datapack). Every name and recipe is invented.
import { makeZip, type ZipFiles } from '../helpers/zipFixture'

export const ARCANA: ZipFiles = {
  'META-INF/neoforge.mods.toml': `modLoader="javafml"
loaderVersion="[4,)"
issueTrackerURL="https://example.test/arcana/issues"
[[mods]]
modId="arcana"
version="\${file.jarVersion}"
displayName="Arcana"
displayURL="https://example.test/arcana"
description='''A made-up magic mod with rituals.'''
`,
  'META-INF/MANIFEST.MF': 'Manifest-Version: 1.0\nImplementation-Version: 2.4.1\n',
  'assets/arcana/lang/en_us.json': {
    'item.arcana.ritual_dummy.summon_wisp_miner': 'Ritual: Summon Wisp Miner',
    'item.arcana.ritual_dummy.summon_wisp_miner.tooltip': 'The miner digs up ores in another world.',
    'item.arcana.ritual_dummy.summon_wisp_miner.auto_tooltip': 'Tier: Wisp',
    'item.arcana.chalk': 'Glowing Chalk',
    'item.arcana.star_dust': 'Star Dust',
    'item.arcana.bound_book': 'Book of Binding: Wisp',
    'block.arcana.golden_bowl': 'Golden Bowl',
    'entity.arcana.wisp': 'Wisp',
    'item.arcana.void_lens': 'Void Lens',
    'ritual.arcana.summon_wisp_miner.started': 'Starting the ritual: Summon Wisp Miner.',
    'book.arcana.grimoire.rituals.wisp_miner.name': 'Summon Wisp Miner',
    'book.arcana.grimoire.rituals.wisp_miner.text':
      'Draw the **Lantern Circle** with $(item)Glowing Chalk$() and place the bowl in the middle.',
    'advancements.arcana.first_ritual.title': 'First Ritual',
    'advancements.arcana.first_ritual.description': 'Perform any ritual at a golden bowl.'
  },
  'assets/arcana/lang/de_de.json': {
    'item.arcana.chalk': 'Leuchtende Kreide',
    'item.arcana.ritual_dummy.summon_wisp_miner': 'Ritual: Irrlicht-Bergmann beschwören'
  },
  'data/arcana/recipe/ritual/summon_wisp_miner.json': {
    type: 'arcana:ritual',
    activation_item: { item: 'arcana:bound_book' },
    duration: 120,
    entity_to_summon: 'arcana:wisp',
    ingredients: [{ item: 'arcana:star_dust' }, { tag: 'c:gems/amethyst' }, { item: 'minecraft:gold_ingot' }],
    pentacle_id: 'arcana:lantern_circle',
    result: { id: 'arcana:spawn_egg/wisp', count: 1 },
    ritual_dummy: { id: 'arcana:ritual_dummy/summon_wisp_miner', count: 1 }
  },
  'data/arcana/recipe/chalk.json': {
    type: 'minecraft:crafting_shaped',
    pattern: ['SDS', ' S '],
    key: { S: { item: 'minecraft:stick' }, D: { item: 'arcana:star_dust' } },
    result: { id: 'arcana:chalk', count: 4 }
  },
  'data/arcana/advancement/first_ritual.json': {
    display: {
      title: { translate: 'advancements.arcana.first_ritual.title' },
      description: { translate: 'advancements.arcana.first_ritual.description' },
      icon: { id: 'arcana:golden_bowl' }
    }
  },
  // Recipe-unlock advancements say nothing and are left out.
  'data/arcana/advancement/recipes/misc/chalk.json': { criteria: {} },
  'data/arcana/tags/item/chalks.json': { values: ['arcana:chalk'] },
  'data/arcana/modonomicon/books/grimoire/entries/rituals/wisp_miner.json': {
    category: 'rituals',
    name: 'book.arcana.grimoire.rituals.wisp_miner.name',
    pages: [
      { type: 'modonomicon:text', text: 'book.arcana.grimoire.rituals.wisp_miner.text' },
      { type: 'arcana:ritual_recipe', recipe_id_1: 'arcana:ritual/summon_wisp_miner' }
    ]
  },
  'data/arcana/modonomicon/multiblocks/lantern_circle.json': {
    type: 'modonomicon:dense',
    pattern: [
      ['CCC', 'C0C', 'CCC'],
      ['   ', ' B ', '   ']
    ],
    mapping: { C: { type: 'modonomicon:block', block: 'arcana:chalk' }, B: 'arcana:golden_bowl' }
  },
  'com/example/arcana/Arcana.class': Buffer.from([0xca, 0xfe, 0xba, 0xbe])
}

export const GEARWORKS: ZipFiles = {
  'fabric.mod.json': {
    schemaVersion: 1,
    id: 'gearworks',
    version: '1.3.0',
    name: 'Gearworks',
    description: 'Made-up machines.',
    contact: { homepage: 'https://example.test/gearworks', wiki: 'https://example.test/gearworks/wiki' }
  },
  'assets/gearworks/lang/en_us.json': {
    'block.gearworks.crushing_press': 'Crushing Press',
    'item.gearworks.brass_ingot': 'Brass Ingot',
    'item.gearworks.crushed_ore': 'Crushed Ore'
  },
  'data/gearworks/recipes/crushing_press.json': {
    type: 'minecraft:crafting_shaped',
    pattern: ['BBB', 'B B'],
    key: { B: { item: 'gearworks:brass_ingot' } },
    result: { item: 'gearworks:crushing_press' }
  },
  'data/gearworks/recipes/crushing/iron.json': {
    type: 'gearworks:crushing',
    ingredients: [{ tag: 'c:ores/iron' }],
    results: [{ item: 'gearworks:crushed_ore', count: 2 }],
    processingTime: 200
  },
  'assets/gearworks/patchouli_books/manual/en_us/entries/machines/press.json': {
    name: 'The Crushing Press',
    icon: 'gearworks:crushing_press',
    pages: [
      { type: 'patchouli:text', text: 'Power it with a $(l:basics/shaft)shaft$(/l).$(br)It crushes ores.' },
      { type: 'patchouli:crafting', recipe: 'gearworks:crushing_press' }
    ]
  },
  // A jar inside the jar, with content of its own.
  'META-INF/jars/gearworks-addon.jar': makeZip({
    'fabric.mod.json': { schemaVersion: 1, id: 'gearworks_addon', version: '0.1', name: 'Gearworks Addon' },
    'assets/gearworks_addon/lang/en_us.json': { 'item.gearworks_addon.cog': 'Tiny Cog' },
    'data/gearworks_addon/recipes/cog.json': {
      type: 'minecraft:crafting_shapeless',
      ingredients: [{ item: 'gearworks:brass_ingot' }],
      result: { item: 'gearworks_addon:cog' }
    }
  })
}

// A mod whose files only name its thing: how to get it is decided in its code.
export const MYSTERY: ZipFiles = {
  'quilt.mod.json': {
    quilt_loader: { id: 'mystery', version: '0.9', metadata: { name: 'Mystery Mod' } }
  },
  'assets/mystery/lang/en_us.json': { 'item.mystery.echo_shard_of_dawn': 'Echo Shard of Dawn' }
}

export const KUBE_SCRIPT = `ServerEvents.recipes(event => {
  event.remove({ id: 'arcana:chalk' })
  event.remove({ id: /^gearworks:crushing\\/.*/ })
  event.shaped('gearworks:crushing_press', ['AAA', 'A A'], { A: 'minecraft:iron_ingot' })
  event.replaceInput({}, 'arcana:star_dust', 'minecraft:glowstone_dust')
})
`

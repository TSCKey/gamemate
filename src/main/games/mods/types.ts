// What GameMate keeps from a modpack's mod files: the names, recipes, advancements and guide-book
// pages the mods ship with, small enough to save per jar and search without a model.

// What a found thing is. 'mechanic' is a recipe of a mod's own kind (a ritual, an infusion, a
// machine process); 'concept' is a named thing from the mod's text that isn't an item (a spell,
// a ritual name).
export type EntryType =
  | 'item'
  | 'block'
  | 'entity'
  | 'effect'
  | 'enchantment'
  | 'biome'
  | 'concept'
  | 'advancement'
  | 'guide'
  | 'multiblock'
  | 'mechanic'
  | 'recipe'
  | 'mod'
  // Defined by the pack itself, not by a mod.
  | 'quest'
  | 'chapter'
  | 'npc'

export interface ModLinks {
  homepage?: string
  wiki?: string
  source?: string
  issues?: string
}

export interface ModMeta {
  id: string
  name: string
  version: string
  description: string
  links: ModLinks
  // 'fabric', 'quilt', 'forge', 'neoforge', or '' when the jar has no metadata.
  loader: string
}

// A named thing from the mod's language files: "item.occultism.afrit_essence" → Afrit Essence.
export interface NameEntry {
  type: EntryType
  // Registry id ("occultism:afrit_essence") or the language key for concepts.
  id: string
  // English name, and the name in the player's language when the mod has it.
  name: string
  local?: string
  desc?: string
}

export interface RecipeEntry {
  // "occultism:ritual/summon_afrit_crystallizer"
  id: string
  // "minecraft:crafting_shaped", "occultism:ritual", "create:mixing"
  type: string
  // The made thing ("occultism:spawn_egg/afrit", or an entity for a summoning), or null.
  result: string | null
  count: number
  // Items and tags ("#c:ingots/iron") it takes, in order, with repeats for shaped grids.
  inputs: string[]
  // Short settings worth telling the player ("duration: 180", "pentacle: occultism:summon_afrit").
  extra: string[]
  // Ids the recipe names elsewhere (the ritual's dummy item, its pentacle): how a question about
  // "the Afrit Crystallizer ritual" finds the recipe.
  mentions: string[]
  // Shaped crafting: the grid rows and what each letter is.
  pattern?: string[]
  key?: Record<string, string>
}

export interface AdvancementEntry {
  id: string
  title: string
  desc: string
  icon?: string
}

// A page of an in-game guide book (Patchouli, Modonomicon, AE2's guide, Immersive Engineering's
// manual): often the author's own explanation of a ritual or multiblock.
export interface GuideEntry {
  book: string
  id: string
  title: string
  text: string
  // Items, recipes and multiblocks the entry shows.
  items: string[]
  recipes: string[]
  multiblocks: string[]
  // e.g. "Patchouli", "Modonomicon"
  format: string
}

export interface MultiblockEntry {
  id: string
  // How many of each block the structure takes ("occultism:chalk_white" → 12).
  blocks: Record<string, number>
  size: string
}

export interface JarIndex {
  // The index format: a cached jar from an older format is read again.
  v: number
  jar: string
  size: number
  mtime: number
  language: string
  mods: ModMeta[]
  names: NameEntry[]
  recipes: RecipeEntry[]
  advancements: AdvancementEntry[]
  guides: GuideEntry[]
  multiblocks: MultiblockEntry[]
  // Item tags the jar adds to ("c:ingots/steel" → its items), for naming "any steel ingot".
  tags: Record<string, string[]>
  // Nested jars read and files that couldn't be (names only).
  nested: string[]
  problems: string[]
  // Modrinth's file fingerprint, when it was worked out.
  sha1?: string
}

// Where in the pack's own files something was found.
export type PackOrigin = 'quests' | 'lang' | 'data' | 'scripts' | 'config' | 'guide'

// Something the pack itself defines: a quest, an NPC, a place, a module of its machines.
export interface PackEntry {
  type: EntryType
  id: string
  title: string
  local?: string
  // What the pack's files say about it, plain text ('' when they only name it).
  text: string
  from: PackOrigin
  // The file it is in, inside the pack's folder.
  source: string
  // A quest's chapter, the quests before it, and the items it asks for and gives (ids).
  group?: string
  after?: string[]
  items?: string[]
  rewards?: string[]
}

// An item, block or mob the pack names, and the file that names it.
export type PackNamed = NameEntry & { source: string; from: PackOrigin }

export interface PackContent {
  // The pack's name and version, as its launcher has them ('' if unknown).
  name: string
  version: string
  entries: PackEntry[]
  // Files that couldn't be read (names only).
  problems: string[]
}

export const INDEX_FORMAT = 1
// The pack's summary has its own format: a new one is put together from the saved jar indexes,
// without reading the jars again.
export const PACK_FORMAT = 2

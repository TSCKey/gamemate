// Reads what a mod jar says about its own content: names and descriptions from its language
// files, recipes (with the mod's own recipe kinds: rituals, machine processes), advancements,
// item tags, in-game guide books (Patchouli, Modonomicon, AE2's guide, Immersive Engineering's
// manual) and multiblocks. Only those files are read, straight out of the jar. Jar contents are
// someone else's data: nothing in them is run, and every field is checked before it is used.
import { lenientJson, fabricMeta, manifestVersion, quiltMeta, tomlMeta } from './metadata'
import type {
  AdvancementEntry,
  EntryType,
  GuideEntry,
  JarIndex,
  ModMeta,
  MultiblockEntry,
  NameEntry,
  RecipeEntry
} from './types'
import { INDEX_FORMAT } from './types'
import {
  bufferSource,
  listEntries,
  readEntries,
  readEntry,
  type ZipEntry,
  type ZipSource
} from './zip'

// GameMate's languages as Minecraft names them.
export const MINECRAFT_LANGUAGE: Record<string, string> = {
  en: 'en_us',
  de: 'de_de',
  fr: 'fr_fr',
  ar: 'ar_sa',
  es: 'es_es',
  pt: 'pt_br',
  it: 'it_it',
  hi: 'hi_in'
}

// Limits per jar, so one huge or odd mod can't fill the index.
const LIMITS = {
  names: 20_000,
  concepts: 1_500,
  recipes: 25_000,
  advancements: 3_000,
  guides: 3_000,
  guideText: 2_500,
  multiblocks: 500,
  tagValues: 60,
  nestedJars: 40,
  nestedBytes: 8 * 1024 * 1024
}

const ID = /^#?[a-z0-9_.-]+:[a-z0-9_./-]+$/
export const isId = (v: unknown): v is string =>
  typeof v === 'string' && v.length < 200 && ID.test(v)

const VANILLA_RECIPE_TYPES = new Set(
  [
    'crafting_shaped',
    'crafting_shapeless',
    'crafting_transmute',
    'smelting',
    'blasting',
    'smoking',
    'campfire_cooking',
    'stonecutting',
    'smithing_transform',
    'smithing_trim',
    'smithing'
  ].map((t) => `minecraft:${t}`)
)

// A recipe of the mod's own kind (a ritual, an infusion, a machine) rather than crafting or
// smelting, which is a sign of a mechanic. Shaped and shapeless crafting under another name
// ("kubejs:shaped", "create:mechanical_crafting" counts as a machine) stays crafting.
export function isMechanicType(type: string): boolean {
  if (VANILLA_RECIPE_TYPES.has(type) || type.startsWith('minecraft:crafting_special')) return false
  return !/:(shaped|shapeless|crafting_shaped|crafting_shapeless|shaped_recipe|shapeless_recipe)$/.test(
    type
  )
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

// "occultism:afrit_essence", from a field that may be a string or {item}, {id}, {tag}, {fluid}.
export function idOf(value: unknown): string | null {
  if (isId(value)) return value
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  if (isId(v.id)) return v.id
  if (isId(v.item)) return v.item
  if (v.item && typeof v.item === 'object') return idOf(v.item)
  if (isId(v.tag)) return `#${v.tag.replace(/^#/, '')}`
  if (isId(v.fluid)) return v.fluid
  if (isId(v.block)) return v.block
  if (isId(v.entity)) return v.entity
  return null
}

const RESULT_KEYS = ['result', 'results', 'output', 'outputs', 'output_item', 'result_item']
const INPUT_KEYS =
  /^(ingredients?|inputs?|key|base|addition|template|activation_item|catalyst|item_inputs?|fluid_inputs?|input_items?|input_fluids?|item_ingredients?|fluid_ingredients?|middle|outer|center|reagents?|sacrifice)$/
const SKIP_KEYS = new Set(['type', 'group', 'category', 'show_notification', 'conditions'])

// The recipe as written, without the loader's wrapper ("forge:conditional" holds the real one).
function unwrap(json: Record<string, unknown>): Record<string, unknown> {
  if (json.type === 'forge:conditional' && Array.isArray(json.recipes)) {
    const first = (json.recipes as { recipe?: Record<string, unknown> }[])[0]?.recipe
    if (first && typeof first === 'object') return first
  }
  return json
}

function collectIds(node: unknown, out: string[], depth = 0): void {
  if (depth > 8 || out.length > 200) return
  if (isId(node)) {
    out.push(node)
    return
  }
  if (Array.isArray(node)) {
    for (const item of node) collectIds(item, out, depth + 1)
    return
  }
  if (!node || typeof node !== 'object') return
  const v = node as Record<string, unknown>
  const own = idOf(v)
  if (own && (isId(v.item) || isId(v.tag) || isId(v.id) || isId(v.fluid))) {
    const count = typeof v.count === 'number' && v.count > 1 && v.count < 65 ? v.count : 1
    for (let i = 0; i < count; i++) out.push(own)
    return
  }
  for (const [key, value] of Object.entries(v)) {
    if (key === 'type' || key === 'count' || key === 'amount') continue
    collectIds(value, out, depth + 1)
  }
}

export function parseRecipe(id: string, text: string): RecipeEntry | null {
  const json = unwrap(lenientJson(text) as Record<string, unknown>)
  if (!json || typeof json !== 'object') return null
  const type = str(json.type)
  if (!isId(type)) return null
  let result: string | null = null
  let count = 1
  for (const key of RESULT_KEYS) {
    const value = json[key]
    const first = Array.isArray(value) ? value[0] : value
    const found = idOf(first)
    if (found) {
      result = found
      const v = first as Record<string, unknown>
      const n = typeof v === 'object' && v ? (v.count ?? v.amount) : undefined
      count = typeof n === 'number' && n > 0 && n < 100_000 ? n : 1
      break
    }
  }
  const inputs: string[] = []
  const mentions: string[] = []
  const extra: string[] = []
  let pattern: string[] | undefined
  let keyMap: Record<string, string> | undefined
  if (Array.isArray(json.pattern) && json.key && typeof json.key === 'object') {
    pattern = (json.pattern as unknown[]).map(str).slice(0, 9)
    keyMap = {}
    for (const [letter, value] of Object.entries(json.key as Record<string, unknown>)) {
      const first = Array.isArray(value) ? value[0] : value
      const found = idOf(first)
      if (found && letter.length === 1) keyMap[letter] = found
    }
    for (const row of pattern) {
      for (const letter of row) if (keyMap[letter]) inputs.push(keyMap[letter])
    }
  }
  for (const [key, value] of Object.entries(json)) {
    if (SKIP_KEYS.has(key) || RESULT_KEYS.includes(key) || key === 'pattern') continue
    if (key === 'key' && pattern) continue
    if (INPUT_KEYS.test(key)) {
      collectIds(value, inputs)
    } else if (isId(value)) {
      mentions.push(value)
      if (extra.length < 8) extra.push(`${key.replace(/_/g, ' ')}: ${value}`)
    } else if (
      (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') &&
      String(value).length < 60
    ) {
      if (extra.length < 8) extra.push(`${key.replace(/_/g, ' ')}: ${value}`)
    } else if (value && typeof value === 'object') {
      const found: string[] = []
      collectIds(value, found)
      mentions.push(...found.slice(0, 20))
    }
  }
  // A summoning's spirit, a ritual's dummy item: also what the recipe is about.
  return {
    id,
    type,
    result,
    count,
    inputs: inputs.slice(0, 64),
    extra,
    mentions: [...new Set(mentions)].slice(0, 20),
    ...(pattern && keyMap ? { pattern, key: keyMap } : {})
  }
}

// Text components: "Afrit", {"translate": "…"}, {"text": "…"}, or a list of them.
export function textOf(value: unknown, t: (key: string) => string): string {
  if (typeof value === 'string') return t(value)
  if (Array.isArray(value)) return value.map((v) => textOf(v, t)).join('')
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>
    if (typeof v.translate === 'string') {
      const fallback = typeof v.fallback === 'string' ? v.fallback : v.translate
      const translated = t(v.translate)
      return translated === v.translate ? fallback : translated
    }
    if (typeof v.text === 'string') return v.text + (v.extra ? textOf(v.extra, t) : '')
  }
  return ''
}

// Guide-book and tooltip markup, as plain text: Patchouli's $(…) codes, Modonomicon's
// [#](color) and entry links, Minecraft's § colours, Markdown emphasis.
export function cleanText(text: string): string {
  return text
    .replace(/§./g, '')
    .replace(/\$\((br2|p)\)/g, '\n\n')
    .replace(/\$\(br\)/g, '\n')
    .replace(/\$\(li\)/g, '\n- ')
    .replace(/\$\([^)]*\)/g, '')
    .replace(/\[#\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]{0,200}>/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\\\n/g, '\n')
    .replace(/\\(?=\s)/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const titleCase = (path: string): string =>
  path
    .split('/')
    .pop()!
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())

const LANG_TYPES: Record<string, EntryType> = {
  item: 'item',
  block: 'block',
  entity: 'entity',
  effect: 'effect',
  enchantment: 'enchantment',
  biome: 'biome'
}
const DESC_SUFFIX =
  /\.(tooltip|tooltip\.\d+|desc|description|lore|info|flavor|flavour|subtitle|hint)(\.\d+)?$/
// A part of a language key that marks extra text about a thing (its tooltip, description, the
// hint JEI shows) rather than its name.
const EXTRA_PART =
  /^(auto_)?(tooltip|tooltips|desc|description|lore|info|flavou?r|subtitle|hint|hints|message|jei_info|jei_info_message|jei|condition\d*|applies_to|ingredients|upgrade_description|base_slot_description|additions_slot_description|name|title|summary|usage|guide|shift|ctrl|alt|line\d*|\d+)$/
const CONCEPT_WORDS =
  /ritual|spell|glyph|pentacle|infusion|ceremony|incantation|rite|summon|multiblock|altar|enchant|aspect|research|sigil|rune|ability|skill|perk|quest/

// Names (and descriptions) from a mod's language file.
export function namesFromLang(en: Map<string, string>, local: Map<string, string>): NameEntry[] {
  const byId = new Map<string, NameEntry>()
  const descs = new Map<string, string>()
  let concepts = 0
  for (const [key, value] of en) {
    if (byId.size >= LIMITS.names) break
    const parts = key.split('.')
    const type = LANG_TYPES[parts[0]]
    if (type && parts.length >= 3) {
      const rest = parts.slice(2).join('.')
      // "item.mod.thing.tooltip", "item.mod.thing.auto_tooltip", "item.mod.thing.tooltip.condition1":
      // text about the thing, not a thing of its own.
      const extra = parts.findIndex((p, i) => i >= 3 && EXTRA_PART.test(p))
      if (extra > 0) {
        const base = `${parts[1]}:${parts.slice(2, extra).join('/')}`
        const text = cleanText(local.get(key) ?? value)
        if (text && !descs.has(base) && !/^(tier|r-click|shift|hold)\b/i.test(text)) {
          descs.set(base, text.slice(0, 400))
        }
        continue
      }
      const id = `${parts[1]}:${rest.replace(/\./g, '/')}`
      const name = cleanText(value)
      if (!name || name.length > 120) continue
      const localName = local.get(key)
      byId.set(id, {
        type,
        id,
        name,
        ...(localName && localName !== value ? { local: cleanText(localName) } : {})
      })
      continue
    }
    // Rituals, spells and the like that some mods only name in their text.
    if (
      concepts < LIMITS.concepts &&
      !/^(book|gui|config|key|message|commands?|death|subtitles|tooltip|jei|emi|rei|container|chat|screen|options|text)\./.test(
        key
      ) &&
      CONCEPT_WORDS.test(key) &&
      !DESC_SUFFIX.test(key)
    ) {
      const name = cleanText(value)
      // Names, not messages: short, without placeholders or a closing full stop.
      if (
        !name ||
        name.length > 60 ||
        /%[sd\d]|\{\d\}|[.!?:]$/.test(name) ||
        name.split(/\s+/).length > 7
      ) {
        continue
      }
      if (
        /\.(started|finished|interrupted|failed|conditions?|start|end|success|fail|error)$/.test(
          key
        )
      )
        continue
      const desc = en.get(`${key}.desc`) ?? en.get(`${key}.description`)
      const localName = local.get(key)
      byId.set(key, {
        type: 'concept',
        id: key,
        name,
        ...(localName && localName !== value ? { local: cleanText(localName) } : {}),
        ...(desc ? { desc: cleanText(local.get(`${key}.desc`) ?? desc).slice(0, 400) } : {})
      })
      concepts++
    }
  }
  for (const [id, desc] of descs) {
    const entry = byId.get(id)
    if (entry && !entry.desc) entry.desc = desc
  }
  return [...byId.values()]
}

export function parseAdvancement(
  id: string,
  text: string,
  t: (key: string) => string
): AdvancementEntry | null {
  const json = lenientJson(text) as { display?: Record<string, unknown> }
  const display = json?.display
  if (!display) return null
  let title = cleanText(textOf(display.title, t))
  let desc = cleanText(textOf(display.description, t))
  // A language key whose text is in no language file GameMate read.
  const untranslated = (s: string): boolean => /^[a-z0-9_]+(\.[a-z0-9_]+){2,}$/.test(s)
  if (untranslated(desc)) desc = ''
  if (untranslated(title)) title = desc ? nameFromId(id) : ''
  if (!title) return null
  const icon = idOf(display.icon)
  return { id, title, desc, ...(icon ? { icon } : {}) }
}

// The ids a guide page shows, by what they are.
function pageRefs(node: unknown, guide: GuideEntry, key = '', depth = 0): void {
  if (depth > 6) return
  if (isId(node)) {
    const list = /recipe/i.test(key)
      ? guide.recipes
      : /multiblock/i.test(key)
        ? guide.multiblocks
        : guide.items
    if (list.length < 40 && !list.includes(node)) list.push(node)
    return
  }
  if (typeof node === 'string' && /^[a-z0-9_.-]+:[a-z0-9_./-]+(,[a-z0-9_.:/-]+)*$/.test(node)) {
    // Patchouli lists several items as "a:b,c:d".
    for (const part of node.split(',')) pageRefs(part, guide, key, depth + 1)
    return
  }
  if (Array.isArray(node)) {
    for (const item of node) pageRefs(item, guide, key, depth + 1)
    return
  }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'type' || k === 'condition' || k === 'parents' || k === 'advancement') continue
      pageRefs(v, guide, k, depth + 1)
    }
  }
}

// A Patchouli or Modonomicon entry: its name and the text of its pages.
export function parseGuideEntry(
  format: 'Patchouli' | 'Modonomicon',
  book: string,
  id: string,
  text: string,
  t: (key: string) => string
): { entry: GuideEntry; multiblocks: MultiblockEntry[] } | null {
  const json = lenientJson(text) as Record<string, unknown>
  if (!json || typeof json !== 'object') return null
  const title = cleanText(t(str(json.name)))
  if (!title) return null
  const entry: GuideEntry = {
    book,
    id,
    title,
    text: '',
    items: [],
    recipes: [],
    multiblocks: [],
    format
  }
  const parts: string[] = []
  const description = str(json.description)
  if (description) parts.push(cleanText(t(description)))
  const multiblocks: MultiblockEntry[] = []
  const pages = Array.isArray(json.pages) ? json.pages : []
  for (const page of pages) {
    if (!page || typeof page !== 'object') continue
    const p = page as Record<string, unknown>
    for (const key of ['title', 'name', 'header', 'text', 'text2']) {
      const value = str(p[key])
      if (value) parts.push(cleanText(t(value)))
    }
    if (p.multiblock && typeof p.multiblock === 'object') {
      const inline = parseMultiblock(`${id}#${multiblocks.length}`, p.multiblock)
      if (inline) {
        multiblocks.push(inline)
        entry.multiblocks.push(inline.id)
      }
    }
    pageRefs(p, entry)
  }
  pageRefs(json.icon, entry, 'icon')
  entry.text = parts.filter(Boolean).join('\n').slice(0, LIMITS.guideText)
  return { entry, multiblocks }
}

// Blocks a multiblock takes: Patchouli's and Modonomicon's "pattern" (layers of letters) with a
// "mapping" of each letter to a block.
export function parseMultiblock(id: string, node: unknown): MultiblockEntry | null {
  if (!node || typeof node !== 'object') return null
  const json = node as Record<string, unknown>
  const pattern = json.pattern
  const mapping = json.mapping
  if (!Array.isArray(pattern) || !mapping || typeof mapping !== 'object') return null
  const letters = new Map<string, number>()
  let height = 0
  let width = 0
  let depth = 0
  for (const layer of pattern) {
    if (!Array.isArray(layer)) continue
    height++
    depth = Math.max(depth, layer.length)
    for (const row of layer) {
      const line = str(row)
      width = Math.max(width, line.length)
      for (const letter of line) letters.set(letter, (letters.get(letter) ?? 0) + 1)
    }
  }
  const blocks: Record<string, number> = {}
  for (const [letter, value] of Object.entries(mapping as Record<string, unknown>)) {
    const block =
      typeof value === 'string'
        ? value.replace(/\[.*$/, '')
        : (idOf(value) ?? str((value as Record<string, unknown>)?.block).replace(/\[.*$/, ''))
    const count = letters.get(letter) ?? 0
    if (block && isId(block) && count) blocks[block] = (blocks[block] ?? 0) + count
  }
  if (!Object.keys(blocks).length) return null
  return { id, blocks, size: `${width}×${height}×${depth}` }
}

// AE2's guide (and GuideME's): Markdown pages with a little front matter.
export function parseMarkdownGuide(book: string, id: string, text: string): GuideEntry | null {
  const front = /^---\n([\s\S]*?)\n---\n?/.exec(text.replace(/\r\n?/g, '\n'))
  const body = front ? text.replace(/\r\n?/g, '\n').slice(front[0].length) : text
  const title =
    /^\s*title:\s*(.+)$/m
      .exec(front?.[1] ?? '')?.[1]
      .trim()
      .replace(/^["']|["']$/g, '') ??
    /^#\s+(.+)$/m.exec(body)?.[1].trim() ??
    ''
  if (!title) return null
  const entry: GuideEntry = {
    book,
    id,
    title,
    text: cleanText(body.replace(/^#+\s*/gm, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '')).slice(
      0,
      LIMITS.guideText
    ),
    items: [],
    recipes: [],
    multiblocks: [],
    format: 'Guide'
  }
  for (const match of (front?.[1] ?? '').matchAll(/([a-z0-9_.-]+:[a-z0-9_./-]+)/g)) {
    if (entry.items.length < 40) entry.items.push(match[1])
  }
  for (const match of body.matchAll(/(?:id|item|recipe)="([a-z0-9_.-]+:[a-z0-9_./-]+)"/g)) {
    if (entry.items.length < 40) entry.items.push(match[1])
  }
  return entry
}

// Immersive Engineering's manual: a title line, a subtitle line, then the text.
export function parseManualPage(book: string, id: string, text: string): GuideEntry | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const title = cleanText(lines[0] ?? '')
  if (!title) return null
  return {
    book,
    id,
    title,
    text: cleanText(
      lines
        .slice(1)
        .join('\n')
        .replace(/<&[^>]*>/g, '')
    ).slice(0, LIMITS.guideText),
    items: [],
    recipes: [],
    multiblocks: [],
    format: 'Manual'
  }
}

function langMap(text: string): Map<string, string> {
  const json = lenientJson(text)
  const map = new Map<string, string>()
  if (json && typeof json === 'object') {
    for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
      if (typeof v === 'string') map.set(k, v)
    }
  }
  return map
}

export type Kind =
  | { kind: 'meta'; loader: 'fabric' | 'quilt' | 'forge' | 'neoforge' }
  | { kind: 'manifest' }
  | { kind: 'lang'; local: boolean }
  | { kind: 'recipe'; id: string }
  | { kind: 'advancement'; id: string }
  | { kind: 'tag'; id: string }
  | { kind: 'patchouli'; book: string; id: string; local: boolean }
  | { kind: 'modonomicon'; book: string; id: string }
  | { kind: 'multiblock'; id: string }
  | { kind: 'markdown'; book: string; id: string }
  | { kind: 'manual'; book: string; id: string; local: boolean }
  | { kind: 'nested' }

// What a file in the jar is, from its path, or null for anything GameMate doesn't read.
export function classifyPath(path: string, language: string): Kind | null {
  if (path === 'fabric.mod.json') return { kind: 'meta', loader: 'fabric' }
  if (path === 'quilt.mod.json') return { kind: 'meta', loader: 'quilt' }
  if (path === 'META-INF/mods.toml') return { kind: 'meta', loader: 'forge' }
  if (path === 'META-INF/neoforge.mods.toml') return { kind: 'meta', loader: 'neoforge' }
  if (path === 'META-INF/MANIFEST.MF') return { kind: 'manifest' }
  if (/^META-INF\/(jars|jarjar)\/.+\.jar$/i.test(path)) return { kind: 'nested' }
  let m = /^assets\/([a-z0-9_.-]+)\/lang\/([a-z_]+)\.json$/.exec(path)
  if (m) {
    if (m[2] === 'en_us') return { kind: 'lang', local: false }
    return m[2] === language ? { kind: 'lang', local: true } : null
  }
  m = /^data\/([a-z0-9_.-]+)\/recipes?\/(.+)\.json$/.exec(path)
  if (m) return { kind: 'recipe', id: `${m[1]}:${m[2]}` }
  m = /^data\/([a-z0-9_.-]+)\/advancements?\/(.+)\.json$/.exec(path)
  // Recipe-unlock advancements (most of a mod's advancements) say nothing.
  if (m) return /^recipes\//.test(m[2]) ? null : { kind: 'advancement', id: `${m[1]}:${m[2]}` }
  m = /^data\/([a-z0-9_.-]+)\/tags\/items?\/(.+)\.json$/.exec(path)
  if (m) return { kind: 'tag', id: `${m[1]}:${m[2]}` }
  m =
    /^(?:assets|data)\/([a-z0-9_.-]+)\/patchouli_books\/([a-z0-9_.-]+)\/([a-z_]+)\/entries\/(.+)\.json$/.exec(
      path
    )
  if (m) {
    if (m[3] !== 'en_us' && m[3] !== language) return null
    return {
      kind: 'patchouli',
      book: `${m[1]}:${m[2]}`,
      id: `${m[1]}:${m[4]}`,
      local: m[3] !== 'en_us'
    }
  }
  m = /^data\/([a-z0-9_.-]+)\/modonomicon\/books\/([a-z0-9_.-]+)\/entries\/(.+)\.json$/.exec(path)
  if (m) return { kind: 'modonomicon', book: `${m[1]}:${m[2]}`, id: `${m[1]}:${m[3]}` }
  m = /^data\/([a-z0-9_.-]+)\/(?:modonomicon\/)?multiblocks\/(.+)\.json$/.exec(path)
  if (m) return { kind: 'multiblock', id: `${m[1]}:${m[2]}` }
  m = /^assets\/([a-z0-9_.-]+)\/(ae2guide|guides\/[a-z0-9_.-]+)\/(?!_)(.+)\.md$/.exec(path)
  if (m) return { kind: 'markdown', book: `${m[1]}:guide`, id: `${m[1]}:${m[3]}` }
  m = /^assets\/([a-z0-9_.-]+)\/manual\/([a-z_]+)\/(.+)\.txt$/.exec(path)
  if (m) {
    if (m[2] !== 'en_us' && m[2] !== language) return null
    return {
      kind: 'manual',
      book: `${m[1]}:manual`,
      id: `${m[1]}:${m[3]}`,
      local: m[2] !== 'en_us'
    }
  }
  return null
}

export interface ScanOptions {
  jar: string
  // Minecraft's name for the player's language ("de_de").
  language: string
  depth?: number
}

export type Scanned = Omit<JarIndex, 'v' | 'jar' | 'size' | 'mtime' | 'language'>

const empty = (): Scanned => ({
  mods: [],
  names: [],
  recipes: [],
  advancements: [],
  guides: [],
  multiblocks: [],
  tags: {},
  nested: [],
  problems: []
})

// Reads files as they come (from a jar, or a pack's own folders) and puts together what they
// say once all are read: most need the language files, which may come last.
export class ContentReader {
  readonly out = empty()
  readonly en = new Map<string, string>()
  readonly local = new Map<string, string>()
  private readonly metaTexts: {
    loader: 'fabric' | 'quilt' | 'forge' | 'neoforge'
    text: string
  }[] = []
  private jarVersion = ''
  private readonly later: { kind: Kind; text: string }[] = []

  // A text in the player's language, else in English, else the key itself.
  readonly t = (key: string): string => this.local.get(key) ?? this.en.get(key) ?? key

  add(name: string, kind: Kind, text: string): void {
    try {
      switch (kind.kind) {
        case 'meta':
          this.metaTexts.push({ loader: kind.loader, text })
          break
        case 'manifest':
          this.jarVersion = manifestVersion(text)
          break
        case 'lang':
          for (const [k, v] of langMap(text)) (kind.local ? this.local : this.en).set(k, v)
          break
        default:
          this.later.push({ kind, text })
      }
    } catch {
      this.out.problems.push(name)
    }
  }

  finish(): Scanned {
    const { out, t } = this
    for (const { loader, text } of this.metaTexts) {
      try {
        const metas =
          loader === 'fabric'
            ? fabricMeta(text)
            : loader === 'quilt'
              ? quiltMeta(text)
              : tomlMeta(text, loader, this.jarVersion)
        for (const meta of metas) if (!out.mods.some((m) => m.id === meta.id)) out.mods.push(meta)
      } catch {
        out.problems.push(`${loader} metadata`)
      }
    }
    out.names = namesFromLang(this.en, this.local)
    const localPages = new WeakSet<GuideEntry>()
    let localCount = 0
    for (const { kind, text } of this.later) {
      try {
        switch (kind.kind) {
          case 'recipe': {
            if (out.recipes.length >= LIMITS.recipes) break
            const recipe = parseRecipe(kind.id, text)
            if (recipe) out.recipes.push(recipe)
            break
          }
          case 'advancement': {
            if (out.advancements.length >= LIMITS.advancements) break
            const adv = parseAdvancement(kind.id, text, t)
            if (adv) out.advancements.push(adv)
            break
          }
          case 'tag': {
            const json = lenientJson(text) as { values?: unknown[] }
            const values = (json?.values ?? [])
              .map((v) => idOf(v))
              .filter((v): v is string => v !== null)
              .slice(0, LIMITS.tagValues)
            if (values.length) out.tags[kind.id] = values
            break
          }
          case 'patchouli':
          case 'modonomicon': {
            if (out.guides.length >= LIMITS.guides) break
            const format = kind.kind === 'patchouli' ? 'Patchouli' : 'Modonomicon'
            const parsed = parseGuideEntry(format, kind.book, kind.id, text, t)
            if (!parsed) break
            // The player's language replaces the English page of the same entry.
            if (kind.kind === 'patchouli' && kind.local) {
              localPages.add(parsed.entry)
              localCount++
            }
            out.guides.push(parsed.entry)
            out.multiblocks.push(...parsed.multiblocks)
            break
          }
          case 'multiblock': {
            if (out.multiblocks.length >= LIMITS.multiblocks) break
            const mb = parseMultiblock(kind.id, lenientJson(text))
            if (mb) out.multiblocks.push(mb)
            break
          }
          case 'markdown': {
            if (out.guides.length >= LIMITS.guides) break
            const page = parseMarkdownGuide(kind.book, kind.id, text)
            if (page) out.guides.push(page)
            break
          }
          case 'manual': {
            if (out.guides.length >= LIMITS.guides) break
            const page = parseManualPage(kind.book, kind.id, text)
            if (page) {
              if (kind.local) {
                localPages.add(page)
                localCount++
              }
              out.guides.push(page)
            }
            break
          }
        }
      } catch {
        if (out.problems.length < 20)
          out.problems.push(`${kind.kind} ${'id' in kind ? kind.id : ''}`)
      }
    }
    if (localCount) {
      // Where an entry is in both English and the player's language, keep the player's.
      const seen = new Map<string, GuideEntry>()
      for (const guide of out.guides) {
        if (!seen.has(guide.id) || localPages.has(guide)) seen.set(guide.id, guide)
      }
      out.guides = [...seen.values()]
    }
    return out
  }
}

// Everything GameMate reads from one jar (and the jars it bundles).
export async function scanJar(source: ZipSource, options: ScanOptions): Promise<Scanned> {
  const entries = await listEntries(source)
  const wanted: { entry: ZipEntry; kind: Kind }[] = []
  for (const entry of entries) {
    const kind = classifyPath(entry.name, options.language)
    if (kind) wanted.push({ entry, kind })
  }
  const byName = new Map(wanted.map((w) => [w.entry.name, w.kind]))
  const reader = new ContentReader()
  const nested: ZipEntry[] = []
  const failed = await readEntries(
    source,
    wanted.filter((w) => w.kind.kind !== 'nested').map((w) => w.entry),
    (entry, data) => reader.add(entry.name, byName.get(entry.name)!, data.toString('utf8'))
  )
  if (failed) reader.out.problems.push(`${failed} files unreadable`)
  for (const w of wanted) if (w.kind.kind === 'nested') nested.push(w.entry)
  const out = reader.finish()

  // Jars inside the jar: some mods bundle their parts. Only those with content are read.
  const depth = options.depth ?? 0
  if (depth === 0) {
    for (const entry of nested.slice(0, LIMITS.nestedJars)) {
      if (entry.size > LIMITS.nestedBytes) continue
      try {
        const data = await readEntry(source, entry, LIMITS.nestedBytes)
        if (!data) continue
        const inner = bufferSource(data)
        const innerEntries = await listEntries(inner)
        if (
          !innerEntries.some((e) => /^(assets\/[^/]+\/lang\/|data\/[^/]+\/recipes?\/)/.test(e.name))
        ) {
          continue
        }
        const scanned = await scanJar(inner, { ...options, depth: 1 })
        out.nested.push(entry.name.split('/').pop()!)
        for (const meta of scanned.mods)
          if (!out.mods.some((m) => m.id === meta.id)) out.mods.push(meta)
        out.names.push(...scanned.names)
        out.recipes.push(...scanned.recipes)
        out.advancements.push(...scanned.advancements)
        out.guides.push(...scanned.guides)
        out.multiblocks.push(...scanned.multiblocks)
        Object.assign(out.tags, scanned.tags)
      } catch {
        out.problems.push(`nested ${entry.name}`)
      }
    }
  }
  return out
}

// A jar's index entry, with the facts needed to know when it must be read again.
export function jarIndex(
  scanned: Scanned,
  jar: { name: string; size: number; mtime: number },
  language: string
): JarIndex {
  return { v: INDEX_FORMAT, jar: jar.name, size: jar.size, mtime: jar.mtime, language, ...scanned }
}

// For display: "Afrit Essence" for an id the index has no name for.
export const nameFromId = (id: string): string => titleCase(id.replace(/^#/, '').split(':').pop()!)

export type { ModMeta }

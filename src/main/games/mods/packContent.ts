// What a modpack itself adds, beyond its mods: its quests (FTB Quests), the names and texts in
// its KubeJS and datapack files, the things those define (NPCs such as StoneBlock's Echoes,
// bosses, gateways), its own guide pages, and names in its configs. No mod's wiki knows these:
// they exist only in the pack. Everything is someone else's data, read as text: scripts are never
// run, and every field is checked before it is used. Kept free of Electron: folders are given.
import { createHash } from 'crypto'
import { readdir, readFile, stat } from 'fs/promises'
import { join, relative } from 'path'
import {
  classifyPath,
  cleanText,
  ContentReader,
  idOf,
  isId,
  textOf,
  type Kind,
  type Scanned
} from './jarScan'
import { lenientJson } from './metadata'
import { parseSnbt } from './snbt'
import type { EntryType, PackContent, PackEntry, PackNamed } from './types'
import { fileSource, listEntries, readEntries } from './zip'

// The saved form: a pack's content saved in an older one is read again.
export const CONTENT_FORMAT = 1

// Limits, so an odd or huge pack can't fill the index.
const LIMITS = {
  files: 20_000,
  fileBytes: 6 * 1024 * 1024,
  zipBytes: 128 * 1024 * 1024,
  configFiles: 3_000,
  configFileBytes: 256 * 1024,
  configBytes: 16 * 1024 * 1024,
  configNames: 1_500,
  entries: 25_000,
  concepts: 4_000,
  text: 4_500,
  questText: 1_600
}

export interface PackFile {
  // Full path, and the path inside the pack with forward slashes (what answers name).
  path: string
  rel: string
  size: number
  mtime: number
}

export interface PackFiles {
  quests: PackFile[]
  // KubeJS assets, data and startup scripts, datapacks, and resource folders the pack loads.
  pack: PackFile[]
  config: PackFile[]
}

// Folders in datapacks that hold no names or texts worth reading (and recipes, which overrides.ts
// reads).
const SKIP_DATA =
  /^(structures?|worldgen|loot_tables?|loot_modifiers|recipes?|tags|functions?|predicates?|item_modifiers?|dimension|dimension_type|damage_type|data_maps|neoforge|forge|chat_type|painting_variant|lua|textures|models|blockstates|sounds|font|shaders|particles|atlases|geo|animations|ponder)$/

interface WalkOptions {
  limit: number
  maxBytes: number
  skip?: (folder: string, depth: number) => boolean
}

async function walk(
  dir: string,
  root: string,
  out: PackFile[],
  wanted: (name: string) => boolean,
  options: WalkOptions,
  depth = 0
): Promise<void> {
  if (depth > 12 || out.length >= options.limit) return
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  entries.sort((a, b) => (a.name < b.name ? -1 : 1))
  const files: string[] = []
  for (const entry of entries) {
    const path = join(dir, entry.name)
    // Links are left alone: they may lead out of the pack's folder.
    if (entry.isDirectory()) {
      if (!options.skip?.(entry.name, depth)) {
        await walk(path, root, out, wanted, options, depth + 1)
      }
    } else if (entry.isFile() && wanted(entry.name)) files.push(path)
  }
  const infos = await Promise.all(files.map((path) => stat(path).catch(() => null)))
  files.forEach((path, i) => {
    const info = infos[i]
    if (!info || info.size > options.maxBytes || out.length >= options.limit) return
    out.push({
      path,
      rel: relative(root, path).replace(/\\/g, '/'),
      size: info.size,
      mtime: Math.floor(info.mtimeMs)
    })
  })
}

// Configs of the launcher's look, of other tools and of what is read elsewhere.
const SKIP_CONFIG =
  /^(ftbquests|jei|emi|rei|roughlyenoughitems|fancymenu|openloader|paxi|drippyloadingscreen|worldedit|defaultconfigs|cache|backups?|spark|voicechat|bluemap|xaero|journeymap|kubejs)$/i

// Every file the pack's content is read from.
export async function listPackFiles(instance: string): Promise<PackFiles> {
  const quests: PackFile[] = []
  const pack: PackFile[] = []
  const config: PackFile[] = []
  const files = { limit: LIMITS.files, maxBytes: LIMITS.fileBytes }
  await walk(
    join(instance, 'config', 'ftbquests', 'quests'),
    instance,
    quests,
    // Newer FTB Quests versions write JSON5 instead of SNBT.
    (n) => /\.(snbt|json5?)$/.test(n),
    { ...files, skip: (name, depth) => depth === 0 && name !== 'lang' && name !== 'chapters' }
  )
  const content = {
    ...files,
    skip: (name: string) => SKIP_DATA.test(name) || name.startsWith('_')
  }
  const isContent = (name: string): boolean => /\.(json|md|txt)$/.test(name)
  for (const folder of ['kubejs/assets', 'kubejs/data', 'resources', 'patchouli_books']) {
    await walk(join(instance, folder), instance, pack, isContent, content)
  }
  await walk(join(instance, 'kubejs', 'startup_scripts'), instance, pack, (n) => /\.js$/.test(n), {
    limit: LIMITS.files,
    maxBytes: 1024 * 1024
  })
  for (const folder of [
    'datapacks',
    'global_packs/required_data',
    'global_packs/optional_data',
    'config/openloader/packs',
    'config/openloader/data',
    'config/openloader/resources',
    'config/paxi/datapacks',
    'config/paxi/resourcepacks'
  ]) {
    const dir = join(instance, folder)
    await walk(dir, instance, pack, isContent, content)
    await walk(dir, instance, pack, (n) => /\.zip$/i.test(n), {
      limit: LIMITS.files,
      maxBytes: LIMITS.zipBytes,
      skip: () => true
    })
  }
  await walk(
    join(instance, 'config'),
    instance,
    config,
    (n) => /\.(snbt|json5?|jsonc|toml|ya?ml)$/i.test(n),
    {
      limit: LIMITS.configFiles,
      maxBytes: LIMITS.configFileBytes,
      skip: (name) => SKIP_CONFIG.test(name)
    }
  )
  return { quests, pack, config }
}

export interface ContentPrints {
  pack: string
  quests: string
  config: string
}

// What each part was read from: when one of these changes, that part is read again. Quests use
// the pack's language files, so they follow them. Mods write their configs again at every start
// without changing them, so for those only the sizes count.
export function contentPrints(files: PackFiles, language: string): ContentPrints {
  const print = (list: PackFile[], times: boolean, ...more: string[]): string => {
    const hash = createHash('sha1').update([CONTENT_FORMAT, language, ...more].join('|'))
    for (const f of list) hash.update(`\n${f.rel}|${f.size}${times ? `|${f.mtime}` : ''}`)
    return hash.digest('hex').slice(0, 20)
  }
  const pack = print(files.pack, true)
  return {
    pack,
    quests: print(files.quests, true, pack),
    config: print(files.config, false)
  }
}

// ── Text ─────────────────────────────────────────────────────────────────────────────────────

// Quest text: FTB's "&6" colours, escaped "\&", pictures and page breaks, or a JSON text
// component, as plain text.
export function questText(raw: string, t: (key: string) => string = (k) => k): string {
  let text = raw.trim()
  if (/^\{(image|@|open_url)/.test(text)) return ''
  if (/^[[{]\s*["{]/.test(text)) {
    try {
      text = textOf(JSON.parse(text), t)
    } catch {
      // Not a text component after all.
    }
  }
  text = text.replace(/\{([a-z0-9_.-]+)\}/gi, (whole, key: string) => {
    const found = t(key)
    return found === key ? whole : found
  })
  // "\&" is a real "&": kept aside (as a character text can't hold) while colours are removed.
  const AND = String.fromCharCode(1)
  return cleanText(
    text
      .replace(/\\+&/g, AND)
      .replace(/&#[0-9a-f]{6}/gi, '')
      .replace(/&[0-9a-z]/g, '')
      .replaceAll(AND, '&')
      .replace(/\\\\/g, '\\')
  )
}

// A language key whose text is in no file read.
const isKey = (text: string): boolean => /^\{?[a-z0-9_:/-]+(\.[a-z0-9_:/-]+)+\}?$/i.test(text)
const isWordy = (text: string): boolean => /\p{L}{2}/u.test(text)

// A name rather than a sentence, a message or a setting.
const isName = (text: string): boolean =>
  text.length <= 60 &&
  isWordy(text) &&
  !/%[sd\d]|\{\d*\}|[.!?:;,…]$|[=<>|]/.test(text) &&
  /^["'“‘(\p{Lu}\p{N}\p{Lo}]/u.test(text) &&
  text.split(/\s+/).length <= 7

// ── Quests ───────────────────────────────────────────────────────────────────────────────────

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.map(record).filter((v): v is Record<string, unknown> => v !== null)
    : []
const strings = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : Array.isArray(value)
      ? value.filter((v): v is string => typeof v === 'string')
      : []

// The item or mob a task or reward is about (its id), or ''.
const aboutId = (node: Record<string, unknown>): string =>
  idOf(node.item) ?? (isId(node.entity) ? node.entity : '')

// FTB Quests' chapters. Newer packs keep titles and descriptions in lang/<language>.snbt, by each
// quest's id; older ones in the quest itself, or as {key} in the pack's language files.
export async function readQuests(
  files: PackFile[],
  language: string,
  t: (key: string) => string,
  problems: string[],
  // The English texts, when `t` gives the player's language.
  inEnglish: (key: string) => string = t
): Promise<PackEntry[]> {
  const english = new Map<string, string[]>()
  const local = new Map<string, string[]>()
  for (const file of files) {
    const code = /\/quests\/lang\/([a-z_]+)(?:\.(?:snbt|json5?)$|\/)/.exec(file.rel)?.[1]
    if (!code || (code !== 'en_us' && code !== language)) continue
    try {
      const all = record(parseSnbt(await readFile(file.path, 'utf8')))
      const into = code === 'en_us' ? english : local
      for (const [key, value] of Object.entries(all ?? {})) into.set(key, strings(value))
    } catch {
      problems.push(file.rel)
    }
  }
  const out: PackEntry[] = []
  for (const file of files) {
    if (!/\/quests\/chapters\//.test(file.rel)) continue
    let chapter: Record<string, unknown> | null
    try {
      chapter = record(parseSnbt(await readFile(file.path, 'utf8')))
    } catch {
      problems.push(file.rel)
      continue
    }
    if (!chapter) continue
    // A field's text: the player's language, English, or what the quest itself holds.
    const text = (
      kind: string,
      node: Record<string, unknown>,
      field: string,
      own: string,
      onlyEnglish = false
    ): string => {
      const key = `${kind}.${String(node.id ?? '')}.${field}`
      const lines = (onlyEnglish ? undefined : local.get(key)) ?? english.get(key)
      return (lines ?? strings(node[own]))
        .map((line) => questText(line, onlyEnglish ? inEnglish : t))
        .filter((line) => line && !isKey(line))
        .join('\n')
    }
    const title = (
      kind: string,
      node: Record<string, unknown>
    ): { title: string; local?: string } => {
      const plain = text(kind, node, 'title', 'title', true)
      const own = text(kind, node, 'title', 'title')
      return { title: plain || own, ...(own && plain && own !== plain ? { local: own } : {}) }
    }
    const chapterName = title('chapter', chapter)
    const group = chapterName.local ?? chapterName.title
    const quests: { id: string; entry: PackEntry; needs: string[] }[] = []
    for (const quest of records(chapter.quests)) {
      if (out.length + quests.length >= LIMITS.entries) break
      const tasks = records(quest.tasks)
      const name = title('quest', quest)
      const taskNames = tasks.map((task) => title('task', task).title).filter(Boolean)
      const items = [...new Set(tasks.map(aboutId).filter(Boolean))].slice(0, 12)
      const rewards = [...new Set(records(quest.rewards).map(aboutId).filter(Boolean))].slice(0, 8)
      // Without a title of its own, the game shows the first task's: its name, or its item's
      // (filled in by assembleContent, which knows the items' names).
      if (!name.title && taskNames.length) name.title = taskNames.shift()!
      if (!name.title && !items.length) continue
      const parts = [
        text('quest', quest, 'quest_subtitle', 'subtitle'),
        text('quest', quest, 'quest_desc', 'description'),
        taskNames.length ? `Tasks: ${[...new Set(taskNames)].slice(0, 12).join('; ')}` : ''
      ].filter(Boolean)
      const id = String(quest.id ?? '')
      quests.push({
        id,
        needs: strings(quest.dependencies),
        entry: {
          type: 'quest',
          id: `quest:${id}`,
          ...name,
          text: parts.join('\n').slice(0, LIMITS.questText),
          from: 'quests',
          source: file.rel,
          ...(group ? { group } : {}),
          ...(items.length ? { items } : {}),
          ...(rewards.length ? { rewards } : {})
        }
      })
    }
    const byId = new Map(quests.map((q) => [q.id, q.entry]))
    for (const { entry, needs } of quests) {
      const after = needs
        .map((id) => byId.get(id)?.title ?? '')
        .filter(Boolean)
        .slice(0, 4)
      if (after.length) entry.after = after
      out.push(entry)
    }
    if (chapterName.title) {
      const list = [...new Set(quests.map((q) => q.entry.title).filter(Boolean))]
      out.push({
        type: 'chapter',
        id: `chapter:${String(chapter.id ?? file.rel)}`,
        ...chapterName,
        text: [
          text('chapter', chapter, 'chapter_subtitle', 'subtitle'),
          list.length ? `Its quests: ${list.slice(0, 40).join('; ')}` : ''
        ]
          .filter(Boolean)
          .join('\n')
          .slice(0, LIMITS.questText),
        from: 'quests',
        source: file.rel
      })
    }
  }
  return out
}

// ── Things the pack defines ──────────────────────────────────────────────────────────────────

const TITLE_KEYS = ['title', 'name', 'display_name', 'displayName']
const TEXT_KEYS = /^(title|name|display_?name|text|description|desc|lore|subtitle|tooltip|label)$/i

// What a defined thing is, from the folder its mod reads it from ("ftbechoes/echo_definitions").
function definitionType(path: string): EntryType {
  if (/echo|npc|villager|trader|dialog|character/.test(path)) return 'npc'
  if (/invader|elite|boss|mob|monster|creature|entit/.test(path)) return 'entity'
  return 'concept'
}

// Every text a definition shows, in order, with short names under the list they are in
// ("shop unlock: Train Set, Router"). Language keys are looked up; one without a text is left out.
export function definitionText(
  node: unknown,
  t: (key: string) => string,
  used: Set<string>
): string {
  const lines: string[] = []
  const seen = new Set<string>()
  let section = ''
  let short: string[] = []
  const flush = (): void => {
    if (short.length) lines.push(`${section}: ${short.join(', ')}`)
    short = []
  }
  const say = (raw: string, under: string): void => {
    const text = cleanText(raw)
    const id: boolean = isId(text)
    if (!text || !isWordy(text) || isKey(text) || id || seen.has(text)) return
    seen.add(text)
    if (under && text.length <= 40 && !/[.!?]$/.test(text)) {
      if (under !== section) {
        flush()
        section = under
      }
      if (short.length < 40) short.push(text)
      return
    }
    flush()
    lines.push(text)
  }
  const look = (key: string, under: string): boolean => {
    const found = t(key)
    if (found === key) return false
    used.add(key)
    say(found, under)
    return true
  }
  const visit = (value: unknown, key: string, under: string, depth: number): void => {
    if (depth > 14 || lines.length > 200) return
    if (typeof value === 'string') {
      if (TEXT_KEYS.test(key) && !look(value, under)) say(value, under)
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, key, under, depth + 1)
      return
    }
    const object = record(value)
    if (!object) return
    if (typeof object.translate === 'string') {
      if (!look(object.translate, under) && typeof object.fallback === 'string') {
        say(object.fallback, under)
      }
      return
    }
    for (const [k, v] of Object.entries(object)) {
      const list = Array.isArray(v) && !TEXT_KEYS.test(k)
      visit(v, k, list ? k.replace(/[_-]+/g, ' ').toLowerCase() : under, depth + 1)
    }
  }
  visit(node, '', '', 0)
  flush()
  return lines.join('\n').slice(0, LIMITS.text)
}

// A datapack file that names something ("title" or "name" at its top), or null.
export function parseDefinition(
  path: string,
  text: string,
  t: (key: string) => string,
  used: Set<string>,
  inEnglish: (key: string) => string = t
): Omit<PackEntry, 'source' | 'from'> | null {
  const m = /^data\/([a-z0-9_.-]+)\/(.+)\/([^/]+)\.json$/.exec(path)
  const json = m ? record(lenientJson(text)) : null
  if (!m || !json) return null
  const named = (lookup: (key: string) => string): string =>
    TITLE_KEYS.map((key) => cleanText(textOf(json[key], lookup))).find(
      (name) => name.length > 1 && name.length <= 90 && isWordy(name) && !isKey(name) && !isId(name)
    ) ?? ''
  const own = named(t)
  const title = named(inEnglish) || own
  if (!title) return null
  const body = definitionText(json, t, used)
  return {
    type: definitionType(`${m[1]}/${m[2]}`),
    id: `${m[1]}:${m[3]}`,
    title,
    ...(own && own !== title ? { local: own } : {}),
    text: body === title || body === own ? '' : body
  }
}

// Texts of the screens, messages and questions a pack shows, rather than names of things.
const NOT_A_THING =
  /(^|[._])(gui|screen|button|config|keys?|keybind|messages?|errors?|death|commands?|subtitles|tooltips?|jei|emi|rei|chat|options|trivia|answer|question|notification|hint|display|feedback|warning|toast|attribute|curios|itemgroup|creativetab)([._]|$)/i
const TITLE_END = /\.(title|name)$/
const DESC_END = ['desc', 'description', 'lore', 'text', 'info', 'subtitle', 'summary']

// Names in the pack's own language files that belong to nothing else read: places, modules,
// characters. A name's other texts ("x.lore1" for "x.title", "x.description") come with it.
export function conceptsFromLang(
  en: Map<string, string>,
  local: Map<string, string>,
  skip: (key: string) => boolean
): Omit<PackEntry, 'source' | 'from'>[] {
  const out: Omit<PackEntry, 'source' | 'from'>[] = []
  const keys = [...en.keys()].sort()
  // Keys by what is before their last part, for the texts below a title.
  const below = new Map<string, string[]>()
  for (const key of keys) {
    const parts = key.split('.')
    for (let n = 2; n < parts.length; n++) {
      const base = parts.slice(0, n).join('.')
      const list = below.get(base)
      if (list) list.push(key)
      else below.set(base, [key])
    }
  }
  for (const key of keys) {
    if (out.length >= LIMITS.concepts) break
    if (skip(key) || NOT_A_THING.test(key) || DESC_END.some((d) => key.endsWith(`.${d}`))) continue
    const title = cleanText(en.get(key)!)
    if (!isName(title)) continue
    const base = key.replace(TITLE_END, '')
    const around = TITLE_END.test(key)
      ? (below.get(base) ?? []).slice(0, 80)
      : DESC_END.map((d) => `${base}.${d}`)
    const texts = new Set<string>()
    for (const k of around) {
      const text = cleanText(local.get(k) ?? en.get(k) ?? '')
      if (k !== key && text.length > 12) texts.add(text)
    }
    const own = local.get(key)
    out.push({
      type: 'concept',
      id: key,
      title,
      ...(own && own !== en.get(key) ? { local: cleanText(own) } : {}),
      text: [...texts].join('\n').slice(0, LIMITS.text)
    })
  }
  return out
}

// Items a KubeJS script adds with a name: event.create('x').displayName('X'). Read as text.
export function namesFromScript(text: string): { id: string; name: string }[] {
  const out: { id: string; name: string }[] = []
  const creates = [...text.matchAll(/\.create\(\s*(['"`])([a-z0-9_.:/-]{1,120})\1/g)]
  creates.forEach((m, i) => {
    const chain = text.slice(
      m.index,
      Math.min(creates[i + 1]?.index ?? text.length, m.index + 1_500)
    )
    const name =
      /\.displayName\(\s*(?:Text\.[a-zA-Z]+\(\s*)?(?:'([^'\n]{1,120})'|"([^"\n]{1,120})"|`([^`\n]{1,120})`)/.exec(
        chain
      )
    const shown = name?.[1] ?? name?.[2] ?? name?.[3]
    if (!shown || shown.includes('${')) return
    out.push({ id: m[2].includes(':') ? m[2] : `kubejs:${m[2]}`, name: cleanText(shown) })
  })
  return out
}

export interface PackPart {
  entries: PackEntry[]
  names: PackNamed[]
  guides: Scanned['guides']
  advancements: Scanned['advancements']
  multiblocks: Scanned['multiblocks']
  // The pack's language texts quests refer to ("{ftbquests.chapter.x.title}").
  questTexts: Record<string, string>
  // The same in the player's language, where the pack has them.
  questTextsLocal: Record<string, string>
}

// Read from jars only, or by overrides.ts.
const NOT_READ = new Set<Kind['kind']>(['recipe', 'meta', 'manifest', 'nested', 'tag'])

const isDefinition = (path: string): boolean =>
  /^data\/[^/]+\/.+\.json$/.test(path) && !path.split('/').some((part) => SKIP_DATA.test(part))

// KubeJS's folders, datapacks and resource folders: names, guide pages, advancements, and the
// things they define.
async function readPackFolders(
  files: PackFile[],
  language: string,
  problems: string[]
): Promise<PackPart> {
  const reader = new ContentReader()
  const definitions: { rel: string; path: string; text: string }[] = []
  const names: PackNamed[] = []
  // Each namespace's English language file, to say where a name is from.
  const langFiles = new Map<string, string>()
  const take = (rel: string, path: string, text: string): void => {
    const kind = classifyPath(path, language)
    if (kind) {
      if (NOT_READ.has(kind.kind)) return
      if (kind.kind === 'lang' && !kind.local) langFiles.set(path.split('/')[1], rel)
      reader.add(rel, kind, text)
    } else if (isDefinition(path) && definitions.length < LIMITS.entries) {
      definitions.push({ rel, path, text })
    }
  }
  for (const file of files) {
    if (file.rel.endsWith('.js')) {
      const text = await readFile(file.path, 'utf8').catch(() => '')
      for (const { id, name } of namesFromScript(text)) {
        names.push({ type: 'item', id, name, source: file.rel, from: 'scripts' })
      }
    } else if (/\.zip$/i.test(file.rel)) {
      const source = await fileSource(file.path).catch(() => null)
      if (!source) continue
      try {
        const wanted = (await listEntries(source)).filter((e) => {
          if (e.size > LIMITS.fileBytes) return false
          const kind = classifyPath(e.name, language)
          return kind ? !NOT_READ.has(kind.kind) : isDefinition(e.name)
        })
        await readEntries(source, wanted.slice(0, LIMITS.files), (entry, data) =>
          take(file.rel, entry.name, data.toString('utf8'))
        )
      } catch {
        problems.push(file.rel)
      } finally {
        await source.close?.()
      }
    } else {
      // "kubejs/assets/ftb/lang/en_us.json" → "assets/ftb/lang/en_us.json"
      const path = /(?:^|\/)((?:assets|data)\/.+)$/.exec(file.rel)?.[1]
      if (path) take(file.rel, path, await readFile(file.path, 'utf8').catch(() => ''))
    }
  }
  const scanned = reader.finish()
  const { en, local, t } = reader
  problems.push(...scanned.problems)
  const anyLang = [...langFiles.values()][0] ?? ''
  for (const name of scanned.names) {
    // Concepts are found again below, with every text that belongs to them.
    if (name.type === 'concept') continue
    const source = langFiles.get(name.id.split(':')[0]) ?? anyLang
    names.push({ ...name, source, from: 'lang' })
  }
  const entries: PackEntry[] = []
  const used = new Set<string>()
  for (const { rel, path, text } of definitions) {
    try {
      const found = parseDefinition(path, text, t, used, (key) => en.get(key) ?? t(key))
      // Left over from trying things out ("test_echo1").
      if (found && !/:test(_|\d|$)/.test(found.id)) {
        entries.push({ ...found, from: 'data', source: rel })
      }
    } catch {
      if (problems.length < 60) problems.push(rel)
    }
  }
  const defined = new Set(entries.map((e) => e.title.toLowerCase()))
  const concepts = conceptsFromLang(
    en,
    local,
    (key) =>
      used.has(key) ||
      /^(item|block|entity|effect|enchantment|biome|advancements?|ftbquests)\./.test(key) ||
      defined.has(cleanText(en.get(key)!).toLowerCase())
  )
  for (const concept of concepts) {
    const ns = concept.id.split('.').slice(0, 2)
    const source = langFiles.get(ns[0]) ?? langFiles.get(ns[1]) ?? anyLang
    entries.push({ ...concept, from: 'lang', source })
  }
  const questTexts: Record<string, string> = {}
  const questTextsLocal: Record<string, string> = {}
  for (const [key, value] of en) {
    if (/quest|chapter/.test(key)) {
      questTexts[key] = value
      const own = local.get(key)
      if (own && own !== value) questTextsLocal[key] = own
    }
  }
  return {
    entries,
    names,
    guides: scanned.guides,
    advancements: scanned.advancements,
    multiblocks: scanned.multiblocks,
    questTexts,
    questTextsLocal
  }
}

// ── Configs ──────────────────────────────────────────────────────────────────────────────────

// Names in configs: only the name and the file are kept, never a setting's value, since configs
// can hold addresses and keys.
export function namesFromConfig(text: string): string[] {
  const out = new Set<string>()
  for (const m of text.matchAll(
    /\b(?:title|name|display_?name|label)["']?\s*[:=]\s*(?:"((?:\\.|[^"\\\n]){3,80})"|'([^'\n]{3,80})')/gi
  )) {
    const name = questText((m[1] ?? m[2]).replace(/\\(["'])/g, '$1'))
    // Two words or more: single words in configs are nearly always settings.
    if (isName(name) && /\s/.test(name) && !/[/\\@{}[\]_]|https?:/.test(name)) out.add(name)
  }
  return [...out]
}

async function readConfigs(files: PackFile[]): Promise<PackEntry[]> {
  const out: PackEntry[] = []
  const seen = new Set<string>()
  let bytes = 0
  for (const file of files) {
    if (bytes > LIMITS.configBytes || out.length >= LIMITS.configNames) break
    bytes += file.size
    const text = await readFile(file.path, 'utf8').catch(() => '')
    for (const title of namesFromConfig(text)) {
      const key = title.toLowerCase()
      if (seen.has(key) || out.length >= LIMITS.configNames) continue
      seen.add(key)
      out.push({
        type: 'concept',
        id: `config:${file.rel}#${out.length}`,
        title,
        text: '',
        from: 'config',
        source: file.rel
      })
    }
  }
  return out
}

// ── The pack ─────────────────────────────────────────────────────────────────────────────────

// The pack's own name and version, from CurseForge's or Modrinth's files.
export async function packIdentity(instance: string): Promise<{ name: string; version: string }> {
  const json = async (file: string): Promise<Record<string, unknown> | null> => {
    try {
      const text = await readFile(join(instance, file), 'utf8')
      return record(JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text))
    } catch {
      return null
    }
  }
  const str = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 120) : '')
  const own = await json('manifest.json')
  const launcher = await json('minecraftinstance.json')
  const inner = record(launcher?.manifest)
  const modrinth = await json('modrinth.index.json')
  return {
    name: str(launcher?.name) || str(own?.name) || str(inner?.name) || str(modrinth?.name),
    version: str(inner?.version) || str(own?.version) || str(modrinth?.versionId)
  }
}

export interface SavedContent {
  v: number
  prints: ContentPrints
  pack: PackPart
  quests: PackEntry[]
  config: PackEntry[]
  problems: string[]
}

// Reads the parts of the pack's content whose files changed since `saved`, and keeps the rest.
export async function readPackContent(
  instance: string,
  language: string,
  saved: SavedContent | null
): Promise<{ saved: SavedContent; changed: boolean }> {
  const files = await listPackFiles(instance)
  const prints = contentPrints(files, language)
  const old = saved?.v === CONTENT_FORMAT ? saved : null
  const problems: string[] = []
  const pack =
    old?.prints.pack === prints.pack
      ? old.pack
      : await readPackFolders(files.pack, language, problems)
  const quests =
    old?.prints.quests === prints.quests
      ? old.quests
      : await readQuests(
          files.quests,
          language,
          (key) => pack.questTextsLocal[key] ?? pack.questTexts[key] ?? key,
          problems,
          (key) => pack.questTexts[key] ?? key
        )
  const config = old?.prints.config === prints.config ? old.config : await readConfigs(files.config)
  return {
    saved: { v: CONTENT_FORMAT, prints, pack, quests, config, problems: problems.slice(0, 60) },
    changed: !old || old.pack !== pack || old.quests !== quests || old.config !== config
  }
}

// Puts the parts together for searching: quests without a title get their item's name, and names
// already known (the mods' own, above all) aren't repeated from configs.
export function assembleContent(
  saved: SavedContent,
  identity: { name: string; version: string },
  nameOf: (id: string) => string | null,
  modNames: string[] = []
): PackContent {
  const entries: PackEntry[] = []
  for (const entry of [...saved.pack.entries, ...saved.quests]) {
    const title = entry.title || nameOf(entry.items?.[0] ?? '')
    if (title) entries.push(entry.title ? entry : { ...entry, title })
  }
  const plain = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const known = new Set([...entries.map((e) => e.title), ...modNames].map(plain))
  entries.push(...saved.config.filter((e) => !known.has(plain(e.title))))
  return { ...identity, entries, problems: saved.problems }
}

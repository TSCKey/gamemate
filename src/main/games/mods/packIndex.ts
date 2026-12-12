// Builds and saves the index of a modpack's mods. Each jar's index is saved on its own, so after
// an update only the jars that changed (by size or date) are read again; the pack's summary (the
// names, guide pages and recipes that search needs) is built from them and saved too. The full
// details of a recipe are read back from the jar's saved index only when an answer needs them.
// Kept free of Electron: the folders are given.
import { createHash } from 'crypto'
import { createReadStream } from 'fs'
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'fs/promises'
import { basename, join } from 'path'
import { jarIndex, scanJar } from './jarScan'
import { noOverrides, readOverrides, type Overrides } from './overrides'
import type {
  AdvancementEntry,
  GuideEntry,
  JarIndex,
  ModLinks,
  ModMeta,
  MultiblockEntry,
  NameEntry,
  PackContent,
  PackOrigin
} from './types'
import { INDEX_FORMAT, PACK_FORMAT } from './types'
import {
  assembleContent,
  contentPrints,
  listPackFiles,
  packIdentity,
  readPackContent,
  type ContentPrints,
  type SavedContent
} from './packContent'
import { fileSource } from './zip'

// What the launcher knows about a jar: CurseForge's instance file names each mod's project, its
// page and its wiki; a Modrinth pack's index names each file's project.
export interface LauncherInfo {
  name?: string
  projectId?: number | string
  site?: 'curseforge' | 'modrinth'
  url?: string
  wiki?: string
  issues?: string
  fileName?: string
}

export interface PackMod extends ModMeta {
  // Index into PackSummary.jars.
  jar: number
  launcher?: LauncherInfo
}

export interface PackJar {
  file: string
  // The saved jar index's file name.
  cache: string
  sha1?: string
}

export interface PackSummary {
  v: number
  instance: string
  language: string
  builtAt: number
  buildMs: number
  jars: PackJar[]
  mods: PackMod[]
  // A jar of -1: from the pack's own files (KubeJS, datapacks), named in `source`.
  names: (NameEntry & { jar: number; source?: string; from?: PackOrigin })[]
  guides: (GuideEntry & { jar: number })[]
  advancements: (AdvancementEntry & { jar: number })[]
  multiblocks: (MultiblockEntry & { jar: number })[]
  // One line per recipe: "jar\tindex\ttype\tresult\tid\tinputs…\tmentions…", searched as text (a
  // big string is much smaller in memory than an object per recipe).
  recipeLines: string
  recipeCount: number
  tags: Record<string, string[]>
  overrides: Overrides
  // What the pack itself defines: quests, NPCs, places.
  content: PackContent
  // Jars that couldn't be read at all.
  failed: string[]
}

export interface BuildOptions {
  instance: string
  // Where jar indexes and pack summaries are saved.
  cacheDir: string
  // Minecraft's language code ("de_de").
  language: string
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
  // Also work out each jar's SHA-1 (for Modrinth's lookup by file); saved with the jar.
  hashes?: boolean
  // Saved data past this is removed, oldest first.
  maxCacheBytes?: number
  // A pause between jars, so a big pack doesn't keep a processor core busy next to a game.
  pauseMs?: number
}

const jarDir = (cacheDir: string): string => join(cacheDir, 'jars')
const packKey = (instance: string): string =>
  createHash('sha1').update(instance.toLowerCase()).digest('hex').slice(0, 16)
const packFile = (cacheDir: string, instance: string): string =>
  join(cacheDir, `pack-${packKey(instance)}.json`)
const contentFile = (cacheDir: string, instance: string): string =>
  join(cacheDir, `pack-${packKey(instance)}.content.json`)
const manifestFile = (cacheDir: string, instance: string): string =>
  join(cacheDir, `pack-${packKey(instance)}.jars.json`)

export function jarCacheName(
  jar: { name: string; size: number; mtime: number },
  language: string
): string {
  return `${createHash('sha1')
    .update(`${INDEX_FORMAT}|${language}|${jar.name}|${jar.size}|${Math.floor(jar.mtime)}`)
    .digest('hex')
    .slice(0, 24)}.json`
}

async function writeAtomic(path: string, text: string): Promise<void> {
  const temp = `${path}.${process.pid}.tmp`
  await writeFile(temp, text)
  await rename(temp, path)
}

export async function readJson<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T
  } catch {
    return null
  }
}

function sha1Of(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha1')
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')))
  })
}

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

// CurseForge's minecraftinstance.json, by jar file name.
export async function launcherInfo(instance: string): Promise<Map<string, LauncherInfo>> {
  const out = new Map<string, LauncherInfo>()
  const text = await readFile(join(instance, 'minecraftinstance.json'), 'utf8').catch(() => '')
  if (text) {
    try {
      const json = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) as {
        installedAddons?: {
          name?: string
          addonID?: number
          webSiteURL?: string
          wikiURL?: string
          issuesURL?: string
          fileNameOnDisk?: string
          installedFile?: { fileNameOnDisk?: string; fileName?: string; projectId?: number }
        }[]
      }
      for (const addon of json.installedAddons ?? []) {
        const file = addon.installedFile?.fileNameOnDisk ?? addon.fileNameOnDisk
        if (!file) continue
        const link = (u?: string): string | undefined =>
          u && /^https:\/\//.test(u) ? u : undefined
        out.set(file, {
          name: addon.name,
          projectId: addon.addonID ?? addon.installedFile?.projectId,
          site: 'curseforge',
          url: link(addon.webSiteURL),
          wiki: link(addon.wikiURL),
          issues: link(addon.issuesURL),
          fileName: addon.installedFile?.fileName
        })
      }
    } catch {
      // A damaged instance file: the jars still say what they are.
    }
  }
  // A Modrinth pack (modrinth.index.json, as in a .mrpack): each file's project from its
  // download address ("cdn.modrinth.com/data/<project>/versions/…").
  const modrinth = await readJson<{ files?: { path?: string; downloads?: string[] }[] }>(
    join(instance, 'modrinth.index.json')
  )
  for (const file of modrinth?.files ?? []) {
    if (!file.path?.startsWith('mods/')) continue
    const project = /cdn\.modrinth\.com\/data\/([A-Za-z0-9]+)\//.exec(
      file.downloads?.[0] ?? ''
    )?.[1]
    if (!project) continue
    out.set(basename(file.path), {
      projectId: project,
      site: 'modrinth',
      url: `https://modrinth.com/mod/${project}`
    })
  }
  return out
}

function recipeLine(jar: number, index: number, r: JarIndex['recipes'][number]): string {
  const inputs = [...new Set(r.inputs)].join(' ')
  const mentions = [...new Set(r.mentions)].join(' ')
  // Tabs and line breaks can't be in ids; anything odd is dropped.
  return `${jar}\t${index}\t${r.type}\t${r.result ?? ''}\t${r.id}\t${inputs}\t${mentions}`.replace(
    /[\r\n]/g,
    ' '
  )
}

// Builds (or brings up to date) the index of the pack in `instance`.
export async function buildPackIndex(options: BuildOptions): Promise<PackSummary> {
  const started = Date.now()
  const { instance, cacheDir, language, signal } = options
  await mkdir(jarDir(cacheDir), { recursive: true })
  const modsDir = join(instance, 'mods')
  const files = (await readdir(modsDir).catch(() => [] as string[]))
    .filter((f) => f.toLowerCase().endsWith('.jar'))
    .sort()
  const launcher = await launcherInfo(instance)
  const summary: PackSummary = {
    v: PACK_FORMAT,
    instance,
    language,
    builtAt: Date.now(),
    buildMs: 0,
    jars: [],
    mods: [],
    names: [],
    guides: [],
    advancements: [],
    multiblocks: [],
    recipeLines: '',
    recipeCount: 0,
    tags: {},
    overrides: noOverrides(),
    content: { name: '', version: '', entries: [], problems: [] },
    failed: []
  }
  const lines: string[] = []
  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) throw signal.reason
    options.onProgress?.(i, files.length)
    const file = files[i]
    const path = join(modsDir, file)
    const info = await stat(path).catch(() => null)
    if (!info) continue
    const meta = { name: file, size: info.size, mtime: info.mtimeMs }
    const cache = jarCacheName(meta, language)
    const cachePath = join(jarDir(cacheDir), cache)
    let index = await readJson<JarIndex>(cachePath)
    if (!index || index.v !== INDEX_FORMAT) {
      const source = await fileSource(path).catch(() => null)
      if (!source) {
        summary.failed.push(file)
        continue
      }
      try {
        index = jarIndex(await scanJar(source, { jar: file, language }), meta, language)
      } catch (error) {
        // Not a jar GameMate can read (damaged, or not a zip at all): logged by name, skipped.
        summary.failed.push(`${file}: ${error instanceof Error ? error.message : 'unreadable'}`)
        continue
      } finally {
        await source.close?.()
      }
      if (options.hashes) index.sha1 = await sha1Of(path).catch(() => undefined)
      await writeAtomic(cachePath, JSON.stringify(index))
      if (options.pauseMs) await pause(options.pauseMs)
    } else if (options.hashes && !index.sha1) {
      index.sha1 = await sha1Of(path).catch(() => undefined)
      if (index.sha1) await writeAtomic(cachePath, JSON.stringify(index))
    }
    const jar = summary.jars.length
    summary.jars.push({ file, cache, ...(index.sha1 ? { sha1: index.sha1 } : {}) })
    const known = launcher.get(file)
    const mods: ModMeta[] = index.mods.length
      ? index.mods
      : [
          {
            id: file.replace(/\.jar$/i, ''),
            name: known?.name ?? file,
            version: '',
            description: '',
            links: {},
            loader: ''
          }
        ]
    for (const mod of mods) {
      summary.mods.push({ ...mod, jar, ...(known ? { launcher: known } : {}) })
    }
    for (const n of index.names) summary.names.push({ ...n, jar })
    for (const g of index.guides) summary.guides.push({ ...g, jar })
    for (const a of index.advancements) summary.advancements.push({ ...a, jar })
    for (const m of index.multiblocks) summary.multiblocks.push({ ...m, jar })
    for (const [tag, values] of Object.entries(index.tags)) {
      const list = (summary.tags[tag] ??= [])
      for (const v of values) if (list.length < 60 && !list.includes(v)) list.push(v)
    }
    index.recipes.forEach((r, k) => lines.push(recipeLine(jar, k, r)))
  }
  options.onProgress?.(files.length, files.length)
  summary.overrides = await readOverrides(instance)
  const content = await addPackContent(summary, cacheDir)
  summary.recipeLines = lines.join('\n')
  summary.recipeCount = lines.length
  summary.buildMs = Date.now() - started
  await writeAtomic(packFile(cacheDir, instance), JSON.stringify(summary))
  const manifest: PackManifest = {
    v: summary.v,
    instance,
    language,
    builtAt: summary.builtAt,
    buildMs: summary.buildMs,
    jars: summary.jars,
    failed: summary.failed,
    mods: summary.mods.length,
    content
  }
  await writeAtomic(manifestFile(cacheDir, instance), JSON.stringify(manifest))
  await pruneCache(cacheDir, summary, options.maxCacheBytes ?? 400 * 1024 * 1024)
  return summary
}

// The pack's own content, read where its files changed and joined to the mods' names and guides.
async function addPackContent(summary: PackSummary, cacheDir: string): Promise<ContentPrints> {
  const { instance, language } = summary
  const file = contentFile(cacheDir, instance)
  const { saved, changed } = await readPackContent(
    instance,
    language,
    await readJson<SavedContent>(file)
  )
  if (changed) await writeAtomic(file, JSON.stringify(saved))
  const { names, guides, advancements, multiblocks } = saved.pack
  if (names.length) {
    // A pack can rename a mod's things: its name is the one the player sees.
    const own = new Map(names.map((n) => [n.id, n]))
    summary.names = summary.names.filter((n) => !own.has(n.id))
    for (const name of own.values()) summary.names.push({ ...name, jar: -1 })
  }
  for (const guide of guides) summary.guides.push({ ...guide, jar: -1 })
  for (const advancement of advancements) summary.advancements.push({ ...advancement, jar: -1 })
  for (const multiblock of multiblocks) summary.multiblocks.push({ ...multiblock, jar: -1 })
  const byId = new Map(summary.names.map((n) => [n.id, n.name]))
  summary.content = assembleContent(
    saved,
    await packIdentity(instance),
    (id) => byId.get(id) ?? null,
    summary.mods.flatMap((m) => [m.name, m.launcher?.name ?? ''])
  )
  return saved.prints
}

// The saved summary of a pack, or null when it was never built (or is from an older format).
export async function loadPackSummary(
  cacheDir: string,
  instance: string
): Promise<PackSummary | null> {
  const summary = await readJson<PackSummary>(packFile(cacheDir, instance))
  return summary?.v === PACK_FORMAT ? summary : null
}

// What the pack's index was built from, saved on its own: checking whether the jars changed (or
// showing the status in Settings) then doesn't load the whole index into memory.
export type PackManifest = Pick<
  PackSummary,
  'v' | 'instance' | 'language' | 'builtAt' | 'buildMs' | 'jars' | 'failed'
> & { mods: number; content: ContentPrints }

export async function loadPackManifest(
  cacheDir: string,
  instance: string
): Promise<PackManifest | null> {
  const manifest = await readJson<PackManifest>(manifestFile(cacheDir, instance))
  return manifest?.v === PACK_FORMAT ? manifest : null
}

export function loadJarIndex(cacheDir: string, cache: string): Promise<JarIndex | null> {
  return readJson<JarIndex>(join(jarDir(cacheDir), cache))
}

// Whether the pack's jars and its own files still match its saved index (same files, sizes and
// dates).
export async function isCurrent(
  manifest: Pick<PackManifest, 'instance' | 'language' | 'jars' | 'failed' | 'content'>
): Promise<boolean> {
  const modsDir = join(manifest.instance, 'mods')
  const files = (await readdir(modsDir).catch(() => [] as string[]))
    .filter((f) => f.toLowerCase().endsWith('.jar'))
    .sort()
  const known = new Map(manifest.jars.map((j) => [j.file, j.cache]))
  if (files.length !== manifest.jars.length + manifest.failed.length) return false
  for (const file of files) {
    const cache = known.get(file)
    if (!cache) {
      if (manifest.failed.some((f) => f.startsWith(file))) continue
      return false
    }
    const info = await stat(join(modsDir, file)).catch(() => null)
    if (
      !info ||
      jarCacheName({ name: file, size: info.size, mtime: info.mtimeMs }, manifest.language) !==
        cache
    ) {
      return false
    }
  }
  const now = contentPrints(await listPackFiles(manifest.instance), manifest.language)
  const then = manifest.content
  return now.pack === then.pack && now.quests === then.quests && now.config === then.config
}

// Keeps the saved data under its limit: jar indexes no pack uses go first, then the oldest.
export async function pruneCache(
  cacheDir: string,
  keep: PackSummary,
  maxBytes: number
): Promise<void> {
  const dir = jarDir(cacheDir)
  const used = new Set(keep.jars.map((j) => j.cache))
  const files = await Promise.all(
    (await readdir(dir).catch(() => [] as string[])).map(async (name) => {
      const info = await stat(join(dir, name)).catch(() => null)
      return { name, size: info?.size ?? 0, at: info?.mtimeMs ?? 0 }
    })
  )
  let total = files.reduce((sum, f) => sum + f.size, 0)
  if (total <= maxBytes) return
  const order = files.sort(
    (a, b) => Number(used.has(a.name)) - Number(used.has(b.name)) || a.at - b.at
  )
  for (const file of order) {
    if (total <= maxBytes) break
    if (used.has(file.name)) break
    await unlink(join(dir, file.name)).catch(() => undefined)
    total -= file.size
  }
}

// What the saved index takes on disk.
export async function cacheSize(cacheDir: string): Promise<{ files: number; bytes: number }> {
  let files = 0
  let bytes = 0
  for (const dir of [cacheDir, jarDir(cacheDir)]) {
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      const info = await stat(join(dir, name)).catch(() => null)
      if (info?.isFile()) {
        files++
        bytes += info.size
      }
    }
  }
  return { files, bytes }
}

export type { ModLinks }

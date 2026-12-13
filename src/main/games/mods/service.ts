// The mod index while GameMate runs: built for the modpack in use in a background thread, kept
// on disk, loaded when a question needs it and let go again once it hasn't been used for as long
// as the player lets models stay loaded (Settings → Models). Answers read the pack's own files
// first, then the mod's wiki.
import { app } from 'electron'
import { rm, writeFile } from 'fs/promises'
import { join } from 'path'
import type { Worker } from 'worker_threads'
import { freeModelsAfterMs, idleTimer } from '../../../shared/idle'
import { getSettings } from '../../system/settings'
import { allowModPage, allowWiki } from '../../system/links'
import { isLookup } from '../../search/lookup'
import { modInfo } from '../modpacks'
import { lookupWiki, type WikiLookup } from '../wiki'
import type { BuildJob, BuildMessage } from './build.worker'
import { MINECRAFT_LANGUAGE } from './jarScan'
import { FindingWriter, type Finding, type WikiRef } from './modAnswer'
import { PackSearch } from './modSearch'
import { asWikiSite, GENERAL_MOD_WIKI, modWikiFor } from './modWikis'
import { versionsByHash } from './modrinth'
import {
  cacheSize,
  isCurrent,
  loadJarIndex,
  loadPackManifest,
  loadPackSummary,
  readJson,
  type PackMod,
  type PackSummary
} from './packIndex'
import type { JarIndex } from './types'
import { words } from '../../search/text'
import type { WikiSite } from '../../../shared/types'

export type IndexState = 'off' | 'missing' | 'building' | 'ready' | 'failed'

export interface IndexStatus {
  state: IndexState
  pack: string
  mods: number
  progress?: { done: number; total: number }
  builtAt?: number
  buildMs?: number
}

export interface PackAnswer {
  // 'building': the index isn't ready yet (it is being built); 'failed': it couldn't be built;
  // 'nothing': neither the pack's files nor the mods' pages have what the question is about.
  status: 'ok' | 'nothing' | 'building' | 'failed' | 'off'
  findings: Finding[]
  // Pages from the mods' own wikis about what was found.
  wiki: { finding: number; lookup: WikiLookup; site: WikiSite; general: boolean }[]
  // The mod's page on Modrinth, when neither its files nor its wiki say how.
  modPage?: WikiLookup
  // The name the player most likely means, when they wrote it differently.
  meant?: string
  // What the question is about in the player's words, the names in it nothing in the pack has,
  // and names that come close (when nothing fits).
  topic?: string
  unknown?: string[]
  closest?: string[]
  // Where GameMate looked.
  looked?: ('pack' | 'modWikis' | 'modrinth')[]
  // What the pack changes on top of its mods (KubeJS, CraftTweaker, datapacks).
  overrides: string[]
  ms: number
}

const cacheDir = (): string => join(app.getPath('userData'), 'mod-index')
const language = (): string => MINECRAFT_LANGUAGE[getSettings().language || 'en'] ?? 'en_us'

interface Loaded {
  instance: string
  summary: PackSummary
  search: PackSearch
  writer: FindingWriter
}

let loaded: Loaded | null = null
let loading: Promise<Loaded | null> | null = null
const jars = new Map<string, JarIndex | null>()
const building = new Map<string, { worker: Worker; progress: { done: number; total: number } }>()
const failed = new Set<string>()
// When each pack's jars were last compared with its saved index.
const checkedAt = new Map<string, number>()
const CHECK_EVERY_MS = 60_000

const idle = idleTimer(
  () => freeModelsAfterMs(getSettings().freeModelsAfter),
  () => {
    if (loaded) console.info('Mod index: let go until the next question')
    loaded = null
    jars.clear()
  },
  () => loading !== null
)

export const indexAllowed = (): boolean => {
  const { modpackIndex, deviceConsent } = getSettings()
  return modpackIndex && deviceConsent
}

// Builds (or brings up to date) the index of a pack, in the background. Safe to call often.
export async function ensureIndex(instance: string): Promise<void> {
  if (!indexAllowed() || building.has(instance)) return
  const last = checkedAt.get(instance) ?? 0
  if (Date.now() - last < CHECK_EVERY_MS) return
  checkedAt.set(instance, Date.now())
  // The small list of jars the index was built from, not the index itself.
  const manifest = await loadPackManifest(cacheDir(), instance)
  if (manifest && manifest.language === language() && (await isCurrent(manifest))) {
    return
  }
  await startBuild(instance)
}

async function startBuild(instance: string): Promise<void> {
  const job: BuildJob = {
    instance,
    cacheDir: cacheDir(),
    language: language(),
    // Fingerprints only matter when lookups may ask Modrinth about them.
    hashes: getSettings().webLookup
  }
  const { default: createWorker } = await import('./build.worker?nodeWorker')
  // A cap on the thread's memory: a pack's index is a few hundred megabytes at most while it is
  // built, and the thread ends as soon as it is done.
  const worker = createWorker({ workerData: job, resourceLimits: { maxOldGenerationSizeMb: 512 } })
  const entry = { worker, progress: { done: 0, total: 0 } }
  building.set(instance, entry)
  failed.delete(instance)
  console.info('Mod index: building')
  worker.on('message', (message: BuildMessage) => {
    if (message.type === 'progress') entry.progress = { done: message.done, total: message.total }
    if (message.type === 'done') {
      console.info(`Mod index: built (${message.mods} mods in ${message.ms} ms)`)
      if (loaded?.instance === instance) loaded = null
      jars.clear()
    }
    if (message.type === 'failed') {
      console.warn('Mod index: build failed:', message.error)
      failed.add(instance)
    }
  })
  const end = (): void => {
    if (building.get(instance) === entry) building.delete(instance)
  }
  worker.on('error', (error) => {
    console.warn('Mod index: build stopped:', error.message)
    failed.add(instance)
    end()
  })
  worker.on('exit', end)
}

async function load(instance: string): Promise<Loaded | null> {
  if (loaded?.instance === instance) return loaded
  if (loading) return loading
  loading = (async () => {
    const summary = await loadPackSummary(cacheDir(), instance)
    if (!summary) return null
    await addModrinthLinks(summary).catch(() => undefined)
    const search = new PackSearch(summary)
    const writer = new FindingWriter(summary, search, {
      jar: async (index) => {
        const jar = summary.jars[index]
        if (!jar) return null
        if (!jars.has(jar.cache)) {
          // A few recently used jars stay read; the rest are read again when needed.
          if (jars.size > 12) jars.delete(jars.keys().next().value!)
          jars.set(jar.cache, await loadJarIndex(cacheDir(), jar.cache))
        }
        return jars.get(jar.cache) ?? null
      }
    })
    loaded = { instance, summary, search, writer }
    return loaded
  })().finally(() => (loading = null))
  return loading
}

// Links for mods the launcher knows nothing about, from Modrinth by file fingerprint: asked once
// per pack (only the fingerprints are sent) and saved with the index.
async function addModrinthLinks(summary: PackSummary): Promise<void> {
  if (!getSettings().webLookup) return
  const file = join(cacheDir(), `modrinth-${summary.builtAt}.json`)
  let found = await readJson<Record<string, { project: string; version: string }>>(file)
  if (!found) {
    const unknown = summary.jars
      .filter((j, i) => j.sha1 && !summary.mods.some((m) => m.jar === i && m.launcher?.url))
      .map((j) => j.sha1!)
    if (!unknown.length) return
    const versions = await versionsByHash(unknown, AbortSignal.timeout(10_000))
    found = {}
    for (const [hash, v] of Object.entries(versions)) {
      found[hash] = { project: v.project_id, version: v.version_number }
    }
    await writeFile(file, JSON.stringify(found)).catch(() => undefined)
  }
  for (const mod of summary.mods) {
    const hash = summary.jars[mod.jar]?.sha1
    const hit = hash ? found[hash] : undefined
    if (hit && !mod.launcher?.url) {
      mod.launcher = {
        ...mod.launcher,
        site: 'modrinth',
        projectId: hit.project,
        url: `https://modrinth.com/mod/${hit.project}`
      }
    }
  }
}

// The mod's own wiki: the list in modWikis.ts, else a Fandom or wiki.gg wiki the mod or its
// launcher links to.
function wikiFor(mod: PackMod | null): WikiRef | null {
  if (!mod) return null
  const known = modWikiFor(mod.id)
  if (known) return { name: known.name, url: known.url, kind: known.kind }
  const link = mod.launcher?.wiki ?? mod.links.wiki
  if (link && /^https:\/\/[a-z0-9-]+\.(fandom\.com|wiki\.gg)\//i.test(link)) {
    return { name: `${mod.name} Wiki`, url: link, kind: 'mediawiki' }
  }
  return null
}

function wikiSiteOf(mod: PackMod | null): WikiSite | null {
  if (!mod) return null
  const known = modWikiFor(mod.id)
  if (known) return asWikiSite(known)
  const ref = wikiFor(mod)
  if (!ref || ref.kind !== 'mediawiki') return null
  const origin = new URL(ref.url).origin
  return {
    name: ref.name,
    api: `${origin}/api.php`,
    articlePath: `${origin}/wiki/$1`,
    license: 'CC BY-SA'
  }
}

// A wiki's search returns its best page even when none is about the thing ("Summon Unbound
// Afrit" for the Afrit Crystallizer): only a page whose title has most of the thing's words is
// used.
export function pageFits(title: string, thing: string): boolean {
  const wanted = words(thing).filter((w) => w.length > 2)
  if (!wanted.length) return false
  const have = new Set(words(title))
  // The last word names the thing ("Crystallizer"); the others may differ ("Summon", "Ritual").
  return (
    have.has(wanted[wanted.length - 1]) &&
    wanted.filter((w) => have.has(w)).length / wanted.length >= 0.6
  )
}

const within = <T>(work: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([work.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))])

// Answers a question from the pack's files, and the mods' wikis when lookups are on.
export async function searchModpack(
  instance: string,
  question: string,
  options: { signal?: AbortSignal; webLookup: boolean; limit?: number }
): Promise<PackAnswer> {
  const started = Date.now()
  const empty = (status: PackAnswer['status']): PackAnswer => ({
    status,
    findings: [],
    wiki: [],
    overrides: [],
    ms: Date.now() - started
  })
  if (!indexAllowed()) return empty('off')
  void ensureIndex(instance)
  const pack = await load(instance)
  if (!pack) return empty(failed.has(instance) ? 'failed' : 'building')
  idle.touch()
  const found = pack.search.find(question)
  const findings: Finding[] = []
  for (const hit of found.chosen.slice(0, options.limit ?? 2)) {
    if (options.signal?.aborted) throw options.signal.reason
    findings.push(await pack.writer.write(hit, wikiFor))
  }
  for (const finding of findings) for (const link of finding.links) allowModPage(link.url)
  const wiki: PackAnswer['wiki'] = []
  const looked: PackAnswer['looked'] = ['pack']
  let modPage: WikiLookup | undefined
  if (options.webLookup && findings[0]) {
    const first = findings[0]
    const own = first.packsOwnWay ? null : wikiSiteOf(first.mod)
    const query = first.title.replace(/^Ritual:\s*/i, '')
    // The mod's own wiki first; the general modded wiki only when the pack's files hold no
    // steps and the mod has no wiki of its own.
    const site = own ?? (!first.hasSteps ? asWikiSite(GENERAL_MOD_WIKI) : null)
    if (site) {
      const lookup = await within(
        lookupWiki(site, own ? query : `${query} ${first.mod?.name ?? ''}`.trim()),
        3_500
      )
      if (options.signal?.aborted) throw options.signal.reason
      if (lookup?.source && pageFits(lookup.source.title, query)) {
        allowWiki(site)
        wiki.push({ finding: 0, lookup, site, general: !own })
      }
    }
    // Something a mod adds that neither its files nor its wiki explain: the mod's own page.
    if (first.mod && first.mod.id !== 'minecraft' && !first.hasSteps && !wiki.length) {
      const page = await within(modInfo(first.mod.name), 3_500)
      if (options.signal?.aborted) throw options.signal.reason
      if (page?.source) modPage = page
    }
  } else if (
    options.webLookup &&
    found.topic &&
    words(found.topic).length <= 5 &&
    isLookup(question)
  ) {
    // Nothing in the pack's files: a wiki for mods, and a mod by that name.
    const site = asWikiSite(GENERAL_MOD_WIKI)
    const [lookup, page] = await Promise.all([
      site ? within(lookupWiki(site, found.topic), 3_500) : null,
      within(modInfo(found.topic), 3_500)
    ])
    if (options.signal?.aborted) throw options.signal.reason
    if (lookup) looked.push('modWikis')
    if (page) looked.push('modrinth')
    if (site && lookup?.source && pageFits(lookup.source.title, found.topic)) {
      allowWiki(site)
      wiki.push({ finding: -1, lookup, site, general: true })
    }
    if (page?.source) modPage = page
  }
  if (modPage?.source) allowModPage(modPage.source.url)
  return {
    status: findings.length || wiki.length || modPage ? 'ok' : 'nothing',
    findings,
    wiki,
    ...(modPage ? { modPage } : {}),
    ...(found.meant ? { meant: found.meant } : {}),
    topic: found.topic,
    unknown: found.unknown,
    closest: found.closest,
    looked,
    overrides: pack.summary.overrides.kinds,
    ms: Date.now() - started
  }
}

export function indexStatus(instance: string | null): IndexStatus {
  if (!instance) return { state: 'missing', pack: '', mods: 0 }
  if (!indexAllowed()) return { state: 'off', pack: instance, mods: 0 }
  const build = building.get(instance)
  if (build) return { state: 'building', pack: instance, mods: 0, progress: build.progress }
  if (failed.has(instance)) return { state: 'failed', pack: instance, mods: 0 }
  const summary = loaded?.instance === instance ? loaded.summary : null
  return summary
    ? {
        state: 'ready',
        pack: instance,
        mods: summary.mods.length,
        builtAt: summary.builtAt,
        buildMs: summary.buildMs
      }
    : { state: 'missing', pack: instance, mods: 0 }
}

// The status with what is saved on disk, for the settings screen.
export async function savedIndexStatus(
  instance: string | null
): Promise<IndexStatus & { bytes: number }> {
  const status = indexStatus(instance)
  const { bytes } = await cacheSize(cacheDir())
  if (status.state === 'missing' && instance) {
    const manifest = await loadPackManifest(cacheDir(), instance)
    if (manifest) {
      return {
        state: 'ready',
        pack: instance,
        mods: manifest.mods,
        builtAt: manifest.builtAt,
        buildMs: manifest.buildMs,
        bytes
      }
    }
  }
  return { ...status, bytes }
}

// Reads the pack's files again now (Settings → Games → Read again).
export async function rebuildIndex(instance: string): Promise<void> {
  if (!indexAllowed() || building.has(instance)) return
  checkedAt.set(instance, Date.now())
  await startBuild(instance)
}

// Removes everything the index saved, and stops a build that is running.
export async function clearModIndex(): Promise<void> {
  for (const { worker } of building.values()) await worker.terminate().catch(() => undefined)
  building.clear()
  checkedAt.clear()
  loaded = null
  jars.clear()
  idle.cancel()
  await rm(cacheDir(), { recursive: true, force: true })
}

// Official news and patch notes GameMate has read, kept on this PC (official-pages.json in its
// data folder) so they aren't downloaded again after a restart, and so answers still work
// offline, saying how old the notes are. It holds only pages from game sites, never anything
// about the player, stays under a size limit, and is cleared from Settings or by Delete my data.
import { app } from 'electron'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { BoundedCache } from '../../shared/boundedCache'
import type { PageStore, StoredPage } from '../net/fetcher'

const FILE = 'official-pages.json'
const MAX_PAGES = 120
const MAX_CHARS = 3_000_000
// Pages older than this are dropped: patch notes from long ago aren't what players ask about.
const KEEP_MS = 60 * 24 * 60 * 60_000
const SAVE_DELAY_MS = 2_000

// In memory too, no more than what is saved.
const pages = new BoundedCache<StoredPage>(MAX_PAGES, KEEP_MS, {
  maxSize: MAX_CHARS,
  sizeOf: (page) => page.text.length
})
let loaded = false
let saveTimer: ReturnType<typeof setTimeout> | null = null

const path = (): string => join(app.getPath('userData'), FILE)

function isPage(value: unknown): value is StoredPage {
  const page = value as StoredPage
  return (
    typeof page === 'object' &&
    page !== null &&
    typeof page.text === 'string' &&
    typeof page.at === 'number' &&
    (page.etag === undefined || typeof page.etag === 'string') &&
    (page.lastModified === undefined || typeof page.lastModified === 'string')
  )
}

function load(): void {
  if (loaded) return
  loaded = true
  try {
    if (!existsSync(path())) return
    const data = JSON.parse(readFileSync(path(), 'utf8')) as unknown
    if (!data || typeof data !== 'object') return
    const entries = Object.entries(data as Record<string, unknown>)
      .filter((e): e is [string, StoredPage] => e[0].startsWith('https://') && isPage(e[1]))
      .filter(([, page]) => Date.now() - page.at < KEEP_MS)
      .sort((a, b) => a[1].at - b[1].at)
    for (const [url, page] of entries) pages.set(url, page)
  } catch {
    // A damaged file is replaced on the next save.
  }
}

function save(): void {
  saveTimer = null
  // The newest pages are kept when they don't all fit.
  const all = pages.entriesFresh().sort((a, b) => b[1].at - a[1].at)
  const kept: Record<string, StoredPage> = {}
  let size = 0
  for (const [url, page] of all) {
    size += page.text.length
    if (size > MAX_CHARS) break
    kept[url] = page
  }
  try {
    const temp = `${path()}.tmp`
    writeFileSync(temp, JSON.stringify(kept))
    renameSync(temp, path())
  } catch (error) {
    console.warn('Saving official pages failed:', error instanceof Error ? error.message : error)
  }
}

export const officialStore: PageStore = {
  get(url) {
    load()
    return pages.get(url)
  },
  set(url, page) {
    load()
    pages.set(url, page)
    saveTimer ??= setTimeout(save, SAVE_DELAY_MS)
  }
}

// How much is saved, for Settings.
export function officialCacheSize(): { pages: number; bytes: number } {
  load()
  const all = pages.entriesFresh()
  return { pages: all.length, bytes: all.reduce((sum, [, p]) => sum + p.text.length, 0) }
}

// Forgets every saved page, on this PC and in memory.
export function clearOfficialCache(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  pages.clear()
  loaded = true
  try {
    rmSync(path(), { force: true })
  } catch {
    // Nothing saved.
  }
}

// Writes pending changes now (when GameMate quits).
export function flushOfficialCache(): void {
  if (!saveTimer) return
  clearTimeout(saveTimer)
  save()
}

// How GameMate updates itself, without Electron: when to check GitHub for a new version, what the
// player is told, downloading (with retries for a dropped connection) and installing only when
// the player asks. updater.ts connects it to electron-updater; the tests use a fake updater.
//
// Integrity: electron-updater checks the downloaded installer against the sha512 published in the
// release's latest.yml (and its Windows signature, when GameMate is signed) before it reports the
// download done; a file that doesn't match is deleted and comes back here as 'corrupt'.
import {
  compareVersions,
  isVersion,
  releaseHtmlToMarkdown,
  releasePage
} from '../../shared/updates'
import type { ReleaseNotes, UpdateProblem, UpdateState } from '../../shared/types'

// What electron-updater reports about the newest release (its UpdateInfo).
export interface FoundRelease {
  version: string
  releaseName?: string | null
  releaseDate?: string
  // With fullChangelog: each version since the installed one, with its release text (HTML).
  releaseNotes?: string | { version: string; note: string | null }[] | null
}

export interface Updater {
  // Resolves with the newest release, or null when there's nothing to check.
  check(): Promise<{ available: boolean; release: FoundRelease } | null>
  // Downloads the release the last check found and verifies it; rejects when that fails.
  download(onProgress: (p: { percent: number; transferred: number; total: number }) => void): {
    done: Promise<unknown>
    cancel: () => void
  }
  // Quits GameMate, installs and starts the new version.
  install(): void
}

// Kept in GameMate's data between runs (updates.json).
export interface UpdateRecord {
  checkedAt?: number
  // The notice the player closed: for which version, and whether it was the "found" or the
  // "ready to install" one.
  dismissed?: { version: string; stage: 'available' | 'ready' }
  // GitHub asked GameMate to slow down: no checks before then; and how many times in a row.
  blockedUntil?: number
  backoff?: number
}

export interface UpdateDeps {
  installed: string
  updater: Updater
  load: () => UpdateRecord
  save: (record: UpdateRecord) => void
  // The version's patch notes in a language, from GameMate's own published files; null when
  // there are none (or they can't be fetched).
  fetchNotes: (version: string, language: string) => Promise<string | null>
  language: () => string
  // Automatic checks are on and allowed (Terms accepted).
  checksAllowed: () => boolean
  autoDownload: () => boolean
  // A game is in front: automatic downloads wait (one the player starts doesn't).
  inGame: () => boolean
  onState: (state: UpdateState) => void
  log: (message: string) => void
  now?: () => number
  // Runs fn after ms; returns a function that cancels it.
  later?: (fn: () => void, ms: number) => () => void
  sleep?: (ms: number) => Promise<void>
}

export const FIRST_CHECK_MS = 10_000
export const CHECK_EVERY_MS = 6 * 60 * 60_000
export const OFFLINE_RETRY_MS = 30 * 60_000
export const IN_GAME_WAIT_MS = 2 * 60_000
// A player pressing "Check" again right away gets the answer they already have.
export const MANUAL_GAP_MS = 30_000
// After GitHub's rate limit: an hour, then two, four… at most twelve.
export const RATE_LIMIT_MS = 60 * 60_000
export const RATE_LIMIT_MAX_MS = 12 * 60 * 60_000
// A dropped download is tried again after these waits, then left for the player.
export const DOWNLOAD_RETRIES_MS = [5_000, 20_000, 60_000]
// At most this many versions' notes are fetched (GitHub's feed lists the last ten releases).
const MAX_NOTES = 10

type Failure = { kind: 'none' } | { kind: 'problem'; problem: UpdateProblem; transient: boolean }

interface ErrorLike {
  message?: unknown
  code?: unknown
  statusCode?: unknown
}

// No connection at all, or the name can't be looked up.
const OFFLINE =
  /\b(ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|ECONNREFUSED|ENETDOWN)\b|net::ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED|ADDRESS_UNREACHABLE|NETWORK_ACCESS_DENIED|PROXY_CONNECTION_FAILED|CONNECTION_REFUSED)/
// A connection that broke off or stalled: worth trying again.
const INTERRUPTED =
  /\b(ECONNRESET|ETIMEDOUT|ESOCKETTIMEDOUT|ECONNABORTED|EPIPE)\b|socket hang up|timed? ?out|net::ERR_(CONNECTION_RESET|CONNECTION_CLOSED|CONNECTION_ABORTED|CONNECTION_TIMED_OUT|TIMED_OUT|NETWORK_CHANGED|NETWORK_IO_SUSPENDED|INCOMPLETE_CHUNKED_ENCODING|CONTENT_LENGTH_MISMATCH|HTTP2_PROTOCOL_ERROR|EMPTY_RESPONSE|SSL_PROTOCOL_ERROR)/i

// What went wrong, from electron-updater's error.
export function classifyUpdateError(error: unknown, during: 'check' | 'download'): Failure {
  const e = (typeof error === 'object' && error !== null ? error : {}) as ErrorLike
  const code = typeof e.code === 'string' ? e.code : ''
  const message = typeof e.message === 'string' ? e.message : String(error)
  const status = typeof e.statusCode === 'number' ? e.statusCode : 0
  const head = message.split('\n')[0]
  if (
    code === 'ERR_CHECKSUM_MISMATCH' ||
    code === 'ERR_UPDATER_INVALID_SIGNATURE' ||
    /checksum mismatch|not signed by the application owner/i.test(head)
  ) {
    return { kind: 'problem', problem: 'corrupt', transient: false }
  }
  if (OFFLINE.test(message) || (during === 'check' && INTERRUPTED.test(message))) {
    return { kind: 'problem', problem: 'offline', transient: true }
  }
  if (INTERRUPTED.test(message)) return { kind: 'problem', problem: 'download', transient: true }
  if (status === 429 || (status === 403 && /rate limit/i.test(message)) || /\b429\b/.test(head)) {
    return { kind: 'problem', problem: 'rateLimited', transient: false }
  }
  // No release yet, or a release without its update file (latest.yml): nothing to install.
  if (
    during === 'check' &&
    (code === 'ERR_UPDATER_NO_PUBLISHED_VERSIONS' ||
      code === 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' ||
      status === 404 ||
      (code === 'ERR_UPDATER_LATEST_VERSION_NOT_FOUND' && /\b404\b/.test(message)))
  ) {
    return { kind: 'none' }
  }
  if (status >= 500) return { kind: 'problem', problem: during, transient: true }
  return { kind: 'problem', problem: during, transient: false }
}

// One line for the log: the error's code and first line, without addresses' query strings
// (GameMate sends no tokens, but nothing that looks like one is written down either).
export function describeUpdateError(error: unknown): string {
  const e = (typeof error === 'object' && error !== null ? error : {}) as ErrorLike
  const message = (typeof e.message === 'string' ? e.message : String(error)).split('\n')[0]
  const code = typeof e.code === 'string' ? `${e.code}: ` : ''
  return (code + message)
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/g, '$1')
    .replace(/\b(token|authorization)\b\s*[=:]\s*(bearer\s+)?\S+/gi, '$1 [hidden]')
    .replace(/\bbearer\s+\S+/gi, 'bearer [hidden]')
    .slice(0, 300)
}

// The versions whose notes the player should read: each one after the installed version, up
// to the new one, newest first.
function noteVersions(release: FoundRelease, installed: string): string[] {
  const listed = Array.isArray(release.releaseNotes)
    ? release.releaseNotes.map((n) => n.version.replace(/^v/, ''))
    : []
  return [...new Set([release.version, ...listed])]
    .filter(
      (v) =>
        isVersion(v) &&
        compareVersions(v, installed) > 0 &&
        compareVersions(v, release.version) <= 0
    )
    .sort((a, b) => compareVersions(b, a))
    .slice(0, MAX_NOTES)
}

// The release texts from GitHub's feed, as Markdown, by version (used when GameMate's own
// notes files can't be fetched).
function feedNotes(release: FoundRelease): Map<string, string> {
  const notes = new Map<string, string>()
  const raw = release.releaseNotes
  if (typeof raw === 'string') notes.set(release.version, releaseHtmlToMarkdown(raw))
  else if (Array.isArray(raw)) {
    for (const n of raw)
      if (n.note) notes.set(n.version.replace(/^v/, ''), releaseHtmlToMarkdown(n.note))
  }
  return notes
}

export interface UpdateController {
  state: () => UpdateState
  check: (options?: { manual?: boolean }) => Promise<UpdateState>
  download: () => Promise<UpdateState>
  cancelDownload: () => void
  install: () => boolean
  dismiss: () => UpdateState
  // Automatic checks: the first soon after start, then every few hours.
  start: () => void
  stop: () => void
  // The language or the automatic download setting changed.
  settingsChanged: () => void
}

export function createUpdateController(deps: UpdateDeps): UpdateController {
  const now = deps.now ?? Date.now
  const later =
    deps.later ??
    ((fn: () => void, ms: number): (() => void) => {
      const timer = setTimeout(fn, ms)
      timer.unref?.()
      return () => clearTimeout(timer)
    })
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => later(r, ms)))
  let record: UpdateRecord = {}
  try {
    record = deps.load() ?? {}
  } catch {
    record = {}
  }
  let state: UpdateState = { status: 'idle', version: deps.installed, checkedAt: record.checkedAt }
  let release: FoundRelease | null = null
  let checking: Promise<UpdateState> | null = null
  let downloading: Promise<UpdateState> | null = null
  let cancel: (() => void) | null = null
  let cancelled = false
  let lastManual = 0
  let notesLanguage = ''
  const notesCache = new Map<string, ReleaseNotes>()
  // The release an automatic download was already started for (it isn't started twice).
  let autoStarted = ''
  let cancelTimer: (() => void) | null = null
  let cancelInGameWait: (() => void) | null = null

  const stage = (): 'available' | 'ready' => (state.status === 'ready' ? 'ready' : 'available')
  const isDismissed = (): boolean =>
    !!state.latest &&
    record.dismissed?.version === state.latest &&
    record.dismissed.stage === stage()

  function set(patch: Partial<UpdateState>): void {
    state = { ...state, ...patch }
    state.dismissed = isDismissed()
    deps.onState(state)
  }

  function save(patch: Partial<UpdateRecord>): void {
    record = { ...record, ...patch }
    try {
      deps.save(record)
    } catch (error) {
      deps.log(`Could not save the update record: ${describeUpdateError(error)}`)
    }
  }

  async function notesIn(version: string, language: string): Promise<ReleaseNotes | null> {
    const key = `${version}/${language}`
    const cached = notesCache.get(key)
    if (cached) return cached
    let markdown: string | null
    try {
      markdown = await deps.fetchNotes(version, language)
    } catch {
      markdown = null
    }
    if (!markdown?.trim()) return null
    const notes = { version, markdown, language }
    notesCache.set(key, notes)
    return notes
  }

  // The notes of the found versions in the player's language, English where they aren't
  // translated, and the release text from GitHub's feed when neither can be fetched.
  async function loadNotes(target: FoundRelease): Promise<void> {
    const language = deps.language() || 'en'
    notesLanguage = language
    const fallback = feedNotes(target)
    const notes = await Promise.all(
      noteVersions(target, deps.installed).map(async (version) => {
        const found =
          (await notesIn(version, language)) ??
          (language !== 'en' ? await notesIn(version, 'en') : null)
        if (found) return found
        const markdown = fallback.get(version)
        return markdown ? { version, markdown, language: 'en' } : null
      })
    )
    // A newer check or another language in the meantime: those notes win.
    if (release !== target || notesLanguage !== language) return
    set({ notes: notes.filter((n): n is ReleaseNotes => n !== null) })
  }

  function maybeAutoDownload(): void {
    if (!release || state.status !== 'available' || !deps.autoDownload()) return
    if (autoStarted === release.version) return
    if (deps.inGame()) {
      // Not while the player is in a game: look again in a little while.
      cancelInGameWait?.()
      cancelInGameWait = later(() => {
        cancelInGameWait = null
        maybeAutoDownload()
      }, IN_GAME_WAIT_MS)
      return
    }
    autoStarted = release.version
    deps.log(`Downloading GameMate ${release.version} in the background.`)
    void download()
  }

  async function runCheck(): Promise<UpdateState> {
    set({ status: 'checking', problem: undefined })
    let result: Awaited<ReturnType<Updater['check']>>
    try {
      result = await deps.updater.check()
    } catch (error) {
      const failure = classifyUpdateError(error, 'check')
      if (failure.kind === 'none') {
        deps.log(`Update check: no installable release (${describeUpdateError(error)}).`)
        save({ checkedAt: now(), backoff: undefined, blockedUntil: undefined })
        release = null
        set({ status: 'none', latest: undefined, notes: undefined, checkedAt: record.checkedAt })
        return state
      }
      deps.log(`Update check failed (${failure.problem}): ${describeUpdateError(error)}`)
      if (failure.problem === 'rateLimited') {
        const backoff = (record.backoff ?? 0) + 1
        const wait = Math.min(RATE_LIMIT_MS * 2 ** (backoff - 1), RATE_LIMIT_MAX_MS)
        save({ backoff, blockedUntil: now() + wait })
      }
      // What an earlier check found still stands.
      set({ status: release ? 'available' : 'error', problem: failure.problem })
      return state
    }
    save({ checkedAt: now(), backoff: undefined, blockedUntil: undefined })
    const found = result?.release
    const newer =
      !!found && isVersion(found.version) && compareVersions(found.version, deps.installed) > 0
    if (!result?.available || !found || !newer) {
      // Never back to an older version, whatever the feed says.
      if (found && isVersion(found.version) && compareVersions(found.version, deps.installed) < 0) {
        deps.log(`Update check: the newest release (${found.version}) is older; not installing it.`)
      } else {
        deps.log(`Update check: GameMate ${deps.installed} is up to date.`)
      }
      release = null
      set({
        status: 'none',
        latest: undefined,
        releaseName: undefined,
        releaseDate: undefined,
        releaseUrl: undefined,
        notes: undefined,
        checkedAt: record.checkedAt
      })
      return state
    }
    const version = found.version.replace(/^v/, '')
    const target: FoundRelease = { ...found, version }
    const same = state.latest === version
    release = target
    deps.log(`Update check: GameMate ${version} is available (installed ${deps.installed}).`)
    set({
      status: 'available',
      latest: version,
      releaseName: found.releaseName || `GameMate ${version}`,
      releaseDate: found.releaseDate || undefined,
      releaseUrl: releasePage(version),
      notes: same ? state.notes : undefined,
      checkedAt: record.checkedAt,
      progress: undefined
    })
    void loadNotes(target)
    maybeAutoDownload()
    return state
  }

  function check({ manual = false }: { manual?: boolean } = {}): Promise<UpdateState> {
    if (checking) return checking
    // Already found and being downloaded, or downloaded: nothing to look for.
    if (state.status === 'downloading' || state.status === 'ready') return Promise.resolve(state)
    const t = now()
    if (record.blockedUntil && t < record.blockedUntil) {
      if (state.problem !== 'rateLimited')
        set({ problem: 'rateLimited', status: release ? 'available' : 'error' })
      return Promise.resolve(state)
    }
    if (manual) {
      if (t - lastManual < MANUAL_GAP_MS && state.status !== 'error') return Promise.resolve(state)
      lastManual = t
    }
    checking = runCheck().finally(() => {
      checking = null
    })
    return checking
  }

  async function runDownload(target: FoundRelease): Promise<UpdateState> {
    cancelled = false
    set({
      status: 'downloading',
      progress: 0,
      transferred: 0,
      total: undefined,
      problem: undefined
    })
    for (let attempt = 0; ; attempt++) {
      const job = deps.updater.download((p) => {
        if (release === target && state.status === 'downloading') {
          set({
            progress: Math.max(0, Math.min(1, p.percent / 100)),
            transferred: p.transferred,
            total: p.total
          })
        }
      })
      cancel = job.cancel
      try {
        await job.done
        deps.log(`GameMate ${target.version} is downloaded and verified.`)
        set({ status: 'ready', progress: 1, problem: undefined })
        return state
      } catch (error) {
        if (cancelled) {
          deps.log('The update download was cancelled.')
          set({
            status: 'available',
            progress: undefined,
            transferred: undefined,
            total: undefined
          })
          return state
        }
        const failure = classifyUpdateError(error, 'download')
        const problem = failure.kind === 'problem' ? failure.problem : 'download'
        const transient = failure.kind === 'problem' && failure.transient
        deps.log(`Update download failed (${problem}): ${describeUpdateError(error)}`)
        if (transient && attempt < DOWNLOAD_RETRIES_MS.length) {
          await sleep(DOWNLOAD_RETRIES_MS[attempt])
          if (!cancelled) continue
          set({
            status: 'available',
            progress: undefined,
            transferred: undefined,
            total: undefined
          })
          return state
        }
        set({
          status: 'available',
          progress: undefined,
          transferred: undefined,
          total: undefined,
          problem
        })
        return state
      }
    }
  }

  function download(): Promise<UpdateState> {
    if (downloading) return downloading
    if (!release || state.status !== 'available') return Promise.resolve(state)
    const target = release
    downloading = runDownload(target).finally(() => {
      downloading = null
      cancel = null
    })
    return downloading
  }

  function planChecks(delay: number): void {
    cancelTimer?.()
    cancelTimer = later(async () => {
      cancelTimer = null
      if (!deps.checksAllowed()) return
      const result = await check()
      const blocked = record.blockedUntil ? record.blockedUntil - now() : 0
      planChecks(
        result.problem === 'rateLimited' && blocked > 0
          ? blocked
          : result.problem === 'offline'
            ? OFFLINE_RETRY_MS
            : CHECK_EVERY_MS
      )
    }, delay)
  }

  return {
    state: () => state,
    check,
    download,
    cancelDownload: () => {
      if (!cancel) return
      cancelled = true
      cancel()
    },
    install: () => {
      // Only when the player asks, never by itself.
      if (state.status !== 'ready') return false
      deps.log(`Restarting to install GameMate ${state.latest}.`)
      deps.updater.install()
      return true
    },
    dismiss: () => {
      if (state.latest) save({ dismissed: { version: state.latest, stage: stage() } })
      set({})
      return state
    },
    start: () => {
      if (deps.checksAllowed()) planChecks(FIRST_CHECK_MS)
      else {
        cancelTimer?.()
        cancelTimer = null
      }
    },
    stop: () => {
      cancelTimer?.()
      cancelTimer = null
      cancelInGameWait?.()
      cancelInGameWait = null
    },
    settingsChanged: () => {
      if (release && (deps.language() || 'en') !== notesLanguage) void loadNotes(release)
      maybeAutoDownload()
    }
  }
}

// GameMate updating itself from its GitHub Releases (updateController.ts decides when and what;
// this file connects it to electron-updater and Electron). Only the installed app updates: a
// copy run from source never checks. Nothing goes online before the player accepted the Terms,
// and a check sends nothing but the requests for the newest release and its notes.
import { app, BrowserWindow, net } from 'electron'
import { autoUpdater, CancellationToken } from 'electron-updater'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { getSettings, onSettingsChanged, termsAccepted, type Settings } from './settings'
import { foregroundGame } from '../games/current'
import { FAKE_INSTALLED, fakeUpdater } from './fakeUpdater'
import { distributionOf } from './distribution'
import { isLanguageCode } from '../../shared/languages'
import { isVersion, patchNotesUrl } from '../../shared/updates'
import type { UpdateState } from '../../shared/types'
import {
  createUpdateController,
  type FoundRelease,
  type Updater,
  type UpdateController,
  type UpdateRecord
} from './updateController'
export type { UpdateState }

const NOTES_TIMEOUT_MS = 10_000
const NOTES_MAX_BYTES = 128 * 1024

let controller: UpdateController | null = null
let devState: UpdateState = { status: 'idle', version: app.getVersion() }

const recordFile = (): string => join(app.getPath('userData'), 'updates.json')

function loadRecord(): UpdateRecord {
  try {
    const saved = JSON.parse(readFileSync(recordFile(), 'utf8')) as Record<string, unknown>
    const record: UpdateRecord = {}
    if (typeof saved.checkedAt === 'number') record.checkedAt = saved.checkedAt
    if (typeof saved.blockedUntil === 'number') record.blockedUntil = saved.blockedUntil
    if (typeof saved.backoff === 'number') record.backoff = saved.backoff
    const d = saved.dismissed as UpdateRecord['dismissed'] | undefined
    if (d && isVersion(d.version) && (d.stage === 'available' || d.stage === 'ready')) {
      record.dismissed = { version: d.version, stage: d.stage }
    }
    return record
  } catch {
    return {}
  }
}

function saveRecord(record: UpdateRecord): void {
  const temp = `${recordFile()}.tmp`
  writeFileSync(temp, JSON.stringify(record, null, 2))
  renameSync(temp, recordFile())
}

// Used by "Delete my data".
export function clearUpdateRecord(): void {
  rmSync(recordFile(), { force: true })
}

// A version's patch notes as published with it, in a language GameMate has (HTTPS only, small).
async function fetchNotes(version: string, language: string): Promise<string | null> {
  if (!isVersion(version) || !isLanguageCode(language)) return null
  const url = patchNotesUrl(version, language)
  if (!url.startsWith('https://')) return null
  const response = await net.fetch(url, {
    signal: AbortSignal.timeout(NOTES_TIMEOUT_MS),
    headers: { accept: 'text/plain' }
  })
  if (!response.ok) return null
  const text = await response.text()
  return text.length > NOTES_MAX_BYTES ? null : text
}

// Automatic checks are on, and the player has accepted the Terms (nothing goes online before).
const checksAllowed = (settings: Settings = getSettings()): boolean =>
  settings.autoUpdate && termsAccepted(settings)

function broadcast(state: UpdateState): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('updates:state', state)
  }
}

export function updateState(): UpdateState {
  return controller?.state() ?? devState
}

export async function checkForUpdates(): Promise<UpdateState> {
  if (!controller || !termsAccepted()) return updateState()
  return controller.check({ manual: true })
}

export async function downloadUpdate(): Promise<UpdateState> {
  if (!controller || !termsAccepted()) return updateState()
  return controller.download()
}

export function cancelUpdateDownload(): void {
  controller?.cancelDownload()
}

export function installUpdate(): void {
  controller?.install()
}

export function dismissUpdate(): UpdateState {
  return controller?.dismiss() ?? updateState()
}

export function startUpdater(): void {
  // Running from source (npm start, electron-vite dev): updates come from git, never from here
  // (GAMEMATE_FAKE_UPDATE shows a pretend one, see fakeUpdater.ts).
  if (!app.isPackaged) {
    const fake = process.env.GAMEMATE_FAKE_UPDATE
    if (fake) {
      console.info(`Fake update (${fake}): pretending GameMate ${FAKE_INSTALLED} is installed.`)
      run(FAKE_INSTALLED, fakeUpdater(fake))
    } else devState = { status: 'dev', version: app.getVersion() }
    return
  }
  // Installed from the Microsoft Store: the Store installs updates, and a Store app may not
  // replace itself. GameMate makes no update checks of its own.
  if (distributionOf({ packaged: true, windowsStore: process.windowsStore === true }) === 'store') {
    devState = { status: 'store', version: app.getVersion() }
    return
  }
  autoUpdater.logger = null
  // The player decides when to download (or turns on automatic downloads); a downloaded update
  // installs when GameMate quits or the player restarts it, never by itself.
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowPrerelease = false
  autoUpdater.allowDowngrade = false
  autoUpdater.fullChangelog = true
  autoUpdater.disableWebInstaller = true
  autoUpdater.forceDevUpdateConfig = false
  // Failures are handled where they're awaited; without a listener an 'error' event would throw.
  autoUpdater.on('error', () => {})
  let progress: ((p: { percent: number; transferred: number; total: number }) => void) | null = null
  autoUpdater.on('download-progress', (p) => progress?.(p))

  run(app.getVersion(), {
    check: async () => {
      const result = await autoUpdater.checkForUpdates()
      if (!result) return null
      return { available: result.isUpdateAvailable, release: result.updateInfo as FoundRelease }
    },
    download: (onProgress) => {
      progress = onProgress
      const token = new CancellationToken()
      return { done: autoUpdater.downloadUpdate(token), cancel: () => token.cancel() }
    },
    // Silent install, then GameMate starts again.
    install: () => setImmediate(() => autoUpdater.quitAndInstall(true, true))
  })
}

function run(installed: string, updater: Updater): void {
  controller = createUpdateController({
    installed,
    updater,
    load: loadRecord,
    save: saveRecord,
    fetchNotes,
    language: () => getSettings().language || 'en',
    checksAllowed: () => checksAllowed(),
    autoDownload: () => getSettings().autoDownloadUpdates,
    inGame: () => {
      try {
        return foregroundGame() !== null
      } catch {
        return false
      }
    },
    onState: broadcast,
    log: (message) => console.info(message)
  })

  let auto = checksAllowed()
  let language = getSettings().language
  let autoDownload = getSettings().autoDownloadUpdates
  onSettingsChanged((settings) => {
    if (checksAllowed(settings) !== auto) {
      auto = checksAllowed(settings)
      // Just accepted the Terms or turned checks on: check soon. Turned off: no more checks.
      if (auto) controller?.start()
      else controller?.stop()
    }
    if (settings.language !== language || settings.autoDownloadUpdates !== autoDownload) {
      language = settings.language
      autoDownload = settings.autoDownloadUpdates
      controller?.settingsChanged()
    }
  })
  controller.start()
}

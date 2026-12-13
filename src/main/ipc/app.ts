// Settings, updates, screenshots, GameMate's small windows, the companion and the player's data.
import { app, BrowserWindow, shell, type IpcMainInvokeEvent } from 'electron'
import { join } from 'path'
import type { AppInfo } from '../../shared/types'
import { captureSource, listSources } from '../windows/capture'
import { stopEngine } from '../ai/llamaEngine'
import { stopPaddle } from '../ocr/paddle'
import { removeAllLocalModels } from '../ai/localModels'
import { allowedLink } from '../system/links'
import { reportUrl } from '../../shared/report'
import { APP_VERSION } from '../../shared/version'
import { deleteLogs, logFolder } from '../system/log'
import { clearEvents, getObserverState, setPaused } from '../companion/observer'
import {
  hideOverlay,
  setOverlayHeight,
  showOverlay,
  showUnheardAnswer,
  takePendingScreenshot
} from '../windows/overlay'
import { readingDone } from '../voice/aloud'
import { clearAllKeys } from '../system/secrets'
import { handle } from '../system/security'
import { getSettings, resetSettings, updateSettings } from '../system/settings'
import {
  hideToast,
  isToastPage,
  setToastHeight,
  toastDoneSpeaking,
  toastReady
} from '../windows/toast'
import { takeGrab, takeMeasure } from '../windows/screenWatch'
import { warmUp } from '../ai/engines'
import { clearSession, getSession, updateSession } from '../system/session'
import {
  cancelUpdateDownload,
  checkForUpdates,
  clearUpdateRecord,
  dismissUpdate,
  downloadUpdate,
  installUpdate,
  updateState
} from '../system/updater'
import { removeSpeechModel, speechModelStatuses } from '../voice/voiceModels'
import { systemLanguage } from '../system/language'
import { clearOfficialCache } from '../games/officialCache'
import { clearModIndex } from '../games/mods/service'
import { clearSearchCache } from '../search/pipeline'

function senderWindow(event: IpcMainInvokeEvent): BrowserWindow {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (!win) throw new Error('No window for this request.')
  return win
}

export function registerAppHandlers(
  appInfo: () => AppInfo,
  pauseShortcuts: (paused: boolean) => void
): void {
  // While the player picks a new shortcut, the current ones don't open the in-game window.
  handle('shortcuts:pause', (_event, paused: unknown) => pauseShortcuts(paused === true))
  // Only pages on the games' wikis, Modrinth and the policy pages GameMate links to, so a page
  // can't open arbitrary programs or sites.
  handle('app:open-source', (_event, url: unknown) => {
    if (typeof url === 'string' && allowedLink(url)) shell.openExternal(url)
  })
  // The address is built here, so a page can only write to GameMate's own email.
  handle('app:report-answer', (_event, report: unknown) => {
    const r = (typeof report === 'object' && report !== null ? report : {}) as Record<
      string,
      unknown
    >
    const text = (value: unknown): string => (typeof value === 'string' ? value : '')
    return shell.openExternal(
      reportUrl({ question: text(r.question), answer: text(r.answer), ai: text(r.ai) }, APP_VERSION)
    )
  })

  handle('updates:state', () => updateState())
  handle('updates:check', () => checkForUpdates())
  handle('updates:download', () => downloadUpdate())
  handle('updates:cancel', () => cancelUpdateDownload())
  handle('updates:dismiss', () => dismissUpdate())
  // Only when the player presses "Restart and update".
  handle('updates:install', () => installUpdate())
  handle('app:open-logs', () => shell.openPath(logFolder()))
  // The folder with the third-party notices and license texts (electron-builder's extraResources).
  handle('app:open-licenses', () =>
    shell.openPath(
      app.isPackaged ? join(process.resourcesPath, 'licenses') : join(app.getAppPath(), 'licenses')
    )
  )
  // "Delete my data": everything GameMate stored on this PC, back to a fresh install.
  handle('app:delete-data', async () => {
    deleteLogs()
    clearUpdateRecord()
    clearOfficialCache()
    clearSearchCache()
    await clearModIndex()
    clearAllKeys()
    clearEvents()
    clearSession()
    await Promise.all([stopEngine(), stopPaddle()])
    await Promise.all([
      ...speechModelStatuses().map((m) => removeSpeechModel(m.id)),
      removeAllLocalModels()
    ])
    resetSettings()
  })

  handle('capture:list-sources', (event) => listSources(senderWindow(event)))

  handle('capture:screenshot', (event, sourceId: unknown) => {
    if (typeof sourceId !== 'string' || !/^(screen|window):[\w:-]+$/.test(sourceId)) {
      throw new Error('Invalid capture source.')
    }
    return captureSource(sourceId, senderWindow(event))
  })

  handle('settings:get', () => getSettings())
  handle('settings:update', (_event, patch: unknown) => updateSettings(patch))
  handle('app:info', () => appInfo())
  // Only reads Windows' language list, so it works before the Terms are accepted.
  handle('app:system-language', () => systemLanguage())

  handle('overlay:hide', () => hideOverlay())
  // A question or answer without the window can't go on without it (no voice, no microphone).
  handle('overlay:show', () => showOverlay())
  handle('overlay:set-height', (_event, height: unknown) => setOverlayHeight(height))
  handle('overlay:take-screenshot', () => takePendingScreenshot())
  // The player started typing (or speaking) a question: load the AI model while they finish.
  handle('overlay:warm-up', () => warmUp())

  handle('toast:hide', () => hideToast())
  handle('toast:set-height', (_event, height: unknown) => setToastHeight(height))
  handle('toast:ready', () => toastReady())
  handle('toast:done-speaking', (_event, failed: unknown) => {
    toastDoneSpeaking()
    // The voice failed on an answer the player would only have heard: show it instead.
    if (readingDone(failed === true)) showUnheardAnswer()
  })
  // The pop-up window's measurements of the game's screen, and the regions it was asked for.
  // Only that window watches the screen; screenWatch checks what it sends.
  handle('screen:measure', (event, m: unknown) => {
    if (isToastPage(event.sender)) takeMeasure(m)
  })
  handle('screen:grabbed', (event, id: unknown, png: unknown) => {
    if (isToastPage(event.sender)) takeGrab(id, png)
  })

  handle('session:get', () => getSession())
  handle('session:update', (_event, patch: unknown) => updateSession(patch))

  handle('companion:get-state', () => getObserverState())
  handle('companion:set-paused', (_event, paused: unknown) => {
    if (typeof paused === 'boolean') setPaused(paused)
  })
  handle('companion:clear-events', () => clearEvents())
}

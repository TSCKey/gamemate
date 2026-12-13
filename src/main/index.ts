import {
  app,
  BrowserWindow,
  globalShortcut,
  session,
  Menu,
  nativeImage,
  screen,
  Tray
} from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { unloadModels } from './ai/ollamaClient'
import { commentaryWriterFor, warmUp } from './ai/engines'
import {
  commentaryEngineUpToDate,
  engineUpToDate,
  runningModel,
  stopCommentaryEngine,
  stopEngine,
  stopMainEngine
} from './ai/llamaEngine'
import { stopPaddle } from './ocr/paddle'
import { startUpdater } from './system/updater'
import { clearKey } from './system/secrets'
import { CLOUD_PROVIDERS } from '../shared/providers'
import { followForegroundGame } from './games/current'
import { hardenWindows, mediaAllowed } from './system/security'
import { allowedLink } from './system/links'
import { registerAppHandlers } from './ipc/app'
import { registerAssistantHandlers } from './ipc/assistant'
import { registerGameHandlers } from './ipc/games'
import { registerModelHandlers } from './ipc/models'
import { registerVoiceHandlers } from './ipc/voice'
import { registerLegalHandlers } from './ipc/legal'
import { startLogging } from './system/log'
import {
  flushSettings,
  getSettings,
  onSettingsChanged,
  termsAccepted,
  type Settings
} from './system/settings'
import { createOverlay, hideOverlay, overlayVisible, toggleOverlay } from './windows/overlay'
import { stopReadingAnswer } from './voice/aloud'
import { themeTitleBar } from './windows/titleBar'
import { closeToast, hideToast, setUpToast, showToast } from './windows/toast'
import { openInspectorIfAsked } from './geis/inspector'
import { startMemoryLogIfAsked } from './system/memoryLog'
import { screenWatchingFrom, stopScreenWatch } from './windows/screenWatch'
import { shutdownOcr } from './system/ocr'
import { removeOldVoice } from './voice/migrate'
import { registerModelScheme, serveModels } from './voice/voiceModels'
import {
  getObserverState,
  onObserverState,
  setPaused,
  startObserver,
  stopObserver,
  type ObserverState
} from './companion/observer'
import { t } from './system/i18n'
import { followLanguage, removeDownloadedEngine } from './ai/localModels'
import { flushOfficialCache } from './games/officialCache'
import { warmOfficial } from './games/officialWarmup'

const preloadPath = join(__dirname, '../preload/index.js')
let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
// The shortcuts registered right now ('' = none), and whether they are paused while the player
// picks a new one in Settings.
const registered = { main: '', voice: '' }
let shortcutsPaused = false
let quitting = false

function registerHandlers(): void {
  registerLegalHandlers()
  registerAssistantHandlers()
  registerGameHandlers()
  registerModelHandlers()
  registerVoiceHandlers()
  registerAppHandlers(
    () => {
      const settings = getSettings()
      return {
        shortcut: settings.shortcut,
        shortcutRegistered: shortcutsPaused || registered.main === settings.shortcut,
        voiceShortcut: settings.voiceShortcut,
        voiceShortcutRegistered:
          shortcutsPaused || !settings.voiceInput || registered.voice === settings.voiceShortcut
      }
    },
    (paused) => {
      shortcutsPaused = paused
      updateShortcuts(getSettings())
    }
  )
}

// HMR for renderer base on electron-vite cli.
// Load the remote URL for development or the local html file for production.
function loadRenderer(win: BrowserWindow, hash = ''): void {
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#${hash}`)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'), { hash })
  }
}

function showMainWindow(): void {
  // The window may have been destroyed (e.g. the page closed itself); open a new one.
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 960,
    height: 700,
    minWidth: 640,
    minHeight: 480,
    backgroundColor: '#15161a',
    show: false,
    autoHideMenuBar: true,
    title: 'GameMate',
    // The title bar and taskbar icon (the installed app's .exe has it too).
    icon,
    webPreferences: {
      preload: preloadPath,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  themeTitleBar(mainWindow)
  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  // Closing the window keeps GameMate running in the tray so the shortcuts still work,
  // unless the player turned that off. The window really closes, which frees its page's memory;
  // opening GameMate again makes a new one that shows the same chat (see system/session).
  mainWindow.on('close', () => {
    if (quitting || getSettings().closeToTray) return
    // Quit once this close has gone through; quitting from inside the handler cancels it.
    setImmediate(() => app.quit())
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  loadRenderer(mainWindow)
}

// The companion's state in the tray, with the game's name once there is one.
function trayStatus(observer: ObserverState): string {
  const status = observer.status === 'analyzing' ? 'watching' : observer.status
  if (status === 'watching' && observer.game) {
    return t('tray.status.watchingGame', { game: observer.game })
  }
  // The tray has no shorter text of its own for this one: the companion's explanation is used.
  if (status === 'blocked-by-fullscreen') return t('companion.status.blocked-by-fullscreen')
  return t(`tray.status.${status}`)
}

function updateTray(observer: ObserverState): void {
  if (!tray) return
  const watching = observer.status !== 'off'
  const label = trayStatus(observer)
  tray.setToolTip(`GameMate · ${label}`)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label, enabled: false },
      ...(watching
        ? [
            {
              label: observer.paused ? t('tray.resume') : t('tray.pause'),
              click: () => setPaused(!observer.paused)
            }
          ]
        : []),
      { type: 'separator' },
      { label: t('tray.ask', { shortcut: getSettings().shortcut }), click: () => openOverlay() },
      { label: t('tray.open'), click: showMainWindow },
      { type: 'separator' },
      {
        label: t('tray.quit'),
        click: () => {
          quitting = true
          app.quit()
        }
      }
    ])
  )
}

function createTray(): void {
  tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }))
  tray.on('double-click', showMainWindow)
  updateTray(getObserverState())
  onObserverState(updateTray)
}

// The in-game window, from a shortcut or the tray. Before the Terms are accepted, the main window
// opens instead, where the player can accept them.
function openOverlay(voice = false): void {
  if (!termsAccepted()) {
    showMainWindow()
    return
  }
  // The player is in their game: GameMate follows it before showing up, and reads its latest
  // official news in the background.
  followForegroundGame()
  warmOfficial()
  // A spoken question is on its way, so the AI model loads now. For a typed one the window asks
  // for it at the first key press: opening and closing the window again loads nothing.
  if (voice) warmUp()
  toggleOverlay(voice)
}

// Registers the player's shortcuts, again whenever they change. The voice shortcut only exists
// while voice input is on, so the key stays free for games. Registering fails when another app
// (e.g. PowerToys Run) already owns the keys; Settings then says so.
function updateShortcuts(settings: Settings): void {
  const wanted = {
    main: shortcutsPaused ? '' : settings.shortcut,
    voice: shortcutsPaused || !settings.voiceInput ? '' : settings.voiceShortcut
  }
  const which = ['main', 'voice'] as const
  // Free the old keys first, so the two shortcuts can swap.
  for (const w of which) {
    if (registered[w] && registered[w] !== wanted[w]) {
      globalShortcut.unregister(registered[w])
      registered[w] = ''
    }
  }
  for (const w of which) {
    if (!wanted[w] || registered[w] === wanted[w]) continue
    const pressed = (): void => {
      // An answer that is only read aloud: the shortcut stops it.
      if (!overlayVisible() && stopReadingAnswer()) return
      openOverlay(w === 'voice')
    }
    if (globalShortcut.register(wanted[w], pressed)) {
      registered[w] = wanted[w]
    } else {
      console.warn(`Could not register ${wanted[w]}`)
    }
  }
}

// GameMate's own pages may use the microphone (for voice questions), and the comment pop-up may
// stream the game window while the companion watches it (see mediaAllowed). Nothing else.
function restrictPermissions(): void {
  const ownPage = (url: string): boolean =>
    url.startsWith('file://') ||
    (is.dev &&
      !!process.env['ELECTRON_RENDERER_URL'] &&
      url.startsWith(process.env['ELECTRON_RENDERER_URL']))
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const types = permission === 'media' && 'mediaTypes' in details ? details.mediaTypes : null
    callback(
      mediaAllowed({
        types: types ?? null,
        voiceInput: getSettings().voiceInput,
        watchingFromThisPage: screenWatchingFrom(contents),
        ownPage: ownPage(contents.getURL())
      })
    )
  })
  session.defaultSession.setPermissionCheckHandler(
    (_contents, permission, origin) => permission === 'media' && ownPage(origin)
  )
}

registerModelScheme()
// Lets speech recognition and the natural voice use several CPU cores (WebAssembly threads).
app.commandLine.appendSwitch('enable-features', 'SharedArrayBuffer')

startLogging()

// Only one GameMate may run: a second launch just opens the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showMainWindow)
  hardenWindows(allowedLink)

  // This method will be called when Electron has finished
  // initialization and is ready to create browser windows.
  // Some APIs can only be used after this event occurs.
  app.whenReady().then(() => {
    // Set app user model id for windows
    electronApp.setAppUserModelId('com.gamemate.app')
    // GameMate has no menu bar. Without this, Electron's default menu (File, Edit, View, Window)
    // pops up whenever Alt is pressed, as with the Alt + Space shortcut.
    Menu.setApplicationMenu(null)

    // Default open or close DevTools by F12 in development
    // and ignore CommandOrControl + R in production.
    // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    registerHandlers()
    restrictPermissions()
    serveModels()
    createWindow()
    createOverlay(loadRenderer, preloadPath)
    setUpToast(loadRenderer, preloadPath)
    createTray()
    startObserver(showToast)
    // Development only (npm start with GAMEMATE_INSPECTOR=1): what the event pipeline does, live.
    openInspectorIfAsked()
    // Development only (GAMEMATE_MEMLOG=1): memory readings per process and window.
    startMemoryLogIfAsked({
      openOverlay: () => openOverlay(),
      hideOverlay,
      showToast: (text: string) => showToast(text, screen.getPrimaryDisplay().id),
      hideToast,
      minimizeMain: () => mainWindow?.minimize()
    })
    startUpdater()

    updateShortcuts(getSettings())
    onSettingsChanged(updateShortcuts)
    // The tray menu names the shortcut.
    onSettingsChanged(() => updateTray(getObserverState()))
    followLanguage()
    // Kokoro's English-only files from GameMate 0.1.3 (340 MB); today's download is kept.
    removeOldVoice(join(app.getPath('userData'), 'models')).catch((error) =>
      console.error('Could not remove the old voice:', error)
    )
    // The engine GameMate 0.5.2 and earlier downloaded; it now comes with the installer. Only an
    // installed copy cleans up, so running from source never touches an installed GameMate's files.
    if (app.isPackaged) void removeDownloadedEngine()
    // Free the built-in engine's memory as soon as its model is no longer the one in use.
    onSettingsChanged((settings) => {
      const running = runningModel()
      if (running && (settings.localBackend !== 'builtin' || settings.builtinModel !== running)) {
        void stopMainEngine()
      }
      // A different place for reading screenshots takes a restart; the next question starts it.
      if (!engineUpToDate(settings)) void stopMainEngine()
      // The same for the comment writer, which also stops when it won't be writing.
      if (!commentaryEngineUpToDate(settings) || !commentaryWriterFor(settings)) {
        void stopCommentaryEngine()
      }
    })
    // Withdrawing consent for an online AI also forgets its key.
    let agreed = getSettings().providers
    onSettingsChanged(({ providers }) => {
      for (const id of CLOUD_PROVIDERS) {
        if (agreed[id].consent && !providers[id].consent) clearKey(id)
      }
      agreed = providers
    })

    app.on('activate', function () {
      // On macOS it's common to re-create a window in the app when the
      // dock icon is clicked and there are no other windows open.
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('before-quit', () => {
  quitting = true
})

let cleanedUp = false

app.on('will-quit', (event) => {
  if (cleanedUp) return
  // Hold the quit until the AI models are freed and the built-in engine has stopped, so
  // nothing GameMate started keeps running.
  event.preventDefault()
  cleanedUp = true
  stopObserver()
  stopScreenWatch()
  closeToast()
  shutdownOcr()
  flushSettings()
  flushOfficialCache()
  globalShortcut.unregisterAll()
  Promise.allSettled([unloadModels(), stopEngine(), stopPaddle()]).finally(() => {
    // Quit again once Electron has finished with this quit: when there was nothing to clean up
    // the cleanup ends at once, and a quit asked for during this event is ignored, which left
    // GameMate running in the background. (app.exit would skip installing a downloaded update.)
    setImmediate(() => app.quit())
  })
})

// GameMate lives in the tray, so closing every window doesn't quit it.
app.on('window-all-closed', () => {})

// The floating question window opened with the global shortcut, shown on top of games.
import { app, BrowserWindow, screen } from 'electron'
import { captureDisplay, type Screenshot } from './capture'
import { getSettings, type Settings } from '../system/settings'
import { canReadAloud } from '../voice/aloud'

const WIDTH = 640
const MIN_HEIGHT = 72
const MAX_HEIGHT = 560

let overlay: BrowserWindow | null = null
// Screenshot taken the moment the shortcut was pressed, so it shows the game, not GameMate.
let pendingShot: Promise<Screenshot | null> = Promise.resolve(null)

export function createOverlay(
  load: (win: BrowserWindow, hash: string) => void,
  preload: string
): void {
  overlay = new BrowserWindow({
    width: WIDTH,
    height: MIN_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  // 'screen-saver' keeps it above borderless/full-screen windowed games.
  overlay.setAlwaysOnTop(true, 'screen-saver')
  // Keep the floating window out of every screenshot, including GameMate's own.
  overlay.setContentProtection(true)
  // Alt+F4 or a close message would destroy the window; keep it and just hide it instead.
  let quitting = false
  app.once('before-quit', () => (quitting = true))
  overlay.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    overlay?.hide()
  })
  load(overlay, 'overlay')
}

// listen: opened with the voice shortcut, so start recording a spoken question.
export function toggleOverlay(listen = false): void {
  if (!overlay) return
  if (overlay.isVisible() && overlay.isFocused()) {
    // The voice shortcut on an open window starts (or stops) listening instead of hiding it.
    if (listen) overlay.webContents.send('overlay:listen')
    else overlay.hide()
    return
  }

  const settings = getSettings()
  const aloudOnly = settings.answersAloudOnly && canReadAloud(settings)
  // The hidden page records the question and plays its sounds, so it keeps running at full speed.
  overlay.webContents.setBackgroundThrottling(!aloudOnly)
  if (listen && aloudOnly) {
    // Only heard: the window stays as it is and the game keeps the focus.
    pendingShot = shoot(settings)
    overlay.webContents.send('overlay:listen-quietly')
    return
  }
  if (!overlay.isVisible()) pendingShot = shoot(settings)
  showOverlay()
  overlay.webContents.send('overlay:shown', listen)
}

const playersDisplay = (): Electron.Display =>
  screen.getDisplayNearestPoint(screen.getCursorScreenPoint())

// "Disabled" turns off all screen access, including the shortcut's screenshot.
function shoot(settings: Settings): Promise<Screenshot | null> {
  if (!settings.overlayScreenshot || settings.companionMode === 'disabled') {
    return Promise.resolve(null)
  }
  return captureDisplay(playersDisplay().id).catch((error) => {
    console.error('Screenshot failed', error)
    return null
  })
}

// Opens the window where the player is, with whatever it last showed.
export function showOverlay(): void {
  if (!overlay) return
  if (!overlay.isVisible()) {
    // setPosition/setSize rather than setBounds: setBounds miscalculates the size when
    // moving between monitors with different display scaling.
    const { x, y, width, height } = playersDisplay().workArea
    overlay.setPosition(Math.round(x + (width - WIDTH) / 2), Math.round(y + height * 0.12))
  }
  overlay.show()
  overlay.focus()
}

// The voice failed on an answer that was only read aloud: the player reads it instead.
export function showUnheardAnswer(): void {
  showOverlay()
  overlay?.webContents.send('overlay:unheard')
}

export function overlayVisible(): boolean {
  return !!overlay?.isVisible()
}

export function hideOverlay(): void {
  overlay?.hide()
}

export function setOverlayHeight(height: unknown): void {
  if (!overlay || typeof height !== 'number' || !Number.isFinite(height)) return
  const h = Math.round(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height)))
  overlay.setSize(WIDTH, h)
}

export function takePendingScreenshot(): Promise<Screenshot | null> {
  const shot = pendingShot
  // Each screenshot is used for one question at most.
  pendingShot = Promise.resolve(null)
  return shot
}

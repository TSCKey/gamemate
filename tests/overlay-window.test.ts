import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '../src/shared/types'

// The in-game window, without Electron: what the shortcuts do to it.
const win = vi.hoisted(() => ({
  visible: false,
  focused: false,
  sent: [] as unknown[][],
  throttled: true
}))
vi.mock('electron', () => ({
  app: { once: () => {} },
  BrowserWindow: class {
    webContents = {
      send: (...args: unknown[]) => win.sent.push(args),
      setBackgroundThrottling: (on: boolean) => (win.throttled = on)
    }
    setAlwaysOnTop(): void {}
    setContentProtection(): void {}
    setPosition(): void {}
    on(): void {}
    isVisible = (): boolean => win.visible
    isFocused = (): boolean => win.focused
    show = (): void => void (win.visible = true)
    focus = (): void => void (win.focused = true)
    hide = (): void => void (win.visible = win.focused = false)
  },
  screen: {
    getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    getDisplayNearestPoint: () => ({ id: 7, workArea: { x: 0, y: 0, width: 1920, height: 1080 } })
  }
}))
const captureDisplay = vi.hoisted(() => vi.fn(async () => ({ base64: 'shot' })))
vi.mock('../src/main/windows/capture', () => ({ captureDisplay }))
const current = vi.hoisted(() => ({ settings: {} as Partial<Settings>, voice: true }))
vi.mock('../src/main/system/settings', () => ({ getSettings: () => current.settings }))
vi.mock('../src/main/voice/aloud', () => ({ canReadAloud: () => current.voice }))

const overlay = await import('../src/main/windows/overlay')
overlay.createOverlay(() => {}, 'preload.js')

describe('the in-game window with answers only read aloud', () => {
  beforeEach(() => {
    Object.assign(win, { visible: false, focused: false, sent: [], throttled: true })
    captureDisplay.mockClear()
    current.voice = true
    current.settings = {
      answersAloudOnly: true,
      overlayScreenshot: true,
      companionMode: 'on-demand'
    }
  })

  it('stays hidden for a spoken question, which still gets its screenshot', async () => {
    overlay.toggleOverlay(true)
    expect(win).toMatchObject({ visible: false, focused: false, throttled: false })
    expect(win.sent).toEqual([['overlay:listen-quietly']])
    expect(await overlay.takePendingScreenshot()).toEqual({ base64: 'shot' })
  })

  it('takes no screenshot in Disabled mode', async () => {
    current.settings.companionMode = 'disabled'
    overlay.toggleOverlay(true)
    expect(await overlay.takePendingScreenshot()).toBeNull()
    expect(captureDisplay).not.toHaveBeenCalled()
  })

  it('opens for a typed question', () => {
    overlay.toggleOverlay(false)
    expect(win).toMatchObject({ visible: true, focused: true })
    expect(win.sent).toEqual([['overlay:shown', false]])
  })

  it('takes no focus from the game when it is open behind it', () => {
    win.visible = true
    overlay.toggleOverlay(true)
    expect(win.focused).toBe(false)
    expect(win.sent).toEqual([['overlay:listen-quietly']])
  })

  it('opens when nothing could be heard, or the player didn’t choose it', () => {
    current.voice = false
    overlay.toggleOverlay(true)
    expect(win.visible).toBe(true)
    expect(win.sent).toEqual([['overlay:shown', true]])
    overlay.hideOverlay()
    current.voice = true
    current.settings.answersAloudOnly = false
    overlay.toggleOverlay(true)
    expect(win.visible).toBe(true)
    expect(win.throttled).toBe(true)
  })
})

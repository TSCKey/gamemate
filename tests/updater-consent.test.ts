// An installed GameMate never asks GitHub for updates before the player accepted the Terms of
// Use, and an update installer is only taken when it is signed by GameMate's publisher.
import { readFileSync } from 'fs'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '../src/shared/types'

const checkForUpdates = vi.fn(async () => null)
const downloadUpdate = vi.fn(async () => [])

vi.mock('electron', () => ({
  app: { isPackaged: true, getVersion: () => '0.5.2', getPath: () => 'C:\\nowhere' },
  BrowserWindow: { getAllWindows: () => [] },
  net: { fetch: vi.fn() }
}))
vi.mock('electron-updater', () => ({
  autoUpdater: { on: vi.fn(), checkForUpdates, downloadUpdate, quitAndInstall: vi.fn() },
  CancellationToken: class {
    cancelled = false
    cancel(): void {
      this.cancelled = true
    }
  }
}))
vi.mock('../src/main/games/current', () => ({ foregroundGame: () => null }))

let settings = { autoUpdate: true, autoDownloadUpdates: false, language: 'en', termsVersion: 0 }
const listeners: ((s: Settings) => void)[] = []
vi.mock('../src/main/system/settings', () => ({
  getSettings: () => settings,
  onSettingsChanged: (fn: (s: Settings) => void) => listeners.push(fn),
  termsAccepted: (s = settings) => s.termsVersion > 0
}))

const change = (patch: Partial<typeof settings>): void => {
  settings = { ...settings, ...patch }
  for (const fn of listeners) fn(settings as unknown as Settings)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetModules()
  checkForUpdates.mockClear()
  listeners.length = 0
  settings = { autoUpdate: true, autoDownloadUpdates: false, language: 'en', termsVersion: 0 }
})
afterEach(() => vi.useRealTimers())

describe('update checks and the Terms of Use', () => {
  it('make no check, automatic or by hand, before the Terms are accepted', async () => {
    const updater = await import('../src/main/system/updater')
    updater.startUpdater()
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)
    await updater.checkForUpdates()
    await updater.downloadUpdate()
    expect(checkForUpdates).not.toHaveBeenCalled()
    expect(downloadUpdate).not.toHaveBeenCalled()
  })

  it('start once the Terms are accepted, and stop when they are withdrawn', async () => {
    const updater = await import('../src/main/system/updater')
    updater.startUpdater()
    change({ termsVersion: 3 })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(checkForUpdates).toHaveBeenCalledTimes(1)
    change({ termsVersion: 0 })
    await vi.advanceTimersByTimeAsync(7 * 24 * 60 * 60 * 1000)
    expect(checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('stay off with automatic checks turned off, even after accepting', async () => {
    settings.autoUpdate = false
    const updater = await import('../src/main/system/updater')
    updater.startUpdater()
    change({ termsVersion: 3 })
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)
    expect(checkForUpdates).not.toHaveBeenCalled()
  })

  it('are refused over IPC before the Terms are accepted', () => {
    const gate = readFileSync(join(__dirname, '..', 'src', 'main', 'ipc', 'legal.ts'), 'utf8')
    const list = gate.slice(gate.indexOf('AFTER_TERMS'), gate.indexOf('])'))
    for (const channel of ['updates:check', 'updates:download', 'updates:install']) {
      expect(list).toContain(`'${channel}'`)
    }
  })

  it('are never made by a copy installed from the Microsoft Store, which updates it itself', async () => {
    Object.defineProperty(process, 'windowsStore', { value: true, configurable: true })
    try {
      const updater = await import('../src/main/system/updater')
      updater.startUpdater()
      change({ termsVersion: 3 })
      await vi.advanceTimersByTimeAsync(7 * 24 * 60 * 60 * 1000)
      expect(await updater.checkForUpdates()).toEqual({ status: 'store', version: '0.5.2' })
      expect(checkForUpdates).not.toHaveBeenCalled()
      expect(downloadUpdate).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(process, 'windowsStore', { value: undefined, configurable: true })
    }
  })
})

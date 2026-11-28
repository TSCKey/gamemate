import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_FREE_MODELS_AFTER,
  freeModelsAfterMs,
  idleTimer,
  isFreeModelsAfter
} from '../src/shared/idle'

const userData = mkdtempSync(join(tmpdir(), 'gamemate-free-models-'))
vi.mock('electron', () => ({
  app: { getPath: () => userData, getAppPath: () => join(__dirname, '..') },
  BrowserWindow: { getAllWindows: () => [] }
}))
vi.mock('koffi', () => ({ default: {} }))

const settingsFile = join(userData, 'settings.json')
const loadSettings = async (): Promise<typeof import('../src/main/system/settings')> => {
  vi.resetModules()
  return import('../src/main/system/settings')
}

describe('how long the models stay loaded', () => {
  beforeEach(() => writeFileSync(settingsFile, '{}'))

  it('is 30 seconds unless the player picks another wait', async () => {
    expect(DEFAULT_FREE_MODELS_AFTER).toBe(30)
    const { getSettings } = await loadSettings()
    expect(getSettings().freeModelsAfter).toBe(30)
  })

  it('accepts only the waits Settings offers', async () => {
    const { updateSettings } = await loadSettings()
    expect(updateSettings({ freeModelsAfter: 300 }).freeModelsAfter).toBe(300)
    expect(updateSettings({ freeModelsAfter: 7 }).freeModelsAfter).toBe(300)
    expect(updateSettings({ freeModelsAfter: '60' }).freeModelsAfter).toBe(300)
    expect(updateSettings({ freeModelsAfter: 900 }).freeModelsAfter).toBe(900)
  })

  it('turns a saved wait it no longer offers back into the default', async () => {
    writeFileSync(settingsFile, JSON.stringify({ freeModelsAfter: 45 }))
    const { getSettings } = await loadSettings()
    expect(getSettings().freeModelsAfter).toBe(30)
  })

  it('reads a missing or unknown wait as the default', () => {
    expect(freeModelsAfterMs(120)).toBe(120_000)
    expect(freeModelsAfterMs(undefined)).toBe(30_000)
    expect(freeModelsAfterMs(-1)).toBe(30_000)
    expect(isFreeModelsAfter(60)).toBe(true)
    expect(isFreeModelsAfter(61)).toBe(false)
  })

  it('tells Ollama the same wait', async () => {
    vi.resetModules()
    const { keepAlive } = await import('../src/main/ai/ollamaClient')
    expect(keepAlive(30)).toBe('30s')
    expect(keepAlive(900)).toBe('900s')
    expect(keepAlive(undefined)).toBe('30s')
  })
})

describe('an idle timer that follows the setting', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('uses the wait in force at each use', () => {
    let seconds = 30
    const free = vi.fn()
    const idle = idleTimer(() => seconds * 1000, free)
    idle.touch()
    vi.advanceTimersByTime(30_000)
    expect(free).toHaveBeenCalledTimes(1)

    seconds = 300
    idle.touch()
    vi.advanceTimersByTime(60_000)
    expect(free).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(240_000)
    expect(free).toHaveBeenCalledTimes(2)
  })
})

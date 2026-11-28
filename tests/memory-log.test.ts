import { describe, expect, it, vi } from 'vitest'

const packaged = { value: false }
vi.mock('electron', () => ({
  app: {
    get isPackaged() {
      return packaged.value
    },
    getPath: () => '',
    getAppMetrics: () => [
      {
        type: 'Browser',
        pid: 1,
        memory: { workingSetSize: 102400, privateBytes: 51200 },
        cpu: { percentCPUUsage: 0 }
      },
      {
        type: 'Tab',
        pid: 2,
        memory: { workingSetSize: 20480, privateBytes: 10240 },
        cpu: { percentCPUUsage: 1.25 }
      }
    ]
  },
  BrowserWindow: { getAllWindows: () => [] },
  webContents: {
    getAllWebContents: () => [
      {
        isDestroyed: () => false,
        getOSProcessId: () => 2,
        getURL: () => 'file:///x/index.html#overlay'
      }
    ]
  }
}))
vi.mock('../src/main/ai/llamaEngine', () => ({
  runningModel: () => 'qwen3.5-2b',
  runningCommentaryModel: () => null
}))
vi.mock('../src/main/ocr/paddle', () => ({ paddleRunning: () => false }))
vi.mock('../src/main/system/ocr', () => ({ ocrHelperRunning: () => false }))
vi.mock('../src/main/windows/toast', () => ({ toastOpen: () => true }))

const { memoryLogAllowed, memoryReading, startMemoryLogIfAsked } =
  await import('../src/main/system/memoryLog')

describe('developer memory log', () => {
  it('runs only from source, and only when asked', () => {
    expect(memoryLogAllowed(false, { GAMEMATE_MEMLOG: '1' })).toBe(true)
    expect(memoryLogAllowed(true, { GAMEMATE_MEMLOG: '1' })).toBe(false)
    expect(memoryLogAllowed(false, {})).toBe(false)
    expect(memoryLogAllowed(false, { GAMEMATE_MEMLOG: 'true' })).toBe(false)
  })

  it('exposes no hooks in a release build', () => {
    packaged.value = true
    const env = process.env['GAMEMATE_MEMLOG']
    process.env['GAMEMATE_MEMLOG'] = '1'
    startMemoryLogIfAsked({ openOverlay: () => {} })
    process.env['GAMEMATE_MEMLOG'] = env
    packaged.value = false
    expect((globalThis as { __gamemateDev?: unknown }).__gamemateDev).toBeUndefined()
  })

  it('reads each process with the page it shows, and what is loaded', () => {
    const reading = memoryReading('test')
    expect(reading.totalWorkingSetMB).toBe(120)
    expect(reading.totalPrivateMB).toBe(60)
    expect(reading.processes[1]).toMatchObject({ type: 'Tab', url: '#overlay', cpu: 1.3 })
    expect(reading.processes[0].url).toBeUndefined()
    expect(reading.loaded).toEqual({
      mainModel: 'qwen3.5-2b',
      commentaryModel: null,
      killFeedReader: false,
      windowsOcrHelper: false,
      popupWindow: true
    })
  })
})

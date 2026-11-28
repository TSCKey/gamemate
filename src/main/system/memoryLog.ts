// Developer memory readings: what each of GameMate's processes and windows takes. It exists only
// when GameMate runs from its source with GAMEMATE_MEMLOG=1; a release build never starts it. Each
// reading is one JSON line in memlog.jsonl in the user data folder, every GAMEMATE_MEMLOG_SECONDS
// (default 15) and whenever `markMemory` names a moment (a window opened, a voice model loaded).
// The scenario in docs/perf drives GameMate through the developer hooks below, reached over the
// main process's inspector (--inspect). Its text is for developers and is not translated.
import { appendFile } from 'fs'
import { join } from 'path'
import { app, BrowserWindow, webContents } from 'electron'
import { runningCommentaryModel, runningModel } from '../ai/llamaEngine'
import { paddleRunning } from '../ocr/paddle'
import { ocrHelperRunning } from './ocr'
import { toastOpen } from '../windows/toast'

export function memoryLogAllowed(packaged: boolean, env: NodeJS.ProcessEnv): boolean {
  return !packaged && env['GAMEMATE_MEMLOG'] === '1'
}

let file: string | null = null

export interface MemoryReading {
  at: string
  label: string
  totalWorkingSetMB: number
  totalPrivateMB: number
  processes: {
    type: string
    pid: number
    name?: string
    serviceName?: string
    workingSetMB: number
    privateMB: number
    cpu: number
    url?: string
  }[]
  windows: { id: number; url: string; visible: boolean; destroyed: boolean; pid: number }[]
  main: {
    rssMB: number
    heapUsedMB: number
    heapTotalMB: number
    externalMB: number
    arrayBuffersMB: number
  }
  // What the main process has loaded or running (the voice models live in the pages' workers).
  loaded: {
    mainModel: string | null
    commentaryModel: string | null
    killFeedReader: boolean
    windowsOcrHelper: boolean
    popupWindow: boolean
  }
}

const mb = (kb: number): number => Math.round(kb / 1024)
const mbBytes = (bytes: number): number => Math.round(bytes / 1024 / 1024)

export function memoryReading(label: string): MemoryReading {
  // A page's process is told apart by its URL's hash (#overlay, #toast) or its type.
  const urlByPid = new Map<number, string>()
  for (const contents of webContents.getAllWebContents()) {
    if (contents.isDestroyed()) continue
    urlByPid.set(contents.getOSProcessId(), contents.getURL().replace(/^.*?(#|$)/, '#'))
  }
  const processes = app.getAppMetrics().map((m) => ({
    type: m.type,
    pid: m.pid,
    name: m.name,
    serviceName: m.serviceName,
    workingSetMB: mb(m.memory.workingSetSize),
    privateMB: mb(m.memory.privateBytes ?? 0),
    cpu: Math.round(m.cpu.percentCPUUsage * 10) / 10,
    url: urlByPid.get(m.pid)
  }))
  const windows = BrowserWindow.getAllWindows().map((w) => ({
    id: w.id,
    url: w.isDestroyed() ? '' : w.webContents.getURL().replace(/^.*?(#|$)/, '#'),
    visible: !w.isDestroyed() && w.isVisible(),
    destroyed: w.isDestroyed(),
    pid: w.isDestroyed() ? 0 : w.webContents.getOSProcessId()
  }))
  const m = process.memoryUsage()
  return {
    at: new Date().toISOString(),
    label,
    totalWorkingSetMB: processes.reduce((s, p) => s + p.workingSetMB, 0),
    totalPrivateMB: processes.reduce((s, p) => s + p.privateMB, 0),
    processes,
    windows,
    main: {
      rssMB: mbBytes(m.rss),
      heapUsedMB: mbBytes(m.heapUsed),
      heapTotalMB: mbBytes(m.heapTotal),
      externalMB: mbBytes(m.external),
      arrayBuffersMB: mbBytes(m.arrayBuffers)
    },
    loaded: {
      mainModel: runningModel(),
      commentaryModel: runningCommentaryModel(),
      killFeedReader: paddleRunning(),
      windowsOcrHelper: ocrHelperRunning(),
      popupWindow: toastOpen()
    }
  }
}

// Writes a reading named after the moment, when the log is on.
export function markMemory(label: string): void {
  if (!file) return
  appendFile(file, JSON.stringify(memoryReading(label)) + '\n', () => {})
}

// What the scenario can do that a page can't ask for: open the in-game window, show a comment.
export type DevHooks = Record<string, (...args: never[]) => unknown>

export function startMemoryLogIfAsked(hooks: DevHooks): void {
  if (!memoryLogAllowed(app.isPackaged, process.env)) return
  ;(globalThis as { __gamemateDev?: unknown }).__gamemateDev = {
    ...hooks,
    reading: (label: string) => {
      markMemory(label)
      return memoryReading(label)
    }
  }
  file = join(app.getPath('userData'), 'memlog.jsonl')
  const seconds = Number(process.env['GAMEMATE_MEMLOG_SECONDS']) || 15
  markMemory('start')
  setInterval(() => markMemory('tick'), seconds * 1000).unref()
  console.info(`Memory log on (development only): ${file}`)
}

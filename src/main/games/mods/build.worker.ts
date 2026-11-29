// Builds a modpack's mod index off GameMate's main thread (started by service.ts), so reading a
// few hundred jars never holds up a window. It only reads the pack's files and writes the index.
import { parentPort, workerData } from 'worker_threads'
import { buildPackIndex } from './packIndex'

export interface BuildJob {
  instance: string
  cacheDir: string
  language: string
  hashes: boolean
}

export type BuildMessage =
  | { type: 'progress'; done: number; total: number }
  | { type: 'done'; mods: number; ms: number }
  | { type: 'failed'; error: string }

const job = workerData as BuildJob
const post = (message: BuildMessage): void => parentPort?.postMessage(message)

buildPackIndex({
  ...job,
  // A short pause between jars: a big pack takes a little longer, without a busy core next to
  // the game.
  pauseMs: 2,
  onProgress: (done, total) => {
    if (done % 10 === 0 || done === total) post({ type: 'progress', done, total })
  }
}).then(
  (summary) => post({ type: 'done', mods: summary.mods.length, ms: summary.buildMs }),
  (error: unknown) =>
    post({ type: 'failed', error: error instanceof Error ? error.message : String(error) })
)

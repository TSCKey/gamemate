// Variant C's small model: a llama-server of its own, started for the benchmark with
// GameMate's engine (llama.cpp b11960) and a GGUF file, text only. It is asked only when the
// rules are unsure (see needsModel), for the kind of question and the topic's English name, as
// JSON. Its memory is measured the way Task Manager shows it (private working set), after loading,
// after the run, and after unloading and loading it again; graphics memory from nvidia-smi.
//
//   BENCH_MODEL       the GGUF file (required)
//   BENCH_ENGINE      llama-server.exe (default: GameMate's, in %APPDATA%\gamemate\engine)
//   BENCH_DEVICE      gpu (default) or cpu
//   BENCH_MODEL_LABEL a name for the tables
import { execFile, spawn, type ChildProcess } from 'child_process'
import { randomBytes } from 'crypto'
import { statSync } from 'fs'
import { createServer, type AddressInfo } from 'net'
import { basename, dirname, join } from 'path'
import { promisify } from 'util'
import { chatCompletion, type EngineServer } from '../../src/main/ai/llamaClient'
import { chooseDevices } from '../../src/main/ai/llamaEngine'
import { MIN_CONFIDENCE, SEARCH_INTENTS, type SearchIntent } from '../../src/main/search/intent'
import type { Draft, Refinement, SearchSources } from '../../src/main/search/pipeline'
import { percentile } from './metrics'

const run = promisify(execFile)

// When the rules are unsure: a weak kind of question, or topic words they couldn't put into
// English (another script, or a word the word list doesn't have).
export function needsModel(draft: Draft): boolean {
  const { intent, query } = draft
  if (intent.confidence < MIN_CONFIDENCE) return true
  if (query.untranslated.length) return true
  return query.language !== 'en' && !query.topic && ['how_to', 'lore'].includes(intent.intent)
}

const SYSTEM = [
  "You help a game search engine. Given a player's question about a video game, reply with JSON only.",
  'kind: patch_notes (changes in a patch, nerfs, buffs), latest_update (what is new, news, seasons, events, release dates), how_to (how to do, find, get, beat or craft something, how something works), lore (story, characters, history), build_meta (best builds, loadouts, tier lists, strongest picks) or general (anything else, small talk).',
  'topic: the English name of the thing the question is about, written as the game\'s English wiki would title its page (for example "Moon Lord" or "Diamond"), or "" when it names no thing. Translate names from other languages into the game\'s English names.',
  'Never answer the question.'
].join('\n')

const SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: [...SEARCH_INTENTS] },
    topic: { type: 'string' }
  },
  required: ['kind', 'topic']
}

// What the model said, kept only if it looks like search words.
export function parseReply(text: string): { kind: SearchIntent; topic: string } | null {
  try {
    const data = JSON.parse(text) as { kind?: unknown; topic?: unknown }
    const kind = SEARCH_INTENTS.find((i) => i === data.kind)
    const topic = typeof data.topic === 'string' ? data.topic.trim() : ''
    if (!kind) return null
    if (topic.length > 60 || /[^\p{L}\p{N} '’:.-]/u.test(topic)) return { kind, topic: '' }
    return { kind, topic }
  } catch {
    return null
  }
}

const capital = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1)

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
  })
}

interface Memory {
  privateMb: number
  workingSetMb: number
  vramMb: number | null
}

// The process's private working set and working set (Task Manager's figures), and its graphics
// memory on an NVIDIA card.
async function memoryOf(pid: number): Promise<Memory> {
  const { stdout } = await run('powershell.exe', [
    '-NoProfile',
    '-Command',
    `$p = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter "IDProcess=${pid}"; "$($p.WorkingSetPrivate) $($p.WorkingSet)"`
  ])
  const [privateBytes, ws] = stdout.trim().split(/\s+/).map(Number)
  // nvidia-smi lists the processes using the card; 0 when this one isn't among them.
  const vramMb = await run('nvidia-smi', [
    '--query-compute-apps=pid,used_memory',
    '--format=csv,noheader,nounits'
  ])
    .then(({ stdout }) => {
      const line = stdout.split(/\r?\n/).find((l) => l.trim().startsWith(`${pid},`))
      return line ? Number(line.split(',')[1]) : 0
    })
    .catch(() => null)
  return { privateMb: privateBytes / 1e6, workingSetMb: ws / 1e6, vramMb }
}

interface Server {
  proc: ChildProcess
  server: EngineServer
  readyMs: number
}

// The graphics card GameMate would use (the dedicated one, not the integrated chip).
async function mainDevice(engine: string): Promise<string | null> {
  const { stdout } = await run(engine, ['--list-devices'], { cwd: dirname(engine) }).catch(() => ({
    stdout: ''
  }))
  return chooseDevices(stdout).main
}

async function startServer(engine: string, model: string, cpu: boolean): Promise<Server> {
  const port = await freePort()
  const apiKey = randomBytes(16).toString('hex')
  const device = cpu ? null : await mainDevice(engine)
  const args = [
    ...['-m', model, '--host', '127.0.0.1', '--port', String(port), '--api-key', apiKey],
    ...['-c', '2048', '-np', '1', '--no-webui', '-fa', 'on', '-ctk', 'q8_0', '-ctv', 'q8_0'],
    ...(cpu ? ['-dev', 'none', '-ngl', '0'] : device ? ['-dev', device] : [])
  ]
  const started = performance.now()
  const proc = spawn(engine, args, { cwd: dirname(engine), windowsHide: true, stdio: 'ignore' })
  const server = { url: `http://127.0.0.1:${port}`, apiKey }
  for (;;) {
    if (proc.exitCode !== null) throw new Error(`llama-server exited with ${proc.exitCode}`)
    const ok = await fetch(`${server.url}/health`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(2_000)
    })
      .then((r) => r.ok)
      .catch(() => false)
    if (ok) break
    if (performance.now() - started > 180_000) {
      proc.kill()
      throw new Error('llama-server did not start')
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  return { proc, server, readyMs: performance.now() - started }
}

async function stopServer(s: Server | null): Promise<number> {
  if (!s || s.proc.exitCode !== null) return 0
  const started = performance.now()
  const exited = new Promise((r) => s.proc.once('exit', r))
  s.proc.kill()
  await exited
  return performance.now() - started
}

export async function startModel(): Promise<{
  label: string
  refine: NonNullable<SearchSources['refine']>
  afterRun: () => Promise<void>
  stop: () => Promise<void>
  report: () => object
}> {
  const model = process.env.BENCH_MODEL
  if (!model) throw new Error('Set BENCH_MODEL to a GGUF file for variant C.')
  const engine =
    process.env.BENCH_ENGINE ??
    join(process.env.APPDATA ?? '', 'gamemate', 'engine', 'b11960', 'llama-server.exe')
  const cpu = process.env.BENCH_DEVICE === 'cpu'
  const label = process.env.BENCH_MODEL_LABEL ?? `${basename(model, '.gguf')}${cpu ? ', CPU' : ''}`
  const memory: Record<string, Memory> = {}
  const times: number[] = []
  let current: Server | null = await startServer(engine, model, cpu)
  const loadMs = current.readyMs
  memory.afterLoad = await memoryOf(current.proc.pid!)
  let unloadMs = 0
  let reloadMs = 0

  const refine = async (draft: Draft, signal: AbortSignal): Promise<Refinement | null> => {
    if (!needsModel(draft) || !current) return null
    const started = performance.now()
    const reply = await chatCompletion(
      current.server,
      [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: `Game: ${draft.game.game?.name ?? 'unknown'}\nQuestion: ${draft.question}`
        }
      ],
      { jsonSchema: SCHEMA, fast: true, signal }
    )
    const ms = performance.now() - started
    times.push(ms)
    const parsed = parseReply(reply.content)
    const out: Refinement & { modelMs: number } = { modelMs: ms }
    if (!parsed) return out
    // The rules keep a kind of question they are sure about.
    if (draft.intent.confidence < MIN_CONFIDENCE) out.intent = parsed.kind
    if (parsed.topic) {
      out.topic = parsed.topic
      const words = parsed.topic.split(/\s+/)
      out.titles = [parsed.topic, words.map(capital).join(' '), capital(parsed.topic.toLowerCase())]
    }
    return out
  }

  return {
    label,
    refine,
    afterRun: async () => {
      if (!current) return
      memory.afterRun = await memoryOf(current.proc.pid!)
      unloadMs = await stopServer(current)
      current = await startServer(engine, model, cpu)
      reloadMs = current.readyMs
      memory.afterReload = await memoryOf(current.proc.pid!)
    },
    stop: async () => {
      await stopServer(current)
      current = null
    },
    report: () => ({
      label,
      model: basename(model),
      fileMb: statSync(model).size / 1e6,
      device: cpu ? 'cpu' : 'gpu',
      loadMs,
      unloadMs,
      reloadMs,
      memory,
      calls: times.length,
      callMsMedian: percentile(times, 50),
      callMsP95: percentile(times, 95)
    })
  }
}

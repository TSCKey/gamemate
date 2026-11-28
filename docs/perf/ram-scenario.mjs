/* eslint-disable @typescript-eslint/explicit-function-return-type -- a plain Node script, run without a build */
// GameMate's standard memory scenario (see ram-baseline.md). Runs the built app (out/, from
// `npx electron-vite build`) from a fresh copy of a seed profile, drives it over the DevTools
// protocol, and takes a reading at every stage: Electron's own metrics through the developer
// memory log (GAMEMATE_MEMLOG=1, never in a release build) and Windows' private working set
// (Task Manager's "Memory" column) for every process in GameMate's tree, llama-server included.
//
//   node docs/perf/ram-scenario.mjs --seed <dir> --work <dir> [--runs 3] [--game-id steam-1172470]
//
// --seed: a user data folder with settings.json (Terms accepted) and the models/, llm/ and
//   engine/ folders the scenario uses; each run gets its own copy of settings.json and links
//   to those folders, so no chat or cache carries over between runs.
// --work: where the runs' profiles and results.json go.
// The companion step needs a game: a plain window titled "GameMate perf fake game" stands in for
// one through GAMEMATE_GAME_WINDOW, as the game named by --game-id.
// Windows only. Nothing here talks to a cloud engine.
import { spawn, execFileSync } from 'child_process'
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'fs'
import { join, resolve } from 'path'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : fallback
}
const appDir = resolve(arg('app', '.'))
const seed = resolve(arg('seed'))
const work = resolve(arg('work'))
const runs = Number(arg('runs', 3))
const gameId = arg('game-id', 'steam-1172470')
const gameTitle = 'GameMate perf fake game'
const PAGE_PORT = 9333
const MAIN_PORT = 9334
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)

// ---- DevTools protocol ----------------------------------------------------------------------
async function evaluate(wsUrl, expression, timeoutMs = 180_000) {
  const ws = new WebSocket(wsUrl)
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)))
  try {
    return await new Promise((resolveValue, reject) => {
      const timer = setTimeout(() => reject(new Error('evaluate timed out')), timeoutMs)
      ws.onmessage = (m) => {
        const msg = JSON.parse(m.data)
        if (msg.id !== 1) return
        clearTimeout(timer)
        if (msg.result?.exceptionDetails) {
          reject(new Error(msg.result.exceptionDetails.exception?.description ?? 'exception'))
        } else resolveValue(msg.result?.result?.value)
      }
      ws.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true, userGesture: true }
        })
      )
    })
  } finally {
    ws.close()
  }
}

async function targets(port) {
  return (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
}

// A GameMate page by its hash: 'main', 'overlay' or 'toast'.
async function inPage(which, body) {
  const page = (await targets(PAGE_PORT)).find(
    (p) => p.type === 'page' && (p.url.split('#')[1] || 'main') === which
  )
  if (!page) throw new Error(`no ${which} page`)
  return evaluate(page.webSocketDebuggerUrl, `(async () => { ${body} })()`)
}

async function inMain(body) {
  const [target] = await targets(MAIN_PORT)
  return evaluate(
    target.webSocketDebuggerUrl,
    `(async () => { const dev = globalThis.__gamemateDev; ${body} })()`
  )
}

// ---- Windows' view of the process tree ------------------------------------------------------
const TREE_PS = `
$root = [int]$env:GM_ROOT
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, CommandLine
$perf = @{}; Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | ForEach-Object { $perf[[int]$_.IDProcess] = $_ }
$tree = @($all | Where-Object { $_.ProcessId -eq $root }); $i = 0
while ($i -lt $tree.Count) { $id = $tree[$i].ProcessId; $tree += @($all | Where-Object { $_.ParentProcessId -eq $id }); $i++ }
$tree | ForEach-Object { $p = $perf[[int]$_.ProcessId]; [pscustomobject]@{ pid = $_.ProcessId; name = $_.Name; cmd = $_.CommandLine; privateWs = $p.WorkingSetPrivate; ws = $p.WorkingSet } } | ConvertTo-Json -Compress
`
function osTree(rootPid) {
  const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', TREE_PS], {
    env: { ...process.env, GM_ROOT: String(rootPid) },
    encoding: 'utf8',
    maxBuffer: 1 << 24
  })
  const list = JSON.parse(out)
  return (Array.isArray(list) ? list : [list]).map((p) => {
    const type = /--type=(\S+)/.exec(p.cmd ?? '')?.[1]
    const electron = /electron\.exe$|GameMate\.exe$/i.test(p.name)
    const kind = !electron
      ? 'external'
      : !type
        ? 'main'
        : type === 'renderer'
          ? 'renderer'
          : type === 'gpu-process'
            ? 'gpu'
            : 'utility'
    return {
      pid: p.pid,
      name: electron ? (type ?? 'main') : p.name,
      kind,
      privateWsMB: Math.round((p.privateWs ?? 0) / 2 ** 20),
      wsMB: Math.round((p.ws ?? 0) / 2 ** 20)
    }
  })
}

// ---- one run --------------------------------------------------------------------------------
async function run(n) {
  const profile = join(work, `run${n}`)
  rmSync(profile, { recursive: true, force: true })
  mkdirSync(profile, { recursive: true })
  cpSync(join(seed, 'settings.json'), join(profile, 'settings.json'))
  for (const dir of ['models', 'llm', 'engine']) {
    if (existsSync(join(seed, dir))) symlinkSync(join(seed, dir), join(profile, dir), 'junction')
  }
  const electron = join(appDir, 'node_modules', 'electron', 'dist', 'electron.exe')
  const child = spawn(
    electron,
    [
      '.',
      `--user-data-dir=${profile}`,
      `--remote-debugging-port=${PAGE_PORT}`,
      `--inspect=${MAIN_PORT}`
    ],
    {
      cwd: appDir,
      env: {
        ...process.env,
        GAMEMATE_MEMLOG: '1',
        GAMEMATE_MEMLOG_SECONDS: '15',
        GAMEMATE_GAME_WINDOW: gameTitle,
        GAMEMATE_GAME_ID: gameId
      },
      stdio: 'ignore'
    }
  )
  const stages = []
  const record = async (stage) => {
    const app = await inMain(`return dev.reading(${JSON.stringify(stage)})`)
    const os = osTree(child.pid)
    const pageOf = new Map(app.processes.map((p) => [p.pid, p.url]))
    for (const p of os) if (pageOf.get(p.pid)) p.page = pageOf.get(p.pid)
    stages.push({ stage, app, os })
    const sum = (k) => os.filter((p) => !k || p.kind === k).reduce((s, p) => s + p.privateWsMB, 0)
    log(
      `run ${n} ${stage}: ${sum()} MB private ws (ext ${sum('external')})`,
      JSON.stringify(app.loaded)
    )
  }
  const clickText = (text) =>
    `{ const b = [...document.querySelectorAll('button')].find((b) => b.innerText.includes(${JSON.stringify(text)})); if (!b) throw new Error('no button ' + ${JSON.stringify(text)}); b.click() }`
  const wait = (ms) => `await new Promise((r) => setTimeout(r, ${ms}))`

  try {
    for (let i = 0; ; i++) {
      try {
        await targets(MAIN_PORT)
        await inPage('main', 'return document.readyState')
        await inPage('overlay', 'return document.readyState')
        break
      } catch (error) {
        if (i > 60) throw error
        await sleep(500)
      }
    }
    log(`run ${n} started, pid ${child.pid}`)
    await sleep(30_000)
    await record('1. Fresh idle (30 s)')

    // a. Every settings tab.
    await inPage('main', `${clickText('⚙')}; ${wait(1000)}`)
    for (const tab of [
      'General',
      'Games',
      'Models',
      'Companion',
      'Voice',
      'AI & online',
      'Privacy & legal'
    ]) {
      await inPage('main', `${clickText(tab)}; ${wait(1500)}`)
    }
    await inPage('main', `${clickText('Back to chat')}; ${wait(500)}`)
    await record('2a. After panels')

    // b. Three chat questions, all answered by the local model (no cloud engine is set up for
    // these runs). The second one needs the game's wiki.
    const questions = [
      'In one sentence, which legend is good for beginners?',
      'Search the wiki: what does the Wraith ultimate do?',
      'Give me one tip for landing.'
    ]
    for (const q of questions) {
      await inPage(
        'main',
        `const ta = document.querySelector('textarea')
         Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, ${JSON.stringify(q)})
         ta.dispatchEvent(new Event('input', { bubbles: true }))
         ${wait(300)}
         ${clickText('Send')}
         const t0 = Date.now()
         ${wait(3000)}
         while (Date.now() - t0 < 150000 && ![...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Send')) ${wait(1000)}`
      )
    }
    await record('2b. After chat')

    // c. Two spoken questions through the microphone (whatever the room sounds like: nobody
    // speaks, but the recording is transcribed by Whisper all the same).
    for (let i = 0; i < 2; i++) {
      await inPage(
        'main',
        `${clickText('🎤')}; ${wait(4000)}; ${clickText('🎤')}; ${wait(i ? 8000 : 20000)}`
      )
    }
    await record('2c. After voice input')

    // d. Two answers read aloud by the natural voice (in the pop-up window).
    for (const text of [
      'Bloodhound is a great pick for beginners, because their scans show you where enemies are.',
      'Land near the edge of the hot zone, grab a weapon, and rotate early.'
    ]) {
      await inPage('main', `await window.api.voice.speak(${JSON.stringify(text)}); ${wait(15000)}`)
    }
    await record('2d. After voice output')

    // e. The in-game window and a comment pop-up, then both away.
    await inMain(`dev.openOverlay()`)
    await sleep(3000)
    await inMain(`dev.showToast('Nice shot, that was clean.')`)
    await sleep(4000)
    await record('2e. After overlay/toast')
    await inMain(`dev.hideOverlay(); dev.hideToast()`)

    // f. The companion watching a game: commentary on, and a stand-in game window in front.
    const before = await inPage('main', `return (await window.api.getSettings()).companionMode`)
    await inPage(
      'main',
      `await window.api.updateSettings({ companionMode: 'commentary', deviceConsent: true })`
    )
    const game = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object Windows.Forms.Form; $f.Text = '${gameTitle}'; $f.Width = 1280; $f.Height = 720; $f.BackColor = 'DarkSlateGray'; $f.Add_Shown({ $f.Activate() }); [void]$f.ShowDialog()`
      ],
      { stdio: 'ignore' }
    )
    await sleep(60_000)
    const status = await inPage(
      'main',
      `return (await window.api.companion.getState())?.status ?? null`
    ).catch(() => null)
    await record('2f. After companion')
    stages[stages.length - 1].companionStatus = status
    game.kill()
    await inPage(
      'main',
      `await window.api.updateSettings({ companionMode: ${JSON.stringify(before)} })`
    )

    // g. The language, through the General tab's picker, to German and back.
    for (const lang of ['de', 'en']) {
      await inPage(
        'main',
        `${clickText('⚙')}; ${wait(800)}
         const s = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'de'))
         if (!s) throw new Error('no language picker')
         Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${lang}')
         s.dispatchEvent(new Event('change', { bubbles: true }))
         ${wait(2500)}
         const back = [...document.querySelectorAll('button')].find((b) => b.innerText.startsWith('←'))
         back?.click()
         ${wait(500)}`
      )
    }
    await record('2g. After language switch')

    // 3-5. Everything away, then quiet.
    await inMain(`dev.hideOverlay(); dev.hideToast(); dev.minimizeMain()`)
    await sleep(30_000)
    await record('4. Idle 30 s after use')
    await sleep(5 * 60_000)
    await record('5. Idle +5 min')
  } finally {
    child.kill()
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {
      // Already gone.
    }
    await sleep(3000)
  }
  return stages
}

mkdirSync(work, { recursive: true })
const all = []
for (let n = 1; n <= runs; n++) {
  all.push(await run(n))
  writeFileSync(join(work, 'results.json'), JSON.stringify(all, null, 1))
}

// ---- the median table -----------------------------------------------------------------------
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2
    ? s[(s.length - 1) / 2]
    : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2)
}
const cols = ['total', 'main', 'renderer', 'gpu', 'utility', 'external']
const value = (stage, col, field) =>
  stage.os.filter((p) => col === 'total' || p.kind === col).reduce((s, p) => s + p[field], 0)
for (const field of ['privateWsMB', 'wsMB']) {
  console.log(`\n${field} (median of ${all.length} runs)\n`)
  console.log('| Stage | Total MB | Main | Renderers | GPU | Utility | External (LLM etc.) |')
  console.log('|---|---|---|---|---|---|---|')
  for (let i = 0; i < all[0].length; i++) {
    const row = cols.map((c) => median(all.map((r) => value(r[i], c, field))))
    console.log(`| ${all[0][i].stage} | ${row.join(' | ')} |`)
  }
}
console.log(`\nresults: ${join(work, 'results.json')}`)

// GameMate updating itself: the update controller with a fake electron-updater and a fake
// GitHub (release feed and patch notes files).
import { describe, expect, it } from 'vitest'
import {
  classifyUpdateError,
  createUpdateController,
  describeUpdateError,
  CHECK_EVERY_MS,
  DOWNLOAD_RETRIES_MS,
  FIRST_CHECK_MS,
  OFFLINE_RETRY_MS,
  IN_GAME_WAIT_MS,
  type FoundRelease,
  type UpdateController,
  type UpdateDeps,
  type UpdateRecord
} from '../src/main/system/updateController'
import type { UpdateState } from '../src/shared/types'

const INSTALLED = '0.5.1'

const netError = (code: string): Error =>
  Object.assign(new Error(`getaddrinfo ${code} github.com`), { code })
const httpError = (statusCode: number, message: string): Error =>
  Object.assign(new Error(message), { statusCode })
const updaterError = (code: string, message: string): Error =>
  Object.assign(new Error(message), { code })

interface FakeOptions {
  release?: FoundRelease | null
  available?: boolean
  checkError?: unknown
  // Each download attempt: 'ok' or an error to fail with.
  downloads?: (unknown | 'ok')[]
  notes?: Record<string, string>
  record?: UpdateRecord
  autoDownload?: boolean
  inGame?: boolean
  language?: string
  checksAllowed?: boolean
}

interface Harness {
  controller: UpdateController
  fake: {
    release: FoundRelease | null
    available: boolean
    checkError: unknown
    downloads: unknown[]
    autoDownload: boolean
    inGame: boolean
    language: string
    checksAllowed: boolean
    holdCheck: boolean
    holdDownload: boolean
  }
  calls: { checks: number; downloads: number; installs: number; cancels: number; notes: string[] }
  states: UpdateState[]
  logs: string[]
  timers: { fn: () => void; ms: number; cancelled: boolean }[]
  sleeps: number[]
  saved: () => UpdateRecord
  advance: (ms: number) => void
  release: () => void
  runTimer: () => Promise<number | null>
}

function setup(options: FakeOptions = {}): Harness {
  const calls = { checks: 0, downloads: 0, installs: 0, cancels: 0, notes: [] as string[] }
  const states: UpdateState[] = []
  const logs: string[] = []
  const timers: { fn: () => void; ms: number; cancelled: boolean }[] = []
  const sleeps: number[] = []
  let saved: UpdateRecord = { ...options.record }
  let time = 1_000_000
  let settle: (() => void) | null = null
  const fake = {
    release: options.release === undefined ? release('0.6.0') : options.release,
    available: options.available ?? true,
    checkError: options.checkError,
    downloads: [...(options.downloads ?? ['ok'])],
    autoDownload: options.autoDownload ?? false,
    inGame: options.inGame ?? false,
    language: options.language ?? 'en',
    checksAllowed: options.checksAllowed ?? true,
    holdCheck: false,
    holdDownload: false
  }
  const deps: UpdateDeps = {
    installed: INSTALLED,
    updater: {
      check: async () => {
        calls.checks++
        if (fake.holdCheck) await new Promise<void>((r) => (settle = r))
        if (fake.checkError) throw fake.checkError
        return fake.release ? { available: fake.available, release: fake.release } : null
      },
      download: (onProgress) => {
        calls.downloads++
        const outcome = fake.downloads.shift() ?? 'ok'
        let reject: (e: unknown) => void = () => {}
        const done = new Promise((resolve, rej) => {
          reject = rej
          const finish = (): void => {
            onProgress({ percent: 50, transferred: 50, total: 100 })
            if (outcome === 'ok') resolve(['GameMate-Setup.exe'])
            else rej(outcome)
          }
          if (fake.holdDownload) settle = finish
          else queueMicrotask(finish)
        })
        return {
          done,
          cancel: () => {
            calls.cancels++
            reject(Object.assign(new Error('cancelled'), { name: 'CancellationError' }))
          }
        }
      },
      install: () => {
        calls.installs++
      }
    },
    load: () => saved,
    save: (r) => {
      saved = { ...r }
    },
    fetchNotes: async (version, language) => {
      calls.notes.push(`${version}/${language}`)
      return options.notes?.[`${version}/${language}`] ?? null
    },
    language: () => fake.language,
    checksAllowed: () => fake.checksAllowed,
    autoDownload: () => fake.autoDownload,
    inGame: () => fake.inGame,
    onState: (s) => states.push(s),
    log: (m) => logs.push(m),
    now: () => time,
    later: (fn, ms) => {
      const timer = { fn, ms, cancelled: false }
      timers.push(timer)
      return () => {
        timer.cancelled = true
      }
    },
    sleep: async (ms) => {
      sleeps.push(ms)
    }
  }
  const controller = createUpdateController(deps)
  return {
    controller,
    fake,
    calls,
    states,
    logs,
    timers,
    sleeps,
    saved: () => saved,
    advance: (ms: number) => {
      time += ms
    },
    release: () => settle?.(),
    // Runs the earliest pending timer.
    runTimer: async () => {
      const next = timers.filter((t) => !t.cancelled).sort((a, b) => a.ms - b.ms)[0]
      if (!next) return null
      next.cancelled = true
      next.fn()
      await flush()
      return next.ms
    }
  }
}

function release(version: string, extra: Partial<FoundRelease> = {}): FoundRelease {
  return {
    version,
    releaseName: `GameMate ${version}`,
    releaseDate: '2026-12-02T10:00:00.000Z',
    releaseNotes: [
      { version, note: `<h2>New in ${version}</h2><ul><li>A <strong>big</strong> change</li></ul>` }
    ],
    ...extra
  }
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await new Promise<void>((r) => setTimeout(r, 0))
}

describe('checking for a new GameMate', () => {
  it('reports up to date when the newest release is the installed one', async () => {
    const t = setup({ release: release(INSTALLED), available: false })
    const state = await t.controller.check()
    expect(state.status).toBe('none')
    expect(state.latest).toBeUndefined()
    expect(state.checkedAt).toBe(1_000_000)
    expect(t.saved().checkedAt).toBe(1_000_000)
  })

  it('finds a new version with its title, date, release page and notes in the player’s language', async () => {
    const t = setup({
      language: 'de',
      notes: { '0.6.0/de': '## Neu\n\n- Eine Änderung', '0.6.0/en': '## New\n\n- A change' }
    })
    const state = await t.controller.check()
    expect(state).toMatchObject({
      status: 'available',
      version: INSTALLED,
      latest: '0.6.0',
      releaseName: 'GameMate 0.6.0',
      releaseDate: '2026-12-02T10:00:00.000Z',
      releaseUrl: 'https://github.com/TSCKey/gamemate/releases/tag/v0.6.0',
      dismissed: false
    })
    await flush()
    expect(t.controller.state().notes).toEqual([
      { version: '0.6.0', markdown: '## Neu\n\n- Eine Änderung', language: 'de' }
    ])
  })

  it('falls back to the English notes, then to the release text from GitHub’s feed', async () => {
    const english = setup({ language: 'fr', notes: { '0.6.0/en': '## New\n\n- A change' } })
    await english.controller.check()
    await flush()
    expect(english.controller.state().notes?.[0]).toMatchObject({
      language: 'en',
      markdown: '## New\n\n- A change'
    })

    const feed = setup({ language: 'fr' })
    await feed.controller.check()
    await flush()
    expect(feed.controller.state().notes?.[0]).toEqual({
      version: '0.6.0',
      markdown: '## New in 0.6.0\n\n- A **big** change',
      language: 'en'
    })
  })

  it('shows the latest version with the notes of every skipped release, newest first', async () => {
    const t = setup({
      release: release('0.8.0', {
        releaseNotes: [
          { version: 'v0.8.0', note: '<p>eight</p>' },
          { version: 'v0.7.0', note: '<p>seven</p>' },
          { version: 'v0.6.0', note: '<p>six</p>' }
        ]
      }),
      notes: { '0.7.0/en': '- Seven, from the file' }
    })
    const state = await t.controller.check()
    expect(state.latest).toBe('0.8.0')
    await flush()
    expect(t.controller.state().notes).toEqual([
      { version: '0.8.0', markdown: 'eight', language: 'en' },
      { version: '0.7.0', markdown: '- Seven, from the file', language: 'en' },
      { version: '0.6.0', markdown: 'six', language: 'en' }
    ])
  })

  it('refuses a downgrade, even if the feed offers one', async () => {
    const t = setup({ release: release('0.4.0'), available: true })
    const state = await t.controller.check()
    expect(state.status).toBe('none')
    expect(state.latest).toBeUndefined()
    await t.controller.download()
    expect(t.calls.downloads).toBe(0)
    expect(t.logs.join('\n')).toMatch(/older; not installing/)
  })

  it('refuses a pre-release of the installed version and anything that isn’t a version', async () => {
    for (const version of ['0.5.1-beta.1', 'latest', '']) {
      const t = setup({ release: release(version) })
      expect((await t.controller.check()).status).toBe('none')
    }
  })

  it('stays quiet offline: no notice, and a sooner retry', async () => {
    const t = setup({ checkError: netError('ENOTFOUND') })
    t.controller.start()
    expect(await t.runTimer()).toBe(FIRST_CHECK_MS)
    expect(t.controller.state()).toMatchObject({ status: 'error', problem: 'offline' })
    expect(t.controller.state().latest).toBeUndefined()
    expect(t.timers.filter((x) => !x.cancelled).map((x) => x.ms)).toEqual([OFFLINE_RETRY_MS])
  })

  it('keeps what an earlier check found when a later one fails', async () => {
    const t = setup()
    await t.controller.check()
    t.fake.checkError = httpError(500, 'HttpError: 500 Internal Server Error')
    t.advance(CHECK_EVERY_MS)
    const state = await t.controller.check()
    expect(state).toMatchObject({ status: 'available', latest: '0.6.0', problem: 'check' })
  })

  it('reports a failed check', async () => {
    const t = setup({
      checkError: updaterError('ERR_UPDATER_INVALID_RELEASE_FEED', 'Cannot parse releases feed')
    })
    expect(await t.controller.check()).toMatchObject({ status: 'error', problem: 'check' })
  })

  it('treats a repository without releases, or a release without latest.yml, as up to date', async () => {
    for (const error of [
      updaterError('ERR_UPDATER_NO_PUBLISHED_VERSIONS', 'No published versions on GitHub'),
      updaterError(
        'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND',
        'Cannot find latest.yml in the latest release artifacts'
      ),
      httpError(404, 'HttpError: 404 Not Found')
    ]) {
      const t = setup({ checkError: error })
      expect((await t.controller.check()).status).toBe('none')
    }
  })

  it('backs off when GitHub rate-limits GameMate, and remembers it across runs', async () => {
    const t = setup({ checkError: httpError(429, 'HttpError: 429 Too Many Requests') })
    expect(await t.controller.check()).toMatchObject({ status: 'error', problem: 'rateLimited' })
    expect(t.saved().blockedUntil).toBe(1_000_000 + 60 * 60_000)
    t.advance(10 * 60_000)
    await t.controller.check({ manual: true })
    expect(t.calls.checks).toBe(1)

    // A new run while blocked doesn't ask GitHub either.
    const next = setup({ record: t.saved() })
    next.advance(10 * 60_000)
    await next.controller.check()
    expect(next.calls.checks).toBe(0)
    expect(next.controller.state().problem).toBe('rateLimited')

    // Twice in a row: twice as long.
    t.advance(60 * 60_000)
    await t.controller.check()
    expect(t.calls.checks).toBe(2)
    expect(t.saved().blockedUntil).toBe(1_000_000 + 70 * 60_000 + 2 * 60 * 60_000)
  })

  it('never runs two checks at once', async () => {
    const t = setup()
    t.fake.holdCheck = true
    const a = t.controller.check()
    const b = t.controller.check({ manual: true })
    const c = t.controller.check()
    t.release()
    const results = await Promise.all([a, b, c])
    expect(t.calls.checks).toBe(1)
    expect(results.every((r) => r.status === 'available')).toBe(true)
  })

  it('doesn’t ask GitHub again when the player presses Check twice in a row', async () => {
    const t = setup({ release: release(INSTALLED), available: false })
    await t.controller.check({ manual: true })
    t.advance(5_000)
    await t.controller.check({ manual: true })
    expect(t.calls.checks).toBe(1)
    t.advance(60_000)
    await t.controller.check({ manual: true })
    expect(t.calls.checks).toBe(2)
  })

  it('checks soon after start and then every few hours, and not when checks are off', async () => {
    const t = setup({ release: release(INSTALLED), available: false })
    t.controller.start()
    expect(await t.runTimer()).toBe(FIRST_CHECK_MS)
    expect(t.calls.checks).toBe(1)
    expect(await t.runTimer()).toBe(CHECK_EVERY_MS)
    expect(t.calls.checks).toBe(2)

    const off = setup({ checksAllowed: false })
    off.controller.start()
    expect(off.timers).toHaveLength(0)
  })
})

describe('downloading and installing', () => {
  it('downloads when the player asks, with progress, then waits for the player to restart', async () => {
    const t = setup()
    await t.controller.check()
    const state = await t.controller.download()
    expect(state.status).toBe('ready')
    expect(t.states.some((s) => s.status === 'downloading' && s.progress === 0.5)).toBe(true)
    expect(t.calls.installs).toBe(0)
    expect(t.controller.install()).toBe(true)
    expect(t.calls.installs).toBe(1)
  })

  it('doesn’t download before a check found something, nor twice at once', async () => {
    const t = setup()
    await t.controller.download()
    expect(t.calls.downloads).toBe(0)
    await t.controller.check()
    t.fake.holdDownload = true
    const a = t.controller.download()
    const b = t.controller.download()
    t.release()
    await Promise.all([a, b])
    expect(t.calls.downloads).toBe(1)
  })

  it('tries an interrupted download again, then succeeds', async () => {
    const t = setup({
      downloads: [
        netError('ECONNRESET'),
        Object.assign(new Error('net::ERR_NETWORK_CHANGED')),
        'ok'
      ]
    })
    await t.controller.check()
    const state = await t.controller.download()
    expect(state.status).toBe('ready')
    expect(t.calls.downloads).toBe(3)
    expect(t.sleeps).toEqual(DOWNLOAD_RETRIES_MS.slice(0, 2))
  })

  it('gives up after the retries and lets the player try again', async () => {
    const t = setup({
      downloads: Array(DOWNLOAD_RETRIES_MS.length + 1).fill(netError('ETIMEDOUT'))
    })
    await t.controller.check()
    const state = await t.controller.download()
    expect(state).toMatchObject({ status: 'available', problem: 'download', latest: '0.6.0' })
    expect(t.calls.downloads).toBe(DOWNLOAD_RETRIES_MS.length + 1)
    t.fake.downloads = ['ok']
    expect((await t.controller.download()).status).toBe('ready')
  })

  it('rejects a corrupt package without retrying, and never offers to install it', async () => {
    const t = setup({
      downloads: [
        updaterError('ERR_CHECKSUM_MISMATCH', 'sha512 checksum mismatch, expected abc, got def')
      ]
    })
    await t.controller.check()
    const state = await t.controller.download()
    expect(state).toMatchObject({ status: 'available', problem: 'corrupt' })
    expect(t.calls.downloads).toBe(1)
    expect(t.controller.install()).toBe(false)
    expect(t.calls.installs).toBe(0)
  })

  it('rejects an installer with a wrong signature', () => {
    expect(
      classifyUpdateError(
        updaterError(
          'ERR_UPDATER_INVALID_SIGNATURE',
          'New version 0.6.0 is not signed by the application owner'
        ),
        'download'
      )
    ).toEqual({ kind: 'problem', problem: 'corrupt', transient: false })
  })

  it('can be cancelled', async () => {
    const t = setup()
    await t.controller.check()
    t.fake.holdDownload = true
    const pending = t.controller.download()
    await flush()
    t.controller.cancelDownload()
    const state = await pending
    expect(state.status).toBe('available')
    expect(state.problem).toBeUndefined()
    expect(t.calls.cancels).toBe(1)
  })

  it('downloads by itself only with automatic downloads on, and waits while a game is in front', async () => {
    const off = setup()
    await off.controller.check()
    await flush()
    expect(off.calls.downloads).toBe(0)

    const t = setup({ autoDownload: true, inGame: true })
    await t.controller.check()
    await flush()
    expect(t.calls.downloads).toBe(0)
    expect(t.timers.filter((x) => !x.cancelled).map((x) => x.ms)).toContain(IN_GAME_WAIT_MS)
    t.fake.inGame = false
    await t.runTimer()
    await flush()
    expect(t.calls.downloads).toBe(1)
    expect(t.controller.state().status).toBe('ready')
    // Still nothing installs by itself.
    expect(t.calls.installs).toBe(0)
  })

  it('doesn’t install before the download is done', async () => {
    const t = setup()
    expect(t.controller.install()).toBe(false)
    await t.controller.check()
    expect(t.controller.install()).toBe(false)
    expect(t.calls.installs).toBe(0)
  })
})

describe('the notice', () => {
  it('can be postponed, and stays closed for that version, also after a restart', async () => {
    const t = setup()
    await t.controller.check()
    expect(t.controller.dismiss().dismissed).toBe(true)
    expect(t.saved().dismissed).toEqual({ version: '0.6.0', stage: 'available' })

    const next = setup({ record: t.saved() })
    expect((await next.controller.check()).dismissed).toBe(true)
  })

  it('shows again for a newer version', async () => {
    const t = setup({ record: { dismissed: { version: '0.6.0', stage: 'available' } } })
    t.fake.release = release('0.6.1')
    expect((await t.controller.check()).dismissed).toBe(false)
  })

  it('tells once more when the dismissed version is downloaded and ready to install', async () => {
    const t = setup({ autoDownload: true })
    t.fake.holdDownload = true
    await t.controller.check()
    expect(t.controller.dismiss().dismissed).toBe(true)
    t.release()
    await flush()
    expect(t.controller.state()).toMatchObject({ status: 'ready', dismissed: false })
    // "Later" on the ready notice: postponed, nothing restarts.
    expect(t.controller.dismiss().dismissed).toBe(true)
    expect(t.calls.installs).toBe(0)
  })
})

describe('update errors', () => {
  it('are told apart', () => {
    expect(classifyUpdateError(netError('EAI_AGAIN'), 'check')).toMatchObject({
      problem: 'offline'
    })
    expect(
      classifyUpdateError(new Error('net::ERR_INTERNET_DISCONNECTED'), 'download')
    ).toMatchObject({
      problem: 'offline',
      transient: true
    })
    expect(classifyUpdateError(new Error('socket hang up'), 'download')).toMatchObject({
      problem: 'download',
      transient: true
    })
    expect(classifyUpdateError(httpError(403, 'API rate limit exceeded'), 'check')).toMatchObject({
      problem: 'rateLimited'
    })
    expect(classifyUpdateError(httpError(503, 'Service Unavailable'), 'download')).toMatchObject({
      problem: 'download',
      transient: true
    })
    expect(classifyUpdateError('weird', 'check')).toMatchObject({
      problem: 'check',
      transient: false
    })
  })

  it('are logged in one line, without query strings or tokens', () => {
    const line = describeUpdateError(
      updaterError(
        'ERR_X',
        'Failed https://objects.githubusercontent.com/a/b.exe?X-Amz-Signature=secret&token=abc\nstack…'
      )
    )
    expect(line).toBe('ERR_X: Failed https://objects.githubusercontent.com/a/b.exe')
    expect(describeUpdateError(new Error('authorization: Bearer abc123'))).not.toMatch(/abc123/)
  })
})

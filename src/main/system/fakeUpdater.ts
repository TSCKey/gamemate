// Development only: a pretend update, so the update notice, the download and Settings → About
// GameMate can be tried in a copy run from source (which never updates). Turned on with
// GAMEMATE_FAKE_UPDATE when starting from source; an installed GameMate ignores it.
//
//   GAMEMATE_FAKE_UPDATE=1        GameMate 0.4.0 pretends to be installed, 0.5.1 is found (the
//                                 real 0.5.0 and 0.5.1 patch notes are fetched from GitHub)
//   GAMEMATE_FAKE_UPDATE=drop     the download breaks off twice, then finishes
//   GAMEMATE_FAKE_UPDATE=corrupt  the download fails the checksum check
//   GAMEMATE_FAKE_UPDATE=offline  GitHub can't be reached
//
// Nothing is downloaded or installed: the download is a timer, and "Restart and update" only
// writes to the log.
import type { Updater } from './updateController'

export const FAKE_INSTALLED = '0.4.0'
const FAKE_LATEST = '0.5.1'
const SIZE = 120 * 1024 * 1024
const STEP_MS = 250
const STEPS = 40

export function fakeUpdater(mode: string): Updater {
  let downloads = 0
  return {
    check: async () => {
      await new Promise((r) => setTimeout(r, 1500))
      if (mode === 'offline') {
        throw Object.assign(new Error('getaddrinfo ENOTFOUND github.com'), { code: 'ENOTFOUND' })
      }
      return {
        available: true,
        release: {
          version: FAKE_LATEST,
          releaseName: `GameMate ${FAKE_LATEST}`,
          releaseDate: '2026-11-29T12:00:00.000Z',
          releaseNotes: [
            { version: '0.5.1', note: '<h2>Fake release text for 0.5.1</h2>' },
            { version: '0.5.0', note: '<h2>Fake release text for 0.5.0</h2>' }
          ]
        }
      }
    },
    download: (onProgress) => {
      downloads++
      const attempt = downloads
      let timer: NodeJS.Timeout | null = null
      let fail: (error: Error) => void = () => {}
      const done = new Promise<void>((resolve, reject) => {
        fail = reject
        let step = 0
        timer = setInterval(() => {
          step++
          const percent = (step / STEPS) * 100
          onProgress({ percent, transferred: (SIZE * step) / STEPS, total: SIZE })
          if (mode === 'drop' && attempt <= 2 && step === 12) {
            clearInterval(timer!)
            reject(Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }))
          } else if (step >= STEPS) {
            clearInterval(timer!)
            if (mode === 'corrupt') {
              reject(
                Object.assign(new Error('sha512 checksum mismatch, expected abc, got def'), {
                  code: 'ERR_CHECKSUM_MISMATCH'
                })
              )
            } else resolve()
          }
        }, STEP_MS)
      })
      return {
        done,
        cancel: () => {
          if (timer) clearInterval(timer)
          fail(new Error('cancelled'))
        }
      }
    },
    install: () => console.info('Fake update: GameMate would now restart and install 0.5.1.')
  }
}

// @vitest-environment node
// The notice in the main window when a new GameMate version is out.
import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import type { UpdateState } from '../src/shared/types'

const { setupI18n } = await import('../src/renderer/src/i18n')
const { default: i18n } = await import('i18next')
const { default: UpdateNotice } = await import('../src/renderer/src/components/UpdateNotice')
const { showsUpdateNotice, updateStatusText } = await import('../src/renderer/src/updates')
setupI18n()

const found: UpdateState = {
  status: 'available',
  version: '0.5.1',
  latest: '0.7.0',
  releaseName: 'GameMate 0.7.0',
  releaseDate: '2026-12-02T10:00:00.000Z',
  releaseUrl: 'https://github.com/TSCKey/gamemate/releases/tag/v0.7.0',
  notes: [
    {
      version: '0.7.0',
      markdown: '## Seven\n\n- First change\n- Second change\n- Third change\n- Fourth change',
      language: 'en'
    },
    { version: '0.6.0', markdown: '- Six', language: 'en' }
  ],
  dismissed: false
}

const render = (state: UpdateState): string =>
  renderToString(createElement(UpdateNotice, { state }))

describe('the update notice', () => {
  it('names the version and date, the start of its notes, skipped versions and the buttons', () => {
    const html = render(found)
    expect(html).toContain('GameMate 0.7.0 is available')
    expect(html).toContain('Released Dec 2, 2026')
    expect(html).toContain('First change')
    expect(html).toContain('Third change')
    expect(html).not.toContain('Fourth change')
    expect(html).toContain('Also includes what changed in 0.6.0.')
    for (const button of ['Download', 'What’s new in 0.7.0', 'Release page', 'Later']) {
      expect(html).toContain(`>${button}</button>`)
    }
    expect(html).not.toContain('Restart and update')
  })

  it('shows the download’s progress, and offers to restart only once it’s downloaded', () => {
    const downloading = render({
      ...found,
      status: 'downloading',
      progress: 0.42,
      transferred: 42e6,
      total: 100e6
    })
    expect(downloading).toContain('Downloading GameMate 0.7.0… 42%')
    expect(downloading).toContain('aria-valuenow="42"')
    expect(downloading).toContain('>Cancel</button>')
    const ready = render({ ...found, status: 'ready', progress: 1 })
    expect(ready).toContain('GameMate 0.7.0 is ready to install')
    expect(ready).toContain('>Restart and update</button>')
    expect(ready).toContain('Nothing restarts on its own.')
  })

  it('says when a download was damaged, and offers to try again', () => {
    const html = render({ ...found, problem: 'corrupt' })
    expect(html).toContain('The download was damaged, so it was thrown away.')
    expect(html).toContain('>Try again</button>')
  })

  it('is in the player’s language', async () => {
    await i18n.changeLanguage('de')
    expect(render(found)).toContain('GameMate 0.7.0 ist verfügbar')
    await i18n.changeLanguage('en')
  })

  it('shows only for a new version the player hasn’t put off', () => {
    expect(showsUpdateNotice(found)).toBe(true)
    expect(showsUpdateNotice({ ...found, dismissed: true })).toBe(false)
    expect(showsUpdateNotice({ status: 'none', version: '0.5.1' })).toBe(false)
    expect(showsUpdateNotice({ status: 'error', version: '0.5.1', problem: 'offline' })).toBe(false)
    expect(showsUpdateNotice({ status: 'dev', version: '0.5.1' })).toBe(false)
  })

  it('has a status line for Settings, also offline and from source', () => {
    expect(updateStatusText({ status: 'error', version: '0.5.1', problem: 'offline' })).toMatch(
      /Are you online/
    )
    expect(updateStatusText({ status: 'dev', version: '0.5.1' })).toMatch(/source code/)
    expect(updateStatusText(found)).toBe('Version 0.7.0 is available.')
  })
})

describe('About GameMate in Settings', () => {
  const settings = { autoUpdate: true, autoDownloadUpdates: false, language: 'en' } as never
  const about = async (state: UpdateState): Promise<string> => {
    const { AboutView } = await import('../src/renderer/src/components/AboutPanel')
    return renderToString(createElement(AboutView, { state, settings, update: () => {} }))
  }

  it('shows the installed and latest version, the last check and the update settings', async () => {
    const html = await about({ ...found, checkedAt: Date.UTC(2026, 10, 29, 9, 30) })
    expect(html).toContain('Automatic updates')
    expect(html).toContain('Installed version')
    expect(html).toContain('>0.5.1</span>')
    expect(html).toContain('>0.7.0</span>')
    expect(html).toContain('Nov 29, 2026')
    expect(html).toContain('>Download</button>')
    expect(html).toContain('>Check for updates</button>')
    expect(html).toContain('Download updates automatically')
    expect(html).toContain('Check for updates automatically')
  })

  it('says when GameMate never checked, and that a copy from source doesn’t update', async () => {
    expect(await about({ status: 'idle', version: '0.5.1' })).toContain('Never')
    const dev = await about({ status: 'dev', version: '0.5.1' })
    expect(dev).toContain('Running from source code')
    expect(dev).toMatch(/<button[^>]*disabled=""[^>]*>Check for updates<\/button>/)
  })

  it('leaves updates to the Microsoft Store when installed from there', async () => {
    const store = await about({ status: 'store', version: '0.5.1' })
    expect(store).toContain('Updates come from the Microsoft Store.')
    expect(store).not.toContain('Automatic updates')
    expect(store).not.toContain('Download updates automatically')
    expect(store).toMatch(/<button[^>]*disabled=""[^>]*>Check for updates<\/button>/)
    expect(showsUpdateNotice({ status: 'store', version: '0.5.1' })).toBe(false)
  })
})

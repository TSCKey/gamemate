// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { createTranslator } from '../src/shared/i18n'
import { LANGUAGES } from '../src/shared/languages'
import { CLOUD_PROVIDERS } from '../src/shared/providers'
import type { GuideId } from '../src/renderer/src/components/SetupGuide'

vi.stubGlobal('document', { documentElement: {} })
vi.mock('electron', () => ({ app: { getPath: () => '' } }))
vi.mock('../src/main/games/current', () => ({ allGames: () => [] }))
const { setupI18n, applyLanguage } = await import('../src/renderer/src/i18n')
const { GuideButton, SetupGuide } = await import('../src/renderer/src/components/SetupGuide')
const { LINKS } = await import('../src/renderer/src/constants')
const { allowedLink } = await import('../src/main/system/links')
setupI18n()

const IDS: GuideId[] = [...CLOUD_PROVIDERS, 'local', 'commentary', 'killfeed', 'ollama']
const guide = (id: GuideId): string =>
  renderToString(createElement(SetupGuide, { id, name: id, onClose: () => {} }))

describe('the setup guides', () => {
  it('are complete in every language: 3 to 5 steps, with no missing text or value', () => {
    for (const { code } of LANGUAGES) {
      applyLanguage(code)
      for (const id of IDS) {
        const html = guide(id)
        const steps = html.match(/<li>/g)?.length ?? 0
        expect(steps, `${code} ${id}`).toBeGreaterThanOrEqual(3)
        expect(steps, `${code} ${id}`).toBeLessThanOrEqual(5)
        // A missing text shows its key, a missing value its placeholder.
        expect(html, `${code} ${id}`).not.toMatch(/guides\.|modelHelp|\{\{|\}\}|&lt;/)
      }
    }
    applyLanguage('en')
  })

  it('name the buttons as the settings do', () => {
    applyLanguage('de')
    const de = createTranslator('de')
    const html = guide('openai')
    for (const name of [
      de('modelsPanel.setUp'),
      de('cloud.turnOn', { provider: 'OpenAI' }),
      de('aiPanel.save')
    ]) {
      expect(html).toContain(`„${name}“`)
    }
    applyLanguage('en')
  })

  it('link to the page for the key or the download, which GameMate may open', () => {
    expect(guide('gemini')).toContain(`<a href="${LINKS.geminiKey}">aistudio.google.com</a>`)
    expect(guide('ollama')).toContain(`<a href="${LINKS.ollama}">ollama.com</a>`)
    expect(allowedLink(LINKS.ollama)).toBe(true)
  })

  it('open from a ? that says what it is', () => {
    const html = renderToString(createElement(GuideButton, { id: 'openai', name: 'OpenAI' }))
    expect(html).toMatch(/aria-label="Setup guide: OpenAI"[^>]*>\?<\/button>/)
    expect(html).not.toContain('role="dialog"')
  })
})

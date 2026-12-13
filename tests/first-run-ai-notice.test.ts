// The first-run screen says where answers come from (Microsoft Store policy on generative AI),
// next to how GameMate handles data, before anything can be used.
import { readFileSync } from 'fs'
import { join } from 'path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LANGUAGES } from '../src/shared/languages'
import i18n from 'i18next'
import { setupI18n } from '../src/renderer/src/i18n'
import TermsGate from '../src/renderer/src/legal/TermsGate'
import type { Settings } from '../src/preload/index.d'

const locale = (code: string): { aiNotice?: { text?: string } } =>
  JSON.parse(readFileSync(join(__dirname, '..', 'src', 'shared', 'i18n', `${code}.json`), 'utf8'))

setupI18n()

const firstRun = async (language: string): Promise<string> => {
  await i18n.changeLanguage(language)
  return renderToString(
    createElement(TermsGate, { settings: { termsVersion: 0, language } as unknown as Settings })
  )
}

const plain = (html: string): string =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')

describe('the AI notice', () => {
  it('is on the first-run screen, before the Terms can be accepted', async () => {
    const page = plain(await firstRun('en'))
    expect(page).toContain('Answers and comments are written by AI models')
    expect(page).toContain('an online AI if you turn one on')
    expect(page).toContain('They can be wrong')
    expect(page).toContain("don't come from the makers of your games")
    // The notice comes before the boxes to tick.
    expect(page.indexOf('written by AI models')).toBeLessThan(page.indexOf('I am 16 or older'))
    expect(await firstRun('en')).toMatch(/<button[^>]*disabled=""[^>]*>Accept and continue/)
  })

  it('is in every language GameMate speaks', async () => {
    for (const { code } of LANGUAGES) {
      const text = locale(code).aiNotice?.text
      expect(text, code).toBeTruthy()
      expect(text, code).toMatch(/AI|KI|IA|ذكاء/)
      expect(plain(await firstRun(code))).toContain(text!.slice(0, 20))
    }
  })

  it('is also in Settings → AI & online', () => {
    const panel = readFileSync(
      join(__dirname, '..', 'src', 'renderer', 'src', 'components', 'AiPanel.tsx'),
      'utf8'
    )
    expect(panel).toContain('<AiNotice />')
  })
})

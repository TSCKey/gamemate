// "Report this answer": the email draft a player can send about an AI answer (Microsoft Store
// policy 11.16 asks for a way to report inappropriate AI content to the developer).
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MAX_REPORT_URL, REPORT_EMAIL, reportUrl } from '../src/shared/report'
import { resources } from '../src/shared/i18n'
import { LANGUAGES } from '../src/shared/languages'
import { setupI18n } from '../src/renderer/src/i18n'

setupI18n()
const { default: ChatBubble } = await import('../src/renderer/src/components/ChatBubble')

const parts = (url: string): { to: string; keys: string[]; subject: string; body: string } => {
  const u = new URL(url)
  return {
    to: u.pathname,
    keys: [...u.searchParams.keys()],
    subject: u.searchParams.get('subject') ?? '',
    body: u.searchParams.get('body') ?? ''
  }
}

describe('the report email', () => {
  it('goes to GameMate with the question, the answer, the AI and the version', () => {
    const url = reportUrl(
      { question: 'Where am I?', answer: 'In a cave.', ai: 'Qwen3.5 2B' },
      '1.2.3'
    )
    const { to, subject, body } = parts(url)
    expect(to).toBe(REPORT_EMAIL)
    expect(subject).toBe('GameMate: report an answer')
    for (const text of ['Where am I?', 'In a cave.', 'Qwen3.5 2B', '1.2.3'])
      expect(body).toContain(text)
  })

  it('can’t be given other recipients or fields by what an answer says', () => {
    const answer = 'x&cc=a@b.test&bcc=c@d.test?to=e@f.test\r\nBcc: g@h.test #y'
    const { to, keys, body } = parts(reportUrl({ question: 'q', answer, ai: '' }, '1'))
    expect(to).toBe(REPORT_EMAIL)
    expect(keys).toEqual(['subject', 'body'])
    expect(body).toContain('&cc=a@b.test')
  })

  it('stays short enough for Windows to open, in any script, and survives broken text', () => {
    for (const text of ['a', 'مرحبا ', 'नमस्ते', '🎮', '\ud83c']) {
      const long = text.repeat(5000)
      const url = reportUrl({ question: long, answer: long, ai: long }, '1')
      expect(url.length).toBeLessThanOrEqual(MAX_REPORT_URL)
      expect(parts(url).body).toContain('…')
    }
  })
})

describe('the report link', () => {
  const bubble = (role: string): string =>
    renderToString(
      createElement(ChatBubble, {
        message: { role, content: 'Hi' } as never,
        question: 'Hello?',
        onAuto: false
      })
    )

  it('is under every answer, not under the player’s questions', () => {
    expect(bubble('assistant')).toContain('Report this answer')
    expect(bubble('user')).not.toContain('Report this answer')
  })

  it('is in every language', () => {
    const texts = LANGUAGES.map(
      ({ code }) =>
        (resources[code].translation as { reportAnswer?: { link?: string } }).reportAnswer?.link
    )
    expect(texts.every(Boolean)).toBe(true)
    expect(new Set(texts).size).toBe(LANGUAGES.length)
  })
})

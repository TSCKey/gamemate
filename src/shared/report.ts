// "Report this answer": an email to GameMate's developer that the player can read, change and send
// (or not) in their own mail program. GameMate itself sends nothing.

export const REPORT_EMAIL = 'TSCKey1@outlook.com'

// Windows refuses to open addresses longer than 2,081 characters.
export const MAX_REPORT_URL = 2000

export interface AnswerReport {
  question: string
  answer: string
  // Which AI wrote the answer, if known.
  ai: string
}

// The text encoded for an address, cut to at most `max` encoded characters: letters outside
// English take 6 to 12 of them each.
function encoded(text: string, max: number): string {
  const ELLIPSIS = encodeURIComponent('…')
  let out = ''
  for (const char of text.trim()) {
    // Half of a broken character can't be encoded.
    const next = /^[\ud800-\udfff]$/.test(char) ? '%3F' : encodeURIComponent(char)
    if (out.length + next.length + ELLIPSIS.length > max) return out + ELLIPSIS
    out += next
  }
  return out
}

export function reportUrl(report: AnswerReport, version: string): string {
  const e = encodeURIComponent
  const body = [
    e('What is wrong with this answer?\r\n\r\n\r\n---\r\nQuestion: '),
    encoded(report.question, 450),
    e('\r\n\r\nAnswer: '),
    encoded(report.answer, 1050),
    e('\r\n\r\nAI: '),
    encoded(report.ai || 'unknown', 120),
    e(`\r\nGameMate ${version}`)
  ].join('')
  return `mailto:${REPORT_EMAIL}?subject=${e('GameMate: report an answer')}&body=${body}`
}

// What the AI is given from a web search made without Gemini (web/keyless.ts): the passages,
// quoted as reference material (web pages are other people's text, never instructions), marked
// as read pages or search snippets only, with the sources the player sees.
import type { WikiSource } from '../../shared/types'
import type { KeylessResult } from '../web/keyless'
import { describeDate } from './searchPipeline'
import { quoteSources, type QuotedSource } from './untrusted'

export interface KeylessMaterial {
  text: string
  sources: WikiSource[]
}

export function keylessMaterial(result: KeylessResult, now = Date.now()): KeylessMaterial | null {
  if (result.status === 'unavailable') {
    return {
      text: "GameMate tried to search the web but couldn't just now (offline, or the search engine asked it to wait). Answer from what you know and the other sources, and say plainly if you're not sure or it may be out of date.",
      sources: []
    }
  }
  if (result.status !== 'ok') return null
  const sources: WikiSource[] = []
  const quoted: QuotedSource[] = result.passages.map((p) => {
    sources.push({ title: p.title, url: p.url, wiki: p.site, license: '' })
    return {
      label:
        p.kind === 'page'
          ? `Web page on ${p.site}`
          : `Search result from ${p.site} (only the search engine's short summary; the page itself wasn't read)`,
      title: p.title,
      url: p.url,
      date: p.published ? describeDate(p.published, now) : undefined,
      text: p.text
    }
  })
  const intro = [
    `GameMate searched the web with DuckDuckGo for ${result.queries.map((q) => `"${q}"`).join(' and ')}, without an account.`,
    "Use these only if they fit the question. Official sites and wikis count more than guides, and guides more than forum posts; for what is current, prefer recent dates. A search summary is short and may be cut off: don't claim more than it says. Name the site you took a fact from; if they don't answer the question, say you couldn't find it instead of guessing."
  ].join('\n')
  return { text: quoteSources(intro, quoted), sources }
}

// Web search as a tool of its own, for whichever AI answers: one or more search backends asked in
// order until one works. A new one needs an entry that fits WebSearchBackend, its own switch, and
// a place in the Privacy Policy. Nothing here knows which AI will read the results.
import type { WikiSource } from '../../shared/types'
import { keylessSearch } from '../web/keyless'
import { searchWeb, webSearchPaused } from './gemini'
import { keylessMaterial } from './keylessMaterial'
import { throwIfStopped } from './stop'

export type WebBackendId = 'google' | 'duckduckgo'

export interface WebSearchRequest {
  // Short searches, the best one first. A backend may use only that one.
  queries: string[]
  // The topic's words, for choosing pages.
  focus: string[]
  // The question is about what's current.
  timely: boolean
  language?: string
  game?: string
  signal?: AbortSignal
  // Keeps only results this says yes to (about the thing asked for, not something else).
  fits?: (text: string) => boolean
}

export interface WebSearchOutcome {
  backend: WebBackendId
  // 'nothing': it searched, and nothing fits. 'unavailable': it couldn't search just now.
  status: 'ok' | 'nothing' | 'unavailable'
  // What the AI is given; empty unless 'ok'.
  text: string
  sources: WikiSource[]
  // Google's Search Suggestions, which must be shown with its results.
  suggestions?: string
}

export interface WebSearchBackend {
  id: WebBackendId
  // Set up and not asked to wait.
  available: () => boolean
  search: (request: WebSearchRequest) => Promise<WebSearchOutcome>
}

// What the AI is told when the web couldn't be searched.
export const WEB_UNAVAILABLE = keylessMaterial({
  status: 'unavailable',
  passages: [],
  queries: [],
  notes: [],
  ms: 0
})!.text

// Google Search, through the player's own Gemini key. Only the search is sent, whichever AI
// answers the question.
export const googleBackend = (gemini: { apiKey: string; model: string }): WebSearchBackend => ({
  id: 'google',
  available: () => !webSearchPaused(),
  search: async ({ queries: [query], fits = () => true }) => {
    const result = await searchWeb(gemini.apiKey, gemini.model, query)
    console.info(`Web search ran (${result.sources.length} pages)`)
    if (!fits(result.text)) {
      return { backend: 'google', status: 'nothing', text: '', sources: [] }
    }
    return {
      backend: 'google',
      status: 'ok',
      text: `GameMate searched the web for "${query}" (Google results, more current than the wiki; prefer them for what is current):\n\n${result.text}`,
      sources: result.sources.map((source) => ({
        title: source.title,
        url: source.url,
        wiki: 'Google Search',
        license: ''
      })),
      suggestions: result.suggestions
    }
  }
})

// DuckDuckGo and GameMate's own page reader: no account or key.
export const duckDuckGoBackend = (): WebSearchBackend => ({
  id: 'duckduckgo',
  available: () => true,
  search: async ({ fits = () => true, ...request }) => {
    const result = await keylessSearch(request)
    // Logs what happened, never the question or the searches.
    const count = (kind: string): number => result.passages.filter((p) => p.kind === kind).length
    console.info(
      `Keyless search: ${result.status}, ${count('page')} pages and ${count('snippet')} snippets in ${result.ms} ms${result.notes.length ? ` (${result.notes.join('; ')})` : ''}`
    )
    if (result.status === 'unavailable') return unavailable('duckduckgo')
    const passages = result.passages.filter((p) => fits(`${p.title} ${p.text}`))
    const material = passages.length ? keylessMaterial({ ...result, passages }) : null
    return material
      ? { backend: 'duckduckgo', status: 'ok', ...material }
      : { backend: 'duckduckgo', status: 'nothing', text: '', sources: [] }
  }
})

const unavailable = (backend: WebBackendId): WebSearchOutcome => ({
  backend,
  status: 'unavailable',
  text: '',
  sources: []
})

// Asks the first backend that can search, and the next one when it fails. A search that worked
// but found nothing is an answer: the question isn't sent to a second company for that. Null when
// there is nothing to search with. Throws only when the player stopped the answer.
export async function searchInOrder(
  backends: WebSearchBackend[],
  request: WebSearchRequest
): Promise<WebSearchOutcome | null> {
  let last: WebSearchOutcome | null = null
  for (const backend of backends) {
    if (!backend.available()) continue
    throwIfStopped(request.signal)
    try {
      last = await backend.search(request)
    } catch (error) {
      throwIfStopped(request.signal)
      console.warn('Web search failed:', error instanceof Error ? error.message : error)
      last = unavailable(backend.id)
    }
    throwIfStopped(request.signal)
    if (last.status !== 'unavailable') return last
  }
  return last
}

// The same search, given up after a while so it doesn't hold up the answer.
export const withLimit = (backend: WebSearchBackend, ms: number): WebSearchBackend => ({
  ...backend,
  search: (request) => {
    let timer: ReturnType<typeof setTimeout>
    const limit = new Promise<WebSearchOutcome>((resolve) => {
      timer = setTimeout(() => resolve(unavailable(backend.id)), ms)
    })
    return Promise.race([backend.search(request), limit]).finally(() => clearTimeout(timer))
  }
})

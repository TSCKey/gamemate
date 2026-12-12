// Matching names the way players type them: typos (allowed by word length), plurals, words run
// together or split, other word orders, and words written as they sound ("wyrmwrite" for
// "Wyrmwright"). Used for the modpack index and the list of installed mods. Kept free of Electron
// and I/O so the rules are easy to test.
import { editDistance } from './games'
import { words } from './text'

// Words that join a name's parts and say nothing on their own.
export const FILLER = new Set('of the a an and in on to for with at by from'.split(' '))

// A word as it is matched: folded, plural and -ing made plain ("summoning" → "summon").
export function termOf(word: string): string {
  let w = word
  if (!/^[a-z]+$/.test(w)) return w
  if (w.length > 4)
    w = w
      .replace(/ies$/, 'y')
      .replace(/(ch|sh|x|ss)es$/, '$1')
      .replace(/(?<=[^s])s$/, '')
  if (w.length > 6) w = w.replace(/ing$/, '')
  if (w.length > 5) w = w.replace(/(?<=[^e])ed$/, '')
  return w
}

// How many wrong, missing, extra or swapped letters a word of this length may have.
export const typosFor = (length: number): number =>
  length < 4 ? 0 : length < 8 ? 1 : length < 12 ? 2 : 3

// A word roughly as it sounds, for spellings a few letters apart that are said alike.
export function soundOf(word: string): string {
  return word
    .replace(/^(kn|gn|pn)/, 'n')
    .replace(/^wr/, 'r')
    .replace(/ph/g, 'f')
    .replace(/gh(?=t|$)/g, '')
    .replace(/ck|q|c(?![ehiy])/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/(.)\1+/g, '$1')
    .replace(/(?<=..)e$/, '')
}

export type MatchHow = 'exact' | 'start' | 'typo'

export interface TermMatch {
  // 1 for the word itself, less the further away it is.
  quality: number
  how: MatchHow
}

// How well a word of the index fits a word of the question, or null.
export function matchTerm(term: string, token: string): TermMatch | null {
  if (term === token) return { quality: 1, how: 'exact' }
  if (term.length >= 4 && token.startsWith(term)) return { quality: 0.75, how: 'start' }
  // A shorter word the question's word starts with ("gateway" finds "gate").
  if (token.length >= 4 && term.length - token.length <= 3 && term.startsWith(token)) {
    return { quality: 0.6, how: 'start' }
  }
  const max = typosFor(term.length)
  if (max && Math.abs(token.length - term.length) <= max) {
    const distance = editDistance(token, term, max)
    if (distance <= max) return { quality: [1, 0.7, 0.5, 0.4][distance], how: 'typo' }
  }
  if (
    term.length >= 6 &&
    token.length >= 5 &&
    Math.abs(token.length - term.length) <= 4 &&
    term[0] === token[0] &&
    soundOf(term) === soundOf(token)
  ) {
    return { quality: 0.6, how: 'typo' }
  }
  return null
}

// The words of a name that count: without fillers, unless it has nothing else.
export function nameTerms(text: string): string[] {
  const all = words(text).filter((w) => w.length > 1)
  const kept = all.filter((w) => !FILLER.has(w))
  return (kept.length ? kept : all).map(termOf)
}

export interface NameMatch {
  // 0 to 1: how much of both the query and the name fits.
  score: number
  // Every word of the query and of the name is the same.
  exact: boolean
}

// How well a typed name fits a real one, or null when a word of it doesn't fit at all.
export function matchName(query: string, name: string): NameMatch | null {
  const asked = nameTerms(query)
  const have = nameTerms(name)
  if (!asked.length || !have.length) return null
  let sum = 0
  const used = new Set<number>()
  for (const term of asked) {
    let best = 0
    let at = -1
    have.forEach((token, i) => {
      const quality = matchTerm(term, token)?.quality ?? 0
      if (quality > best) {
        best = quality
        at = i
      }
    })
    if (!best) return null
    sum += best
    used.add(at)
  }
  const quality = sum / asked.length
  const cover = used.size / have.length
  return { score: quality * (0.7 + 0.3 * cover), exact: quality === 1 && cover === 1 }
}

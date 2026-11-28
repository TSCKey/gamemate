// How GameMate picks what to read for a question: what kind of question it is (patch notes,
// latest update, meta, how-to, lore), which sources fit it best (the game's official posts for
// what's current, its wiki for how things work), and which few passages go to the AI. Local
// models have small context windows, so only the best 2-4 short passages are sent, each with its
// date. Kept free of Electron and I/O so the rules are easy to test.
import { parsePatchNotes, type OfficialPost, type OfficialResult } from '../games/official'
import type { OfficialGame } from '../games/officialSources'
import { searchTerms } from '../games/wiki'
import { quoteSources, type QuotedSource } from './untrusted'
import { classifyIntent, TIME_SENSITIVE, type SearchIntent } from '../search/intent'
import { ageInDays, rank, scorePassages, type Passage } from '../search/rank'

export { TIME_SENSITIVE, type SearchIntent } from '../search/intent'
export type { Passage } from '../search/rank'
export { ageInDays } from '../search/rank'

// The kind of question, from the rules-first classifier (search/intent.ts): 'general' when unsure.
export function detectIntent(question: string): SearchIntent {
  return classifyIntent(question).intent
}

// Words that only say what kind of question it is, not what it's about.
const INTENT_WORDS = new Set(
  `patch patches notes note hotfix changelog latest newest recent recently update updates new
  news season version current changed changes change nerf nerfs nerfed buff buffs buffed balance
  release meta tier list best strongest week right now`.split(/\s+/)
)

// Question words in GameMate's other languages written in Latin letters, which say nothing about
// what changed. (Searching is by English names, so these would only match by accident.)
const OTHER_QUESTION_WORDS = new Set(
  `was hat sich ist sind wie wer wo im neuesten neueste letzten aktuellen geandert ndert ge
  der die das den dem und mit von fur bei auf zum zur ein eine
  quoi quel quelle quels quelles est sont dans dernier derniere nouveau nouvelle le la les des du
  pour avec sur qui que une change changements
  que cual cuales es son en el los las del ultimo ultima nuevo nueva para con sobre cambio
  cambios ha
  qual quais foi sao no na os as do da ultima mudou mudancas para com sobre um uma
  cosa quale quali sono nel nella il lo gli della ultimo ultima nuovo nuova per con cambiato`.split(
    /\s+/
  )
)

// What the question is about, beyond its kind and the game's name: "what changed for Jett in
// the latest patch" → ["jett"].
export function focusTerms(question: string, gameName: string): string[] {
  const game = new Set(searchTerms(gameName))
  const plain = question.normalize('NFD').replace(/\p{Diacritic}/gu, '')
  return searchTerms(plain).filter(
    (w) => !INTENT_WORDS.has(w) && !OTHER_QUESTION_WORDS.has(w) && !game.has(w) && w.length > 2
  )
}

// ── Passages ─────────────────────────────────────────────────────────────────────────────────

export function officialPassage(post: OfficialPost): Passage {
  return {
    origin: 'official',
    title: post.title,
    url: post.url,
    site: post.source,
    published: post.published,
    version: post.version,
    patchNotes: post.kind === 'patch_notes',
    priority: post.priority,
    text: post.text
  }
}

// How many of the focus words a text has, as whole words ("jett", not "that" for "hat").
const mentions = (text: string, focus: string[]): number => {
  const words = new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
  return focus.filter((f) => words.has(f) || words.has(`${f}s`) || words.has(`${f}'s`)).length
}

// How well a passage fits the question (search/rank.ts), scored on its own.
export function scorePassage(
  passage: Passage,
  intent: SearchIntent,
  focus: string[],
  now: number
): number {
  return scorePassages([passage], { intent, focus, now })[0].score
}

// Whether a passage belongs with the question at all. Official posts are read for every question,
// like the wiki, but for how things work, lore or a general question only the posts about the
// thing asked about ("Nova") are worth the AI's attention.
export function fitsQuestion(passage: Passage, intent: SearchIntent, focus: string[]): boolean {
  if (passage.origin !== 'official' || TIME_SENSITIVE.has(intent)) return true
  return focus.length > 0 && mentions(`${passage.title}\n${passage.text}`, focus) > 0
}

// Ranks passages for a question and drops duplicates: the same page, the same title on the
// same day, or the same patch from two official sources, keeping the better one.
export function rankPassages(
  passages: Passage[],
  intent: SearchIntent,
  focus: string[],
  now = Date.now()
): Passage[] {
  return rank(passages, { intent, focus, now }).map((r) => r.passage)
}

// The part of a passage worth sending: for patch notes about something specific, the lines
// about it (with their section names); otherwise the start of each section.
export function digest(passage: Passage, focus: string[], maxChars: number): string {
  if (passage.text.length <= maxChars) return passage.text
  if (passage.origin === 'official') {
    const notes = parsePatchNotes(passage.title, passage.text, passage.published)
    if (notes.sections.length > 1) {
      const out: string[] = []
      let size = 0
      const push = (line: string): boolean => {
        if (size + line.length + 1 > maxChars) return false
        out.push(line)
        size += line.length + 1
        return true
      }
      const about = focus.length
        ? notes.sections.flatMap((s) =>
            s.lines
              .filter((l) => mentions(`${s.heading} ${l}`, focus))
              .map((l) => `${s.heading ? `[${s.heading}] ` : ''}${l}`)
          )
        : []
      for (const line of about) if (!push(line)) break
      if (!about.length) {
        // A little of every section, so "what changed" sees the whole patch.
        for (const section of notes.sections) {
          const lines = section.lines.slice(0, 3).join(' ')
          if (!push(`${section.heading ? `[${section.heading}] ` : ''}${lines}`.slice(0, 400))) {
            break
          }
        }
      }
      if (out.length) return out.join('\n')
    }
  }
  return `${passage.text.slice(0, maxChars).trimEnd()}…`
}

export interface Selection {
  passages: Passage[]
  texts: string[]
}

// The best few passages within a size budget: at most four, the first given more room.
export function selectPassages(
  ranked: Passage[],
  focus: string[],
  { max = 4, budget = 4_500, first = 2_000, rest = 1_200 } = {}
): Selection {
  const passages: Passage[] = []
  const texts: string[] = []
  let used = 0
  for (const passage of ranked) {
    if (passages.length >= max) break
    const room = Math.min(passages.length ? rest : first, budget - used)
    if (room < 300) break
    const text = digest(passage, focus, room)
    passages.push(passage)
    texts.push(text)
    used += text.length
  }
  return { passages, texts }
}

// ── What the AI is told ──────────────────────────────────────────────────────────────────────

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

export function longDate(at: number | string): string {
  const date = new Date(at)
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

export function describeDate(iso: string | null, now: number): string | undefined {
  const age = ageInDays(iso, now)
  if (iso === null || age === null) return undefined
  const ago = age === 0 ? 'today' : age === 1 ? 'yesterday' : `${age} days ago`
  return `published ${longDate(iso)} (${ago})`
}

export interface SourceBriefing {
  gameName: string
  intent: SearchIntent
  selection: Selection
  // What official sources gave, when the game has any and they were read.
  official?: { game: OfficialGame; result: OfficialResult } | null
  // The game has no official sources (only its wiki was read).
  noOfficialSources?: boolean
  // No source could be reached just now, and nothing was saved from before.
  offline?: boolean
  now?: number
}

// The newest official post, of any kind.
const newest = (result: OfficialResult): OfficialPost | undefined =>
  [...result.posts].sort((a, b) => (b.published ?? '').localeCompare(a.published ?? ''))[0]

// Notes on how current the official posts are, so old notes aren't presented as current and an
// empty result is said plainly instead of guessed around.
export function freshnessNotes(briefing: SourceBriefing): string[] {
  const now = briefing.now ?? Date.now()
  const notes: string[] = []
  const timely = TIME_SENSITIVE.has(briefing.intent)
  const { official } = briefing
  if (briefing.offline) {
    notes.push(
      `GameMate couldn't reach ${briefing.gameName}'s wiki or official sites just now (the PC may be offline). If the answer depends on them, say so, and only give what you know, saying it may be out of date.`
    )
  }
  if (timely && briefing.noOfficialSources) {
    notes.push(
      `GameMate has no official news source for ${briefing.gameName}. Say that you couldn't check the official patch notes, and only give what the sources below or your knowledge support, saying it may be out of date.`
    )
  }
  if (!official) return notes
  const latest = newest(official.result)
  if (timely && !latest) {
    notes.push(
      `GameMate found nothing in ${briefing.gameName}'s official news and patch notes just now. Say plainly that you found no official notes; don't guess what the latest patch changed.`
    )
    return notes
  }
  if (official.result.stale) {
    notes.push(
      `The official site couldn't be reached, so these are copies GameMate saved on ${longDate(official.result.fetchedAt)}. Tell the player they may not be the latest.`
    )
  }
  const age = ageInDays(latest?.published ?? null, now)
  if (timely && latest && age !== null && age > official.game.patchEveryDays * 1.5) {
    notes.push(
      `The newest official post is "${latest.title}" from ${longDate(latest.published!)} (${age} days ago), older than this game's usual update rhythm: say how old it is and that there may be something newer, instead of presenting it as current.`
    )
  }
  return notes
}

// The message the AI gets with the passages: what they are, how old, and how to use them.
export function briefing(b: SourceBriefing): string | null {
  const now = b.now ?? Date.now()
  const { passages, texts } = b.selection
  const notes = freshnessNotes(b)
  if (!passages.length && !notes.length) return null
  const timely = TIME_SENSITIVE.has(b.intent)
  const quoted: QuotedSource[] = passages.map((p, i) => ({
    label: p.origin === 'official' ? `Official: ${p.site}` : `Community wiki: ${p.site}`,
    title: p.title,
    url: p.url,
    date: describeDate(p.published, now),
    text: texts[i]
  }))
  const intro = [
    `Today is ${longDate(now)}. GameMate looked these up for this question about ${b.gameName} (the player hasn't seen them; use them only if they fit, and if the player asked about a different game, ignore them).`,
    timely
      ? 'The question is about what is current: prefer official sources and the newest dates, name the patch or version and its date in your answer, and say how old it is when it is not recent.'
      : 'Use the wiki for how things work; official posts only for what changed recently.',
    ...notes
  ].join('\n')
  return passages.length ? quoteSources(intro, quoted) : intro
}

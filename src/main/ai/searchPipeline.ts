// How GameMate picks what to read for a question: what kind of question it is (patch notes,
// latest update, meta, how-to, lore), which sources fit it best (the game's official posts for
// what's current, its wiki for how things work), and which few passages go to the AI. Local
// models have small context windows, so only the best 2-4 short passages are sent, each with its
// date. Kept free of Electron and I/O so the rules are easy to test.
import { parsePatchNotes, type OfficialPost, type OfficialResult } from '../games/official'
import type { OfficialGame } from '../games/officialSources'
import { searchTerms } from '../games/wiki'
import { quoteSources, type QuotedSource } from './untrusted'

export type SearchIntent = 'patch_notes' | 'latest_update' | 'meta' | 'how_to' | 'lore' | 'general'

// Questions about what's current: official posts first, and their dates matter.
export const TIME_SENSITIVE: ReadonlySet<SearchIntent> = new Set([
  'patch_notes',
  'latest_update',
  'meta'
])

// Whole words or phrases, in any script (JavaScript's \b only knows Latin letters).
const phrases = (list: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(${list})(?![\\p{L}\\p{N}])`, 'iu')

// In each of GameMate's languages: English, German, French, Spanish, Portuguese, Italian,
// Arabic and Hindi. Official notes are mostly English, but the question can be in any of them.
const INTENTS: [SearchIntent, RegExp][] = [
  [
    'patch_notes',
    phrases(
      [
        'patch(es)?',
        'patch ?notes?',
        'hot ?fix(es)?',
        'changelogs?',
        'release notes',
        'nerf(s|ed)?',
        'buff(s|ed)?',
        'balance changes?',
        'what (has )?changed',
        'changes (to|for)',
        'patchnotes',
        'änderungen',
        'generft',
        'gebufft',
        'was hat sich geändert',
        'notes de (mise à jour|patch)',
        'correctifs?',
        'changements?',
        "qu'est-ce qui a changé",
        'notas del parche',
        'parches?',
        'cambios',
        'notas (de atualização|do patch)',
        'mudanças',
        'note della patch',
        'modifiche',
        'cambiamenti',
        'باتش',
        'ملاحظات التحديث',
        'تغييرات',
        'تعديلات',
        'نيرف',
        'पैच',
        'बदलाव'
      ].join('|')
    )
  ],
  [
    'latest_update',
    phrases(
      [
        'updates?',
        'latest',
        'newest',
        'recent(ly)?',
        "what'?s new",
        'new (season|version|content)',
        'this (season|update|week)',
        'current (version|season)',
        'news',
        'release date',
        'come out',
        'neueste[ns]?',
        'aktuelle[ns]?',
        'neuigkeiten',
        'saison',
        'mises? à jour',
        'dernières?',
        'nouveautés?',
        'actualizaci(ón|ones)',
        'últim[oa]s?',
        'novedades',
        'temporada',
        'atualizaç(ão|ões)',
        'novidades',
        'aggiornament[oi]',
        'ultim[oa]',
        'novità',
        'stagione',
        'تحديث(ات)?',
        'آخر',
        'الجديد',
        'الموسم',
        'अपडेट',
        'नवीनतम',
        'नया',
        'सीज़न'
      ].join('|')
    )
  ],
  [
    'meta',
    phrases(
      [
        'meta',
        'tier ?lists?',
        'best (builds?|loadouts?|teams?|comps?|heroes|hero|characters?|weapons?|decks?|class(es)?|agents?|legends?|picks?|champions?)',
        'strongest',
        'overpowered',
        'op right now',
        'stärkste[nr]?',
        'beste[nr]?',
        'meilleur(e)?s?',
        'plus forts?',
        'mejor(es)?',
        'más fuertes?',
        'melhor(es)?',
        'mais fortes?',
        'miglior[ei]?',
        'più forti?',
        'ميتا',
        'أفضل',
        'الأقوى',
        'मेटा',
        'सबसे अच्छा'
      ].join('|')
    )
  ],
  [
    'lore',
    phrases(
      [
        'lore',
        'story',
        'backstory',
        'who (is|was|are)',
        'ending',
        'history of',
        'geschichte',
        'hintergrund',
        'wer ist',
        'histoire',
        'qui est',
        'historia',
        'quién es',
        'história',
        'quem é',
        'storia',
        'chi è',
        'قصة',
        'من هو',
        'من هي',
        'कहानी',
        'कौन है'
      ].join('|')
    )
  ],
  [
    'how_to',
    phrases(
      [
        'how (do|to|can|does)',
        'where (is|are|do|can|to)',
        'craft\\w*',
        'beat',
        'defeat',
        'unlock',
        'find',
        'wie',
        'wo',
        'comment',
        'où',
        'cómo',
        'dónde',
        'como',
        'onde',
        'come',
        'dove',
        'كيف',
        'أين',
        'कैसे',
        'कहाँ'
      ].join('|')
    )
  ]
]

export function detectIntent(question: string): SearchIntent {
  return INTENTS.find(([, pattern]) => pattern.test(question))?.[0] ?? 'general'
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

export interface Passage {
  origin: 'official' | 'wiki'
  title: string
  url: string
  // e.g. "VALORANT patch notes" or "Minecraft Wiki"
  site: string
  published: string | null
  version: string | null
  // Official posts: whether it is patch notes, news or a dev blog.
  patchNotes: boolean
  // 1 = the studio's own patch notes.
  priority: number
  text: string
}

// A test version most players don't have: a snapshot, pre-release, beta or test server.
const PREVIEW =
  /\b(snapshot|pre-?release|release candidate|beta|ptr|public test|experimental|test server)\b/i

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

const DAY_MS = 24 * 60 * 60_000

export function ageInDays(iso: string | null, now: number): number | null {
  if (!iso) return null
  const at = Date.parse(iso)
  return Number.isNaN(at) ? null : Math.max(0, Math.floor((now - at) / DAY_MS))
}

// How many of the focus words a text has, as whole words ("jett", not "that" for "hat").
const mentions = (text: string, focus: string[]): number => {
  const words = new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
  return focus.filter((f) => words.has(f) || words.has(`${f}s`) || words.has(`${f}'s`)).length
}

// How well a passage fits the question. For what's current, official and recent beats old and
// third-party; for how things work and lore, the wiki stays first.
export function scorePassage(
  passage: Passage,
  intent: SearchIntent,
  focus: string[],
  now: number
): number {
  const timely = TIME_SENSITIVE.has(intent)
  const age = ageInDays(passage.published, now)
  let score: number
  if (passage.origin === 'official') {
    score = timely ? 6 : intent === 'general' ? 2 : 0.5
    score += (3 - passage.priority) * 0.5
    if (timely) {
      // Recent posts first: a month-old post loses one point, a year-old one all three.
      score += age === null ? 0 : Math.max(0, 3 - Math.min(3, age / 30))
      if (intent === 'patch_notes' && passage.patchNotes) score += 2
      if (intent !== 'patch_notes' && !passage.patchNotes) score += 0.5
      // The release players have beats a newer test version.
      if (PREVIEW.test(passage.title)) score -= 3
    }
  } else {
    score = timely ? 2 : 5
  }
  // A passage about the thing asked about ("Jett") beats one that only matches the kind.
  const hits = mentions(`${passage.title}\n${passage.text}`, focus)
  if (focus.length) score += hits ? 2 + Math.min(2, hits - 1) : -1
  return score
}

// Whether a passage belongs with the question at all. Official posts are read for every question,
// like the wiki, but for how things work, lore or a general question only the posts about the
// thing asked about ("Nova") are worth the AI's attention.
export function fitsQuestion(passage: Passage, intent: SearchIntent, focus: string[]): boolean {
  if (passage.origin !== 'official' || TIME_SENSITIVE.has(intent)) return true
  return focus.length > 0 && mentions(`${passage.title}\n${passage.text}`, focus) > 0
}

const normalTitle = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .trim()

// Ranks passages for a question and drops duplicates: the same page, the same title, or the same
// patch from two official sources (a studio's site and its Steam post), keeping the better one.
export function rankPassages(
  passages: Passage[],
  intent: SearchIntent,
  focus: string[],
  now = Date.now()
): Passage[] {
  const scored = passages
    .map((p) => ({ p, score: scorePassage(p, intent, focus, now) }))
    .sort((a, b) => b.score - a.score || (b.p.published ?? '').localeCompare(a.p.published ?? ''))
  const kept: Passage[] = []
  for (const { p } of scored) {
    const duplicate = kept.some(
      (k) =>
        k.url === p.url ||
        normalTitle(k.title) === normalTitle(p.title) ||
        (k.origin === 'official' &&
          p.origin === 'official' &&
          k.version !== null &&
          k.version === p.version &&
          k.patchNotes &&
          p.patchNotes)
    )
    if (!duplicate) kept.push(p)
  }
  return kept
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

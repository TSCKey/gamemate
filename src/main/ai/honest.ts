// Honest answers about what GameMate didn't find: it may say it couldn't find a thing, never that
// the thing doesn't exist. A modpack can add anything, names get misspelled, and no source holds
// everything. Enforced here in code, besides the AI's instructions: a reply that claims something
// doesn't exist is caught, and what the player sees when nothing was found is written by
// GameMate, not by the AI.
import { matchTerm, termOf } from '../search/fuzzy'
import { fold, words } from '../search/text'
import { t } from '../system/i18n'

export const HONEST_RULE =
  'Never say that something the player asks about does not exist, is not real or is not in the game, the modpack or a mod: modpacks add their own things and names get misspelled. You can only say that you could not find it, where you looked, and what to try next (check the spelling, name the mod it is from).'

// What the AI is told when a reply of its own claimed that.
export const HONEST_AGAIN =
  'Your reply said that something does not exist. You cannot know that, and GameMate never says it. Answer again: use what the sources above say about it if they fit; otherwise say only that you could not find it.'

const THING =
  '(thing|item|block|mob|boss|character|npc|quest|entity|creature|enemy|weapon|armou?r|tool|place|location|structure|biome|ritual|spell|mechanic|feature|mod|machine|material|ore|recipe called|person|echo)'

// Claims of nonexistence, in GameMate's languages. Matched on folded text (no accents).
const CLAIMS: RegExp[] = [
  // English
  /\b(does not|doesn't|do not|don't|did not|didn't|doesnt|dont) (actually |really |currently |seem to |appear to )?exist\b/,
  new RegExp(`\\bno such ${THING}\\b`),
  new RegExp(
    `\\bthere('s| is| are|'re) (no|not an?|not any|currently no) ([a-z'-]+ ){0,3}${THING}s? (called|named|known as|by that name|by this name|with that name|with the name|like that)`
  ),
  /\b(is|are)(n't| not) (actually |really |currently )?(a |an |any )?(real|valid|known|recognized|recognised|official|actual|existing) ([a-z'-]+ ){0,3}(thing|item|block|mob|boss|character|npc|quest|entity|creature|place|structure|ritual|mod|part|feature|mechanic|name)\b/,
  /\b(is|are)(n't| not) (actually |currently )?(a thing in|part of|something in|found in|present in|included in|available in) (the |this |your |plain |vanilla )?(game|minecraft|modpack|pack|mod)\b/,
  /\bnothing (called|named|by that name)\b.*\b(in the game|in the pack|in the modpack|in minecraft|exists)\b/,
  // German
  /\b(existiert|existieren) (\S+ ){0,4}nicht\b/,
  /\b(es )?gibt (es )?(\S+ ){0,3}(nicht|kein(e|en|er|es)?) (\S+ ){0,3}(namens|mit (dem|diesem) namen)\b/,
  // French
  /\bn'exist(e|ent) (pas|point|aucun)/,
  /\bil n'y a (pas|aucune?) (\S+ ){0,4}(appele|nomme|du nom|de ce nom)/,
  // Spanish
  /\bno existen?\b/,
  /\bno hay (ningun[ao]?|nada) (\S+ ){0,4}(llamad[oa]|con (ese|este) nombre)/,
  // Portuguese
  /\bnao existem?\b/,
  /\bnao ha (nenhum[a]?|nada) (\S+ ){0,4}(chamad[oa]|com (esse|este) nome)/,
  // Italian
  /\bnon (esiste|esistono)\b/,
  /\bnon c'e (nessun[oa]?|alcun[oa]?|niente) (\S+ ){0,4}(chiamat[oa]|con (questo|quel) nome)/,
  // Arabic and Hindi
  /(غير موجوده?|لا يوجد (شيء|عنصر|شخصيه)|ليس موجودا|لا وجود ل)/,
  /(मौजूद नहीं|अस्तित्व (में )?नहीं|ऐसा कोई .{0,30}नहीं (है|होता))/
]

// "doesn't exist", said of the thing itself. Saying it wasn't found is fine.
export function claimsNonexistence(text: string): boolean {
  const folded = fold(text.replace(/[’‘]/g, "'"))
  return CLAIMS.some((claim) => claim.test(folded))
}

// Whether a text names one of the words nothing in the pack is called, typos allowed. A page
// about something else doesn't answer the question.
export function mentions(text: string, names: string[]): boolean {
  if (!names.length) return true
  const have = new Set(words(text).map(termOf))
  return names.some((name) => {
    const term = termOf(name)
    if (have.has(term)) return true
    for (const token of have) {
      const match = token.length >= 4 ? matchTerm(term, token) : null
      if (match?.how === 'typo' && match.quality >= 0.5) return true
    }
    return false
  })
}

export interface NotFound {
  // What was looked for, as the player wrote it ('' when it can't be told).
  name: string
  // Where GameMate looked, in words the player knows.
  places: string[]
  // Names that come close.
  closest: string[]
  // The web could be searched, but that is turned off.
  webOff: boolean
  // The question is about a modpack, so the mod's name helps.
  modded: boolean
  // The web was asked, but couldn't be reached.
  webDown: boolean
  language: string
}

// GameMate's own words for "not found": where it looked and what to try. Never that the thing
// doesn't exist.
export function notFoundText(found: NotFound): string {
  const list = (names: string[]): string => {
    try {
      return new Intl.ListFormat(found.language, { type: 'conjunction' }).format(names)
    } catch {
      return names.join(', ')
    }
  }
  return [
    found.name ? t('answers.notFound.name', { name: found.name }) : t('answers.notFound.noName'),
    found.places.length ? t('answers.notFound.looked', { places: list(found.places) }) : '',
    found.closest.length ? t('answers.notFound.closest', { names: list(found.closest) }) : '',
    found.webDown ? t('answers.notFound.webDown') : '',
    found.modded ? t('answers.notFound.nextPack') : t('answers.notFound.next'),
    found.webOff
      ? t('answers.notFound.webOff', {
          setting: t('aiPanel.keylessSearch'),
          tab: t('settingsScreen.tabs.ai')
        })
      : ''
  ]
    .filter(Boolean)
    .join(' ')
}

// An AI's answer without its own "I think you mean X", when GameMate already said it. While the
// answer is still being written, '' until that sentence is over.
export function withoutMeant(text: string): string {
  if (!/^\W*(i think |i guess )?you (probably |likely |might |may )?mean\b/i.test(text)) return text
  const end = /[.!:]["”*]*(\s|$)|\n/.exec(text)
  return end ? text.slice(end.index + end[0].length).trimStart() : ''
}

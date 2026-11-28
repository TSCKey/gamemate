// Text helpers for GameMate's search. Questions, page titles and page text are folded the same
// way, so "Diamanten", "DIAMANTEN" and "diamanten" compare equal, as do Arabic words written with
// or without hamza and vowel marks. Kept free of Electron and I/O so the rules are easy to test.
import type { LanguageCode } from '../../shared/languages'

// Lower case; Latin letters without accents ("geändert" → "geandert"); Arabic letters written one
// way ("أفضل" → "افضل"), without vowel marks or the stretching line. Other scripts, such as
// Devanagari, keep their letters and are only lower-cased.
export function fold(text: string): string {
  return (
    text
      .normalize('NFKD')
      // Latin accents, Arabic vowel marks and hamza/madda signs, the superscript alef.
      .replace(/[̀-ًͯ-ٰٟ]/g, '')
      // The Arabic stretching line (tatweel).
      .replace(/ـ/g, '')
      .normalize('NFC')
      .toLowerCase()
      // ٱ → ا, ى → ي, ة → ه: written either way in questions.
      .replace(/ٱ/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[’‘`´]/g, "'")
  )
}

// Words of a text, folded: letters with their marks (Devanagari vowel signs belong to the word),
// and numbers.
const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu

export const words = (text: string): string[] => fold(text).match(WORD) ?? []

const ARABIC = /[؀-ۿ]/
const DEVANAGARI = /[ऀ-ॿ]/
// Arabic writes "and", "with", "for", "like" and "the" onto the word: "بالباتش" is ب + ال + باتش.
const ARABIC_PREFIX = '(?:[وف]?(?:[بكل]|لل)?(?:ال)?)'

// One pattern for a list of phrases, each a lower-case regular expression, matched as whole words
// in any script (JavaScript's \b only knows Latin letters) on folded text. Arabic phrases may
// carry the usual prefixes. The phrases are folded too, so they must not use escapes whose case
// matters: write "[^ ]+" for a word, never \S, \W or \D.
export function wholePhrases(list: string[], flags = 'u'): RegExp {
  const alternatives = list.map((phrase) => {
    const folded = fold(phrase)
    return ARABIC.test(folded.charAt(0)) ? `${ARABIC_PREFIX}${folded.replace(/^ال/, '')}` : folded
  })
  return new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{M}\\p{N}])`,
    flags
  )
}

// Function words that say which language a question is in. Only Latin-script languages need them;
// Arabic and Devanagari are told by their letters.
const MARKERS: [LanguageCode, Set<string>][] = (
  [
    [
      'en',
      'the is are what how do does did i to in of where who when which my can for with this that was were get should there any'
    ],
    [
      'de',
      'der die das ist sind wie wo was wer wann ich ein eine einen im und mit fur den dem des nicht kann gibt es welche welcher hat sich wurde gerade am zum zur bei auf'
    ],
    [
      'fr',
      'le les est sont comment quel quelle quelles quels je une des du dans et avec pour qui quoi ce cette au aux trouver faire'
    ],
    [
      'es',
      'el los las es son cual cuales donde quien una del en y con para por hay mejor mejores tiene'
    ],
    [
      'pt',
      'o os e sao onde quem qual quais um uma do da dos das em no na com para melhor melhores tem'
    ],
    [
      'it',
      'il lo gli e sono dove che chi quale quali un una di del della dell nel nella con per migliore migliori'
    ]
  ] as [LanguageCode, string][]
).map(([code, list]) => [code, new Set(list.split(' '))])

// The language a question is most likely in ('en' when nothing says otherwise).
export function guessLanguage(text: string): LanguageCode {
  if (ARABIC.test(text)) return 'ar'
  if (DEVANAGARI.test(text)) return 'hi'
  const all = words(text)
  let best: LanguageCode = 'en'
  let bestCount = 0
  for (const [code, markers] of MARKERS) {
    const count = all.filter((w) => markers.has(w)).length
    if (count > bestCount) {
      best = code
      bestCount = count
    }
  }
  return best
}

// Version numbers a text names: "1.4.5", "26.3", "11.10", "Y11S4".
export function versionsIn(text: string): string[] {
  const found = new Set<string>()
  for (const m of text.matchAll(/(?<![\w.])v?(\d+(?:\.\d+)+[a-z]?)(?!\w)/gi)) found.add(m[1])
  for (const m of text.matchAll(/\bY\d+S\d+\b/gi)) found.add(m[0].toUpperCase())
  return [...found]
}

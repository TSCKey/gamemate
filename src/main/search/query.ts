// Turns a question into what search needs: the thing asked about (in English where GameMate knows
// the words, since game wikis are in English), wiki page titles to try, one to three short search
// queries, and the words to rank pages by. Deterministic: no model.
import type { LanguageCode } from '../../shared/languages'
import { LONGEST_PHRASE, splitCompound, translate } from './glossary'
import { nameKey } from './games'
import type { SearchIntent } from './intent'
import { fold, guessLanguage, versionsIn } from './text'

// A word of the topic: in English where GameMate knows it, and as the player wrote it.
export interface TopicWord {
  english: string
  written: string
}

export interface BuiltQuery {
  language: LanguageCode
  // The thing asked about, lower case, in English where GameMate knows the words ("ender
  // dragon"); '' when the question names nothing ("latest patch notes").
  topic: string
  // Every thing the question names, in order (the topic is the longest).
  phrases: TopicWord[][]
  // Wiki page titles to look for, best first ("Ender Dragon", "Ender dragon", …), at most 50.
  titles: string[]
  // One to three search queries, best first: the topic alone (for the game's own wiki), then with
  // the game's name and the kind of question (for official posts and the web).
  queries: string[]
  // Words to rank pages by: the topic's words in English and as written, folded.
  focus: string[]
  // Section names worth reading first, as word beginnings ("drop" → Drops).
  hints: string[]
  // A version the question names ("1.4.5").
  version: string | null
  // The question is about a test version (snapshot, PTR, beta), which isn't ranked down then.
  wantsPreview: boolean
  // Topic words in another language that the word list doesn't know, as written.
  untranslated: string[]
}

const list = (text: string): Set<string> => new Set(fold(text).split(/\s+/).filter(Boolean))

// Words that say nothing about the topic, per language (folded). English applies to every
// question, since players mix it in.
const STOP: Partial<Record<LanguageCode, Set<string>>> = {
  en: list(`a an the is are was were be been being am do does did done i me my mine you your we
    our us it its this that these those there here to of in on at for with from by about into
    over and or but if so than then can could should would will shall may might must how what
    whats where when which who whom whose why any some all get got gets have has had having
    please pls plz hey hi hello thanks thank tell me know need want like really just still also
    even right now ever there s t ll ve re d m game games play playing player yo sup ok okay`),
  de: list(`ich du er sie es wir ihr der die das den dem des ein eine einen einem einer und oder
    aber im in am an auf aus bei mit nach von vor zu zum zur fur uber unter ist sind war waren
    wurde wurden wird werden hat haben habe hast kann kannst konnte soll muss wie wo was wer wann
    warum welche welcher welches welchen sich nicht kein keine mal bitte gibt man mein meine dein
    deine sein seine jetzt noch schon auch nur sehr mehr da denn doch eigentlich dir mir euch uns
    hallo servus moin danke geht gehts`),
  fr: list(`je tu il elle on nous vous ils elles le la les l un une des du de d et ou mais dans en
    sur avec pour par au aux ce cet cette ces mon ma mes ton ta tes son sa ses est sont a ai as
    comment quel quelle quels quelles qui que qu quoi quand pourquoi faut peux peut puis y
    bonjour salut merci`),
  es: list(`yo tu el la los las un una unos unas de del y o en con para por a al que como donde
    cuando cual cuales quien quienes es son esta estan hay mi mis se lo le me puedo puede porque
    hola gracias`),
  pt: list(`eu tu o a os as um uma uns umas de do da dos das e ou em no na nos nas com para por
    que como onde quando qual quais quem sao esta tem meu minha se posso pode porque ola
    obrigado obrigada`),
  it: list(`io tu il lo la i gli le l un una uno di del della dello dei degli delle dell e o in nel
    nella con per su a al alla che come dove quando quale quali chi sono c ci mi si posso puo
    perche ciao grazie`),
  ar: list(`في من على الى عن هل ما ماذا هو هي هم و او مع هذا هذه ذلك التي الذي اللي كان يكون تم
    شو ايش وش يا انا انت عندي بدي ابي ممكن الان الحين لعبه اللعبه عشان لان مرحبا اهلا هلا
    شكرا حالك الحال`),
  hi: list(`में का की के को से पर है हैं था थी क्या कब कौन यह वह और या मैं मुझे आप एक लिए तो भी ही
    नमस्ते धन्यवाद हो`)
}

// Words that say nothing about the topic in any of GameMate's languages, for searches that
// don't know the question's language (the mod index's term search).
export function stopWords(): Set<string> {
  return new Set(Object.values(STOP).flatMap((set) => [...(set ?? [])]))
}

// Words that only say what kind of question it is, in every language (folded).
const INTENT_WORDS = list(`patch patches patched notes note hotfix hotfixes changelog changelogs
  update updates updated latest newest new recent recently current currently today version
  versions changed changes change nerf nerfs nerfed buff buffs buffed balance meta tier list
  lists best strongest top good op overpowered viable lore story backstory history ending guide
  guides tips tip news release releases worth explain
  patchnotes anderungen geandert generft gebufft neu neue neues neueste neuesten aktuell aktuelle
  aktuellen gerade beste besten besser starkste starksten geschichte
  correctifs changements nouveau nouvelle nouveautes derniere dernier meilleur meilleure
  meilleurs histoire mise jour
  parche parches cambios nuevo nueva novedades ultimo ultima mejor mejores historia actualizacion
  atualizacao mudancas novo novidades melhor melhores
  novita aggiornamento modifiche migliore migliori storia
  باتش التحديث تحديث تحديثات تغييرات تعديلات اضعاف تقويه نيرف الجديد جديد جديده اخر الاخير
  الاخيره حاليا افضل اقوي ميتا قصه ملاحظات
  पैच अपडेट नया नई नए नवीनतम बदलाव कहानी मेटा`)

// Verbs of how-to questions: not the topic, but they say which sections matter.
const VERBS: [RegExp, string[]][] = [
  [/^(drops?|dropped|droppt|droppen|loot|butin|botin)$/, ['drop', 'loot']],
  [/^(spawns?|spawned|spawnt|spawnen|appear|appears)$/, ['spawn', 'locat']],
  [
    /^(craft|crafts|crafted|crafting|make|made|recipe|herstellen|craften|crafte|fabriquer|crafter|hacer|crear|fazer|criar|fare|creare|اصنع|صنع|اسوي|बनाएं|बनाए)$/,
    ['craft', 'recip', 'obtai']
  ],
  [
    /^(find|found|where|located|location|finde|finden|wo|trouver|ou|encontrar|encuentro|donde|onde|trovare|trovo|dove|اجد|القي|الاقي|اين|وين|فين|ढूंढें|ढूंढे|कहाँ|कहां)$/,
    ['locat', 'obtai', 'spawn']
  ],
  [
    /^(beat|defeat|kill|fight|cheese|besiege|besiegen|schlagen|bekampfe|battre|vaincre|derrotar|derroto|vencer|venzo|sconfiggere|sconfiggo|battere|matar|اهزم|هزيمه|اقتل|हराएं|हराए)$/,
    ['strat', 'tips', 'behav', 'attac']
  ],
  [
    /^(summon|summons|summoning|beschwore|beschworen|invoquer|invocar|invoco|evocare|استدعي|استدعاء)$/,
    ['summon', 'spawn']
  ],
  [
    /^(get|obtain|unlock|bekomme|bekommen|erhalte|obtenir|conseguir|consigo|ottenere|احصل)$/,
    ['obtai', 'locat']
  ],
  [/^(build|baue|bauen|construire|construir|construyo|costruire|ابني)$/, ['constr', 'build']],
  [/^(tame|zahmen|apprivoiser|domesticar|addomesticare)$/, ['tami']],
  [
    /^(use|work|works|play|spiele|jouer|jugar|jogar|giocare|العب|खेलें)$/,
    ['usag', 'playst', 'abili']
  ],
  [/^(how|wie|comment|como|come|كيف|كيفيه|कैसे)$/, []]
]

// Adjectives that are the kind of question next to "patch" or "update" ("latest patch"), but
// part of a name otherwise ("Last Judge").
const TIME_WORDS = list(`last latest newest new current recent next letzte letzten letzter
  letztes neueste neuesten neuer aktuelle aktuellen dernier derniere nouveau nouvelle ultimo
  ultima nuevo nueva novo nova nuovo nuova اخر الاخير الاخيره الجديد جديد नया नई नए नवीनतम`)
const TIME_NOUNS = list(`patch patches update updates version season act episode hotfix notes
  changes snapshot event news saison mise jour actualizacion parche temporada atualizacao
  aggiornamento stagione باتش الباتش تحديث التحديث موسم الموسم اصدار पैच अपडेट सीज़न सीजन`)

// Joining words that belong inside a page title ("Eye of Cthulhu", "Path of Exile").
const JOINERS = new Set(['of', 'the', 'de', 'du', 'del', 'da', 'do', 'di', 'della', 'des', 'von'])
const ENGLISH_JOINERS = new Set(['of', 'the'])

const PREVIEW =
  /(?<![\p{L}\p{N}])(snapshots?|pre-?releases?|release candidates?|betas?|ptr|pts|public test|experimental|test servers?|testserver|vorabversion)(?![\p{L}\p{N}])/u

const ARABIC = /[؀-ۿ]/
const DEVANAGARI = /[ऀ-ॿ]/

// Arabic writes "and", "with", "for" and "the" onto words: the word without them.
function arabicStems(word: string): string[] {
  const stems = [word]
  const match = /^([وف]?)([بكل]|لل)?(ال)?(.{2,})$/.exec(word)
  if (match && match[4] !== word) stems.push(match[4])
  if (word.startsWith('ال') && word.length > 3) stems.push(word.slice(2))
  return [...new Set(stems)]
}

interface Token {
  // As written (for page titles) and folded (for comparing).
  raw: string
  folded: string
  written: string
  // English, when the word list has it (may be several words: "nether portal").
  english?: string
  kind: 'content' | 'stop' | 'intent' | 'verb' | 'version' | 'joiner' | 'game'
}

// A version number ("1.4.5") is one word; so is a hyphenated name ("R-301").
const TOKEN = /\d+(?:\.\d+)+[a-z]?|[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}]|-(?=[\p{L}\p{N}]))*/gu

// The singular forms an English plural may have, to try as page titles ("wolves" → "wolf",
// "berries" → "berry", "knives" → "knife").
function singulars(word: string): string[] {
  if (!/^[a-z]+s$/.test(word) || word.length < 4) return []
  return [
    ...new Set([
      word.replace(/ies$/, 'y'),
      word.replace(/ves$/, 'f'),
      word.replace(/ves$/, 'fe'),
      word.replace(/(ch|sh|x|ss)es$/, '$1'),
      word.replace(/(?<=[^s])s$/, '')
    ])
  ].filter((w) => w !== word)
}

const singular = (word: string): string =>
  word
    .replace(/ies$/, 'y')
    .replace(/(ch|sh|x|ss)es$/, '$1')
    .replace(/(?<=[^s])s$/, '')

const capital = (word: string): string =>
  /^[a-z]/.test(word) ? word.charAt(0).toUpperCase() + word.slice(1) : word

export function buildQuery(
  question: string,
  options: {
    intent: SearchIntent
    // The game's name, and the ways the question may name it (resolveGame's matched words and
    // the game's aliases), to leave out of the topic.
    gameName: string
    gameWords?: string[]
  }
): BuiltQuery {
  const language = guessLanguage(question)
  const stop = new Set([...(STOP.en ?? []), ...(language === 'en' ? [] : (STOP[language] ?? []))])
  const tokens: Token[] = [...question.matchAll(TOKEN)].map((m) => ({
    raw: m[0],
    folded: fold(m[0]),
    written: m[0],
    kind: 'content'
  }))

  // The game's name, wherever the question writes it.
  const names = [nameKey(options.gameName), ...(options.gameWords ?? []).map(nameKey)]
    .filter(Boolean)
    .map((n) => n.split(' '))
    .sort((a, b) => b.length - a.length)
  for (let i = 0; i < tokens.length; i++) {
    for (const name of names) {
      const window = tokens.slice(i, i + name.length).map((t) => nameKey(t.raw))
      const same = name.every(
        (w, j) =>
          window[j] === w || (j === 0 && ARABIC.test(w) && arabicStems(window[j] ?? '').includes(w))
      )
      if (window.length === name.length && same) {
        for (let j = i; j < i + name.length; j++) tokens[j].kind = 'game'
        i += name.length - 1
        break
      }
    }
  }

  // Phrases the word list knows ("portail du nether"), before small words are set aside.
  const translateWords = language !== 'en'
  if (translateWords) {
    for (let i = 0; i < tokens.length; i++) {
      for (let size = Math.min(LONGEST_PHRASE, tokens.length - i); size >= 2; size--) {
        const window = tokens.slice(i, i + size)
        if (window.some((t) => t.kind === 'game')) continue
        const english = translate(window.map((t) => t.folded).join(' '))
        if (!english) continue
        window[0].english = english
        window[0].raw = english
        window[0].written = window.map((t) => t.written).join(' ')
        for (const t of window.slice(1)) t.kind = 'stop'
        break
      }
    }
  }

  const hints = new Set<string>()
  const isIn = (set: Set<string>, w: string): boolean =>
    set.has(w) || (ARABIC.test(w) && arabicStems(w).some((s) => set.has(s)))
  const timeWords: number[] = []
  tokens.forEach((token, i) => {
    if (token.kind !== 'content' || token.english) return
    const w = token.folded
    const verb = VERBS.find(([pattern]) => pattern.test(w))
    if (/^\d+(\.\d+)+[a-z]?$/.test(w)) token.kind = 'version'
    else if (verb) {
      token.kind = 'verb'
      verb[1].forEach((h) => hints.add(h))
    } else if (isIn(TIME_WORDS, w)) timeWords.push(i)
    else if (JOINERS.has(w)) token.kind = 'joiner'
    else if (isIn(stop, w)) token.kind = 'stop'
    else if (isIn(INTENT_WORDS, w)) token.kind = 'intent'
    else if (w.length < 2 && !/\d/.test(w)) token.kind = 'stop'
  })
  // "latest patch" says what kind of question it is; "Last Judge" is a name.
  for (const i of timeWords) {
    const near = (from: Token[]): Token | undefined => from.find((t) => t.kind !== 'stop')
    const next = near(tokens.slice(i + 1))
    const before = near(tokens.slice(0, i).reverse())
    const nextIsName =
      next?.kind === 'content' && !isIn(TIME_NOUNS, next.folded) && !isIn(TIME_WORDS, next.folded)
    const aboutTime =
      (next && isIn(TIME_NOUNS, next.folded)) || (before && isIn(TIME_NOUNS, before.folded))
    if (aboutTime || !nextIsName) tokens[i].kind = 'intent'
  }
  // The English for each remaining word, if the list has it.
  if (translateWords) {
    for (const token of tokens) {
      if (token.kind !== 'content' || token.english) continue
      const w = token.folded
      const forms = ARABIC.test(w) ? arabicStems(w) : [w]
      const english =
        forms.map(translate).find(Boolean) ?? (language === 'de' ? splitCompound(w) : undefined)
      if (english) {
        token.english = english
        token.raw = english
      }
    }
  }

  // Runs of topic words (small words between them split them), with title joiners kept inside.
  const runs: Token[][] = [[]]
  tokens.forEach((token, i) => {
    const run = runs[runs.length - 1]
    const inside =
      token.kind === 'joiner' &&
      run.length > 0 &&
      // "Echo of the Machinist": two small words may stand between.
      tokens.slice(i + 1).find((t) => t.kind !== 'stop' && t.kind !== 'joiner')?.kind === 'content'
    if (token.kind === 'content' || inside) run.push(token)
    else if (run.length) runs.push([])
  })
  const topicRuns = runs
    .map((run) => {
      while (run.length && run[run.length - 1].kind === 'joiner') run.pop()
      return run
    })
    .filter((run) => run.some((t) => t.kind === 'content'))

  // In English, joiners are "of" and "the"; others become "of" ("olho de cthulhu" → "eye of
  // cthulhu").
  const englishOf = (run: Token[]): string[] =>
    run.flatMap((t) =>
      t.kind === 'joiner'
        ? [ENGLISH_JOINERS.has(t.folded) ? t.folded : 'of']
        : (t.english ?? t.raw).split(' ')
    )
  const englishRuns = topicRuns.map(englishOf)
  const longest = [...englishRuns].sort((a, b) => b.length - a.length)[0] ?? []
  const topic = longest.join(' ').toLowerCase()

  const titles = titleCandidates(englishRuns, language)
  const version = versionsIn(question)[0] ?? null
  const focus = new Set<string>()
  for (const run of topicRuns) {
    for (const t of run) {
      if (t.kind === 'joiner') continue
      for (const word of (t.english ?? t.raw).split(' ')) {
        const f = fold(word)
        if (f.length < 2 || ENGLISH_JOINERS.has(f)) continue
        focus.add(f)
        if (/^[a-z]+$/.test(f) && singular(f) !== f) focus.add(singular(f))
      }
      // The word as written, too, for pages in the player's language.
      if (t.english && !ARABIC.test(t.folded) && !DEVANAGARI.test(t.folded)) focus.add(t.folded)
    }
  }
  if (version) focus.add(version)

  const native = topicRuns
    .flatMap((run) => run.filter((t) => t.kind === 'content' && !t.english).map((t) => t.raw))
    .filter((w) => ARABIC.test(w) || DEVANAGARI.test(w) || language !== 'en')
  const queries = searchQueries(options.intent, options.gameName, topic, version, native)
  return {
    language,
    topic,
    phrases: topicRuns.map((run) =>
      run.map((t) => ({ english: t.english ?? t.raw, written: t.written }))
    ),
    titles,
    queries,
    focus: [...focus],
    hints: [...hints],
    version,
    wantsPreview: PREVIEW.test(fold(question)),
    untranslated: native
  }
}

// Page titles to try: the topic's phrases, longest first, written the ways wikis title pages
// ("Ender Dragon", "Ender dragon"), with the last word singular too, and for Arabic and the
// Romance languages also in English word order ("portal nether" → "nether portal").
function titleCandidates(runs: string[][], language: LanguageCode): string[] {
  const phrases: string[][] = []
  for (let size = 4; size > 0; size--) {
    for (const run of runs) {
      for (let i = 0; i + size <= run.length; i++) {
        const phrase = run.slice(i, i + size)
        if (ENGLISH_JOINERS.has(phrase[0]) && phrase[0] !== 'the') continue
        if (ENGLISH_JOINERS.has(phrase[phrase.length - 1])) continue
        phrases.push(phrase)
        // "portal of nether" and Arabic "portal nether" are an English "nether portal".
        const reorder = language === 'ar' || ['fr', 'es', 'pt', 'it'].includes(language)
        if (reorder && size === 2 && !ENGLISH_JOINERS.has(phrase[1])) {
          phrases.push([phrase[1], phrase[0]])
        }
        if (reorder && size === 3 && phrase[1] === 'of') phrases.push([phrase[2], phrase[0]])
      }
    }
  }
  const titles: string[] = []
  const add = (title: string): void => {
    if (title && !titles.includes(title)) titles.push(title)
  }
  for (const phrase of phrases) {
    const lower = phrase.map((w) => (/^[A-Z]{2,}|\d/.test(w) ? w : w.toLowerCase()))
    const last = lower[lower.length - 1]
    for (const words of [lower, ...singulars(last).map((s) => [...lower.slice(0, -1), s])]) {
      add(words.map((w, i) => (i > 0 && ENGLISH_JOINERS.has(w) ? w : capital(w))).join(' '))
      add(capital(words.join(' ')))
    }
  }
  return titles.slice(0, 50)
}

// One to three short queries: the topic for the game's wiki, then the game's name with the
// topic and what kind of question it is, then the topic as written when it wasn't translated.
function searchQueries(
  intent: SearchIntent,
  game: string,
  topic: string,
  version: string | null,
  native: string[]
): string[] {
  const join = (...parts: (string | null | undefined)[]): string =>
    parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 120)
  const named: Record<SearchIntent, string> = {
    patch_notes: join(game, 'patch notes', version, topic),
    latest_update: join(game, topic, version, 'latest update'),
    build_meta: join(game, 'best', topic || 'builds', 'meta'),
    how_to: join(game, topic, 'guide'),
    lore: join(game, topic, 'lore'),
    general: join(game, topic)
  }
  const queries = [
    topic,
    topic || intent !== 'general' ? named[intent] : '',
    native.length ? join(game, ...native) : ''
  ]
  return [...new Set(queries.filter(Boolean))].slice(0, 3)
}

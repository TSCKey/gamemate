// Follow-up questions ("what does it drop?", "and in expert mode?") leave out what they are about.
// Lookups only understand whole questions, so this fills it in from the conversation: "what does
// Moon Lord drop?". Rules only, no model. A question that isn't clearly a follow-up is left as it
// is.
import { classifyIntent, TIME_SENSITIVE } from './intent'
import { isLookup } from './lookup'
import { buildQuery, stopWords, type TopicWord } from './query'
import { fold, wholePhrases, words } from './text'

export interface Turn {
  role: string
  content: string
  images?: unknown[]
}

export interface Resolved {
  // The question to look up.
  question: string
  // What a follow-up is about ("moon lord"); null when the question stands on its own.
  subject: string | null
}

const list = (text: string): string[] => fold(text).split(/\s+/).filter(Boolean)

// Words for something said before, that mean nothing else in any of GameMate's languages. French
// "le", Spanish "lo" and so on are articles too: those questions are recognized by naming nothing.
const PRONOUNS = new Set(
  list(`it him them he she they
    er ihn ihm ihnen sie dagegen davon damit dafur dazu
    elle lui eux celui-ci celle-ci
    ella ellos ellas eso
    ele ela eles elas dele dela nele nela isso
    lei loro esso essa
    هو هي منه منها فيه فيها عليه عليها له لها معه
    उसे उसको उससे उन्हें वह वो`)
)
// The same before a noun: "its weakness".
const POSSESSIVES = new Set(
  list(`its his her their theirs seine ihre उसका उसकी उसके इसका इसकी इसके`)
)
// These may also mean what is on the screen, or go with a name of their own ("this sword").
const DEMONSTRATIVES = new Set(
  list(
    `this that these those there das dort ça cela esto questo quello quella هذا هذه ذلك هناك इसे यह`
  )
)
// Spanish, Portuguese and Italian write "him" and "it" onto the verb: "derrotarlo", "derrotá-lo".
const ENCLITIC = /^\p{L}{2,}([aei]r(lo|la|los|las|le|li)|-(lo|la|los|las|o|a))$/u

// "it", "this" and "there" that stand for nothing.
const EMPTY_WORDS = wholePhrases(
  [
    'is (it|this|that) (even |really |still |ever )?(possible|worth|better|best|safe|ok|okay|good|true|hard|easy|easier|harder|faster|bad|normal|necessary|legal)(?= [^ ]+)',
    '(does|will|would|did) it (take|matter|rain|snow)',
    "it('s| is) (possible|worth|better|true|hard|easy|necessary)",
    '(is|are|was|were) there',
    "there('s| is| are)",
    'this (season|patch|update|version|week|game|pack|modpack|world|server|pc|computer|time)',
    'gibt es',
    'geht es'
  ],
  'gu'
)

// How much, how many and other properties: no topic by themselves ("how much health?").
const PROPERTIES = new Set(
  list(`much many more else again sure really details detail info information example
    after before grow grows faster quicker better cheaper alternative health hp life damage dmg weakness weaknesses weak resistance attack attacks phase phases level
    levels cost price stats stat ability abilities effect effects material materials ingredient
    ingredients amount speed range time long far fast hard easy easier easiest harder mode expert
    master survival creative difficulty chance rate rewards reward location name same other first
    second next step steps way
    viel viele leben schaden schwach schwache schwachen schwierigkeit modus genau sicher
    combien vie degats faible faiblesse plus encore est-ce
    cuanto cuanta cuantos cuantas vida dano debil debilidad mas
    quanto quanta quantos quantas fraco fraqueza mais
    cosa quanti quante vita danno danni debole debolezza piu
    كم صحه ضرر ضعف اكثر
    कितना कितनी कितने हेल्थ कमजोरी और`)
)
// What players do with things, besides the verbs buildQuery knows.
const ACTIONS = new Set(
  list(`breed take takes eat feed heal respawn open reach equip upgrade repair dodge parry block counter stun
    ride activate happen happens happened mean look looks start begin happen trade buy sell give
    gives need needs use used enter avoid survive farm do done say said
    craftet craftest gibt braucht brauche benutze benutzen passiert finden zahme macht
    bats tue tuer trouve donne fabrique utilise marche sert
    suelta sueltan hago uso sirve gano mato encuentra
    solta faco mato acho encontro funciona serve
    lascia trovano faccio uso serve uccido batto rilascia
    اهزمه اهزمها اقتله اقتلها اصنعه اصنعها اجده اجدها يسقط تسقط استخدمه استخدمها استدعيه
    हराऊं हराएँ मारूं मारें मिलेगा मिलता गिराता गिरता बनाऊं`)
)
// Kinds of things: "the boss" is the one just talked about, "the final boss" asks for a name.
const KINDS = new Set(
  list(`boss bosses mob mobs enemy enemies monster monsters creature item items thing things one ones
    weapon weapons armor armour character characters hero heroes agent agents legend legends champion
    champions place biome class classes perk spell mod machine tool npc quest map gun team vehicle
    car material villager gegner ennemi enemigo inimigo nemico`)
)

// "And …", "what about …": the rest replaces or narrows what was asked before.
const LEAD = new RegExp(
  `^(?:(?:and|also|or|but|so|then|ok|okay|und|oder|aber|et|ou|mais|y|o|pero|e|ma|mas|aur|और)[ ,]+|و(?=(?:في|مع|بدون)[ ]))*` +
    `(?:(?:what about|how about|was ist mit|wie sieht es mit|qu'en est-il (?:de|du|des)|et pour|que tal|y que tal|e quanto a|e per|ماذا عن|وماذا عن)[ ]+)?`
)
const QUESTION_WORDS = wholePhrases(
  list(`what whats how where who which when why can could should would will do does did is are was were
    has have tell show wie was wo wer wann warum welche welcher welches kann soll ist sind hat gibt
    comment ou qui quoi quel quelle quand pourquoi combien est-ce peut
    como donde quien cual cuando cuanto cuanta puedo que
    onde quem qual quando quanto posso dove chi quale quali come
    كيف اين من متي لماذا هل كم ماذا कैसे कहाँ कहां कौन कब क्यों क्या कितना कितनी`)
)
// "In expert mode", "with a bow": the same question under other conditions.
const CONDITION =
  /^(?:in|on|at|with|without|during|after|before|while|as|im|am|mit|ohne|beim|bei|nach|vor|dans|en|avec|sans|sur|con|sin|com|sem|no|na|nel|nella|senza|في|مع|بدون)\s|(?:में|पर|के साथ|के बिना)$/u
const ARTICLES =
  /^(?:the|a|an|der|die|das|den|dem|ein|eine|einen|le|la|les|l'|un|une|el|los|las|una|o|os|as|um|uma|il|lo|gli|i)[ ]+/
// Between a thing and "it", these keep both in the same question: "a piston and use it".
const CONNECTIVE =
  /(?<!\p{L})(and|when|if|then|so|but|before|after|while|und|wenn|et|quand|si|y|cuando|e|quando|se|و|और)(?!\p{L})/u
const DETERMINED =
  /(?<!\p{L})(a|an|the|my|your|ein|eine|einen|der|die|den|dem|un|une|le|la|les|el|los|las|una|um|uma|o|os|il|lo|gli)\s+$/u
// "What should I do next?" asks about the player (or GameMate), not the thing talked about.
const ABOUT_PLAYER =
  /^((what|who) are you|what (should|do|can|could) i (do|try|go for)( now| next| first)?)\W*$/
const PATCH =
  /(?<!\p{L})((latest|newest|last|current|new|next) )?(patch|update|season|hotfix)( notes)?( \d+(\.\d+)*)?(?!\p{L})/u

const SMALL = stopWords()

interface Phrase {
  // In English where GameMate knows the words, and as the player wrote it.
  name: string
  written: string
}

const isReference = (word: string): boolean =>
  PRONOUNS.has(word) || POSSESSIVES.has(word) || DEMONSTRATIVES.has(word) || ENCLITIC.test(word)

// The things a question names itself, without properties, actions and words like "it".
function namedIn(question: string, gameName: string): Phrase[] {
  const { phrases } = buildQuery(question, { intent: 'general', gameName })
  const empty = (w: TopicWord): boolean =>
    [w.english, w.written].some((text) =>
      words(text).every(
        (x) => PROPERTIES.has(x) || ACTIONS.has(x) || SMALL.has(x) || isReference(x)
      )
    ) || isReference(fold(w.written))
  return phrases.flatMap((phrase) => {
    let from = 0
    let to = phrase.length
    while (from < to && empty(phrase[from])) from++
    while (to > from && empty(phrase[to - 1])) to--
    const own = phrase.slice(from, to)
    if (!own.length || own.every((w) => empty(w) || KINDS.has(fold(w.english)))) return []
    const join = (key: keyof TopicWord): string => own.map((w) => w[key]).join(' ')
    return [{ name: join('english').toLowerCase(), written: join('written') }]
  })
}

interface Reference {
  at: number
  text: string
  possessive: boolean
}

// The first word of a question that stands for something said before.
function referenceIn(question: string, named: Phrase[], onScreen: boolean): Reference | null {
  const folded = question.toLowerCase()
  // Same length as the question, so places in it stay right.
  const text = folded.replace(EMPTY_WORDS, (m) => ' '.repeat(m.length))
  const firstName = Math.min(
    ...named.map((n) => folded.indexOf(n.written.toLowerCase())).filter((i) => i >= 0)
  )
  for (const m of text.matchAll(/[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*/gu)) {
    const word = fold(m[0])
    if (!isReference(word)) continue
    const at = m.index
    const pointing = DEMONSTRATIVES.has(word)
    const after = text.slice(at + m[0].length).trimStart()
    if (pointing) {
      // "What is this?" with a screenshot is about the screen; "that sword" names a thing.
      if (onScreen) continue
      if (named.some((n) => after.startsWith(n.written.toLowerCase()))) continue
    }
    if (firstName < at) {
      const name = named.find((n) => folded.indexOf(n.written.toLowerCase()) === firstName)!
      const between = folded.slice(firstName + name.written.length, at)
      const said =
        name.written.includes(' ') ||
        DETERMINED.test(folded.slice(0, firstName)) ||
        CONNECTIVE.test(between) ||
        pointing
      // The question names the thing before it says "it".
      if (said) continue
    }
    // "That boss": the kind of thing belongs to the reference.
    const kind = pointing ? /^[\p{L}]+/u.exec(after)?.[0] : undefined
    const whole =
      kind && KINDS.has(fold(kind)) ? folded.indexOf(kind, at + m[0].length) + kind.length : 0
    return {
      at,
      text: question.slice(at, whole || at + m[0].length),
      possessive: POSSESSIVES.has(word)
    }
  }
  return null
}

const NAME =
  "\\p{Lu}[\\p{L}\\p{N}'’-]*(?: (?:(?:of|the|de|du|del|della|da|do|di|von|der) )*\\p{Lu}[\\p{L}\\p{N}'’-]*)*"
const IS = '(?:is|are|was|called|named|ist|sind|heißt|est|es|é|è|sono)'

// The thing an answer names, for questions that ask for one ("who is the final boss?" → "Moon
// Lord"). Null when the question already named it, or the answer names nothing.
function nameIn(answer: string, topic: string, gameName: string): string | null {
  const first = answer.trim().split(/(?<=[.!?])\s|\n/)[0] ?? ''
  const found = [
    ...first.matchAll(
      new RegExp(`${IS} (?:the |a |der |die |das |le |la |el |il |o )?(${NAME})`, 'gu')
    ),
    ...first.matchAll(new RegExp(`^(?:The )?(${NAME}) ${IS}(?!\\p{L})`, 'gu')),
    ...first.matchAll(new RegExp(`^(?:The )?(${NAME})[.!]?$`, 'gu')),
    ...first.matchAll(new RegExp(`(?<=[\\p{Ll}\\d,:;] )(${NAME})`, 'gu'))
  ]
  const game = new Set(words(gameName))
  const asked = new Set(words(topic))
  for (const [, name] of found) {
    const own = name.split(' ')
    while (own.length && SMALL.has(fold(own[0]))) own.shift()
    const parts = words(own.join(' '))
    if (!parts.length || parts.every((w) => game.has(w) || asked.has(w) || KINDS.has(w))) continue
    return own.join(' ')
  }
  return null
}

// Whether a question asks for a name rather than naming the thing itself.
function asksForName(question: string, topic: string): boolean {
  const text = fold(question).trim()
  if (/^(which|welche[rsn]?|quel(le)?s?|cual(es)?|qual|quais|quale|quali)(?!\p{L})/u.test(text)) {
    return true
  }
  if (/^who (?!is |are |was |were )/.test(text)) return true
  return BEST.test(text) || KINDS.has(words(topic).at(-1) ?? '')
}

const BEST = wholePhrases(
  list(`best strongest hardest easiest fastest rarest beste besten starkste starksten meilleur meilleure
    mejor melhor migliore`)
)

interface State {
  // The last whole question, and what it was about: in English, and as it stands in it.
  question: string
  subject: string
  written: string
}

// Without the question mark, so more can follow.
const withoutEnd = (text: string): string => text.replace(/[\s?!.؟।]+$/u, '')

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function resolve(
  turn: Turn,
  state: State | null,
  gameName: string
): { question: string; subject: string | null; named: Phrase[] } {
  const question = turn.content.trim()
  const named = namedIn(question, gameName)
  const alone = { question: turn.content, subject: null, named }
  if (!state?.subject || !isLookup(question)) return alone
  const { subject } = state

  // Accents matter here: French "où" is where, "ou" is or.
  const written = question.replace(/^[¿¡\s]+/u, '')
  const lead = LEAD.exec(written.toLowerCase())![0].length
  const rest = written.slice(lead).trim()
  if (lead && rest && !QUESTION_WORDS.test(fold(rest))) {
    const before = withoutEnd(state.question)
    if (CONDITION.test(fold(withoutEnd(rest))))
      return { question: `${before} ${rest}`, subject, named: [] }
    const thing = withoutEnd(rest).replace(new RegExp(ARTICLES, 'iu'), '')
    if (named.length) {
      // The same question about another thing.
      const old = new RegExp(
        `(?<!\\p{L})${words(state.written).map(escape).join("[\\s'’-]+")}(?!\\p{L})`,
        'iu'
      )
      const swapped = old.test(before) ? before.replace(old, () => thing) : null
      return { question: swapped ? `${swapped}?` : rest, subject: named[0].name, named }
    }
  }

  const reference = referenceIn(question, named, Boolean(turn.images?.length))
  if (reference) {
    const { at, text, possessive } = reference
    const end = question.slice(at + text.length)
    // "derrotarlo" keeps its verb.
    const verb = ENCLITIC.test(fold(text)) ? text.replace(/-?(l[aeio]s?|[ao])$/iu, ' ') : ''
    const filled = possessive
      ? `${withoutEnd(question.slice(0, at) + end.trimStart())} about ${subject}?`
      : `${question.slice(0, at)}${verb}${subject}${end}`
    return { question: filled, subject, named: [] }
  }
  const intent = classifyIntent(question).intent
  const picks = /(?<!\p{L})ones?(?!\p{L})/u.test(fold(question))
  if (
    !named.length &&
    (picks || !TIME_SENSITIVE.has(intent)) &&
    !ABOUT_PLAYER.test(fold(question))
  ) {
    return { question: `${withoutEnd(question)} about ${subject}?`, subject, named: [] }
  }
  return alone
}

// The latest question of a conversation, with what it leaves out filled in. `gameIn` names the
// game a question is about when that isn't the one being played.
export function resolveFollowUp(
  history: Turn[],
  {
    gameName = '',
    gameIn = () => null
  }: {
    gameName?: string
    gameIn?: (question: string) => string | null
  } = {}
): Resolved {
  let state: State | null = null
  let game: string | null = null
  let last: Resolved = { question: history.at(-1)?.content ?? '', subject: null }
  history.forEach((turn, i) => {
    if (turn.role !== 'user') return
    const { question, subject, named } = resolve(turn, state, game ?? gameName)
    // A follow-up stays with the game the conversation is about.
    const own = gameIn(turn.content)
    game = own ?? (subject === null && isLookup(turn.content) ? null : game)
    last = {
      question: subject !== null && game && !own ? `${question} (${game})` : question,
      subject
    }
    if (!isLookup(turn.content)) return

    const reply = history[i + 1]?.role === 'assistant' ? history[i + 1].content : ''
    const about = named[0]
    if (subject !== null) {
      state = {
        question,
        subject,
        written:
          about?.written ?? (question.includes(subject) ? subject : (state?.written ?? subject))
      }
      return
    }
    const patch = about ? null : PATCH.exec(fold(question))?.[0]
    const topic = about?.name ?? patch ?? ''
    const name =
      !patch && asksForName(question, topic || kindIn(question))
        ? nameIn(reply, topic, game ?? gameName)
        : null
    if (name || topic) {
      state = { question, subject: name ?? topic, written: about?.written ?? topic }
    }
  })
  return last
}

// The kind of thing a question without a name asks for: "what's the best weapon?" → "weapon".
const kindIn = (question: string): string => words(question).find((w) => KINDS.has(w)) ?? ''

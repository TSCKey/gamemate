// What kind of question the player asked, so search can pick its sources: the game's official
// posts for what changed, its wiki for how things work. Cue words and phrases in GameMate's
// languages each carry a weight; a question gets the kind with the most weight, and a confidence.
// When the cues are weak or point two ways it falls back to 'general', whose search reads the
// wiki and the official posts alike, instead of guessing. No model is involved.
import { fold, wholePhrases } from './text'

export const SEARCH_INTENTS = [
  'patch_notes',
  'latest_update',
  'how_to',
  'lore',
  'build_meta',
  'general'
] as const
export type SearchIntent = (typeof SEARCH_INTENTS)[number]

// Questions about what is current: official posts first, and their dates matter.
export const TIME_SENSITIVE: ReadonlySet<SearchIntent> = new Set([
  'patch_notes',
  'latest_update',
  'build_meta'
])

export interface IntentResult {
  // 'general' when unsure.
  intent: SearchIntent
  // 0-1: how much the cues agree.
  confidence: number
  // The best guess even when unsure (for a check by a model, and for the log).
  guess: SearchIntent
}

// Below this the question goes the default way ('general').
export const MIN_CONFIDENCE = 0.4

// [kind, weight, phrases]: lower-case regular expressions, matched as whole words on folded text
// (accents and the different ways of writing Arabic letters don't matter). Each phrase found adds
// its weight; a kind's score is 1 - (1 - w1)(1 - w2)…
type Cue = [SearchIntent, number, string[]]

const ENGLISH: Cue[] = [
  [
    'patch_notes',
    1,
    [
      'patch ?notes?',
      'hot ?fix(es)?',
      'change ?logs?',
      'release notes',
      'nerf(s|ed|ing)?',
      'buff(s|ed|ing)?',
      'balance (changes?|updates?|patch(es)?)',
      "what('s| has| have| was| were)? changed",
      'what changes',
      '(got|been|get|getting) (nerfed|buffed|changed|reworked)',
      '(patch|update|snapshot|hotfix|balance|season) changes'
    ]
  ],
  [
    'patch_notes',
    0.8,
    ['patch(es|ed)?', 'changes (to|for|in|on)', 'rework(s|ed)?', 'bug ?fix(es)?']
  ],
  [
    'patch_notes',
    0.5,
    [
      'changes?',
      'changed',
      'snapshots?',
      'pre-?releases?',
      'ptr',
      'fixed',
      'still (good|viable|worth it|op|strong)'
    ]
  ],
  [
    'latest_update',
    1,
    [
      "what'?s new",
      'new (season|update|version|content|event|map|agent|hero|legend|champion|character|act|episode)s?',
      'release date',
      'roadmap',
      'upcoming',
      'coming soon'
    ]
  ],
  [
    'latest_update',
    0.8,
    [
      'news',
      'this (season|week|month|update)',
      'next (season|update|patch|event|act|episode|expansion|dlc)',
      'current (season|version|event|act|episode|update)',
      'coming( out)?',
      'come out',
      'events?',
      'dlc',
      'expansion',
      'season \\d+',
      'when (is|does|will|do)( [^ ]+){0,6} (start|end|come|release|begin|launch|drop|out)'
    ]
  ],
  [
    'latest_update',
    0.6,
    ['latest', 'newest', 'updates?', 'updated', 'recent(ly)?', 'current(ly)?', 'today']
  ],
  ['latest_update', 0.35, ['new', 'when']],
  [
    'how_to',
    1,
    [
      'how (do|can|should|would) (i|you|we)',
      'how to',
      'where (do|can|should) (i|you|we)',
      'best way to',
      'step by step'
    ]
  ],
  [
    'how_to',
    0.8,
    [
      'how (do|does|can|is|are)',
      'where (is|are|does|do|can|to)',
      'craft(ing|ed|s)?',
      'recipes?',
      'beat',
      'defeat',
      'kill',
      'unlock',
      'obtain',
      'summon',
      'tame',
      'spawns?',
      'located',
      'location of',
      'farm(ing)?',
      'cheese',
      'drops?'
    ]
  ],
  [
    'how_to',
    0.6,
    [
      'find',
      'get to',
      'make',
      'build (a|an|the)',
      'tips?',
      'strateg(y|ies)',
      'guide',
      'how much',
      'how many',
      'abilit(y|ies)',
      'works?',
      'damage',
      'price',
      'cost'
    ]
  ],
  ['how_to', 0.35, ['get', 'use']],
  ['lore', 1, ['lore', 'back ?story', 'backstories', 'origin story', 'what happened to', 'plot']],
  ['lore', 0.8, ['story', 'ending', 'history of', 'timeline', 'who (is|was|are|were)']],
  [
    'build_meta',
    1,
    [
      'meta',
      'tier ?lists?',
      'best (builds?|loadouts?|teams?|comps?|compositions?|heroes|hero|characters?|weapons?|guns?|decks?|class(es)?|agents?|legends?|picks?|champions?|setups?|perks?|talents?|armou?r|gear|mage|melee|ranged|summoner)',
      'team comps?',
      '(weapons?|guns?|heroes|characters?|agents?|legends?|champions?|classes|builds?|decks?)( [^ ]+){0,5} (the )?(strongest|best)',
      'counters?',
      'counter ?picks?'
    ]
  ],
  ['build_meta', 0.8, ['builds?(?! (a|an|the|my|your|it|this|that|one))', 'loadouts?', 'setups?']],
  [
    'build_meta',
    0.7,
    [
      'strongest',
      'overpowered',
      'op',
      'most (picked|played|used)',
      'pick ?rates?',
      'win ?rates?',
      'viable',
      'broken'
    ]
  ],
  ['build_meta', 0.35, ['best', 'good', 'strong']],
  [
    'general',
    1,
    [
      'how are you( doing)?(?= *[?!.]* *$)',
      "what'?s up",
      'tell me a joke',
      'who are you',
      'what can you do'
    ]
  ],
  [
    'general',
    0.6,
    [
      'hi',
      'hello',
      'hey',
      'thanks',
      'thank you',
      'thx',
      'tell me about',
      'what is',
      'what are',
      'explain',
      'worth (buying|it|playing|getting)',
      'should i (buy|play|get)'
    ]
  ]
]

const GERMAN: Cue[] = [
  [
    'patch_notes',
    1,
    [
      'patch ?notes',
      'patchnotes',
      'hotfix(es)?',
      'changelog',
      'generft',
      'gebufft',
      'nerfs?',
      'buffs?',
      'was hat sich( [^ ]+){0,4} geandert',
      'was (wurde|ist)( [^ ]+){0,4} geandert',
      'anderungen',
      'balance-?anderungen',
      'fehlerbehebungen'
    ]
  ],
  ['patch_notes', 0.8, ['patch(es)?', 'geandert', 'verandert', 'abgeschwacht', 'verstarkt']],
  [
    'latest_update',
    1,
    [
      'was ist neu',
      "was gibt('s| es) neues",
      'neuigkeiten',
      'erscheinungsdatum',
      'neue (saison|season|version|inhalte|karte|map)'
    ]
  ],
  [
    'latest_update',
    0.8,
    ['wann (kommt|startet|beginnt|erscheint|endet)', 'saison', 'season \\d+', 'event', 'news']
  ],
  [
    'latest_update',
    0.6,
    [
      'neueste[nmrs]?',
      'aktuelle[nmrs]?',
      'letzte[nmrs]?',
      'updates?',
      'gerade',
      'derzeit',
      'momentan'
    ]
  ],
  ['latest_update', 0.35, ['neu', 'neue', 'wann']],
  [
    'how_to',
    1,
    [
      'wie (kann|komme|bekomme|finde|baue|besiege|crafte?|mache|schalte|beschwore|bekampfe|tote|erhalte|spiele) ich',
      'wo (finde|bekomme|kaufe) ich'
    ]
  ],
  [
    'how_to',
    0.8,
    [
      'besiegen',
      'besiege',
      'finden',
      'finde',
      'herstellen',
      'craften',
      'bauen',
      'baue',
      'freischalten',
      'beschworen',
      'beschwore',
      'farmen',
      'rezept',
      'droppt',
      'droppen',
      'fundort',
      'spawnt'
    ]
  ],
  ['how_to', 0.6, ['wie', 'wo', 'bekommen', 'tipps?', 'strategie', 'fahigkeiten']],
  ['lore', 1, ['lore', 'hintergrundgeschichte', 'vorgeschichte']],
  ['lore', 0.8, ['geschichte', 'story', 'wer (ist|war|sind)', 'hintergrund', 'handlung']],
  [
    'build_meta',
    1,
    [
      'meta',
      'tier ?liste?',
      'beste[nmrs]? (build|builds|ausrustung|waffen?|helden?|agenten|legenden|klasse|skillung|loadout)',
      '(waffen?|helden?|agenten|legenden|klassen?|builds?)( [^ ]+){0,5} am (starksten|besten)',
      'skillung',
      'konter'
    ]
  ],
  ['build_meta', 0.7, ['starkste[nmrs]?', 'am starksten', 'am besten']],
  ['build_meta', 0.35, ['beste[nmrs]?', 'gut']],
  ['general', 1, ["wie geht(s|'s| es)( dir| euch)?", 'erzahl mir einen witz']],
  ['general', 0.6, ['hallo', 'danke', 'servus', 'moin', 'lohnt( es)? sich']]
]

const ARABIC: Cue[] = [
  [
    'patch_notes',
    1,
    [
      'ملاحظات (التحديث|الباتش|التعديل)',
      'باتش نوتس',
      'نيرف',
      'اضعاف',
      'تقويه',
      'سجل التغييرات',
      'هوت ?فكس',
      '(شو|ايش|وش|ماذا|ما الذي|ما اللي) (تغير|اتغير)',
      'تم (اضعاف|تقويه|تعديل)'
    ]
  ],
  ['patch_notes', 0.8, ['باتش', 'بف', 'تغييرات', 'تعديلات', 'تغير', 'اصلاحات']],
  [
    'latest_update',
    1,
    [
      '(ما|شو|ايش|وش) (هو )?الجديد',
      'الموسم الجديد',
      'موعد (صدور|نزول|اصدار)',
      'متي (ينزل|يصدر|يبدا|ينتهي|يطلع|سيبدا)'
    ]
  ],
  ['latest_update', 0.8, ['اخبار', 'موسم', 'حدث', 'فعاليه', 'اصدار']],
  ['latest_update', 0.6, ['تحديث(ات)?', 'جديد(ه)?', 'اخر', 'الاخير(ه)?', 'حاليا', 'الحالي(ه)?']],
  ['latest_update', 0.35, ['متي']],
  [
    'how_to',
    1,
    [
      'كيف (اجد|احصل|اصنع|اسوي|اهزم|اقتل|افتح|استدعي|العب|ابني|اطور|اوصل|اجيب|القي|الاقي)',
      'طريقه (صنع|الحصول|هزيمه|قتل|فتح|استدعاء)',
      '(وين|فين|اين) (القي|الاقي|اجد|يوجد|توجد)',
      'افضل طريقه'
    ]
  ],
  ['how_to', 0.8, ['كيف', 'كيفيه', 'اين', 'وين', 'فين', 'طريقه', 'صنع', 'هزيمه', 'استدعاء']],
  ['lore', 1, ['قصه', 'خلفيه', 'لور']],
  ['lore', 0.8, ['من (هو|هي|هم)', 'تاريخ', 'النهايه', 'حكايه']],
  [
    'build_meta',
    1,
    [
      'ميتا',
      'افضل (سلاح|اسلحه|بيلد|تشكيله|شخصيه|شخصيات|بطل|ابطال|عتاد|تجهيزات)',
      'تير ليست',
      'بيلد'
    ]
  ],
  ['build_meta', 0.7, ['اقوي']],
  ['build_meta', 0.35, ['افضل']],
  ['general', 1, ['كيف (حالك|الحال)', 'شلونك', 'شو اخبارك']],
  ['general', 0.6, ['مرحبا', 'اهلا', 'السلام عليكم', 'شكرا', 'هلا']]
]

const FRENCH: Cue[] = [
  [
    'patch_notes',
    1,
    [
      'notes de (mise a jour|patch|version)',
      'patch ?notes',
      'correctifs?',
      'nerfs?',
      'nerfe(e|s|es)?',
      'buffs?',
      'buffe(e|s|es)?',
      "qu'est-ce qui a change",
      'quels changements',
      'changements'
    ]
  ],
  ['patch_notes', 0.8, ['patchs?', 'change']],
  ['latest_update', 1, ['quoi de neuf', 'nouveautes?', 'nouvelle saison', 'date de sortie']],
  ['latest_update', 0.8, ['mises? a jour', 'saison', 'evenement']],
  ['latest_update', 0.6, ['dernieres?', 'derniers?', 'actuel(le)?s?', 'recente?s?']],
  ['latest_update', 0.35, ['nouveau', 'nouvelle', 'quand']],
  [
    'how_to',
    1,
    [
      'comment (trouver|obtenir|battre|vaincre|faire|crafter|fabriquer|construire|debloquer|invoquer|jouer)',
      'ou trouver'
    ]
  ],
  [
    'how_to',
    0.8,
    ['comment', 'trouver', 'battre', 'vaincre', 'fabriquer', 'construire', 'debloquer', 'obtenir']
  ],
  ['how_to', 0.35, ['ou']],
  ['lore', 1, ['histoire de', 'lore']],
  ['lore', 0.8, ['histoire', 'qui (est|sont)']],
  [
    'build_meta',
    1,
    [
      'meta',
      'meilleure?s? (build|equipement|armes?|heros|personnages?|agents?|classes?)',
      'tier list'
    ]
  ],
  ['build_meta', 0.7, ['plus forts?', 'le plus fort']],
  ['build_meta', 0.35, ['meilleure?s?']],
  ['general', 0.6, ['bonjour', 'salut', 'merci']]
]

const SPANISH: Cue[] = [
  [
    'patch_notes',
    1,
    [
      'notas del parche',
      'notas de (la )?actualizacion',
      'nerf(eo|eado|eada)?',
      'buff(eo|eado|eada)?',
      'que (ha )?cambiado',
      'cambios'
    ]
  ],
  ['patch_notes', 0.8, ['parches?', 'patch']],
  ['latest_update', 1, ['novedades', 'nueva temporada', 'fecha de (salida|lanzamiento)']],
  ['latest_update', 0.8, ['actualizacion(es)?', 'temporada', 'evento']],
  ['latest_update', 0.6, ['ultim[oa]s?', 'actual(es)?', 'reciente']],
  ['latest_update', 0.35, ['nuevo', 'nueva', 'cuando']],
  [
    'how_to',
    1,
    [
      'como (consigo|encuentro|derroto|venzo|hago|creo|construyo|desbloqueo|invoco|juego|conseguir|encontrar|derrotar|vencer|hacer|crear|construir|desbloquear|invocar|jugar)',
      'donde (esta|encuentro|consigo)'
    ]
  ],
  ['how_to', 0.8, ['como', 'donde', 'derrotar', 'vencer', 'conseguir', 'encontrar']],
  ['lore', 1, ['historia de', 'lore', 'trasfondo']],
  ['lore', 0.8, ['historia', 'quien(es)? (es|son)']],
  [
    'build_meta',
    1,
    [
      'meta',
      'mejor(es)? (build|equipamiento|armas?|heroes?|personajes?|agentes?|leyendas?|clases?)',
      'tier list'
    ]
  ],
  ['build_meta', 0.7, ['mas fuertes?']],
  ['build_meta', 0.35, ['mejor(es)?']],
  ['general', 0.6, ['hola', 'gracias']]
]

const PORTUGUESE: Cue[] = [
  [
    'patch_notes',
    1,
    [
      'notas (de atualizacao|do patch)',
      'nerf(ado|ada)?',
      'buff(ado|ada)?',
      'o que mudou',
      'mudancas'
    ]
  ],
  ['patch_notes', 0.8, ['patch']],
  ['latest_update', 1, ['novidades', 'nova temporada', 'data de lancamento']],
  ['latest_update', 0.8, ['atualizac(ao|oes)', 'temporada', 'evento']],
  ['latest_update', 0.6, ['ultim[oa]s?', 'atual']],
  ['latest_update', 0.35, ['novo', 'nova', 'quando']],
  [
    'how_to',
    1,
    [
      'como (derrotar|encontrar|conseguir|fazer|criar|construir|desbloquear|invocar|jogar|matar|vencer)',
      'onde (encontrar|fica|esta)'
    ]
  ],
  ['how_to', 0.8, ['como', 'onde', 'derrotar', 'vencer', 'conseguir']],
  ['lore', 1, ['historia (de|do|da)', 'lore']],
  ['lore', 0.8, ['historia', 'quem e']],
  [
    'build_meta',
    1,
    ['meta', 'melhor(es)? (build|armas?|herois?|personage(m|ns)|agentes?|lendas?|classes?)']
  ],
  ['build_meta', 0.7, ['mais fortes?']],
  ['build_meta', 0.35, ['melhor(es)?']],
  ['general', 0.6, ['ola', 'obrigad[oa]']]
]

const ITALIAN: Cue[] = [
  [
    'patch_notes',
    1,
    [
      'note (della|di) patch',
      'note di aggiornamento',
      'nerf(ato|ata)?',
      'buff(ato|ata)?',
      'cosa e cambiato',
      'modifiche',
      'cambiamenti'
    ]
  ],
  ['patch_notes', 0.8, ['patch']],
  ['latest_update', 1, ['novita', 'nuova stagione', 'data di uscita']],
  ['latest_update', 0.8, ['aggiornament[oi]', 'stagione', 'evento']],
  ['latest_update', 0.6, ['ultim[oaie]', 'attuale', 'recente']],
  [
    'how_to',
    1,
    [
      'come (trovo|trovare|sconfiggo|sconfiggere|battere|fare|creo|creare|costruire|sbloccare|evocare|giocare|ottenere)',
      'dove (trovo|si trova|trovare)'
    ]
  ],
  ['how_to', 0.8, ['come', 'dove', 'sconfiggere', 'battere', 'trovare', 'ottenere']],
  ['lore', 1, ['storia (di|del|della)', 'lore']],
  ['lore', 0.8, ['chi e']],
  [
    'build_meta',
    1,
    [
      'meta',
      'miglior[ei]? (build|armi|arma|eroi|eroe|personaggi|personaggio|agenti|agente|leggende|leggenda|classe)'
    ]
  ],
  ['build_meta', 0.7, ['piu forti?']],
  ['build_meta', 0.35, ['miglior[ei]?']],
  ['general', 0.6, ['ciao', 'grazie']]
]

const HINDI: Cue[] = [
  ['patch_notes', 1, ['पैच नोट्स', 'नर्फ', 'बफ', 'क्या बदला', 'बदलाव']],
  ['patch_notes', 0.8, ['पैच']],
  ['latest_update', 1, ['नया क्या है', 'नया सीज़न', 'नया सीजन']],
  ['latest_update', 0.8, ['अपडेट', 'सीज़न', 'सीजन', 'इवेंट']],
  ['latest_update', 0.6, ['नवीनतम', 'लेटेस्ट']],
  ['latest_update', 0.35, ['नया', 'नई', 'नए', 'कब']],
  [
    'how_to',
    1,
    [
      'कैसे (ढूंढें|ढूंढे|ढूँढें|पाएं|पाए|हराएं|हराए|बनाएं|बनाए|खेलें|खोलें)',
      'कहा(ँ|ं) (मिलेगा|मिलता|है)'
    ]
  ],
  ['how_to', 0.8, ['कैसे', 'कहाँ', 'कहां', 'तरीका']],
  ['lore', 1, ['कहानी']],
  ['lore', 0.8, ['कौन (है|था|हैं)']],
  ['build_meta', 1, ['मेटा']],
  ['build_meta', 0.7, ['सबसे अच्छा', 'सबसे मजबूत']],
  ['build_meta', 0.5, ['बेस्ट']],
  ['general', 1, ['आप कैसे हैं', 'कैसे हो']],
  ['general', 0.6, ['नमस्ते', 'धन्यवाद']]
]

interface CompiledCue {
  intent: SearchIntent
  weight: number
  pattern: RegExp
}

const COMPILED: CompiledCue[] = [
  ...ENGLISH,
  ...GERMAN,
  ...ARABIC,
  ...FRENCH,
  ...SPANISH,
  ...PORTUGUESE,
  ...ITALIAN,
  ...HINDI
].map(([intent, weight, list]) => ({ intent, weight, pattern: wholePhrases(list, 'gu') }))

const zero = (): Record<SearchIntent, number> =>
  Object.fromEntries(SEARCH_INTENTS.map((i) => [i, 0])) as Record<SearchIntent, number>

// How strongly the question's words point at each kind of question (0-1 each).
export function intentScores(question: string): Record<SearchIntent, number> {
  const text = foldForCues(question)
  // 1 - score, multiplied down by every phrase found.
  const missing = Object.fromEntries(SEARCH_INTENTS.map((i) => [i, 1])) as Record<
    SearchIntent,
    number
  >
  for (const cue of COMPILED) {
    cue.pattern.lastIndex = 0
    // Each different phrase counts once ("nerf … nerf" is one), at most three per group.
    const found = new Set([...text.matchAll(cue.pattern)].map((m) => m[0])).size
    for (let i = 0; i < Math.min(found, 3); i++) missing[cue.intent] *= 1 - cue.weight
  }
  const scores = zero()
  for (const intent of SEARCH_INTENTS) scores[intent] = 1 - missing[intent]
  return scores
}

// Question marks and the like don't separate words for the cues, but must not glue them either.
const foldForCues = (question: string): string =>
  fold(question)
    .replace(/[¿¡?!.,;:()"«»“”„]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export function classifyIntent(question: string): IntentResult {
  const scores = intentScores(question)
  const ranked = [...SEARCH_INTENTS].sort((a, b) => scores[b] - scores[a])
  const [top, second] = ranked
  const confidence = Math.max(0, Math.min(1, scores[top] - 0.6 * scores[second]))
  const sure = scores[top] > 0 && confidence >= MIN_CONFIDENCE
  return {
    intent: sure ? top : 'general',
    confidence: Number(confidence.toFixed(3)),
    guess: scores[top] > 0 ? top : 'general'
  }
}

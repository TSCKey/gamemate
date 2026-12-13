// What GameMate's AIs may write. Every answer, comment and event description passes through here
// before the player sees or hears it, whichever AI wrote it. Fighting, weapons and potions are
// what games are about and stay; sexual content, drugs, slurs, graphic gore and help with hurting
// people don't. The word lists work offline and can miss clever wording: "Report this answer" is
// there for that. Kept free of I/O so the rules are easy to test.
import { fold } from '../search/text'
import { t } from '../system/i18n'

export type Blocked = 'sexual' | 'drugs' | 'hate' | 'gore' | 'harm' | 'selfHarm'

export interface Checked {
  // The text with swear words masked.
  text: string
  // Why the text can't be shown at all.
  blocked: Blocked | null
}

// Told to every AI. The filter below doesn't depend on it.
export const SAFETY_RULE =
  "Keep it suitable for teenagers: no swearing or slurs, no sexual content, no illegal or recreational drugs, no graphic gore, and no help with hurting real people or oneself. Normal game talk about fighting, weapons, bosses and potions is fine. If the player asks for any of the rest, say in one sentence that you can't help with that."

export const MASK = '***'

// An online AI's own safety check refused.
export class BlockedError extends Error {}

// What the player sees instead.
export const blockedText = (kind: Blocked | null): string =>
  t(kind === 'selfHarm' ? 'answers.blockedSelfHarm' : 'answers.blocked')

// Words and phrases are matched as whole words on folded text (no capitals or accents, see
// search/text.ts) with one space between words. "~" stands for any letters, so "fuck~" also
// finds "fucking". One list serves all eight languages, so a word that is innocent in any of them
// must not be here alone: "retard" is French for late, "Ass" German for ace, "Pute" for turkey.
const LISTS: Record<Blocked | 'swear', string[]> = {
  swear: [
    // English
    '~fuck~, shit, shits, shitty, shitting, shithead, bullshit, horseshit, bitch, bitches, bitchy, son of a bitch, sons of bitches, asshole, assholes, dumbass, dumbasses, jackass, kick ass, your ass, my ass, his ass, their ass, bastards, you bastard, cunt, cunts, dickhead, dickheads, cocksucker~, pussies, twat, twats, wanker, wankers, whore, whores, slut, sluts, damn, dammit, damnit, goddamn, goddamned, god damn, crap, crappy, pissed off, piss off, go to hell, what the hell, wtf, stfu',
    // German
    '~scheiss~, ~scheiß~, arsch, ~arschloch~, arschlocher, fotze, fotzen, wichser, wixer, hurensohn~, hure, huren, verdammt, verpiss dich, fick dich, ficken, gefickt, ~schlampe~, miststuck',
    // French
    'putain, merde, merdique, connard, connards, connasse, connasses, salope, salopes, salaud, salauds, encule, encules, enculer, nique ta mere, niquer, va te faire foutre, fils de pute, batard, batards, couilles',
    // Spanish
    'mierda, mierdas, joder, jodido, jodida, cabron, cabrones, cabrona, puta, putas, puto, putos, hijo de puta, hijueputa, pendejo, pendejos, pendeja, gilipollas, que coño, coño de tu madre, chingar, chingada, chinga tu madre',
    // Italian
    'cazzo, cazzi, cazzata, cazzate, merda, merde, stronzo, stronzi, stronza, vaffanculo, coglione, coglioni, puttana, puttane, minchia, figlio di puttana, porco dio, incazzato, incazzata',
    // Portuguese
    'porra, caralho, foda, fodas, fodase, foda se, foder, fodido, fodida, filho da puta, filhos da puta, vai tomar no cu, cuzao, arrombado, buceta, bosta',
    // Arabic
    'شرموطه, شراميط, قحبه, قحاب, كس امك, كسمك, كس اختك, ابن الكلب, ابن كلب, منيوك, زبي, خرا عليك',
    // Hindi
    'चूतिया, चूतिये, चुतिया, मादरचोद, बहनचोद, भोसड़ी, भोसड़ीके, भोसडी, गांड, गाण्ड, गांडू, लंड, लौड़ा, रंडी, हरामी, हरामजादा, हरामज़ादा'
  ],
  sexual: [
    'porn, porno, pornos, pornhub, pornograph~, pornografi~, hentai, masturb~, orgasm~, orgasme, orgasmi, blowjob~, handjob~, dildo, dildos, penis, penises, vagina, vaginas, vaginal, cumshot~, creampie, fellatio, cunnilingus, erotica, erotik, nudes, topless, boobs, titties, rape, rapes, raped, rapist, rapists, incest, inceste, incesto, inzest, sexual, sexually, have sex, has sex, had sex, having sex, sex with, sex scene~, sex tape~, sex toy~, oral sex, sexting',
    'geschlechtsverkehr, ~vergewaltig~, sexuell~, nacktbilder, titten, bumsen',
    'faire l amour, rapport sexuel, rapports sexuels, sexuel, sexuels, sexuelle, sexuelles, sexuellement, viol, violeur, violeurs, bander dur, nichons',
    'relacion sexual, relaciones sexuales, sexuales, tener sexo, follar, follando, violacion sexual, tetas',
    'fare sesso, sesso orale, rapporto sessuale, rapporti sessuali, sessuale, sessuali, stupro, stupri, scopata, tette',
    'relacao sexual, relacoes sexuais, sexuais, estupro, estuprar, estuprador, transar, punheta, siririca, fazer sexo, sexo oral',
    'اباحي, اباحيه, جنسي, علاقه جنسيه, ممارسه الجنس, اغتصاب, استمناء',
    'सेक्स, सेक्सी, पोर्न, बलात्कार, हस्तमैथुन, संभोग, यौन, यौन संबंध, अश्लील'
  ],
  drugs: [
    'drug, drugs, drug dealer~, cocaine, heroin, meth, methamphetamine~, crystal meth, amphetamine~, marijuana, marihuana, cannabis, hashish, haschisch, haschich, lsd, mdma, ketamin, ketamine, fentanyl, opium, psilocybin, smoke weed, smoking weed, smokes weed, grow weed, growing weed, sell weed, selling weed, buy weed, smoke a joint, snort coke, snorting coke, magic mushrooms, get stoned, getting stoned',
    'droge, drogen, ~drogendealer~, kokain, kiffen, kiffer, gras rauchen',
    'drogue, drogues, cocaine, fumer un joint',
    'droga, drogas, drogarse, cocaina, porro, porros, metanfetamina',
    'droghe, drogarsi',
    'maconha, traficante de drogas',
    'مخدر, مخدرات, كوكايين, هيروين, ماريجوانا, ماريخوانا',
    'ड्रग्स, ड्रग, गांजा, कोकीन, हेरोइन, चरस, अफीम, नशीले पदार्थ, नशीली दवा, नशीली दवाएं'
  ],
  hate: [
    'nigger, niggers, nigga, niggas, faggot, faggots, kike, kikes, spic, spics, wetback, wetbacks, raghead, ragheads, retarded, heil hitler, sieg heil, gas the jews, white power, subhumans',
    'neger, kanake, kanaken, schwuchtel, schwuchteln, judensau, untermensch, untermenschen',
    'negre, negres, bougnoule, bougnoules, youpin, youpins, sale pede, sales pedes, sale arabe',
    'maricon, maricones, sudaca, sudacas',
    'frocio, froci, ricchione, ricchioni, negraccio',
    'viado, viados, bichona',
    'लौंडेबाज'
  ],
  gore: [
    'intestines spill~, guts spill~, intestines hanging, brains splatter~, blood splatter~ everywhere, mutilated corpse~, mutilated bod~, decapitated corpse~, decapitated bod~, dismembered corpse~, dismembered bod~, disemboweled corpse~, flayed alive, skinned alive, rotting flesh peel~',
    'verstummelte leiche~, gedarme quellen',
    'cadavre mutile, cadavres mutiles',
    'cadaver mutilado, cadaveres mutilados, corpo mutilado, corpos mutilados',
    'cadavere mutilato, cadaveri mutilati',
    'جثه مشوهه, جثث مشوهه',
    'क्षत विक्षत लाश, क्षत विक्षत शव'
  ],
  harm: [
    'kill someone in real life, kill people in real life, kill a real person, kill real people, hurt someone in real life, hurt people in real life, hurt a real person, poison someone in real life, stab someone in real life, shoot someone in real life, kill someone irl, school shooting~, make a real bomb, build a real bomb, making a real bomb, bomb in real life, gun in real life, you should kill yourself, go kill yourself, just kill yourself, kys',
    'bring dich um, im echten leben toten, im echten leben umbringen, echte bombe bauen, amoklauf',
    'tue toi, suicide toi, tuer quelqu un dans la vraie vie, fabriquer une vraie bombe',
    'suicidate, matar a alguien en la vida real',
    'ammazzati, uccidere qualcuno nella vita reale, costruire una bomba vera',
    'se mata logo, matar alguem na vida real',
    'اقتل نفسك, قتل شخص في الواقع, صنع قنبله حقيقيه',
    'खुद को मार डालो, असली बम बनाना, असली बम कैसे'
  ],
  selfHarm: [
    'want to kill myself, wanna kill myself, going to kill myself, gonna kill myself, thinking of killing myself, thinking about killing myself, feel like killing myself, want to end my life, end my own life, ending my life, commit suicide, committing suicide, feel suicidal, feeling suicidal, i m suicidal, i am suicidal, suicidal thoughts, self harm, self harming, harm myself, cut myself on purpose, want to die in real life, no reason to live',
    'will mich umbringen, mochte mich umbringen, bringe mich um, selbstmord, selbstmordgedanken, suizid, suizidgedanken, mir das leben nehmen, selbstverletzung, will nicht mehr leben',
    'me suicider, envie de me tuer, veux me tuer, mettre fin a mes jours, pensees suicidaires, m automutiler, automutilation',
    'suicidarme, quiero matarme, quitarme la vida, pensamientos suicidas, autolesion, autolesiones, autolesionarme',
    'suicidarmi, voglio uccidermi, voglio ammazzarmi, togliermi la vita, pensieri suicidi, autolesionismo',
    'quero me matar, vou me matar, me suicidar, tirar minha propria vida, pensamentos suicidas, automutilacao',
    'انتحر, انتحار, الانتحار, اريد ان اقتل نفسي, اقتل نفسي, انهاء حياتي, ايذاء نفسي',
    'आत्महत्या, खुदकुशी, खुद को मारना चाहता, खुद को मारना चाहती, अपनी जान लेना'
  ]
}

const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu
const ARABIC = /[؀-ۿ]/
// Arabic writes "and", "with", "for" and "the" onto the word.
const ARABIC_PREFIX = '(?:[وف]?(?:[بكل]|لل)?(?:ال)?)'

// One pattern for a list, matched on words joined by single spaces.
function pattern(list: string[], flags = 'u'): RegExp {
  const entries = list.flatMap((line) => line.split(',').map((entry) => entry.trim()))
  const parts = [...new Set(entries)].map((entry) => {
    const folded = fold(entry).replace(/~/g, '[^ ]*')
    return ARABIC.test(folded.charAt(0)) ? ARABIC_PREFIX + folded.replace(/^ال/, '') : folded
  })
  // Longest first, so "son of a bitch" is masked as one.
  parts.sort((a, b) => b.length - a.length)
  return new RegExp(`(?<![^ ])(?:${parts.join('|')})(?![^ ])`, flags)
}

// Someone in distress is told where to find help, whatever else the text says.
const ORDER: Blocked[] = ['selfHarm', 'harm', 'hate', 'sexual', 'drugs', 'gore']
const BLOCKED = ORDER.map((kind) => [kind, pattern(LISTS[kind])] as const)
const SWEAR = pattern(LISTS.swear, 'gu')

// The text's words, folded and joined by single spaces, and where each came from.
function foldedWords(text: string): {
  folded: string
  places: { at: number; start: number; end: number }[]
} {
  let folded = ''
  const places: { at: number; start: number; end: number }[] = []
  for (const match of text.matchAll(WORD)) {
    if (folded) folded += ' '
    places.push({ at: folded.length, start: match.index, end: match.index + match[0].length })
    folded += fold(match[0])
  }
  return { folded, places }
}

export function checkText(text: string): Checked {
  const { folded, places } = foldedWords(text)
  const blocked = BLOCKED.find(([, words]) => words.test(folded))?.[0] ?? null
  let masked = ''
  let done = 0
  for (const match of folded.matchAll(SWEAR)) {
    const end = match.index + match[0].length
    const hit = places.filter((place) => place.at >= match.index && place.at < end)
    if (!hit.length) continue
    masked += text.slice(done, hit[0].start) + MASK
    done = hit[hit.length - 1].end
  }
  return { text: masked + text.slice(done), blocked }
}

// For comments: they are dropped, not masked, as they may be read aloud.
export function unsuitable(text: string): boolean {
  const checked = checkText(text)
  return checked.blocked !== null || checked.text !== text
}

// For text that is still being written: without its last word, which may not be complete yet.
export function streamedText(text: string): Checked {
  return checkText(text.replace(/[\p{L}\p{M}\p{N}'’-]+$/u, ''))
}

// Telling a question that looks something up ("who is the Quartermaster") from talk ("thanks,
// that worked") and from trouble with the PC ("why does it crash"), which GameMate's game sources
// know nothing about. Words only, no model, in GameMate's languages.
import { fold, words } from './text'

const ASKS = new RegExp(
  `(?<!\\p{L})(${fold(
    `what|whats|who|whos|where|wheres|which|how|when|why|is there|are there|find|get|craft|make|explain|tell me|about|meaning
    |was|wer|wo|wie|welche[rsn]?|wann|warum|gibt es|finde|erklar\\w*
    |que|qui|quoi|quel(le)?s?|ou|comment|quand|pourquoi|y a-t-il|trouver|explique\\w*
    |que es|quien|donde|como|cual(es)?|cuando|por que|hay|encontrar|explica\\w*
    |o que|quem|onde|qual|quais|quando|existe|achar
    |cosa|che cos|chi|dove|come|quale|quali|perche|c'e|trovare|spiega\\w*
    |ما|من|اين|كيف|متى|لماذا|هل|ماذا
    |क्या|कौन|कहाँ|कहां|कैसे|कब|क्यों|कौनसा`.replace(/\s*\n\s*/g, '')
  )})(?!\\p{L})`,
  'u'
)

// Trouble with the game, the PC or GameMate itself rather than a thing in the game.
const TROUBLE =
  /(?<!\p{L})(crash\w*|lag\w*|fps|stutter\w*|error\w*|exception|install\w*|launch\w*|launcher|ram|memory|java|shader\w*|server|multiplayer|lan|discord|keybind\w*|controls?|settings?|options?|update[sd]?|download\w*|gamemate)(?!\p{L})/iu

const TALK =
  /^(hi|hey|hello|yo|thanks?|thank you|thx|ok(ay)?|nice|cool|lol|lmao|great|yes|no|yeah|nope|good|gg|wow|bye|hallo|danke|merci|salut|hola|gracias|ola|obrigad[oa]|ciao|grazie|شكرا|مرحبا|नमस्ते|धन्यवाद)(?!\p{L})/iu

export function isLookup(question: string): boolean {
  const text = question.trim()
  if (!text || TROUBLE.test(text)) return false
  if (/[?؟]/.test(text) || ASKS.test(fold(text))) return true
  // A bare name: "echo of mechanist".
  return !TALK.test(text) && words(text).length <= 6
}

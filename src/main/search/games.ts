// Which game a question is about: the one it names (by name, by a short form players use, in
// another script, or with a typo), or else the game GameMate is helping with right now. Kept free
// of Electron and I/O so the rules are easy to test.
import { fold, wholePhrases } from './text'

export interface KnownGame {
  // The name GameMate uses for it: the player's own game list, else as in officialSources.ts.
  name: string
  // GameMate's id when the player has the game ('minecraft', 'steam-1172470'), else null.
  id: string | null
  // Ways of writing it, as name keys (see nameKey): names, short forms, other scripts.
  aliases: string[]
  // Short forms that are also ordinary words ("lol", "league", "val"): they only count next to a
  // word about games ("lol patch", "in val").
  ambiguous: string[]
}

export interface GameResolution {
  game: KnownGame | null
  // How it was found: named in the question, by a short form, by a near spelling, or the game
  // GameMate is helping with.
  by: 'name' | 'alias' | 'fuzzy' | 'current' | 'none'
  confidence: number
  // The words that named it, to leave out of the search words.
  matched: string[]
  // A game other than the current one.
  other: boolean
}

// Well-known games and the names players use for them. A game the player has keeps its own name
// from their game list; these add the other ways of writing it.
const BUILT_IN: { name: string; aliases: string[]; ambiguous?: string[] }[] = [
  {
    name: 'Minecraft',
    aliases: [
      'minecraft',
      'mine craft',
      'minecraft java',
      'minecraft java edition',
      'minecraft bedrock',
      'ماينكرافت',
      'ماين كرافت',
      'ماينكرفت',
      'ماين كرفت',
      'माइनक्राफ्ट',
      'माइनक्राफ़्ट'
    ],
    ambiguous: ['mc']
  },
  {
    name: 'VALORANT',
    aliases: ['valorant', 'valo', 'فالورانت', 'فالورنت', 'वैलोरेंट', 'वेलोरेंट', 'वैलोरैंट'],
    ambiguous: ['val']
  },
  {
    name: 'League of Legends',
    aliases: ['league of legends', 'ليج اوف ليجندز', 'ليغ اوف ليجندز', 'लीग ऑफ लेजेंड्स'],
    ambiguous: ['lol', 'league', 'لول']
  },
  {
    name: 'Overwatch 2',
    aliases: ['overwatch 2', 'overwatch', 'ow2', 'اوفرواتش', 'اوفر واتش', 'ओवरवॉच'],
    ambiguous: ['ow']
  },
  { name: 'Dota 2', aliases: ['dota 2', 'dota', 'دوتا'] },
  {
    name: 'Hollow Knight: Silksong',
    aliases: [
      'hollow knight silksong',
      'silksong',
      'hk silksong',
      'سيلكسونغ',
      'سيلك سونغ',
      'سلكسونغ',
      'سيلك سونج'
    ]
  },
  {
    name: 'Fortnite',
    aliases: ['fortnite', 'fortnight', 'فورتنايت', 'فورت نايت', 'फोर्टनाइट', 'फ़ोर्टनाइट'],
    ambiguous: ['fn']
  },
  { name: '2XKO', aliases: ['2xko'] },
  {
    name: 'Counter-Strike 2',
    aliases: [
      'counter strike 2',
      'counterstrike 2',
      'counter strike',
      'cs2',
      'cs 2',
      'csgo',
      'cs go',
      'كاونتر سترايك',
      'كونتر سترايك'
    ],
    ambiguous: ['cs']
  },
  { name: 'Apex Legends', aliases: ['apex legends', 'apex', 'ابيكس', 'ايبكس', 'ابكس', 'एपेक्स'] },
  { name: 'Marvel Rivals', aliases: ['marvel rivals', 'مارفل رايفلز'], ambiguous: ['rivals'] },
  {
    name: 'Rainbow Six Siege',
    aliases: ['rainbow six siege', 'rainbow six', 'rainbow 6', 'r6 siege', 'r6', 'رينبو سكس'],
    ambiguous: ['siege']
  },
  {
    name: 'Rocket League',
    aliases: ['rocket league', 'روكيت ليج', 'روكت ليج', 'روكيت ليق'],
    ambiguous: ['rl']
  },
  { name: 'Brawlhalla', aliases: ['brawlhalla', 'براولهالا'] },
  { name: 'Terraria', aliases: ['terraria', 'تيراريا', 'टेरारिया'] },
  { name: 'Helldivers 2', aliases: ['helldivers 2', 'helldivers', 'هيلدايفرز'] },
  {
    name: 'Elden Ring',
    aliases: ['elden ring', 'الدن رينغ', 'الدن رينج', 'الدن رنق', 'एल्डन रिंग']
  },
  { name: "Baldur's Gate 3", aliases: ['baldurs gate 3', 'baldurs gate', 'bg3', 'بالدرز جيت'] },
  { name: 'Deadlock', aliases: ['deadlock', 'ديدلوك'] },
  { name: 'Path of Exile 2', aliases: ['path of exile 2', 'poe2', 'poe 2'], ambiguous: ['poe'] },
  { name: 'Warframe', aliases: ['warframe', 'وارفريم'] },
  { name: 'Palworld', aliases: ['palworld', 'بالورلد'] },
  { name: 'PUBG: Battlegrounds', aliases: ['pubg', 'pubg battlegrounds', 'ببجي'] },
  { name: 'Dead by Daylight', aliases: ['dead by daylight', 'dbd', 'ديد باي دايلايت'] }
]

// A name as it is compared: folded, without apostrophes, and with any punctuation as one space
// ("Baldur's Gate 3" → "baldurs gate 3", "Counter-Strike" → "counter strike").
export function nameKey(text: string): string {
  // Marks go first: folding would turn "™" into "tm".
  return fold(text.replace(/[™®©]/g, ''))
    .replace(/'/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
}

const LITTLE = new Set(['of', 'the', 'a', 'an', 'and', 'by'])

// Other ways to write a game GameMate has no names for: without a trailing number, either side of
// a colon, and its initials ("Dead by Daylight" → "dbd", "Path of Exile 2" → "poe2").
function derivedAliases(name: string): { aliases: string[]; ambiguous: string[] } {
  const key = nameKey(name)
  const aliases = new Set([key])
  const ambiguous = new Set<string>()
  const noNumber = key.replace(/ (\d+|ii|iii|iv)$/, '')
  if (noNumber !== key && noNumber.length >= 5) aliases.add(noNumber)
  const [before, after] = name.split(':')
  if (after !== undefined) {
    if (nameKey(before).length >= 5) aliases.add(nameKey(before))
    if (nameKey(after).length >= 6) aliases.add(nameKey(after))
  }
  const parts = key.split(' ')
  const number = /^\d+$/.test(parts.at(-1) ?? '') ? parts.at(-1)! : ''
  const initials = parts
    .filter((w) => !LITTLE.has(w) && !/^\d+$/.test(w))
    .map((w) => w[0])
    .join('')
  if (parts.length >= 3 || (parts.length === 2 && number)) {
    const short = `${initials}${number}`
    if (short.length >= 3) aliases.add(short)
    else if (short.length === 2) ambiguous.add(short)
  }
  return { aliases: [...aliases], ambiguous: [...ambiguous] }
}

// The games a question can be about: the player's own (with their GameMate ids) and the
// well-known ones, merged where they are the same game.
export function knownGames(own: { id: string; name: string }[]): KnownGame[] {
  const games: KnownGame[] = []
  const used = new Set<number>()
  for (const game of own) {
    const key = nameKey(game.name)
    const index = BUILT_IN.findIndex((b) => b.aliases.some((a) => nameKey(a) === key))
    const derived = derivedAliases(game.name)
    if (index >= 0) {
      used.add(index)
      const builtIn = BUILT_IN[index]
      games.push({
        name: game.name,
        id: game.id,
        aliases: [...new Set([...builtIn.aliases.map(nameKey), ...derived.aliases])],
        ambiguous: (builtIn.ambiguous ?? []).map(nameKey)
      })
    } else {
      games.push({ name: game.name, id: game.id, ...derived })
    }
  }
  BUILT_IN.forEach((b, i) => {
    if (used.has(i)) return
    games.push({
      name: b.name,
      id: null,
      aliases: b.aliases.map(nameKey),
      ambiguous: (b.ambiguous ?? []).map(nameKey)
    })
  })
  return games
}

// Words next to an ambiguous short form that make it a game ("val patch notes", "in lol").
const GAME_WORDS =
  /^(patch|patches|update|updates|meta|season|wiki|build|builds|tier|ranked|rank|agent|agents|champion|champions|hero|heroes|legend|legends|skin|skins|guide|notes|nerf|nerfs|buff|buffs|news|map|maps|weapon|weapons|event|game|server|servers)$/
const BEFORE_GAME = /^(in|on|for|im|fur|bei|dans|pour|en|para|per|nel|في|ب)$/

// Common words a game's name is one typo away from; they never count as the game.
const NOT_TYPOS = new Set([
  'minecart',
  'minecarts',
  'terrarium',
  'wireframe',
  'deadlocked',
  'overwatched',
  'valiant',
  'fortnights',
  'palworlds'
])

// Optimal string alignment distance (edits, with swapped neighbours as one), up to `max`.
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)]
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let value = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, rows[i - 2][j - 2] + 1)
      }
      row.push(value)
      best = Math.min(best, value)
    }
    if (best > max) return max + 1
    rows.push(row)
  }
  return rows[a.length][b.length]
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

interface Found {
  game: KnownGame
  by: 'name' | 'alias' | 'fuzzy'
  confidence: number
  at: number
  matched: string
}

const LATIN = /^[a-z0-9 ]+$/

function findNamed(question: string, games: KnownGame[]): Found[] {
  const key = nameKey(question)
  const tokens = key.split(' ').filter(Boolean)
  const found: Found[] = []
  for (const game of games) {
    const full = nameKey(game.name)
    for (const alias of game.aliases) {
      const match = wholePhrases([escape(alias)]).exec(key)
      if (!match) continue
      found.push({
        game,
        by: alias === full ? 'name' : 'alias',
        confidence: alias === full ? 0.95 : 0.9,
        at: match.index,
        matched: alias
      })
    }
    for (const alias of game.ambiguous) {
      tokens.forEach((token, i) => {
        if (token !== alias) return
        const before = tokens[i - 1] ?? ''
        const after = tokens[i + 1] ?? ''
        if (BEFORE_GAME.test(before) || GAME_WORDS.test(after)) {
          found.push({
            game,
            by: 'alias',
            confidence: 0.75,
            at: key.indexOf(token),
            matched: alias
          })
        }
      })
    }
  }
  if (found.length) return found
  // Nothing written exactly: a near spelling of a name of five letters or more ("valorent").
  for (const game of games) {
    for (const alias of game.aliases) {
      const size = alias.split(' ').length
      const length = alias.replace(/ /g, '').length
      if (!LATIN.test(alias) || length < 5) continue
      const max = length >= 8 ? 2 : 1
      for (let i = 0; i + size <= tokens.length; i++) {
        const window = tokens.slice(i, i + size).join(' ')
        if (NOT_TYPOS.has(window) || window[0] !== alias[0] || window === alias) continue
        // A longer word that starts with the name is another word ("deadlocked").
        if (window.startsWith(alias)) continue
        const distance = editDistance(window, alias, max)
        if (distance <= max) {
          found.push({
            game,
            by: 'fuzzy',
            confidence: distance === 1 ? 0.7 : 0.6,
            at: key.indexOf(window),
            matched: window
          })
        }
      }
    }
  }
  return found
}

// The game a question is about. A game it names wins over the current one; when it names several,
// the current one if it is among them, else the first named.
export function resolveGame(
  question: string,
  current: KnownGame | null,
  games: KnownGame[]
): GameResolution {
  const found = findNamed(question, games)
  const rank = (f: Found): number => (f.by === 'fuzzy' ? 1 : 2)
  const best = [...found].sort(
    (a, b) => rank(b) - rank(a) || a.at - b.at || b.matched.length - a.matched.length
  )
  const pick =
    best.find((f) => current && sameGame(f.game, current) && rank(f) === rank(best[0])) ?? best[0]
  if (pick && pick.confidence >= 0.6) {
    const matched = found.filter((f) => f.game === pick.game).map((f) => f.matched)
    return {
      game: pick.game,
      by: pick.by,
      confidence: pick.confidence,
      matched: [...new Set(matched)],
      other: !current || !sameGame(pick.game, current)
    }
  }
  return current
    ? { game: current, by: 'current', confidence: 1, matched: [], other: false }
    : { game: null, by: 'none', confidence: 0, matched: [], other: false }
}

function sameGame(a: KnownGame, b: KnownGame): boolean {
  if (a.id && b.id) return a.id === b.id
  return nameKey(a.name) === nameKey(b.name) || a.aliases.some((x) => b.aliases.includes(x))
}

// Where each game's own news and patch notes are published: the studio's site, blog or
// changelog, and its announcements on Steam. Adding a game is a change to this list only.
//
// Every game found in the player's Steam library also gets its Steam announcements without an
// entry here (see officialSourcesFor). An entry is still worth adding for games that publish
// patch notes elsewhere, are played from another launcher, or that players ask about by name.
//
// Each address was fetched to check that it works and that the site's robots.txt allows it
// (2026-11-28). Prefer, in this order: a feed (RSS/Atom) or JSON, a sitemap, then a page.

export type OfficialKind = 'patch_notes' | 'news' | 'wiki' | 'dev_blog'

export type OfficialMethod =
  // The game's "Events and Announcements" on Steam, as RSS (store.steampowered.com/feeds/news).
  // Only posts by the game's developer or publisher, not press articles.
  | { type: 'steam'; appId: number }
  // Any RSS or Atom feed.
  | { type: 'rss'; url: string }
  // A JSON feed in a format GameMate knows.
  | { type: 'json'; url: string; format: 'minecraft-java' | 'dota-patches' }
  // A sitemap: the newest pages whose address matches are read.
  | { type: 'sitemap'; url: string; match: RegExp }
  // A page listing articles: the newest links that match are read.
  | { type: 'html'; url: string; links: RegExp }
  // One page holding many posts: each starts with the element whose class is `entry`, and has
  // its title and date in elements with those classes.
  | { type: 'html-entries'; url: string; entry: string; title: string; date: string }

export interface OfficialSource {
  // Shown to the player with the answer, e.g. "VALORANT news".
  name: string
  kind: OfficialKind
  method: OfficialMethod
  // The language the source is written in (answers are still in the player's language).
  language: string
  // 1 is the most trusted (the studio's own patch notes), 3 general announcements.
  priority: 1 | 2 | 3
}

export interface OfficialGame {
  // The game's name as launchers and players write it.
  names: RegExp
  steamAppId?: number
  // About how often the game is patched: newer posts are expected, so an older newest post is
  // pointed out as possibly out of date.
  patchEveryDays: number
  // Empty for a well-known game whose official news GameMate can't read (see gap): questions
  // that name it are then told plainly that there is no official source.
  sources: OfficialSource[]
  // Why a game has no sources, for whoever adds one later.
  gap?: string
}

const steam = (appId: number, priority: 1 | 2 | 3 = 2): OfficialSource => ({
  name: 'Steam announcements',
  kind: 'news',
  method: { type: 'steam', appId },
  language: 'en',
  priority
})

export const OFFICIAL_GAMES: OfficialGame[] = [
  {
    names: /^minecraft( java edition)?$/i,
    patchEveryDays: 45,
    sources: [
      {
        name: 'Minecraft: Java Edition patch notes',
        kind: 'patch_notes',
        method: {
          type: 'json',
          url: 'https://launchercontent.mojang.com/v2/javaPatchNotes.json',
          format: 'minecraft-java'
        },
        language: 'en',
        priority: 1
      }
    ]
  },
  {
    names: /^valorant$/i,
    patchEveryDays: 21,
    sources: [
      {
        name: 'VALORANT patch notes',
        kind: 'patch_notes',
        method: {
          type: 'html',
          url: 'https://playvalorant.com/en-us/news/tags/patch-notes/',
          links: /^\/en-us\/news\/game-updates\/[a-z0-9-]+\/?$/
        },
        language: 'en',
        priority: 1
      }
    ]
  },
  {
    names: /^league of legends$/i,
    patchEveryDays: 21,
    sources: [
      {
        name: 'League of Legends patch notes',
        kind: 'patch_notes',
        method: {
          type: 'html',
          url: 'https://www.leagueoflegends.com/en-us/news/tags/patch-notes/',
          links: /^\/en-us\/news\/game-updates\/[a-z0-9-]*patch[a-z0-9-]*\/?$/
        },
        language: 'en',
        priority: 1
      }
    ]
  },
  {
    names: /^overwatch( 2)?$/i,
    steamAppId: 2357570,
    patchEveryDays: 21,
    sources: [
      {
        name: 'Overwatch patch notes',
        kind: 'patch_notes',
        method: {
          type: 'html-entries',
          url: 'https://overwatch.blizzard.com/en-us/news/patch-notes/',
          entry: 'PatchNotes-patch',
          title: 'PatchNotes-patchTitle',
          date: 'PatchNotes-date'
        },
        language: 'en',
        priority: 1
      },
      steam(2357570, 3)
    ]
  },
  {
    names: /^dota 2$/i,
    steamAppId: 570,
    patchEveryDays: 30,
    sources: [
      steam(570, 1),
      {
        name: 'Dota 2 gameplay patches',
        kind: 'patch_notes',
        method: {
          type: 'json',
          url: 'https://www.dota2.com/datafeed/patchnoteslist?language=english',
          format: 'dota-patches'
        },
        language: 'en',
        priority: 2
      }
    ]
  },
  {
    names: /^hollow knight: silksong$/i,
    steamAppId: 1030300,
    patchEveryDays: 60,
    sources: [
      steam(1030300, 1),
      {
        name: 'Team Cherry blog',
        kind: 'dev_blog',
        method: { type: 'rss', url: 'https://www.teamcherry.com.au/blog?format=rss' },
        language: 'en',
        priority: 2
      }
    ]
  },
  // Well-known games without a feed or page GameMate can read.
  {
    names: /^fortnite$/i,
    patchEveryDays: 14,
    sources: [],
    gap: 'fortnite.com/news is built by scripts in the browser and has no feed; not on Steam'
  },
  {
    names: /^2xko$/i,
    patchEveryDays: 30,
    sources: [],
    gap: 'not on Steam; no patch-notes feed found yet'
  },
  // Games whose studios post their patch notes as Steam announcements.
  ...(
    [
      [/^counter-strike( 2)?$/i, 730, 30],
      [/^apex legends$/i, 1172470, 30],
      [/^marvel rivals$/i, 2767030, 14],
      [/^(tom clancy's )?rainbow six( siege( x)?)?$/i, 359550, 30],
      [/^rocket league$/i, 252950, 60],
      [/^brawlhalla$/i, 291550, 30],
      [/^terraria$/i, 105600, 120],
      [/^helldivers( 2|™ 2)$/i, 553850, 30],
      [/^elden ring$/i, 1245620, 120],
      [/^baldur's gate 3$/i, 1086940, 120],
      [/^deadlock$/i, 1422450, 30],
      [/^path of exile 2$/i, 2694490, 30],
      [/^warframe$/i, 230410, 30],
      [/^palworld$/i, 1623730, 60],
      [/^pubg(: battlegrounds)?$/i, 578080, 30],
      [/^dead by daylight$/i, 381210, 30]
    ] as const
  ).map(([names, appId, days]): OfficialGame => ({
    names,
    steamAppId: appId,
    patchEveryDays: days,
    sources: [steam(appId, 1)]
  }))
]

// Steam announcements for a Steam game without an entry: news, usually with patch notes.
const steamOnly = (appId: number): OfficialGame => ({
  names: /$^/,
  steamAppId: appId,
  patchEveryDays: 60,
  sources: [steam(appId, 2)]
})

const steamAppOf = (id: string): number | null => {
  const match = /^steam-(\d+)$/.exec(id)
  return match ? Number(match[1]) : null
}

// The official sources for a game the player has (by its id and name), or one only named in a
// question (by name). Null when it has none: its wiki is then the only source.
export function officialSourcesFor(game: { id?: string; name: string }): OfficialGame | null {
  const appId = game.id ? steamAppOf(game.id) : null
  // Launchers add marks to some names ("Overwatch® 2").
  const name = game.name.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim()
  const entry =
    OFFICIAL_GAMES.find((g) => g.names.test(name)) ??
    (appId ? OFFICIAL_GAMES.find((g) => g.steamAppId === appId) : undefined)
  if (entry) return entry.sources.length ? entry : null
  return appId ? steamOnly(appId) : null
}

// A game with official sources that a question names ("latest valorant patch"), whether or not
// the player has it: the longest name found in the question.
const SPOKEN_NAMES: [string, OfficialGame][] = OFFICIAL_GAMES.flatMap((game) =>
  spokenNames(game.names).map((name): [string, OfficialGame] => [name, game])
).sort((a, b) => b[0].length - a[0].length)

function spokenNames(pattern: RegExp): string[] {
  // The names are simple patterns; list the ways each can be written.
  const source = pattern.source.replace(/^\^|\$$/g, '')
  const expand = (text: string): string[] => {
    const group = /\(([^()]*)\)\??/.exec(text)
    if (!group) return [text]
    const optional = group[0].endsWith('?')
    const options = group[1].split('|')
    const before = text.slice(0, group.index)
    const after = text.slice(group.index + group[0].length)
    return [...options, ...(optional ? [''] : [])].flatMap((o) => expand(before + o + after))
  }
  return expand(source)
    .map((n) => n.replace(/\\/g, '').toLowerCase().trim())
    .filter((n) => n.length >= 4)
}

export function officialGameNamed(question: string): { game: OfficialGame; name: string } | null {
  const asked = ` ${question.toLowerCase().replace(/[^\p{L}\p{N}:'™ -]+/gu, ' ')} `
  for (const [name, game] of SPOKEN_NAMES) {
    if (asked.includes(` ${name} `) || asked.includes(` ${name}'s `)) return { game, name }
  }
  return null
}

// Sites official sources link to, which the player may open from an answer.
export function officialOrigins(): string[] {
  const origins = new Set(['https://store.steampowered.com'])
  for (const game of OFFICIAL_GAMES) {
    for (const source of game.sources) {
      if ('url' in source.method) origins.add(new URL(source.method.url).origin)
    }
  }
  // Minecraft's notes are read from the launcher's feed but published on minecraft.net.
  origins.add('https://www.minecraft.net')
  return [...origins]
}

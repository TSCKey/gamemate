// Which sites GameMate reads pages from on its own, and how. robots.txt allowing a page is not
// permission by itself, so a site's pages are only read once the site has been reviewed (its
// robots.txt, its terms, and a better structured source if it has one). Every other site found
// by a web search is used only as the search engine's short snippet, with a link to the page.
// Reviewed on 29 November 2026. To review a site: add it here with what was checked.
import { officialOrigins } from '../games/officialSources'
import { modWikiOrigins } from '../games/mods/modWikis'

// 'read': its pages may be read (robots.txt still decides page by page).
// 'snippet': not reviewed, or reading isn't allowed: only the search snippet and the link.
// 'never': not even a link is offered (sites that refuse automated access outright).
export type Access = 'read' | 'snippet' | 'never'

// How a reviewed site's pages are read: its MediaWiki API, its Steam news feed, or the page.
export type Strategy = 'mediawiki' | 'steam-news' | 'page'

export interface SiteRule {
  // Host name, or a suffix starting with "." for every subdomain (".fandom.com").
  host: string
  access: Access
  strategy?: Strategy
  // How much its sources count: 5 official, 4 a game's wiki, 3 documentation, 2 guides,
  // 1 community.
  tier: number
  note: string
}

export const SITE_RULES: SiteRule[] = [
  // Community wikis GameMate already reads through their API; text under CC BY-SA.
  {
    host: '.fandom.com',
    access: 'read',
    strategy: 'mediawiki',
    tier: 4,
    note: 'Fandom wikis: MediaWiki API, CC BY-SA, robots allow /api.php'
  },
  {
    host: '.wiki.gg',
    access: 'read',
    strategy: 'mediawiki',
    tier: 4,
    note: 'wiki.gg: MediaWiki API, CC BY-SA'
  },
  {
    host: 'minecraft.wiki',
    access: 'read',
    strategy: 'mediawiki',
    tier: 4,
    note: 'Minecraft Wiki: MediaWiki API, CC BY-NC-SA'
  },
  {
    host: 'ftbwiki.org',
    access: 'read',
    strategy: 'mediawiki',
    tier: 3,
    note: 'Feed The Beast Wiki: MediaWiki API; often older mod versions'
  },
  // Steam news pages are built by scripts; the same posts come from the store's RSS feed.
  {
    host: 'store.steampowered.com',
    access: 'read',
    strategy: 'steam-news',
    tier: 5,
    note: 'Steam announcements via store RSS (robots allow /feeds/)'
  },
  // Sites that refuse automated access, or whose terms do.
  {
    host: '.reddit.com',
    access: 'snippet',
    tier: 1,
    note: 'robots.txt disallows all; Reddit data needs its API and terms'
  },
  { host: 'reddit.com', access: 'snippet', tier: 1, note: 'see .reddit.com' },
  {
    host: '.curseforge.com',
    access: 'snippet',
    tier: 2,
    note: 'GameMate never scrapes CurseForge'
  },
  {
    host: 'www.minecraft.net',
    access: 'snippet',
    tier: 5,
    note: 'refuses automated requests; notes come from the launcher feed'
  },
  {
    host: '.youtube.com',
    access: 'snippet',
    tier: 1,
    note: 'video pages have no readable article'
  },
  { host: '.x.com', access: 'never', tier: 1, note: 'requires login' },
  { host: 'x.com', access: 'never', tier: 1, note: 'requires login' },
  { host: 'twitter.com', access: 'never', tier: 1, note: 'requires login' },
  { host: '.facebook.com', access: 'never', tier: 1, note: 'requires login' },
  { host: '.instagram.com', access: 'never', tier: 1, note: 'requires login' },
  { host: '.tiktok.com', access: 'never', tier: 1, note: 'requires login' },
  { host: '.discord.com', access: 'never', tier: 1, note: 'requires login' }
]

// Guides that rank well and are usually reliable, but whose terms haven't been reviewed: they
// count as guides, and only their snippets are used.
const GUIDE_HOSTS =
  /(^|\.)(ign\.com|pcgamer\.com|gamerant\.com|thegamer\.com|polygon\.com|eurogamer\.net|rockpapershotgun\.com|vg247\.com|dotesports\.com|game8\.co|fextralife\.com|mobalytics\.gg|op\.gg|liquipedia\.net|nerfradar\.com|gamespot\.com|pcgamesn\.com)$/i
const COMMUNITY_HOSTS =
  /(^|\.)(reddit\.com|steamcommunity\.com|stackexchange\.com|gamefaqs\.gamespot\.com)$/i

const matches = (host: string, rule: string): boolean =>
  rule.startsWith('.') ? host === rule.slice(1) || host.endsWith(rule) : host === rule

export interface SitePolicy {
  access: Access
  strategy: Strategy
  tier: number
  note: string
}

// The game studios' own sites from the official-news registry, and the mods' wikis and docs,
// were reviewed with them.
function reviewedOfficial(host: string): boolean {
  return [...officialOrigins(), ...modWikiOrigins()].some((origin) => {
    try {
      return new URL(origin).hostname === host
    } catch {
      return false
    }
  })
}

export function policyFor(url: string): SitePolicy {
  let host: string
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    return { access: 'never', strategy: 'page', tier: 0, note: 'not an address' }
  }
  const rule = SITE_RULES.find((r) => matches(host, r.host))
  if (rule)
    return {
      access: rule.access,
      strategy: rule.strategy ?? 'page',
      tier: rule.tier,
      note: rule.note
    }
  if (reviewedOfficial(host)) {
    return { access: 'read', strategy: 'page', tier: 5, note: 'official site from the registry' }
  }
  if (GUIDE_HOSTS.test(host))
    return { access: 'snippet', strategy: 'page', tier: 2, note: 'guide site, terms not reviewed' }
  if (COMMUNITY_HOSTS.test(host))
    return { access: 'snippet', strategy: 'page', tier: 1, note: 'community site' }
  return { access: 'snippet', strategy: 'page', tier: 1.5, note: 'not reviewed' }
}

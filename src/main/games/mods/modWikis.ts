// Where each mod's own documentation lives, by mod id: a MediaWiki that GameMate can search, or a
// documentation site it can only link to. Every address here was opened on 29 November 2026 and
// answered (MediaWiki ones through their API). To add a mod: its id from the jar (fabric.mod.json
// "id", or mods.toml "modId"), the site's name, its kind, and for a MediaWiki the api.php address
// and the page address with $1 for the title. Mods not listed fall back to the wiki link in their
// own files or the launcher's, then to their mod page.
import type { WikiSite } from '../../../shared/types'

export type ModWikiKind = 'mediawiki' | 'docs'

export interface ModWiki {
  name: string
  kind: ModWikiKind
  // The site's start page.
  url: string
  // MediaWiki only.
  api?: string
  articlePath?: string
  // The text's license, when the wiki states one.
  license?: string
}

const fandom = (sub: string, name: string): ModWiki => ({
  name,
  kind: 'mediawiki',
  url: `https://${sub}.fandom.com/`,
  api: `https://${sub}.fandom.com/api.php`,
  articlePath: `https://${sub}.fandom.com/wiki/$1`,
  license: 'CC BY-SA'
})

export const MOD_WIKIS: Record<string, ModWiki> = {
  create: fandom('create', 'Create Wiki'),
  mekanism: {
    name: 'Official Mekanism Wiki',
    kind: 'mediawiki',
    url: 'https://wiki.aidancbrady.com/',
    api: 'https://wiki.aidancbrady.com/w/api.php',
    articlePath: 'https://wiki.aidancbrady.com/wiki/$1'
  },
  tconstruct: fandom('tinkers-construct', "Tinkers' Construct Wiki"),
  iceandfire: fandom('iceandfire', 'A Song of Ice and Fire Wiki'),
  twilightforest: fandom('twilightforest', 'The Twilight Forest Wiki'),
  ad_astra: fandom('ad-astra', 'Ad Astra Wiki'),
  cataclysm: fandom('cataclysm', 'The Cataclysm Wiki'),
  ars_nouveau: { name: 'Ars.Guide', kind: 'docs', url: 'https://ars.guide/' },
  aether: {
    name: 'Aether Project Wiki',
    kind: 'mediawiki',
    url: 'https://aether.wiki.gg/',
    api: 'https://aether.wiki.gg/api.php',
    articlePath: 'https://aether.wiki.gg/wiki/$1',
    license: 'CC BY-SA'
  },
  ae2: {
    name: 'Applied Energistics 2 Guide',
    kind: 'docs',
    url: 'https://guide.appliedenergistics.org/'
  },
  botania: { name: 'Botania', kind: 'docs', url: 'https://botaniamod.net/' },
  thermal: { name: 'TeamCoFH docs', kind: 'docs', url: 'https://teamcofh.com/docs/' },
  thermal_expansion: { name: 'TeamCoFH docs', kind: 'docs', url: 'https://teamcofh.com/docs/' },
  thermal_foundation: { name: 'TeamCoFH docs', kind: 'docs', url: 'https://teamcofh.com/docs/' }
}

// A big general wiki of modded Minecraft, for mods without their own: its pages are often about
// older versions, so answers from it say so.
export const GENERAL_MOD_WIKI: ModWiki = {
  name: 'Feed The Beast Wiki',
  kind: 'mediawiki',
  url: 'https://ftbwiki.org/',
  api: 'https://ftbwiki.org/api.php',
  articlePath: 'https://ftbwiki.org/$1',
  license: 'CC BY-SA'
}

export function modWikiFor(modId: string): ModWiki | null {
  return MOD_WIKIS[modId] ?? null
}

// The wiki as GameMate's wiki reader takes it.
export function asWikiSite(wiki: ModWiki): WikiSite | null {
  if (wiki.kind !== 'mediawiki' || !wiki.api || !wiki.articlePath) return null
  return {
    name: wiki.name,
    api: wiki.api,
    articlePath: wiki.articlePath,
    license: wiki.license ?? ''
  }
}

export const modWikiOrigins = (): string[] =>
  [...Object.values(MOD_WIKIS), GENERAL_MOD_WIKI].map((w) => new URL(w.url).origin)

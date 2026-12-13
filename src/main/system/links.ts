// Web pages GameMate may open in the player's browser: its games' wikis, Modrinth and the
// policy pages the settings link to. Anything else (other sites, programs, files) is refused.
import { allGames } from '../games/current'
import type { WikiSite } from '../../shared/types'
import { officialOrigins } from '../games/officialSources'
import { isReleasePage } from '../../shared/updates'

// Policy and setup pages the settings screen links to.
const EXTERNAL_LINKS = [
  'https://aistudio.google.com/apikey',
  'https://ai.google.dev/gemini-api/terms',
  'https://policies.google.com/privacy',
  'https://openai.com/policies/services-agreement/',
  'https://openai.com/policies/privacy-policy/',
  'https://platform.openai.com/api-keys',
  'https://openrouter.ai/terms',
  'https://openrouter.ai/privacy',
  'https://openrouter.ai/settings/keys',
  'https://ollama.com/download',
  'https://minecraft.wiki/w/Minecraft_Wiki:General_disclaimer',
  // In the Terms of Use and Privacy Policy.
  'mailto:TSCKey1@outlook.com',
  'https://www.edpb.europa.eu/about-edpb/about-edpb/members_en',
  'https://sdaia.gov.sa',
  'https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE',
  // The comment writer's license, in the models settings.
  'https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct-GGUF/blob/main/LICENSE'
]

// Wikis of other games the player asked about (found by name while answering).
const otherWikis = new Set<string>()

export function allowWiki(site: WikiSite): void {
  otherWikis.add(new URL(site.articlePath.replace('$1', '')).origin)
}

// The wiki and mod pages of the player's mods, which answers about their modpack link to.
export function allowModPage(url: string): void {
  try {
    const target = new URL(url)
    if (target.protocol === 'https:') otherWikis.add(target.origin)
  } catch {
    // Not an address: nothing to allow.
  }
}

// Pages from web search: Google's links to the results, and its Search Suggestions.
const SEARCH_LINKS = [
  'https://vertexaisearch.cloud.google.com/grounding-api-redirect/',
  'https://www.google.com/search?'
]

export function allowedLink(url: string): boolean {
  if (EXTERNAL_LINKS.includes(url)) return true
  if (SEARCH_LINKS.some((prefix) => url.startsWith(prefix))) return true
  // A GameMate version's release page, from the update notice and Settings.
  if (isReleasePage(url)) return true
  let target: URL
  try {
    target = new URL(url)
  } catch {
    return false
  }
  // Games' official news and patch notes, which answers link to.
  const origins = new Set(['https://modrinth.com', ...otherWikis, ...officialOrigins()])
  for (const game of allGames()) {
    if (game.wiki) origins.add(new URL(game.wiki.articlePath.replace('$1', '')).origin)
  }
  return target.protocol === 'https:' && origins.has(target.origin)
}

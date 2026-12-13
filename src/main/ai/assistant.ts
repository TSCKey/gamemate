// AI engine: combines the user's conversation, screenshots and game knowledge tools
// into a single answer from the chosen model (local, or an online AI if the player opted in).
import type { ChatMessage } from './ollamaClient'
import { complete, type LlmEngine, type LlmMessage, type LlmTool } from './llm'
import { findMentionedItems, lookupRecipe, searchItems, type RecipeView } from '../games/minecraft'
import type { GameContext } from '../games/current'
import { modInfo, packSearchName, searchMods } from '../games/modpacks'
import {
  findPages,
  findWikiForGame,
  lookupWiki,
  searchTerms,
  type WikiSite,
  type WikiSource
} from '../games/wiki'
import { search, type SearchResult, type SearchSources } from '../search/pipeline'
import { knownGames, resolveGame, type KnownGame } from '../search/games'
import { minecraftIcons, pagePicture } from '../games/pictures'
import { allowWiki } from '../system/links'
import type { AnsweredBy, WikiPicture } from '../../shared/types'
import { isCloudProvider } from '../../shared/providers'
import { t } from '../system/i18n'
import { languageInfo, type LanguageCode } from '../../shared/languages'
import { throwIfStopped } from './stop'
import { BoundedCache } from '../../shared/boundedCache'
import { readOfficial, type OfficialResult } from '../games/official'
import { officialStore } from '../games/officialCache'
import { officialGameNamed, officialSourcesFor, type OfficialGame } from '../games/officialSources'
import {
  briefing,
  detectIntent,
  focusTerms,
  longDate,
  officialPassage,
  rankPassages,
  selectPassages,
  TIME_SENSITIVE,
  type Passage,
  type SearchIntent
} from './searchPipeline'
import type { PackAnswer } from '../games/mods/service'
import { packExplains, packMaterial, packToolText } from './packMaterial'
import {
  claimsNonexistence,
  HONEST_AGAIN,
  HONEST_RULE,
  mentions,
  notFoundText,
  withoutMeant
} from './honest'
import { isLookup } from '../search/lookup'
import { resolveFollowUp } from '../search/followUp'
import { words } from '../search/text'
import {
  duckDuckGoBackend,
  googleBackend,
  searchInOrder,
  WEB_UNAVAILABLE,
  withLimit,
  type WebSearchBackend,
  type WebSearchOutcome,
  type WebSearchRequest
} from './webSearch'
import { buildQuery } from '../search/query'
import {
  BlockedError,
  blockedText,
  checkText,
  SAFETY_RULE,
  streamedText,
  type Blocked
} from './contentFilter'
import { classifyIntent, TIME_SENSITIVE as CURRENT_INTENTS } from '../search/intent'
export type { AnsweredBy }

// Stops a confused model from looping on tool calls forever.
const MAX_TOOL_ROUNDS = 4
// Recent messages sent along with a question: older ones only slow every answer down.
const MAX_HISTORY = 12
// Questions about what's current or what players think, which wikis rarely keep up with: with
// web search on, GameMate searches before asking the AI (small models often don't call the tool).
const WEB_INTENT =
  /\b(meta|tier ?lists?|current(ly)?|right now|nowadays|latest|newest|recent(ly)?|this (season|patch|update)|seasons? \d+|patch(es)?|updates?|nerf(s|ed)?|buff(s|ed)?|reddit|community|trending|popular|pros?|news|release date|best (builds?|loadouts?|teams?|comps?|heroes|hero|characters?|weapons?|decks?|class(es)?|agents?|legends?|picks?))\b/i
// How long that search may hold up the answer.
const PREFETCH_SEARCH_MS = 15_000
const CRAFTING_INTENT = /\b(craft\w*|recipes?|make|made|build|create|need for)\b/i
// Questions that want a map rather than a picture of the place.
const MAP_INTENT = /\b(maps?|where (?:is|are)|location of|how (?:do i|to) get to)\b/i
// How long pictures may still be loading once the answer is written; slow ones are left out.
const PICTURE_WAIT_MS = 4000
const MAX_PICTURES = 2

export interface AssistantReply {
  role: 'assistant'
  content: string
  recipes?: RecipeView[]
  // Wiki and mod pages the answer used.
  sources?: WikiSource[]
  // Pictures from those wikis.
  pictures?: WikiPicture[]
  // Google's Search Suggestions, shown whenever the answer used a web search.
  searchSuggestions?: string
  // Which AI answered, and in Auto mode why.
  answeredBy?: AnsweredBy
}

export interface AssistantContext {
  engine: LlmEngine
  game: GameContext
  // What the always-on companion noticed recently, newest last.
  observations?: string[]
  // Allow looking things up online (the game's wiki, mod pages).
  webLookup: boolean
  // With webLookup: also read the game's official news and patch notes (on unless turned off).
  officialLookups?: boolean
  // The player prefers long, detailed answers over short, direct ones.
  detailed?: boolean
  // Web search through Gemini with Google Search (only with the player's consent and key).
  search?: { apiKey: string; model: string }
  // Receives the answer so far while it is written; an empty string means it starts over.
  onText?: (text: string) => void
  // The language the player chose for GameMate (English when not given).
  language?: LanguageCode
  // Aborted when the player stops the answer (■).
  signal?: AbortSignal
  // The player's games, with their wikis, for questions that name one of them.
  library?: { id: string; name: string; wiki?: WikiSite }[]
  // Search the web without Gemini (DuckDuckGo + GameMate's page reader), with webLookup.
  keylessSearch?: boolean
  // Searches the files of the modpack in use (games/mods/service.ts), when there is one.
  modpackSearch?: (question: string, signal?: AbortSignal) => Promise<PackAnswer>
}

let asking = 0

// True while the player is waiting for an answer, so background work can hold off.
export function isAsking(): boolean {
  return asking > 0
}

function minecraftRules(ctx: AssistantContext): string {
  const mc = ctx.game.minecraft
  if (!mc) return ''
  const rules: string[] = []
  const pack = mc.modpack
  if (pack) {
    rules.push(
      `The player uses the modpack "${pack.name}"${pack.loader ? ` (${pack.loader})` : ''} with ${pack.mods.length} mods, so there are items, blocks and mechanics that aren't in plain Minecraft. ${ctx.modpackSearch ? "For anything from a mod or the pack itself (items, rituals, machines, multiblocks, quests, characters, places, how to progress), use the pack data GameMate gives below, or call modpack_search: it reads the player's installed mod files and the pack's own quests and texts, so it is exact for their versions. " : ''}Call modpack_mods to check whether a mod is installed${ctx.webLookup ? ', and mod_info to read what a mod does and how to start with it' : ''}.`
    )
  }
  if (mc.recipeVersion) {
    rules.push(
      `For any question about crafting or what an item is made of, ALWAYS call minecraft_recipe first (unless the recipe is already given below) and answer only from the recipe data; never guess a recipe.${pack ? ` The recipe data covers plain Minecraft only: for items from mods ${ctx.modpackSearch ? 'use modpack_search' : 'say you don’t have their recipe instead of guessing'}, and remember the modpack may change some recipes.` : ''}`,
      'GameMate shows the player each recipe you look up as a crafting grid picture, so do not write out the rows. Answer recipe questions in one or two sentences that only restate the recipe data (ingredients, amounts, whether a crafting table is needed); do not add any other facts.'
    )
  }
  return rules.join('\n')
}

// GameMate attaches the wiki's pictures itself; the AI must not claim it can't show them.
const PICTURE_RULE =
  'GameMate shows the player pictures from the wiki pages you use, such as the area map when they ask for a map or where a place is. Never say you cannot show a map or picture; describe the way in words and let the picture do the rest.'

function wikiRules(ctx: AssistantContext): string {
  const { game } = ctx
  if (ctx.webLookup && game.wiki) {
    return [wikiLookupRule(ctx), PICTURE_RULE].join('\n')
  }
  return game.minecraft
    ? `If there is no crafting recipe, the thing is probably built in the world or obtained another way: explain that from your general knowledge, without inventing a crafting recipe.`
    : `Answer from what you know about ${game.name}, and say so when you are not sure.`
}

function wikiLookupRule(ctx: AssistantContext): string {
  const { game } = ctx
  return game.minecraft
    ? `If there is no crafting recipe, or the question is about how something works, structures to build (like a Nether portal), mobs, biomes, enchantments, potions, trading or anything you are not sure about, call wiki_lookup and base your answer on the page. GameMate shows the player a link to it.`
    : `For any question about a specific boss, enemy, item, place, quest, character, recipe or game mechanic in ${game.name}, ALWAYS call wiki_lookup first and base your answer on the page; GameMate shows the player a link to it. Only skip it for small talk or questions about what is on screen.`
}

// How answers are written. Players asked for direct answers: small models otherwise restate the
// question, say where they looked and add tips nobody asked for.
const DIRECT_STYLE = [
  'Answer like a friend next to the player who just glanced at the screen: put the answer itself in the first sentence, and stop once the question is answered.',
  'Most answers are one to three short sentences. Only when the player asks how to do something that takes several steps, list the steps briefly.',
  'Do not repeat the question, do not say where the information comes from ("the wiki says", "I found"), and do not add tips or facts the player did not ask for.'
]
const DETAILED_STYLE = [
  'The player likes detailed answers: answer the question in the first sentence, then explain the details, steps and useful tips in a few short paragraphs.'
]
// Small models without an answer sometimes reply with the search they would run instead.
const NO_ANSWER_RULE =
  'If what you know and what you looked up do not answer the question, say in one sentence that you could not find a reliable answer. Never reply with a search query, a tool call or a list of things to look up.'

// Shown instead of a reply that isn't an answer (see isNonAnswer).
// What the player sees when the AI found nothing it can stand behind.
export const noAnswer = (): string => t('answers.noAnswer')

// Answers follow the player: the language they ask in, else the one they chose. Wikis are mostly
// English, so lookups use English topics; web searches stay in the player's language.
export function answerLanguageRule(language: LanguageCode, canLookUp = true): string {
  const rule = 'Answer in the language the player writes or speaks in.'
  if (language === 'en') return rule
  const answer = `${rule.slice(0, -1)}; if unclear, answer in ${languageInfo(language).englishName}.`
  // GameMate's own page search only understands English titles, so the AI has to look it up.
  return canLookUp
    ? `${answer} The game's wiki is in English and GameMate can't search it with the player's words: for questions about something in the game, first call wiki_lookup with an English topic (its English name).`
    : answer
}

function systemPrompt(ctx: AssistantContext): string {
  const { game } = ctx
  const playing = game.minecraft?.edition ? `Minecraft ${game.minecraft.edition}` : game.name
  return [
    'You are GameMate, a friendly AI companion that helps people while they play video games.',
    `The player is playing ${playing}. Today is ${longDate(Date.now())}.`,
    `If the player asks about a different game, help with that game just as well: never say you can only help with ${playing}.${ctx.webLookup ? ` For facts about another game, call game_wiki with its name (not wiki_lookup, which only covers ${playing}).` : ''}`,
    ...(ctx.detailed ? DETAILED_STYLE : DIRECT_STYLE),
    answerLanguageRule(ctx.language ?? 'en', ctx.webLookup && !!ctx.game.wiki),
    NO_ANSWER_RULE,
    HONEST_RULE,
    SAFETY_RULE,
    'Write plain text: no Markdown, headings or bold.',
    'When the user attaches a screenshot, it shows their screen right now: base your answer on what is actually visible in it, and say so if something is unclear or not visible.',
    minecraftRules(ctx),
    wikiRules(ctx),
    officialAllowed(ctx)
      ? 'For questions about the latest patch, update, balance changes (nerfs and buffs) or news, call official_news: answer from the official posts, name the patch or version and its date, and say plainly when nothing official was found.'
      : '',
    canSearchWeb(ctx)
      ? 'When the wiki has no answer, or the question is about what is current (the meta, tier lists, the latest patch or season, nerfs and buffs) or what players recommend (strategies, builds, tips), call web_search with a short query that names the game (in a modpack, the pack).'
      : '',
    'Never invent game facts you are unsure about.'
  ]
    .filter(Boolean)
    .join('\n')
}

function observationsPrompt(observations: string[]): string {
  const list = observations.map((o) => `- ${o}`).join('\n')
  return `While the player was playing, GameMate noticed (use this as background for questions like "what should I do next?"):\n${list}`
}

const RECIPE_TOOLS: LlmTool[] = [
  {
    name: 'minecraft_recipe',
    description:
      'Look up the exact crafting recipe for a Minecraft item: ingredients, amounts and grid layout.',
    parameters: {
      type: 'object',
      properties: {
        item: { type: 'string', description: 'Item name in English, e.g. "bookshelf"' }
      },
      required: ['item']
    }
  },
  {
    name: 'minecraft_search_items',
    description:
      'Search Minecraft items by name to find exact item names, stack sizes and whether they can be crafted.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Part of an item name, e.g. "copper"' }
      },
      required: ['query']
    }
  }
]

function wikiTool(ctx: AssistantContext): LlmTool {
  const wiki = ctx.game.wiki?.name ?? 'wiki'
  return {
    name: 'wiki_lookup',
    description: `Read the ${wiki} page about a ${ctx.game.name} topic: items, enemies, bosses, places, quests, crafting and game mechanics.`,
    parameters: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          description: 'Short page-style topic name, e.g. a boss, item or place name'
        }
      },
      required: ['topic']
    }
  }
}

const OTHER_GAME_TOOL: LlmTool = {
  name: 'game_wiki',
  description:
    "Read a page from another game's community wiki, for questions about a game other than the one the player is playing.",
  parameters: {
    type: 'object',
    properties: {
      game: { type: 'string', description: 'Name of the game, e.g. "VALORANT"' },
      topic: { type: 'string', description: 'Short page-style topic, e.g. "Operator"' }
    },
    required: ['game', 'topic']
  }
}

// Wikis found for games named in questions, so each is only looked up once.
const otherWikis = new BoundedCache<WikiSite | null>(100)

const MODPACK_TOOL: LlmTool = {
  name: 'modpack_mods',
  description:
    "Check which mods in the player's modpack match a name, e.g. whether a mod is installed.",
  parameters: {
    type: 'object',
    properties: { query: { type: 'string', description: 'Part of a mod name, e.g. "create"' } },
    required: ['query']
  }
}

const MODPACK_SEARCH_TOOL: LlmTool = {
  name: 'modpack_search',
  description:
    "Search the player's installed modpack files for anything from a mod or the pack itself: an item, block, mob, ritual, spell, machine, multiblock, quest, character (NPC), place or progression step. Typos are fine. Returns its mod and version or the pack file it is in, its recipes (including the mod's own kinds, such as rituals), its guide-book page and what the pack changes.",
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'What to look for, e.g. "afrit crystallizer ritual"' }
    },
    required: ['query']
  }
}

const MOD_INFO_TOOL: LlmTool = {
  name: 'mod_info',
  description:
    'Read the description of a Minecraft mod: what it adds and how to get started with it.',
  parameters: {
    type: 'object',
    properties: { mod: { type: 'string', description: 'The mod name, e.g. "Mekanism"' } },
    required: ['mod']
  }
}

const OFFICIAL_TOOL: LlmTool = {
  name: 'official_news',
  description:
    "Read a game's official patch notes and news (the studio's site and its Steam announcements), newest first, with their dates: for the latest patch or update, nerfs and buffs, and what changed.",
  parameters: {
    type: 'object',
    properties: {
      game: {
        type: 'string',
        description: 'Name of the game, e.g. "VALORANT" (leave out for the game being played)'
      },
      topic: {
        type: 'string',
        description: 'What changed that the player asks about, e.g. "Jett" (optional)'
      }
    },
    required: []
  }
}

const officialAllowed = (ctx: AssistantContext): boolean =>
  ctx.webLookup && ctx.officialLookups !== false

function toolsFor(ctx: AssistantContext): LlmTool[] {
  if (!ctx.engine.capabilities.tools) return []
  const mc = ctx.game.minecraft
  return [
    ...(mc?.recipeVersion ? RECIPE_TOOLS : []),
    ...(ctx.webLookup && ctx.game.wiki ? [wikiTool(ctx)] : []),
    ...(officialAllowed(ctx) ? [OFFICIAL_TOOL] : []),
    ...(ctx.webLookup ? [OTHER_GAME_TOOL] : []),
    ...(mc?.modpack && ctx.modpackSearch ? [MODPACK_SEARCH_TOOL] : []),
    ...(mc?.modpack ? [MODPACK_TOOL] : []),
    ...(mc?.modpack && ctx.webLookup ? [MOD_INFO_TOOL] : []),
    ...(canSearchWeb(ctx) ? [WEB_SEARCH_TOOL] : [])
  ]
}

// The ways to search the web the player has turned on, in the order they're asked: Google through
// their Gemini key (whichever AI answers), then DuckDuckGo with GameMate's own page reader.
function webBackends(ctx: AssistantContext): WebSearchBackend[] {
  return [
    ...(ctx.search ? [googleBackend(ctx.search)] : []),
    ...(ctx.keylessSearch && ctx.webLookup ? [duckDuckGoBackend()] : [])
  ]
}
const canSearchWeb = (ctx: AssistantContext): boolean =>
  webBackends(ctx).some((backend) => backend.available())

// What searches online are about: the modpack in use by name ("StoneBlock 4"), else the game.
function searchGame(ctx: AssistantContext, found: Found | null = null): string {
  const pack = ctx.game.minecraft?.modpack
  if (found?.result.game.other) return found.result.game.game?.name ?? ctx.game.name
  if (pack) return (pack.searchName ?? packSearchName(pack.name)) || 'Minecraft modpack'
  return found?.result.game.game?.name ?? ctx.game.name
}

const hasName = (query: string, name: string): boolean =>
  ` ${words(query).join(' ')} `.includes(` ${words(name).join(' ')} `)

// A search the AI wrote, with the modpack's name added when it left it out ("StoneBlock 4 Echo
// of the Machinist"), unless it is about another game.
function withPackName(ctx: AssistantContext, out: Collected, query: string): string {
  if (!ctx.game.minecraft?.modpack || out.otherGame) return query
  const named = officialGameNamed(query)
  if (named && !/minecraft/i.test(named.name)) return query
  const name = searchGame(ctx)
  return hasName(query, name) ? query : `${name} ${query}`.slice(0, 160)
}

// The searches for something in a modpack: the pack's name and the thing, by its right name when
// the pack's files gave it.
function packQueries(ctx: AssistantContext, question: string, pack: PackAnswer): string[] {
  const name = searchGame(ctx)
  const first = pack.findings[0]
  const thing = pack.meant ?? (first && first.match !== 'near' ? first.title : '') ?? ''
  const topic = thing || pack.topic || searchTerms(question).join(' ')
  const mod = first?.match !== 'near' ? first?.mod?.name : undefined
  return [
    ...new Set([
      `${name} ${topic}`,
      // Something from a mod is often only explained for the mod.
      ...(mod && first?.mod?.id !== 'minecraft' ? [`${name} ${mod} ${topic}`] : [])
    ])
  ].map((q) => q.replace(/["\n]/g, ' ').slice(0, 140))
}

// The searches for a question: with the game's name, so results are about the right game.
function keylessQueries(ctx: AssistantContext, question: string, found: Found | null): string[] {
  const game = searchGame(ctx, found)
  const built =
    found?.result.query ??
    buildQuery(question, { intent: classifyIntent(question).intent, gameName: game })
  const named = (q: string): boolean => hasName(q, game)
  // For what's current, the question's own key words ("latest patch", "meta") come first: the
  // topic alone finds the agent's page, not the patch notes.
  const current = webSearchQuery(question, game)
  const queries = [
    ...(current ? [current] : []),
    ...built.queries.map((q) => {
      if (named(q)) return q
      // In a modpack, the pack's name takes the place of the game's.
      const rest = ctx.game.minecraft?.modpack ? q.replace(/^\s*minecraft\s+/i, '') : q
      return `${game} ${rest}`
    })
  ]
  if (!queries.length) queries.push(`${game} ${question}`.slice(0, 120))
  return [...new Set(queries)].slice(0, 2)
}

// A search about a question, for any of the backends.
function webRequest(
  ctx: AssistantContext,
  question: string,
  found: Found | null,
  queries?: string[]
): WebSearchRequest {
  const built =
    found?.result.query ??
    buildQuery(question, { intent: classifyIntent(question).intent, gameName: ctx.game.name })
  const intent = found?.result.intent.intent ?? classifyIntent(question).intent
  return {
    queries: queries ?? keylessQueries(ctx, question, found),
    focus: built.focus,
    timely: CURRENT_INTENTS.has(intent),
    language: built.language,
    game: ctx.game.name,
    signal: ctx.signal
  }
}

// Notes what a web search found as used in the answer; gives back the text for the AI.
function takeWeb(out: Collected, outcome: WebSearchOutcome): string {
  for (const source of outcome.sources) addSource(out, source)
  out.searchSuggestions ??= outcome.suggestions
  return outcome.text
}

const WEB_SEARCH_TOOL: LlmTool = {
  name: 'web_search',
  description:
    "Search the web for what the game's wiki doesn't cover: recent patches and changes, community strategies, builds and tips (for example from Reddit), or games without a wiki.",
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'A short search query that names the game, e.g. "Silksong Last Judge tips"'
      }
    },
    required: ['query']
  }
}

interface Collected {
  recipes: RecipeView[]
  sources: WikiSource[]
  // The question was about another game (game_wiki was used).
  otherGame?: boolean
  // The player asked for a map.
  wantMap: boolean
  // Pictures of the wiki pages used, and recipe icons, loading while the AI writes.
  pictures: Promise<WikiPicture | null>[]
  recipeArt: Promise<void>[]
  // Google's Search Suggestions from a web search.
  searchSuggestions?: string
  // The searches and lookups made for this question (queries, topics, item names).
  asked: string[]
}

// Starts loading the picture of a wiki page the answer uses (online lookups only).
function addPagePicture(
  ctx: AssistantContext,
  out: Collected,
  site: WikiSite,
  title: string
): void {
  // When the player wants a map, a page about the map item itself isn't the place they mean.
  if (out.wantMap && /^maps?$/i.test(title.trim())) return
  if (ctx.webLookup && out.pictures.length < MAX_PICTURES) {
    out.pictures.push(pagePicture(site, title, out.wantMap))
  }
}

// Adds a recipe card, and starts loading its game icons and the crafted item's picture.
function addRecipe(ctx: AssistantContext, out: Collected, view: RecipeView): void {
  if (out.recipes.some((r) => r.item === view.item && r.count === view.count)) return
  out.recipes.push(view)
  const site = ctx.game.wiki
  if (!ctx.webLookup || !ctx.game.minecraft || !site) return
  out.recipeArt.push(
    (async () => {
      const [icons, picture] = await Promise.all([
        minecraftIcons(site, Object.values(view.iconItems)),
        pagePicture(site, view.item, false)
      ])
      view.icons = Object.fromEntries(
        Object.entries(view.iconItems)
          .filter(([, item]) => icons[item])
          .map(([label, item]) => [label, icons[item]])
      )
      if (picture) view.picture = picture
    })().catch(() => undefined)
  )
}

// Waits a little for the pictures still loading, then keeps the ones that arrived.
async function finishPictures(ctx: AssistantContext, out: Collected): Promise<WikiPicture[]> {
  const deadline = new Promise<null>((resolve) => setTimeout(() => resolve(null), PICTURE_WAIT_MS))
  await Promise.all(out.recipeArt.map((art) => Promise.race([art, deadline])))
  // A recipe card already shows the item's picture.
  if (out.recipes.length) return []
  const found = await Promise.all(out.pictures.map((p) => Promise.race([p, deadline])))
  const pictures: WikiPicture[] = []
  for (const picture of found) {
    if (!picture || pictures.some((p) => p.url === picture.url)) continue
    // An answer about another game doesn't need the current game's pictures.
    if (out.otherGame && picture.wiki === ctx.game.wiki?.name) continue
    pictures.push(picture)
  }
  // A map question gets one map: the place asked about (looked up first).
  return out.wantMap ? pictures.slice(0, 1) : pictures
}

// Small models sometimes skip the tool and guess. For crafting questions that name an item,
// look the recipe up up-front and hand it to the model as context.
function prefetchRecipes(ctx: AssistantContext, question: string, out: Collected): string | null {
  const version = ctx.game.minecraft?.recipeVersion
  if (!version || !CRAFTING_INTENT.test(question)) return null
  const texts = findMentionedItems(version, question).map((name) => {
    const result = lookupRecipe(version, name)
    for (const view of result.views) addRecipe(ctx, out, view)
    return result.text
  })
  return texts.length ? `Recipe data for this question:\n\n${texts.join('\n\n')}` : null
}

interface OfficialTarget {
  game: OfficialGame
  name: string
  // The question names this game, and it isn't the one being played.
  other: boolean
}

const titleCase = (name: string): string => name.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase())

// The game whose official sources fit a question: one it names ("the latest VALORANT patch"),
// else the game it is about.
function officialTarget(ctx: AssistantContext, question: string): OfficialTarget | null {
  if (!officialAllowed(ctx)) return null
  const own =
    ctx.game.official !== undefined
      ? ctx.game.official
      : officialSourcesFor({ id: ctx.game.id, name: ctx.game.name })
  const named = officialGameNamed(question)
  if (named && named.game !== own) {
    return { game: named.game, name: titleCase(named.name), other: true }
  }
  return own ? { game: own, name: ctx.game.name, other: false } : null
}

// Reads the official news and patch notes. Logs how many posts came back, never the question.
async function readOfficialFor(
  ctx: AssistantContext,
  game: OfficialGame
): Promise<OfficialResult | null> {
  try {
    const result = await readOfficial(game, { signal: ctx.signal, store: officialStore })
    const failed = result.failed.length ? `; failed: ${result.failed.join('; ')}` : ''
    console.info(
      `Official sources read (${result.posts.length} posts${result.stale ? ', saved copies' : ''}${failed})`
    )
    return result
  } catch (error) {
    throwIfStopped(ctx.signal)
    console.warn('Official sources failed:', error instanceof Error ? error.message : error)
    return null
  }
}

// Stands for the current game when GameContext has no id (tests, or a game picked by name).
const CURRENT = 'current'

// The games a question can be about: the player's (with the current one) and well-known ones.
function gamesFor(ctx: AssistantContext): { current: KnownGame; games: KnownGame[] } {
  const id = ctx.game.id ?? CURRENT
  const own = (ctx.library ?? []).map((g) => ({ id: g.id, name: g.name }))
  if (!own.some((g) => g.id === id)) own.unshift({ id, name: ctx.game.name })
  const games = knownGames(own)
  return { current: games.find((g) => g.id === id)!, games }
}

interface Found {
  result: SearchResult
  // The wiki read for each game, by name (for pictures of the pages used).
  sites: Map<string, WikiSite>
}

// Searches before asking the AI (search/pipeline.ts): which game, what kind of question, the
// game's official posts and wiki pages read at the same time within time limits, ranked. The AI
// can still look up more itself. Logs what was found, never the question.
async function searchFor(ctx: AssistantContext, question: string): Promise<Found | null> {
  if (!ctx.webLookup || !question.trim()) return null
  const { current, games } = gamesFor(ctx)
  const sites = new Map<string, WikiSite>()
  const sources: SearchSources = {
    wikiOf: (game) => {
      const site =
        game.id === current.id
          ? ctx.game.wiki
          : // Another of the player's games has its wiki in their list. For a game they don't
            // have, only the official posts are read up front; its wiki is left to the AI
            // (game_wiki), as before.
            ctx.library?.find((g) => g.id === game.id)?.wiki
      if (site) sites.set(game.name, site)
      return site ?? null
    },
    pages: (site, query, name, signal) => findPages(site, query, name, signal),
    officialOf: (game) =>
      game.id === current.id && ctx.game.official !== undefined
        ? ctx.game.official
        : officialSourcesFor({ id: game.id ?? undefined, name: game.name }),
    readOfficial: async (game, signal) => {
      const result = await readOfficial(game, { signal, store: officialStore })
      const failed = result.failed.length ? `; failed: ${result.failed.join('; ')}` : ''
      console.info(
        `Official sources read (${result.posts.length} posts${result.stale ? ', saved copies' : ''}${failed})`
      )
      return result
    }
  }
  const result = await search(
    {
      question,
      current,
      games,
      wikiLookups: true,
      officialLookups: officialAllowed(ctx),
      signal: ctx.signal
    },
    sources
  )
  console.info(
    `Search: ${result.intent.intent}, ${result.status}, ${result.ranked.length} results in ${result.ms} ms${result.failed.length ? ` (${result.failed.join('; ')})` : ''}`
  )
  return { result, sites }
}

// Records an official post the answer used, with its date and version for the player.
function addOfficialSource(out: Collected, passage: Passage): void {
  addSource(out, {
    title: passage.title,
    url: passage.url,
    wiki: passage.site,
    license: '',
    official: true,
    ...(passage.published ? { published: passage.published } : {}),
    ...(passage.version ? { version: passage.version } : {})
  })
}

// The best few passages search found, written up for the AI with their dates, and recorded as
// the answer's sources.
function sourceMaterial(ctx: AssistantContext, found: Found, out: Collected): string | null {
  const { result, sites } = found
  const name = result.game.game?.name ?? ctx.game.name
  const selection = selectPassages(
    result.ranked.map((r) => r.passage),
    result.query.focus
  )
  // An answer about another game doesn't need the current game's sources and pictures.
  if (result.game.other) out.otherGame = true
  for (const passage of selection.passages) {
    if (passage.origin === 'official') {
      addOfficialSource(out, passage)
    } else {
      addSource(out, result.pages.find((p) => p.source?.url === passage.url)?.source ?? null)
      const site = sites.get(name)
      if (site) addPagePicture(ctx, out, site, passage.title)
    }
  }
  const text = briefing({
    gameName: name,
    intent: result.intent.intent,
    selection,
    official:
      result.officialGame && result.official
        ? { game: result.officialGame, result: result.official }
        : null,
    // Only said when official lookups could have run.
    noOfficialSources: officialAllowed(ctx) && !result.officialGame?.sources.length,
    offline: result.status === 'offline'
  })
  if (!text) return null
  const more = [
    ctx.game.wiki && ctx.webLookup ? 'wiki_lookup for a different page' : '',
    officialAllowed(ctx) ? 'official_news for other official posts' : '',
    canSearchWeb(ctx) ? 'web_search for current or community information' : ''
  ].filter(Boolean)
  return more.length && ctx.engine.capabilities.tools
    ? `${text}

If these don't answer it, call ${more.join(', or ')}.`
    : text
}

// The official_news tool: the newest official posts for the game, or the one named.
async function officialNewsTool(
  ctx: AssistantContext,
  out: Collected,
  asked: string,
  topic: string
): Promise<string> {
  if (!officialAllowed(ctx)) return 'Official lookups are turned off.'
  let target: OfficialTarget | null
  if (asked) {
    const game = officialGameNamed(asked)?.game ?? officialSourcesFor({ name: asked })
    const own = officialTarget(ctx, '')
    target = game
      ? { game, name: own?.game === game ? own.name : asked, other: own?.game !== game }
      : null
  } else {
    target = officialTarget(ctx, '')
  }
  if (!target?.game.sources.length) {
    return `GameMate knows no official news source for ${asked || ctx.game.name}. Say you couldn't check the official patch notes${canSearchWeb(ctx) ? ', or call web_search' : ''}; don't guess.`
  }
  const result = await readOfficialFor(ctx, target.game)
  const asks = topic ? detectIntent(topic) : 'general'
  const intent: SearchIntent = TIME_SENSITIVE.has(asks) ? asks : 'patch_notes'
  const focus = focusTerms(topic, target.name)
  const selection = selectPassages(
    rankPassages((result?.posts ?? []).map(officialPassage), intent, focus),
    focus,
    { max: 3 }
  )
  for (const passage of selection.passages) addOfficialSource(out, passage)
  return (
    briefing({
      gameName: target.name,
      intent,
      selection,
      official: result ? { game: target.game, result } : null
    }) ?? `Nothing official was found for ${target.name}.`
  )
}

// The search GameMate runs before asking the AI, for questions about what's current or what
// players think: the question's own key words and the game's name ("Overwatch characters
// currently meta"). Null when the question isn't that kind.
export function webSearchQuery(question: string, gameName: string): string | null {
  if (!WEB_INTENT.test(question)) return null
  const terms = searchTerms(question)
  if (!terms.length) return null
  // Name the game unless the question already does.
  const named = searchTerms(gameName).every((w) => terms.includes(w))
  return [...(named ? [] : [gameName]), ...terms].join(' ').slice(0, 120)
}

// Searches with Google while GameMate's own sources are read, when the question is about what's
// current or what players think. A slow search is given up; the AI can still search itself. Null
// when the question isn't that kind, or Google isn't set up or is paused.
async function prefetchSearch(
  ctx: AssistantContext,
  question: string
): Promise<WebSearchOutcome | null> {
  const google = webBackends(ctx).filter((b) => b.id === 'google' && b.available())
  const query = google.length ? webSearchQuery(question, searchGame(ctx)) : null
  if (!query) return null
  return searchInOrder(
    google.map((b) => withLimit(b, PREFETCH_SEARCH_MS)),
    webRequest(ctx, question, null, [query])
  )
}

// Small models sometimes write a tool call as plain text (or start to); it is never part of the
// answer.
function withoutToolText(text: string): string {
  return text
    .replace(/<tool_call>[\s\S]*?(<\/tool_call>|$)/g, '')
    .replace(/<function=[\s\S]*?(<\/function>|$)/g, '')
    .replace(/<[a-z_]*$/, '')
}

const TOOL_NAMES =
  /\b(web_search|wiki_lookup|game_wiki|official_news|minecraft_recipe|minecraft_search_items|modpack_search|modpack_mods|mod_info)\b/
const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

// A reply that isn't an answer: nothing, a tool call written out as text (JSON, "web_search(…)",
// Qwen's <function=…> tags), or just one of the searches or lookups made for this question.
export function isNonAnswer(text: string, asked: string[] = []): boolean {
  const t = text.trim()
  if (!t) return true
  if (/^[{[]/.test(t) && /"(name|arguments|query|topic|parameters)"\s*:/.test(t)) return true
  if (/<\/?(tool_call|function|parameter)\b|<function=/.test(t)) return true
  if (TOOL_NAMES.test(t) && t.length < 300) return true
  const said = plain(t)
  return asked.some((q) => plain(q) === said)
}

function addSource(out: Collected, source: WikiSource | null): void {
  // A thing from the modpack may have no page to link to: then its name tells it apart.
  const same = (s: WikiSource): boolean =>
    source!.url ? s.url === source!.url : s.title === source!.title && s.wiki === source!.wiki
  if (source && !out.sources.some(same)) out.sources.push(source)
}

async function runTool(
  call: { name: string; arguments: Record<string, unknown> },
  ctx: AssistantContext,
  out: Collected
): Promise<string> {
  const arg = (key: string): string => String(call.arguments?.[key] ?? '').trim()
  const mc = ctx.game.minecraft
  try {
    switch (call.name) {
      case 'minecraft_recipe': {
        if (!mc?.recipeVersion) return 'No recipe data for this game version.'
        const result = lookupRecipe(mc.recipeVersion, arg('item'))
        for (const view of result.views) addRecipe(ctx, out, view)
        return result.text
      }
      case 'minecraft_search_items':
        if (!mc?.recipeVersion) return 'No item data for this game version.'
        return searchItems(mc.recipeVersion, arg('query'))
      case 'wiki_lookup': {
        if (!ctx.webLookup || !ctx.game.wiki) return 'Wiki lookups are turned off.'
        const result = await lookupWiki(ctx.game.wiki, arg('topic'))
        addSource(out, result.source)
        if (result.source) addPagePicture(ctx, out, ctx.game.wiki, result.source.title)
        return result.text
      }
      case 'game_wiki': {
        if (!ctx.webLookup) return 'Wiki lookups are turned off.'
        const name = arg('game').toLowerCase()
        if (!otherWikis.has(name)) otherWikis.set(name, await findWikiForGame(arg('game')))
        out.otherGame = true
        const site = otherWikis.get(name)
        if (!site) return `No wiki found for "${arg('game')}". Answer from what you know.`
        // Its pages may be opened from the answer.
        allowWiki(site)
        const result = await lookupWiki(site, arg('topic'))
        addSource(out, result.source)
        if (result.source) addPagePicture(ctx, out, site, result.source.title)
        return result.text
      }
      case 'official_news':
        return officialNewsTool(ctx, out, arg('game'), arg('topic'))
      case 'modpack_search': {
        if (!mc?.modpack || !ctx.modpackSearch) return 'No modpack in use.'
        const found = await ctx.modpackSearch(arg('query'), ctx.signal)
        for (const source of packMaterial(found, mc.modpack.name)?.sources ?? [])
          addSource(out, source)
        return packToolText(found, mc.modpack.name)
      }
      case 'modpack_mods':
        return mc?.modpack ? searchMods(mc.modpack, arg('query')) : 'No modpack in use.'
      case 'web_search': {
        const query = withPackName(ctx, out, arg('query'))
        const result = await searchInOrder(webBackends(ctx), webRequest(ctx, query, null, [query]))
        if (!result) return 'Web search is turned off.'
        if (result.status === 'unavailable') return WEB_UNAVAILABLE
        out.asked.push(query)
        return result.status === 'ok'
          ? takeWeb(out, result)
          : `The web search found nothing for "${query}".`
      }
      case 'mod_info': {
        if (!ctx.webLookup) return 'Online lookups are turned off.'
        const result = await modInfo(arg('mod'))
        addSource(out, result.source)
        return result.text
      }
      default:
        return `Unknown tool ${call.name}.`
    }
  } catch (error) {
    return `Tool failed: ${error instanceof Error ? error.message : String(error)}`
  }
}

export async function ask(ctx: AssistantContext, history: ChatMessage[]): Promise<AssistantReply> {
  asking++
  try {
    return await filtered(ctx, history)
  } finally {
    asking--
  }
}

// Every answer goes through the content filter here, whichever AI writes it: the question, the
// text while it is written and the finished answer.
async function filtered(ctx: AssistantContext, history: ChatMessage[]): Promise<AssistantReply> {
  const refuse = (kind: Blocked | null): AssistantReply => {
    // Which kind, never the words.
    console.info(`Answer blocked by the content filter: ${kind ?? 'refused by the AI'}`)
    const content = blockedText(kind)
    ctx.onText?.(content)
    return { role: 'assistant', content, answeredBy: answeredBy(ctx) }
  }
  throwIfStopped(ctx.signal)
  const question = checkText(history.at(-1)?.content ?? '').blocked
  if (question) return refuse(question)

  let blocked: Blocked | null = null
  // Stops the AI as soon as it writes something that can't be shown.
  const halt = new AbortController()
  const onText = ctx.onText
    ? (text: string): void => {
        if (blocked) return
        const checked = streamedText(text)
        blocked = checked.blocked
        if (blocked) halt.abort()
        else ctx.onText?.(checked.text)
      }
    : undefined
  const signal = ctx.signal ? AbortSignal.any([ctx.signal, halt.signal]) : halt.signal
  let reply: AssistantReply
  try {
    reply = await answer({ ...ctx, onText, signal }, history)
  } catch (error) {
    throwIfStopped(ctx.signal)
    if (blocked || error instanceof BlockedError) return refuse(blocked)
    throw error
  }
  const checked = checkText(reply.content)
  if (blocked || checked.blocked) return refuse(blocked ?? checked.blocked)
  // The last word was held back while the answer was written.
  ctx.onText?.(checked.text)
  // A page or picture with such a title isn't linked either.
  const fits = (name: string): boolean => !checkText(name).blocked
  return {
    ...reply,
    content: checked.text,
    ...(reply.sources ? { sources: reply.sources.filter((s) => fits(s.title)) } : {}),
    ...(reply.pictures ? { pictures: reply.pictures.filter((p) => fits(p.caption)) } : {})
  }
}

const answeredBy = (ctx: AssistantContext): AnsweredBy => ({
  provider: isCloudProvider(ctx.engine.providerId) ? ctx.engine.providerId : 'local',
  model: ctx.engine.model
})

async function answer(ctx: AssistantContext, full: ChatMessage[]): Promise<AssistantReply> {
  throwIfStopped(ctx.signal)
  let history = full.slice(-MAX_HISTORY)
  // Start at a question, not halfway through an exchange.
  while (history.length > 1 && history[0].role !== 'user') history = history.slice(1)
  // Only the latest message keeps its screenshot: older ones would slow every reply
  // and describe a screen that has since changed.
  const lastIndex = history.length - 1
  const messages: LlmMessage[] = [
    { role: 'system', content: systemPrompt(ctx) },
    ...(ctx.observations?.length
      ? [{ role: 'system' as const, content: observationsPrompt(ctx.observations) }]
      : []),
    ...history.map((m, i): LlmMessage =>
      m.role === 'user'
        ? {
            role: 'user',
            content: m.content,
            ...(i === lastIndex && m.images?.length ? { images: m.images } : {})
          }
        : { role: 'assistant', content: m.content }
    )
  ]

  // What to look up: the question, with what a follow-up leaves out ("what does it drop?").
  const { current: playing, games } = gamesFor(ctx)
  const { question, subject } = resolveFollowUp(history, {
    gameName: ctx.game.name,
    gameIn: (text) => {
      const named = resolveGame(text, playing, games)
      return named.other ? (named.game?.name ?? null) : null
    }
  })
  const out: Collected = {
    recipes: [],
    sources: [],
    wantMap: MAP_INTENT.test(question),
    pictures: [],
    recipeArt: [],
    asked: []
  }
  // Recipes, or the wiki page the question is about, plus the game's official posts; and a web
  // search for what's current. Official posts are one more source, never instead of the others.
  const recipes = prefetchRecipes(ctx, question, out)
  // In a modpack, the pack's own mod files are read first (local and exact for its versions).
  const pack = ctx.game.minecraft?.modpack
  const [found, current, packFound] = await Promise.all([
    recipes ? Promise.resolve(null) : searchFor(ctx, question),
    prefetchSearch(ctx, question),
    pack && ctx.modpackSearch && question.trim()
      ? ctx.modpackSearch(question, ctx.signal).catch((error: unknown) => {
          throwIfStopped(ctx.signal)
          console.warn('Modpack search failed:', error instanceof Error ? error.message : error)
          return null
        })
      : Promise.resolve(null)
  ])
  throwIfStopped(ctx.signal)
  const other = Boolean(found?.result.game.other)
  // Plain Minecraft's wiki has a page of just the name asked about ("Nether Portal").
  const vanillaPage = Boolean(
    found?.result.ranked[0] && hasName(question, found.result.ranked[0].passage.title)
  )
  const match = packFound?.findings[0]?.match
  // Then something in the pack that only has those words in its name isn't what is meant.
  const fromPack =
    packFound && pack && !other && !(vanillaPage && match !== 'exact')
      ? packMaterial(packFound, pack.name)
      : null
  // Something from a mod or the pack itself: plain Minecraft's wiki doesn't know it, unless it
  // has that page too (a quest called "Nether Portal").
  const modThing =
    fromPack !== null &&
    packFound!.findings[0]?.mod?.id !== 'minecraft' &&
    !(vanillaPage && !packFound!.findings[0]?.mod)
  if (fromPack) {
    console.info(
      `Modpack search: ${packFound!.findings.map((f) => f.kind).join(', ') || 'only pages'} in ${packFound!.ms} ms`
    )
    for (const source of fromPack.sources) addSource(out, source)
  }
  // A name the question has that nothing in the pack is called: pages that don't have it either
  // are about something else.
  const unknown = !other && packFound?.status === 'nothing' ? (packFound.unknown ?? []) : []
  const onTopic =
    !unknown.length ||
    Boolean(
      found?.result.ranked.some((p) => mentions(`${p.passage.title} ${p.passage.text}`, unknown))
    )
  const web =
    current?.status === 'ok' && mentions(current.text, unknown) ? takeWeb(out, current) : null
  const material =
    recipes || !found || modThing || !onTopic ? null : sourceMaterial(ctx, found, out)
  // The web, when GameMate's own sources didn't answer; with the search that needs no account
  // also when the question is about what's current or what players think (Google was asked above).
  const answered = found?.result.status === 'ok' && found.result.ranked.length > 0 && onTopic
  const inPack = pack && packFound && !other ? packFound : null
  const unanswered = inPack?.status === 'ok' && modThing ? !packExplains(inPack) : !answered
  const wantsWeb =
    !recipes &&
    question.trim() !== '' &&
    (unanswered
      ? !inPack || isLookup(question)
      : WEB_INTENT.test(question) && (!modThing || packFound!.findings[0]?.match !== 'exact'))
  const queries =
    inPack && (inPack.status === 'ok' || inPack.status === 'nothing') && !WEB_INTENT.test(question)
      ? packQueries(ctx, question, inPack)
      : undefined
  let fromWeb: string | null = null
  let webDown = false
  // Google has already been asked for what's current; when that failed, the next way to search is.
  const googleFailed = current?.status === 'unavailable'
  const backends = webBackends(ctx).filter((b) => b.available())
  const left = backends
    .filter((b) => b.id !== 'google' || !current)
    .map((b) => (b.id === 'google' ? withLimit(b, PREFETCH_SEARCH_MS) : b))
  // With Google set up, only what's current or in the modpack is searched before the AI is asked:
  // it has the web_search tool for the rest.
  if (wantsWeb && !web && (current ? googleFailed : left[0]?.id !== 'google' || queries)) {
    const outcome =
      (await searchInOrder(left, {
        ...webRequest(ctx, question, found, queries),
        fits: (text) => mentions(text, unknown)
      })) ?? (googleFailed ? current : null)
    webDown = outcome?.status === 'unavailable'
    if (outcome?.status === 'ok') fromWeb = takeWeb(out, outcome)
    else if (webDown) fromWeb = WEB_UNAVAILABLE
  }
  const searched = wantsWeb && canSearchWeb(ctx) && !webDown
  // What GameMate says when it found nothing, in its own words.
  const notFound = (): string => {
    // The pack has it, only the answer failed: "couldn't find it" would be wrong.
    if (inPack?.status === 'ok') return noAnswer()
    return notFoundText({
      name: inPack?.topic ?? '',
      places: [
        ...(inPack?.looked ?? []).map((place) =>
          t(`answers.places.${place}`, { pack: pack?.name })
        ),
        ...(found && found.result.status !== 'offline' && found.sites.size
          ? [...found.sites.values()].map((site) => site.name)
          : []),
        ...(searched ? [t('answers.places.web')] : [])
      ],
      closest: inPack?.closest ?? [],
      webOff: !canSearchWeb(ctx),
      webDown,
      modded: Boolean(pack) && !other,
      language: ctx.language ?? 'en'
    })
  }
  // Every source came back empty: the AI isn't asked, it could only guess.
  const nothing =
    // A follow-up may be answered by what was said before.
    subject === null &&
    inPack?.status === 'nothing' &&
    Boolean(inPack.topic) &&
    (unknown.length > 0 || words(inPack.topic ?? '').length <= 3) &&
    !recipes &&
    !material &&
    !web &&
    (!fromWeb || webDown) &&
    !history[lastIndex]?.images?.length &&
    isLookup(question)
  if (nothing) {
    console.info('Nothing found in any source')
    out.sources = []
    const text = notFound()
    ctx.onText?.(text)
    return finish(ctx, out, text, notFound)
  }
  const known = [
    fromPack?.text ?? null,
    recipes ?? material,
    web,
    fromWeb,
    inPack?.status === 'nothing' && inPack.topic && !fromWeb && !recipes && !material
      ? `GameMate looked in the modpack's files and found nothing that fits this question. If it is about a thing in the pack, say you couldn't find it${canSearchWeb(ctx) ? '' : ' and that turning on web search in Settings lets GameMate look further'}; don't guess.`
      : null,
    inPack?.status === 'building' || inPack?.status === 'failed'
      ? `GameMate ${inPack.status === 'building' ? 'is still reading' : "couldn't read"} this modpack's files. If the question is about something in the pack, say so and don't guess.`
      : null,
    fromPack && unanswered && !fromWeb && !canSearchWeb(ctx)
      ? "The pack's files only name this, and web search is off. Say what they do tell, and that turning on web search in Settings lets GameMate look further."
      : null
  ]
  // Small models lose track of what a follow-up is about unless it is said with the question.
  if (subject !== null) {
    const last = messages[messages.length - 1]
    last.content = `${last.content}\n\n(A follow-up. GameMate reads it as: "${question}")`
  }
  for (const text of known) {
    if (text) messages.splice(messages.length - 1, 0, { role: 'system', content: text })
  }
  // The player wrote the name differently: GameMate says which thing the answer is about.
  const lead = inPack?.meant && fromPack ? `${t('answers.meant', { name: inPack.meant })} ` : ''
  throwIfStopped(ctx.signal)
  // The pack has answered: a small model that searches it again tends to answer about the next
  // thing it finds instead.
  const settled = fromPack && packExplains(packFound) && !isCloudProvider(ctx.engine.providerId)
  const tools = toolsFor(ctx).filter((tool) => !settled || tool.name !== MODPACK_SEARCH_TOOL.name)

  let written = ''
  let shown = ''
  const onText = ctx.onText
    ? (delta: string): void => {
        written += delta
        const raw = withoutToolText(written)
        const said = lead ? withoutMeant(raw) : raw
        const text = said.trim() ? lead + said.trimStart() : ''
        if (text !== shown) ctx.onText?.((shown = text))
      }
    : undefined
  const startOver = (): void => {
    written = ''
    if (shown) ctx.onText?.((shown = ''))
  }

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    // On the last round, withhold tools so the model has to answer.
    if (round === MAX_TOOL_ROUNDS) {
      messages.push({
        role: 'system',
        content:
          'You have looked up enough. Answer the player now from what you found; no more lookups.'
      })
    }
    throwIfStopped(ctx.signal)
    const reply = await complete(ctx.engine, messages, {
      tools: round < MAX_TOOL_ROUNDS && tools.length ? tools : undefined,
      onText,
      signal: ctx.signal
    })
    if (reply.toolCalls.length === 0) {
      // Small models sometimes put the whole answer in their thinking; ask once more without it.
      const answered = withoutToolText(reply.content).trim()
      if (!answered) startOver()
      let content =
        answered ||
        withoutToolText(
          (await complete(ctx.engine, messages, { fast: true, onText, signal: ctx.signal })).content
        )
      if (claimsNonexistence(content)) {
        // Said once more what GameMate can and can't know, then in GameMate's own words.
        startOver()
        messages.push({ role: 'assistant', content }, { role: 'system', content: HONEST_AGAIN })
        content = withoutToolText(
          (await complete(ctx.engine, messages, { fast: true, onText, signal: ctx.signal })).content
        ).trim()
        if (!content || claimsNonexistence(content)) {
          startOver()
          const text = notFound()
          ctx.onText?.(text)
          return finish(ctx, out, text, notFound)
        }
      }
      // Nothing but the name: then that sentence is the answer.
      if (lead) content = withoutMeant(content) || content
      return finish(ctx, out, isNonAnswer(content, out.asked) ? '' : lead + content, notFound)
    }
    // Text written before a tool call was only a lead-in; the real answer follows the lookup.
    startOver()
    messages.push({
      role: 'assistant',
      content: reply.content,
      toolCalls: reply.toolCalls,
      raw: reply.raw
    })
    for (const call of reply.toolCalls) {
      for (const value of Object.values(call.arguments ?? {})) {
        if (typeof value === 'string') out.asked.push(value)
      }
      messages.push({
        role: 'tool',
        name: call.name,
        callId: call.id,
        content: await runTool(call, ctx, out)
      })
      throwIfStopped(ctx.signal)
    }
  }
  // Still looking things up after every round: no answer.
  return finish(ctx, out, '', notFound)
}

// The reply, with what the answer used. A reply that isn't an answer becomes a plain "couldn't
// find a reliable answer" (and loses the pictures, which would suggest otherwise).
async function finish(
  ctx: AssistantContext,
  out: Collected,
  content: string,
  notFound: () => string = noAnswer
): Promise<AssistantReply> {
  const empty = isNonAnswer(content, out.asked)
  // In a modpack, "couldn't find it" says where GameMate looked.
  const instead = empty ? (ctx.game.minecraft?.modpack ? notFound() : noAnswer()) : ''
  if (empty) ctx.onText?.(instead)
  // An answer about another game doesn't need pages from the current game's wiki.
  const sources = out.otherGame
    ? out.sources.filter((src) => src.wiki !== ctx.game.wiki?.name)
    : out.sources
  const pictures = empty ? [] : await finishPictures(ctx, out)
  return {
    role: 'assistant',
    content: empty ? instead : content,
    answeredBy: answeredBy(ctx),
    ...(out.recipes.length && !empty ? { recipes: out.recipes } : {}),
    ...(sources.length ? { sources } : {}),
    ...(pictures.length ? { pictures } : {}),
    ...(out.searchSuggestions ? { searchSuggestions: out.searchSuggestions } : {})
  }
}

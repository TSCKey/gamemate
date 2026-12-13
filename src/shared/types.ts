// Types (and the few lists of allowed values behind them) that GameMate's main process and its
// windows both use. Written once here so the two sides can't drift apart. Keep this file free of
// Electron and Node.js: it is compiled into the windows too.

import type { LanguageCode } from './languages'
import type { FreeModelsAfter } from './idle'
import { CLOUD_PROVIDERS, type CloudProvider, type ProviderSettings } from './providers'

// ── Settings ────────────────────────────────────────────────────────────────────────────────

// How much GameMate watches and talks on its own (see README "Always-on companion").
export const COMPANION_MODES = [
  'disabled',
  'on-demand',
  'observation',
  'commentary',
  'quiet'
] as const
export type CompanionMode = (typeof COMPANION_MODES)[number]
export const COMMENTARY_FREQUENCIES = ['rare', 'normal', 'frequent'] as const
export type CommentaryFrequency = (typeof COMMENTARY_FREQUENCIES)[number]
// How much energy the companion's reactions have.
export const REACTION_INTENSITIES = ['subtle', 'normal', 'expressive'] as const
export type ReactionIntensity = (typeof REACTION_INTENSITIES)[number]
export const COMMENTARY_HUMOR_LEVELS = ['none', 'light', 'playful'] as const
export type CommentaryHumor = (typeof COMMENTARY_HUMOR_LEVELS)[number]
// The kinds of moment the player can switch on and off.
export const COMMENTARY_CATEGORIES = [
  'combat',
  'skill',
  'teamwork',
  'objectives',
  'match',
  'world'
] as const
export type CommentaryCategory = (typeof COMMENTARY_CATEGORIES)[number]
export type CommentaryCategories = Record<CommentaryCategory, boolean>

export const SPEAK_ANSWERS = ['off', 'voice', 'always'] as const
export type SpeakAnswers = (typeof SPEAK_ANSWERS)[number]

export const VOICE_ENGINES = ['kokoro', 'supertonic'] as const
export type VoiceEngine = (typeof VOICE_ENGINES)[number]

export const ENGINES = ['local', ...CLOUD_PROVIDERS] as const
export type Engine = (typeof ENGINES)[number]
// Where "on this PC" models run: GameMate's built-in engine, or the player's Ollama install.
export const LOCAL_BACKENDS = ['builtin', 'ollama'] as const
export type LocalBackend = (typeof LOCAL_BACKENDS)[number]

// Questions can also be routed automatically, per question.
export const ANSWER_ENGINES = [...ENGINES, 'auto'] as const
export type AnswerEngine = (typeof ANSWER_ENGINES)[number]

// Whether the recommended-features screen still has to be shown ('ask') or was done ('answered').
export const FEATURE_CHOICES = ['ask', 'answered'] as const
export type FeatureChoicesState = (typeof FEATURE_CHOICES)[number]

// What the player ticked on the recommended-features screen.
export type FeatureChoices = {
  games: boolean
  lookups: boolean
  voice: boolean
  naturalVoice: boolean
  screenshot: boolean
  tray: boolean
}

// The current Terms of Use and Privacy Policy (docs/TERMS.md and docs/PRIVACY.md). Bump it when
// either changes in a way players must accept again.
export const TERMS_VERSION = 5

// When the player gave each optional consent (ISO date, '' if given before GameMate kept dates).
export interface ConsentDates {
  games?: string
  lookups?: string
  gemini?: string
  openai?: string
  openrouter?: string
  search?: string
  keyless?: string
}

// Speech recognition models ('listen') and GameMate's natural voice ('speak').
export type SpeechModelId = 'fast' | 'accurate' | 'best' | 'kokoro' | 'supertonic'
export type ListenModelId = 'fast' | 'accurate' | 'best'

export interface Settings {
  // GameMate's language ('' until the player picks one at first launch).
  language: LanguageCode | ''
  localBackend: LocalBackend
  // Built-in model from the catalog in localModels.ts.
  builtinModel: string
  // Read screenshots off the graphics card, to leave its memory to the game.
  saveGraphicsMemory: boolean
  // Seconds the models stay loaded after their last use (see shared/idle.ts).
  freeModelsAfter: FreeModelsAfter
  // Ollama model used when localBackend is 'ollama' ('' until the user or GameMate picks one).
  model: string
  // Whether the floating window sends a screenshot of the screen with each question.
  overlayScreenshot: boolean
  // Answers to questions asked with the shortcuts are only read aloud: no window over the game.
  answersAloudOnly: boolean
  companionMode: CompanionMode
  commentaryFrequency: CommentaryFrequency
  commentaryIntensity: ReactionIntensity
  commentaryHumor: CommentaryHumor
  // Which kinds of moment the companion reacts to.
  commentaryCategories: CommentaryCategories
  // Now and then add a constructive observation. Never where only the match feed is watched;
  // in other competitive games only between rounds.
  commentaryTactics: boolean
  // The player's in-game names, comma-separated, to recognize their own lines in a kill feed.
  commentaryPlayerNames: string
  // Show comments as a pop-up. Always on unless they are read aloud (speakComments).
  showComments: boolean
  // Leave the pop-up out while a game fills the screen (fullscreen or borderless). Only when
  // comments are also read aloud, so they still reach the player.
  hideCommentsInFullscreen: boolean
  // Talk to GameMate with the microphone (needs a downloaded speech model).
  voiceInput: boolean
  speechModel: ListenModelId
  // Read answers aloud: never, only for questions asked by voice, or always.
  speakAnswers: SpeakAnswers
  // Read the companion's comments aloud.
  speakComments: boolean
  // GameMate's voice: Kokoro or Supertonic, each a one-time download. Kokoro doesn't speak every
  // language; then nothing is read aloud until the player picks Supertonic.
  voiceEngine: VoiceEngine
  // The Kokoro voice the player chose, e.g. 'bm_george' (shared/voices.ts). In another language
  // Kokoro speaks, its usual voice of the same gender reads instead.
  kokoroVoice: string
  // Supertonic voice, e.g. 'F1'.
  naturalVoice: SupertonicVoice
  voiceVolume: number
  voiceRate: number
  // The chat was told once that nothing is read aloud because no voice is downloaded. Cleared
  // when a voice speaks again, so removing it later tells again.
  voiceNoticeShown: boolean
  // The newest version whose patch notes the player has seen (a new install starts at its own
  // version, so nothing shows until the next update).
  lastSeenVersion: string
  // Which AI answers questions (or 'auto' to decide per question), and which watches the game:
  // the local model or an online AI (opt-in).
  answersEngine: AnswerEngine
  commentaryEngine: Engine
  // Write the companion's comments with the fine-tuned comment writer (localModels.ts) when it is
  // downloaded and comments are in English; the main model still watches the screen.
  commentaryModel: boolean
  // The online AIs: the player's consent to each, whether it is in use, and its model.
  providers: Record<CloudProvider, ProviderSettings>
  // The order they are asked in when one can't answer. The AI on this PC always comes last.
  providerOrder: CloudProvider[]
  // Let the AI look things up on game wikis and Modrinth.
  webLookup: boolean
  // With webLookup: also read games' official news and patch notes (their sites and Steam).
  officialLookups: boolean
  // Let the AI search the web with Google, through Gemini (needs Gemini).
  webSearch: boolean
  // With webLookup: search the web without Gemini (DuckDuckGo) and read reviewed pages.
  keylessSearch: boolean
  // Long, detailed answers instead of short, direct ones.
  detailedAnswers: boolean
  // The Terms of Use version the player accepted (0 = not accepted), and when. Without the
  // current version GameMate can't be used (see termsAccepted).
  termsVersion: number
  termsAcceptedAt: string
  // When each optional consent was given, kept on this PC as the record of it.
  consents: ConsentDates
  // Closing the window keeps GameMate in the tray (for the shortcuts and companion) instead
  // of quitting.
  closeToTray: boolean
  // Whether the screen after the Terms (recommended features) still has to be shown.
  featureChoices: FeatureChoicesState
  // Whether the chat attaches a screenshot of the game to each question by default.
  chatScreenshot: boolean
  // Check GitHub for new versions when GameMate starts and every few hours (the installed app
  // only).
  autoUpdate: boolean
  // Download a new version in the background as soon as it's found (otherwise the player starts
  // the download). It still installs only when GameMate restarts or quits.
  autoDownloadUpdates: boolean
  // The keys that open the in-game window, and that open it listening for a spoken question.
  shortcut: string
  voiceShortcut: string
  // The player allowed GameMate to look at this PC for games: launcher libraries, modpack
  // folders and the program in front. Nothing is detected without it.
  deviceConsent: boolean
  // The game GameMate helps with ('minecraft' or a found or added game's id).
  currentGame: string
  // Switch to the game in front automatically when the player is in one.
  autoDetectGame: boolean
  // Games found by a scan or added by the player (only changed through setGames).
  games: SavedGame[]
  // Minecraft modpack: 'auto' (the one running), '' (none) or a pack's folder.
  minecraftModpack: string
  // Read the modpack's mod files (names, recipes, guide books) on this PC for exact answers.
  modpackIndex: boolean
}

// A change to the settings: any of them, and for an online AI only what changes about it.
export type SettingsPatch = Omit<Partial<Settings>, 'providers'> & {
  providers?: Partial<Record<CloudProvider, Partial<ProviderSettings>>>
}

// ── Games and wikis ─────────────────────────────────────────────────────────────────────────

export type Launcher = 'steam' | 'epic' | 'battlenet' | 'riot'
export type GameLauncher = Launcher | 'manual'

// A game found by a scan or added by the player.
export interface SavedGame {
  id: string
  name: string
  launcher: GameLauncher
  installDir?: string
  exe?: string
  wiki?: WikiSite
  // The player chose this wiki, so scans keep it.
  wikiChosen?: boolean
}

// A wiki the player can pick for a game, with how big and lively it is.
export interface WikiChoice {
  name: string
  // Its address (e.g. https://terraria.wiki.gg), which identifies it.
  address: string
  articles: number
  activeUsers: number
  current: boolean
}

// What the game menus and settings show about each game.
export interface GameInfo {
  id: string
  name: string
  // The game's wiki, if GameMate knows one.
  wiki: string | null
  examples: [string, string]
  // GameMate knows where the game's official news and patch notes are.
  official: boolean
  // Where it was found ('builtin' for Minecraft).
  launcher: GameLauncher | 'builtin'
  // Ranked online game: AI help during matches may break its rules.
  competitive: boolean
  exe: string | null
}

export interface GamesState {
  games: GameInfo[]
  current: string
}

// A program with an open window (to add it as a game).
export interface RunningApp {
  exe: string
  title: string
}

// How far GameMate is with reading the modpack's mod files (Settings → Games).
export interface ModIndexStatus {
  state: 'off' | 'missing' | 'building' | 'ready' | 'failed'
  mods: number
  // What the saved index takes on disk, for every pack.
  bytes: number
  progress?: { done: number; total: number }
  builtAt?: number
}

export interface ModpackSummary {
  name: string
  path: string
  minecraftVersion: string
  loader: string
  modCount: number
}

export interface WikiSite {
  name: string
  api: string
  articlePath: string
  license: string
}

// A wiki or mod page an answer used.
export interface WikiSource {
  title: string
  url: string
  // e.g. "Terraria Wiki" or "Modrinth"
  wiki: string
  license: string
  // The game's own news or patch notes (not a community wiki), with the post's date (ISO) and
  // the patch or version it is about.
  official?: boolean
  published?: string
  version?: string
  // Found in the player's own modpack (its mod files): the mod, its installed version and what
  // the thing is ('item', 'ritual', 'multiblock', …). The link is the mod's wiki or page, or ''.
  // `origin`: from the pack's own files, and which: 'quests', 'lang', 'data', 'scripts', 'config',
  // 'guide'; `file` is where in the pack's folder.
  pack?: { mod: string; version: string; kind: string; origin?: string; file?: string }
}

// A crafting recipe as a grid of ingredient labels (null = empty slot).
export interface RecipeView {
  item: string
  count: number
  shapeless: boolean
  grid: (string | null)[][]
  totals: { label: string; count: number }[]
  // The item each ingredient label shows as its icon ("Any Planks" → "Oak Planks").
  iconItems: Record<string, string>
  // Game icons by ingredient label, and a picture of the crafted item (from the wiki).
  icons?: Record<string, string>
  picture?: WikiPicture
}

// A picture from a game's wiki: an area map, or the picture of a page's subject.
export interface WikiPicture {
  // The picture itself as a data: URL (GameMate downloads and checks it; windows never go online).
  src: string
  // What it shows, e.g. "Map of Forgotten Crossroads".
  caption: string
  // The picture's page on the wiki, which credits its source.
  url: string
  wiki: string
  kind: 'map' | 'picture'
}

// ── Chat ────────────────────────────────────────────────────────────────────────────────────

export type ChatRole = 'user' | 'assistant'

export interface AnsweredBy {
  provider: Engine
  model: string
  // Auto mode: why this AI was picked.
  reason?: string
}

// A message in a conversation with GameMate.
export interface ChatMessage {
  role: ChatRole
  content: string
  // Base64-encoded JPEG screenshots (no data: prefix).
  images?: string[]
  // Recipes GameMate looked up for this answer.
  recipes?: RecipeView[]
  // Wiki and mod pages the answer used.
  sources?: WikiSource[]
  // Pictures from those wikis (maps, the things the answer is about).
  pictures?: WikiPicture[]
  // Google's Search Suggestions (HTML), shown when the answer used a web search.
  searchSuggestions?: string
  // Which AI answered (assistant messages only).
  answeredBy?: AnsweredBy
}

// What the main window was showing, kept while GameMate runs so a window closed to the tray and
// opened again picks up where the player left off.
export interface MainWindowSession {
  // "Remind me later" on the first-start features screen lasts until GameMate restarts.
  featuresLater: boolean
  // The chat, without its screenshots.
  messages: ChatMessage[]
}

export interface CaptureSource {
  id: string
  name: string
  type: 'screen' | 'window'
}

export interface Screenshot {
  base64: string
  width: number
  height: number
}

// ── Models, voice and updates ───────────────────────────────────────────────────────────────

// An Ollama model and whether it can read screenshots.
export interface ModelInfo {
  name: string
  vision: boolean
}

// A model for GameMate's built-in engine, and whether it's downloaded.
export interface LocalModelStatus {
  id: string
  name: string
  // Short tier name, e.g. "Fast".
  label: string
  description: string
  // 'all': the main model (answers, screenshots, comments). 'commentary': the comment writer.
  // 'killfeed': the text reader for shooters' kill feeds.
  job: 'all' | 'commentary' | 'killfeed'
  sizeMb: number
  installed: boolean
  // 0-1 while downloading, otherwise null.
  progress: number | null
  error: string | null
}

export interface SpeechModelStatus {
  id: SpeechModelId
  // Speech recognition ('listen') or GameMate's voice ('speak').
  kind: 'listen' | 'speak'
  sizeMb: number
  installed: boolean
  // Only GameMate 0.1.3's English-only version of this speech model is on disk.
  englishOnly: boolean
  // The model to load: the installed one, the English-only one, or '' when neither is there.
  repo: string
  // 0-1 while downloading, otherwise null.
  progress: number | null
  error: string | null
}

// Supertonic's voices: five female, five male.
export const SUPERTONIC_VOICES = [
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'M1',
  'M2',
  'M3',
  'M4',
  'M5'
] as const
export type SupertonicVoice = (typeof SUPERTONIC_VOICES)[number]

// A request to speak with a natural voice (handled by the pop-up window). Kokoro's voice is
// one of its voice files ('ef_dora'), from kokoroVoiceId.
export type SayRequest = {
  text: string
  speed: number
  volume: number
  language: LanguageCode
} & ({ engine: 'kokoro'; voice: string } | { engine: 'supertonic'; voice: SupertonicVoice })

// What one GameMate version changed, as published with it (newest first in a list).
export interface ReleaseNotes {
  version: string
  markdown: string
  // The language the notes are in: the player's, or English when they aren't translated.
  language: string
}

// Why the last update check or download didn't work.
//   offline: GitHub couldn't be reached; rateLimited: GitHub asked GameMate to wait;
//   check / download: another failure; corrupt: the download didn't match the published
//   checksum (or signature) and was thrown away.
export type UpdateProblem = 'offline' | 'rateLimited' | 'check' | 'download' | 'corrupt'

export interface UpdateState {
  // 'dev' when running from source (no updates); 'store' when installed from the Microsoft Store,
  // which updates GameMate itself. 'available': a newer version was found and isn't
  // downloaded yet; 'ready': it's downloaded and verified, and installs on restart.
  status:
    'dev' | 'store' | 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'
  // The installed version.
  version: string
  // The newest published version, when it's newer than the installed one; its release's title
  // ("GameMate 0.6.0"), date (ISO) and page.
  latest?: string
  releaseName?: string
  releaseDate?: string
  releaseUrl?: string
  // The notes of every version after the installed one up to `latest`, newest first. Missing
  // while they're being fetched.
  notes?: ReleaseNotes[]
  // While downloading: 0 to 1, and bytes.
  progress?: number
  transferred?: number
  total?: number
  problem?: UpdateProblem
  // When GameMate last reached GitHub to check (ms since 1970), also from earlier runs.
  checkedAt?: number
  // The player closed the notice for this version (for its current stage: found or downloaded).
  dismissed?: boolean
}

// ── Companion ───────────────────────────────────────────────────────────────────────────────

export const EVENT_TYPES = [
  'none',
  'hostile_mob',
  'low_health',
  'death',
  'dark_area',
  'discovery',
  'other',
  'kill',
  'assist',
  'headshot',
  'multikill',
  'kill_streak',
  'fight_won',
  'clutch',
  'ace',
  'last_alive',
  'clutch_lost',
  'recovery',
  'teammate_saved',
  'team_wipe',
  'objective_won',
  'objective_lost',
  'objective_contested',
  'bomb_planted',
  'bomb_defused',
  'round_won',
  'round_lost',
  'match_point',
  'comeback',
  'win_streak',
  'loss_streak',
  'victory',
  'defeat',
  'milestone',
  'boss_encounter',
  'area_entered',
  'close_call_survived',
  'new_area_after_deaths',
  // Apex Legends (src/main/companion/apexReading.ts).
  'shield_break',
  'knock',
  'multi_knock',
  'teammate_down',
  'player_knocked',
  'third_party',
  'banner_recovered',
  'ring_closing',
  'final_squads',
  'kill_leader',
  'chaotic_fight_victory',
  'player_shield_broken',
  'heavy_damage',
  'shields_restored',
  'teammate_revived',
  'teammate_respawned',
  'successful_escape',
  // Rocket League, from its Stats API (src/main/companion/rocketReading.ts).
  'goal_scored',
  'goal_assist',
  'teammate_goal',
  'goal_conceded',
  'save',
  'epic_save',
  'defensive_stand',
  'demolition',
  'demolished',
  'crossbar_hit',
  'overtime_started',
  'final_seconds',
  // Rocket League: the player's own stats the game names (Stats API or the popups on screen).
  'shot_on_goal',
  'ball_centered',
  'ball_cleared',
  'first_touch',
  'mechanic'
] as const
export type EventType = (typeof EVENT_TYPES)[number]

export interface ObservedEvent {
  id: string
  time: number
  type: Exclude<EventType, 'none'>
  importance: number
  description: string
  comment: string
  // Whether GameMate showed the comment to the player.
  spoken: boolean
}

export type CompanionStatus =
  | 'off'
  | 'paused'
  | 'no-model'
  | 'needs-consent'
  | 'waiting-for-game'
  | 'watching'
  | 'analyzing'
  | 'blocked-by-fullscreen'

export interface CompanionState {
  status: CompanionStatus
  game: string | null
  paused: boolean
  events: ObservedEvent[]
}

export interface AppInfo {
  shortcut: string
  shortcutRegistered: boolean
  voiceShortcut: string
  voiceShortcutRegistered: boolean
}

// What the comment pop-up window streams to measure the game's screen: a window or display
// source, streamed at up to maxWidth x maxHeight, measured `fps` times a second at `width` wide.
// Only the `crop` part of each picture (the game's client area, as fractions) is measured and
// grabbed, so a title bar or borders don't shift where things are.
export interface ScreenStart {
  sourceId: string
  fps: number
  width: number
  maxWidth: number
  maxHeight: number
  crop: { x: number; y: number; width: number; height: number }
}

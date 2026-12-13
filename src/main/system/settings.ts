// User settings shared by the main window and the floating window, saved to userData.
import { app, BrowserWindow } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import { isListenModelId, isSpeechModelInstalled } from '../voice/voiceModels'
import { migrateVoiceEngine } from '../voice/migrate'
import { isLocalModelId, LOCAL_MODELS } from '../ai/localModels'
import type { SavedGame } from '../games/catalog'
import { existsSync } from 'fs'
import { DEFAULT_SHORTCUT, DEFAULT_VOICE_SHORTCUT, isValidShortcut } from '../../shared/shortcuts'
import { isLanguageCode, languageInfo } from '../../shared/languages'
import { isKokoroVoice } from '../../shared/voices'
import {
  capabilitiesOf,
  CLOUD_PROVIDERS,
  isCloudProvider,
  providerAllowed,
  PROVIDERS,
  type Capabilities,
  type CloudProvider,
  type ProviderSettings
} from '../../shared/providers'
import { APP_VERSION } from '../../shared/version'
import { DEFAULT_FREE_MODELS_AFTER, isFreeModelsAfter } from '../../shared/idle'
import {
  COMPANION_MODES,
  COMMENTARY_FREQUENCIES,
  COMMENTARY_CATEGORIES,
  COMMENTARY_HUMOR_LEVELS,
  REACTION_INTENSITIES,
  SPEAK_ANSWERS,
  SUPERTONIC_VOICES,
  VOICE_ENGINES,
  ENGINES,
  LOCAL_BACKENDS,
  ANSWER_ENGINES,
  TERMS_VERSION
} from '../../shared/types'
import type {
  CompanionMode,
  CommentaryCategories,
  CommentaryFrequency,
  CommentaryHumor,
  ReactionIntensity,
  SpeakAnswers,
  SupertonicVoice,
  VoiceEngine,
  Engine,
  LocalBackend,
  AnswerEngine,
  Settings
} from '../../shared/types'
export {
  COMPANION_MODES,
  COMMENTARY_FREQUENCIES,
  SPEAK_ANSWERS,
  VOICE_ENGINES,
  ENGINES,
  LOCAL_BACKENDS,
  ANSWER_ENGINES,
  TERMS_VERSION
}
export type {
  CompanionMode,
  CommentaryFrequency,
  SpeakAnswers,
  VoiceEngine,
  Engine,
  LocalBackend,
  AnswerEngine,
  Settings
}

const ALL_CATEGORIES = Object.fromEntries(
  COMMENTARY_CATEGORIES.map((category) => [category, true])
) as CommentaryCategories

const providerOff = (id: CloudProvider): ProviderSettings => ({
  consent: false,
  enabled: false,
  model: '',
  capabilities: capabilitiesOf(id, '')
})

const DEFAULTS: Settings = {
  // New players get the built-in engine: no other install needed.
  localBackend: 'builtin',
  builtinModel: LOCAL_MODELS[0].id,
  // Most gaming PCs have little graphics memory to spare beside a game.
  saveGraphicsMemory: true,
  // Models leave memory soon after use: GameMate runs beside games.
  freeModelsAfter: DEFAULT_FREE_MODELS_AFTER,
  model: '',
  overlayScreenshot: true,
  answersAloudOnly: false,
  // Watching the screen is opt-in.
  companionMode: 'on-demand',
  commentaryFrequency: 'normal',
  commentaryIntensity: 'normal',
  commentaryHumor: 'light',
  commentaryCategories: ALL_CATEGORIES,
  commentaryTactics: true,
  commentaryPlayerNames: '',
  showComments: true,
  hideCommentsInFullscreen: false,
  voiceInput: false,
  speechModel: 'accurate',
  speakAnswers: 'voice',
  speakComments: false,
  voiceEngine: 'kokoro',
  kokoroVoice: 'af_heart',
  naturalVoice: 'F1',
  voiceVolume: 1,
  voiceRate: 1,
  voiceNoticeShown: false,
  lastSeenVersion: '',
  // Everything stays local until the player chooses otherwise.
  answersEngine: 'local',
  commentaryEngine: 'local',
  // Turned on when the player downloads the comment writer.
  commentaryModel: false,
  providers: Object.fromEntries(
    CLOUD_PROVIDERS.map((id) => [id, providerOff(id)])
  ) as Settings['providers'],
  providerOrder: [...CLOUD_PROVIDERS],
  webLookup: false,
  // Part of online lookups: read games' official news and patch notes too.
  officialLookups: true,
  webSearch: false,
  // Off until the player turns it on: DuckDuckGo's terms don't say whether apps may use it.
  keylessSearch: false,
  detailedAnswers: false,
  language: '',
  termsVersion: 0,
  termsAcceptedAt: '',
  consents: {},
  closeToTray: true,
  featureChoices: 'ask',
  chatScreenshot: false,
  autoUpdate: true,
  autoDownloadUpdates: false,
  shortcut: DEFAULT_SHORTCUT,
  voiceShortcut: DEFAULT_VOICE_SHORTCUT,
  deviceConsent: false,
  currentGame: 'minecraft',
  autoDetectGame: true,
  games: [],
  minecraftModpack: 'auto',
  // Part of finding games: read the modpack's mod files on this PC (nothing is sent).
  modpackIndex: true
}

const listeners: ((settings: Settings) => void)[] = []

// Lets main-process modules (e.g. the observer) react to setting changes.
export function onSettingsChanged(listener: (settings: Settings) => void): void {
  listeners.push(listener)
}

const installedVoices = (): Record<'kokoro' | 'supertonic', boolean> => ({
  kokoro: isSpeechModelInstalled('kokoro'),
  supertonic: isSpeechModelInstalled('supertonic')
})

const file = (): string => join(app.getPath('userData'), 'settings.json')
let current: Settings | null = null

// From GameMate 0.5.2 or earlier, which knew only Gemini.
interface GeminiOnly {
  geminiConsent?: boolean
  geminiModel?: string
}

// The saved online AIs, one by one, so a provider added later starts switched off.
function savedProviders(saved: Partial<Settings> & GeminiOnly): Settings['providers'] {
  const before =
    saved.providers === undefined && saved.geminiConsent === true
      ? { gemini: { consent: true, enabled: true, model: saved.geminiModel ?? '' } }
      : undefined
  return changedProviders(DEFAULTS.providers, saved.providers ?? before)
}

// The player's order, with every provider in it once.
const fullOrder = (order: unknown): CloudProvider[] => [
  ...new Set([...(Array.isArray(order) ? order.filter(isCloudProvider) : []), ...CLOUD_PROVIDERS])
]

// Applies a change to some of the online AIs. Without consent a provider is off and forgotten;
// giving it turns the provider on.
function changedProviders(now: Settings['providers'], patch: unknown): Settings['providers'] {
  if (typeof patch !== 'object' || patch === null) return now
  const next = { ...now }
  for (const id of CLOUD_PROVIDERS) {
    const change = (patch as Record<string, unknown>)[id]
    if (typeof change !== 'object' || change === null) continue
    const p = change as Record<string, unknown>
    const consent = typeof p.consent === 'boolean' ? p.consent : now[id].consent
    if (!consent) {
      next[id] = providerOff(id)
      continue
    }
    const model =
      typeof p.model === 'string' && PROVIDERS[id].modelPattern.test(p.model)
        ? p.model.slice(0, 150)
        : now[id].model
    next[id] = {
      consent,
      enabled: typeof p.enabled === 'boolean' ? p.enabled : now[id].enabled || !now[id].consent,
      model,
      capabilities:
        savedCapabilities(p.capabilities) ??
        (model === now[id].model ? now[id].capabilities : capabilitiesOf(id, model))
    }
  }
  return next
}

function savedCapabilities(value: unknown): Capabilities | null {
  if (typeof value !== 'object' || value === null) return null
  const c = value as Record<string, unknown>
  const { vision, tools, jsonSchema, streaming } = c
  return typeof vision === 'boolean' &&
    typeof tools === 'boolean' &&
    typeof jsonSchema === 'boolean' &&
    typeof streaming === 'boolean'
    ? { vision, tools, jsonSchema, streaming }
    : null
}

export function getSettings(): Settings {
  if (!current) {
    try {
      const saved = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Settings> & GeminiOnly
      current = {
        ...DEFAULTS,
        ...saved,
        commentaryCategories: { ...ALL_CATEGORIES, ...saved.commentaryCategories },
        providers: savedProviders(saved),
        providerOrder: fullOrder(saved.providerOrder)
      }
      delete (current as Settings & GeminiOnly).geminiConsent
      delete (current as Settings & GeminiOnly).geminiModel
      // From before GameMate recorded consent dates: the consent stands, its date is unknown.
      current.consents = {
        ...(current.providers.gemini.consent ? { gemini: '' } : {}),
        ...(current.deviceConsent ? { games: '' } : {}),
        ...(current.webLookup ? { lookups: '' } : {}),
        ...(current.webSearch ? { search: '' } : {}),
        ...saved.consents
      }
      // A wait GameMate no longer offers (or a hand-edited one) becomes the default.
      if (!isFreeModelsAfter(current.freeModelsAfter)) {
        current.freeModelsAfter = DEFAULT_FREE_MODELS_AFTER
      }
      // A language GameMate no longer offers becomes English; never chosen stays unchosen.
      if (current.language !== '' && !isLanguageCode(current.language)) current.language = 'en'
      // Players who set GameMate up with Ollama before the built-in engine existed keep it.
      if (saved.localBackend === undefined && saved.model) current.localBackend = 'ollama'
      // Players who already accepted the Terms before this screen existed aren't asked again.
      if (saved.featureChoices === undefined) {
        current.featureChoices = (saved.termsVersion ?? 0) > 0 ? 'answered' : 'ask'
      }
      // Windows voices are gone: Kokoro or Supertonic, whichever speaks the language (one
      // already downloaded first). Runs at every launch, so a voice the player chose is kept.
      current.voiceEngine = migrateVoiceEngine(
        saved.voiceEngine,
        current.language || 'en',
        installedVoices()
      )
      // Kokoro's female or male voice (as earlier builds saved it) becomes its usual voice.
      if (!isKokoroVoice(current.kokoroVoice)) {
        current.kokoroVoice = current.kokoroVoice === 'male' ? 'am_michael' : 'af_heart'
      }
      delete (current as Settings & { voiceName?: string }).voiceName
      // Saved by 0.3.0 or earlier, which had no patch notes: a player who used it sees this
      // version's; one who never got past the first start has nothing to compare with.
      if (saved.lastSeenVersion === undefined) {
        current.lastSeenVersion = (saved.termsVersion ?? 0) > 0 ? '0.3.0' : APP_VERSION
      }
    } catch {
      // A new install: this version's notes describe nothing the player knew before.
      current = { ...DEFAULTS, lastSeenVersion: APP_VERSION }
    }
  }
  return current
}

// Renderer input is untrusted: only accept known keys with the right types.
const MAX_PLAYER_NAMES = 120

export function updateSettings(patch: unknown): Settings {
  if (typeof patch !== 'object' || patch === null) throw new Error('Invalid settings.')
  const p = patch as Record<string, unknown>
  const next = { ...getSettings() }
  if (LOCAL_BACKENDS.includes(p.localBackend as LocalBackend)) {
    next.localBackend = p.localBackend as LocalBackend
  }
  if (isLocalModelId(p.builtinModel)) next.builtinModel = p.builtinModel
  if (typeof p.saveGraphicsMemory === 'boolean') next.saveGraphicsMemory = p.saveGraphicsMemory
  if (isFreeModelsAfter(p.freeModelsAfter)) next.freeModelsAfter = p.freeModelsAfter
  if (typeof p.model === 'string') next.model = p.model.slice(0, 200)
  if (typeof p.overlayScreenshot === 'boolean') next.overlayScreenshot = p.overlayScreenshot
  if (typeof p.answersAloudOnly === 'boolean') next.answersAloudOnly = p.answersAloudOnly
  if (COMPANION_MODES.includes(p.companionMode as CompanionMode)) {
    next.companionMode = p.companionMode as CompanionMode
  }
  if (COMMENTARY_FREQUENCIES.includes(p.commentaryFrequency as CommentaryFrequency)) {
    next.commentaryFrequency = p.commentaryFrequency as CommentaryFrequency
  }
  if (REACTION_INTENSITIES.includes(p.commentaryIntensity as ReactionIntensity)) {
    next.commentaryIntensity = p.commentaryIntensity as ReactionIntensity
  }
  if (COMMENTARY_HUMOR_LEVELS.includes(p.commentaryHumor as CommentaryHumor)) {
    next.commentaryHumor = p.commentaryHumor as CommentaryHumor
  }
  if (typeof p.commentaryCategories === 'object' && p.commentaryCategories !== null) {
    const changes = p.commentaryCategories as Record<string, unknown>
    next.commentaryCategories = { ...next.commentaryCategories }
    for (const category of COMMENTARY_CATEGORIES) {
      const value = changes[category]
      if (typeof value === 'boolean') next.commentaryCategories[category] = value
    }
  }
  if (typeof p.commentaryTactics === 'boolean') next.commentaryTactics = p.commentaryTactics
  if (typeof p.commentaryPlayerNames === 'string') {
    next.commentaryPlayerNames = p.commentaryPlayerNames
      .replace(/\p{Cc}+/gu, ' ')
      .trim()
      .slice(0, MAX_PLAYER_NAMES)
  }
  if (typeof p.showComments === 'boolean') next.showComments = p.showComments
  if (typeof p.hideCommentsInFullscreen === 'boolean') {
    next.hideCommentsInFullscreen = p.hideCommentsInFullscreen
  }
  if (typeof p.voiceInput === 'boolean') next.voiceInput = p.voiceInput
  if (isListenModelId(p.speechModel)) next.speechModel = p.speechModel
  if (SPEAK_ANSWERS.includes(p.speakAnswers as SpeakAnswers)) {
    next.speakAnswers = p.speakAnswers as SpeakAnswers
  }
  if (typeof p.speakComments === 'boolean') next.speakComments = p.speakComments
  // A comment has to reach the player somehow.
  if (!next.speakComments) next.showComments = true
  if (VOICE_ENGINES.includes(p.voiceEngine as VoiceEngine))
    next.voiceEngine = p.voiceEngine as VoiceEngine
  if (isKokoroVoice(p.kokoroVoice)) next.kokoroVoice = p.kokoroVoice
  if (SUPERTONIC_VOICES.includes(p.naturalVoice as SupertonicVoice)) {
    next.naturalVoice = p.naturalVoice as SupertonicVoice
  }
  const num = (v: unknown, min: number, max: number): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null
  next.voiceVolume = num(p.voiceVolume, 0, 1) ?? next.voiceVolume
  next.voiceRate = num(p.voiceRate, 0.5, 2) ?? next.voiceRate
  if (typeof p.voiceNoticeShown === 'boolean') next.voiceNoticeShown = p.voiceNoticeShown
  if (typeof p.lastSeenVersion === 'string' && /^\d+\.\d+\.\d+$/.test(p.lastSeenVersion)) {
    next.lastSeenVersion = p.lastSeenVersion
  }
  if (ANSWER_ENGINES.includes(p.answersEngine as AnswerEngine)) {
    next.answersEngine = p.answersEngine as AnswerEngine
  }
  if (ENGINES.includes(p.commentaryEngine as Engine)) {
    next.commentaryEngine = p.commentaryEngine as Engine
  }
  if (typeof p.commentaryModel === 'boolean') next.commentaryModel = p.commentaryModel
  next.providers = changedProviders(next.providers, p.providers)
  if (Array.isArray(p.providerOrder)) next.providerOrder = fullOrder(p.providerOrder)
  if (isLanguageCode(p.language)) {
    // The first language chosen (on a first start, or after updating from a GameMate without
    // languages) comes with a voice that speaks it, unless the voice was chosen with it.
    // Later changes keep the voice; the settings say when it can't speak the language.
    const voices = languageInfo(p.language).voices
    if (next.language === '' && p.voiceEngine === undefined && !voices.includes(next.voiceEngine)) {
      next.voiceEngine = migrateVoiceEngine(undefined, p.language, installedVoices())
    }
    next.language = p.language
  }
  if (typeof p.webLookup === 'boolean') next.webLookup = p.webLookup
  if (typeof p.webSearch === 'boolean') next.webSearch = p.webSearch
  if (typeof p.keylessSearch === 'boolean') next.keylessSearch = p.keylessSearch
  if (typeof p.officialLookups === 'boolean') next.officialLookups = p.officialLookups
  if (typeof p.detailedAnswers === 'boolean') next.detailedAnswers = p.detailedAnswers
  if (typeof p.closeToTray === 'boolean') next.closeToTray = p.closeToTray
  // The screen can be answered, never reopened from a page.
  if (p.featureChoices === 'answered') next.featureChoices = 'answered'
  if (typeof p.chatScreenshot === 'boolean') next.chatScreenshot = p.chatScreenshot
  if (typeof p.deviceConsent === 'boolean') next.deviceConsent = p.deviceConsent
  if (typeof p.autoUpdate === 'boolean') next.autoUpdate = p.autoUpdate
  if (typeof p.autoDownloadUpdates === 'boolean') next.autoDownloadUpdates = p.autoDownloadUpdates
  if (isValidShortcut(p.shortcut)) next.shortcut = p.shortcut
  if (isValidShortcut(p.voiceShortcut)) next.voiceShortcut = p.voiceShortcut
  // The two shortcuts must differ; a change that makes them equal is ignored.
  if (next.shortcut === next.voiceShortcut) {
    next.shortcut = getSettings().shortcut
    next.voiceShortcut = getSettings().voiceShortcut
  }
  if (
    typeof p.currentGame === 'string' &&
    (p.currentGame === 'minecraft' || next.games.some((g) => g.id === p.currentGame))
  ) {
    next.currentGame = p.currentGame
  }
  if (typeof p.autoDetectGame === 'boolean') next.autoDetectGame = p.autoDetectGame
  if (
    typeof p.minecraftModpack === 'string' &&
    (p.minecraftModpack === 'auto' ||
      p.minecraftModpack === '' ||
      (p.minecraftModpack.length < 400 && existsSync(p.minecraftModpack)))
  ) {
    next.minecraftModpack = p.minecraftModpack
  }
  if (typeof p.modpackIndex === 'boolean') next.modpackIndex = p.modpackIndex
  // Taking back consent forgets everything GameMate found on this PC.
  if (!next.deviceConsent) {
    next.games = []
    next.currentGame = 'minecraft'
    next.minecraftModpack = 'auto'
  }
  // Nothing goes to an online AI the player hasn't agreed to, or has switched off.
  const allowed = (id: CloudProvider): boolean => providerAllowed(next, id)
  if (isCloudProvider(next.answersEngine) && !allowed(next.answersEngine)) {
    next.answersEngine = 'local'
  }
  if (next.answersEngine === 'auto' && !CLOUD_PROVIDERS.some(allowed)) next.answersEngine = 'local'
  if (isCloudProvider(next.commentaryEngine) && !allowed(next.commentaryEngine)) {
    next.commentaryEngine = 'local'
  }
  // Google searches go through Gemini.
  if (!allowed('gemini')) next.webSearch = false
  next.consents = consentDates(next)

  save(next)
  return next
}

// Records when each optional consent is given, and forgets the date when it is withdrawn.
function consentDates(next: Settings): Settings['consents'] {
  const now = new Date().toISOString()
  const date = (on: boolean, was: string | undefined): string | undefined =>
    on ? (was ?? now) : undefined
  const dates = {
    gemini: date(next.providers.gemini.consent, next.consents.gemini),
    openai: date(next.providers.openai.consent, next.consents.openai),
    openrouter: date(next.providers.openrouter.consent, next.consents.openrouter),
    games: date(next.deviceConsent, next.consents.games),
    lookups: date(next.webLookup, next.consents.lookups),
    search: date(next.webSearch, next.consents.search),
    keyless: date(next.webLookup && next.keylessSearch, next.consents.keyless)
  }
  return Object.fromEntries(Object.entries(dates).filter(([, d]) => d !== undefined))
}

// Whether the player has accepted the current Terms of Use. Until then GameMate doesn't go
// online or look at anything on the PC.
export function termsAccepted(settings: Settings = getSettings()): boolean {
  return settings.termsVersion >= TERMS_VERSION
}

export function acceptTerms(): Settings {
  const next = {
    ...getSettings(),
    termsVersion: TERMS_VERSION,
    termsAcceptedAt: new Date().toISOString()
  }
  save(next)
  return next
}

// Withdrawing acceptance closes GameMate to use until the player accepts again. Optional consents
// stay as they were, since they only matter while GameMate is in use.
export function withdrawTerms(): Settings {
  const next = { ...getSettings(), termsVersion: 0, termsAcceptedAt: '' }
  save(next)
  return next
}

// Found and added games come from the main process (which checks them), never straight from a page.
export function setGames(games: SavedGame[]): Settings {
  const next = { ...getSettings(), games }
  if (next.currentGame !== 'minecraft' && !games.some((g) => g.id === next.currentGame)) {
    next.currentGame = 'minecraft'
  }
  save(next)
  return next
}

// Back to the defaults (used by "Delete my data").
export function resetSettings(): Settings {
  save({ ...DEFAULTS })
  return { ...DEFAULTS }
}

// Sliders and typing change settings many times a second; they are written to disk shortly
// after the last change, and right away when GameMate quits.
const WRITE_DELAY_MS = 500
let writeTimer: NodeJS.Timeout | null = null

// Writes the settings now. A temporary file is renamed over the old one, so a crash mid-write
// can't leave a half-written settings file behind.
export function flushSettings(): void {
  if (writeTimer) clearTimeout(writeTimer)
  writeTimer = null
  if (!current) return
  try {
    const temp = `${file()}.tmp`
    writeFileSync(temp, JSON.stringify(current, null, 2))
    renameSync(temp, file())
  } catch (error) {
    console.error('Could not save settings', error)
  }
}

function save(next: Settings): void {
  current = next
  if (writeTimer) clearTimeout(writeTimer)
  writeTimer = setTimeout(flushSettings, WRITE_DELAY_MS)
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('settings:changed', next)
  for (const listener of listeners) listener(next)
}

// Picks the AI engines for a job from the player's settings: which one is asked first, in Auto mode
// decided per question, and which ones after it when it can't answer.
import { latestRecipeVersion } from '../games/current'
import { findMentionedItems } from '../games/minecraft'
import { chatCompletion, writeLine } from './llamaClient'
import { withCommentaryEngine, withEngine } from './llamaEngine'
import {
  COMMENTARY_MAX_TOKENS,
  COMMENTARY_RETRY_SAMPLING,
  COMMENTARY_SAMPLING,
  commentaryMessages
} from '../companion/commentaryFormat'
import type { LlmEngine } from './llm'
import { commentaryKind } from '../companion/gameVoice'
import { COMMENTARY_MODEL_ID, commentaryLoras, isLocalModelInstalled } from './localModels'
import { ollamaCanSee, preloadModel } from './ollamaClient'
import { decide } from './router'
import { getKey } from '../system/secrets'
import { getSettings, type Settings } from '../system/settings'
import { t } from '../system/i18n'
import { QuotaError, UnreachableError } from './errors'
import {
  isCloudProvider,
  providerAllowed,
  PROVIDERS,
  readyProviders,
  type Capabilities,
  type CloudProvider
} from '../../shared/providers'

export type Job = 'answers' | 'commentary'

const ALL: Capabilities = { vision: true, tools: true, jsonSchema: true, streaming: true }

// "On this PC": GameMate's built-in engine, or the player's own Ollama install.
function localEngine(): LlmEngine {
  const settings = getSettings()
  if (settings.localBackend === 'builtin') {
    if (!isLocalModelInstalled(settings.builtinModel)) {
      throw new Error(t('errors.ai.noLocalModel'))
    }
    // Every built-in model can see screenshots and call lookups.
    return {
      provider: 'builtin',
      providerId: 'builtin',
      model: settings.builtinModel,
      capabilities: ALL
    }
  }
  if (!settings.model) throw new Error(t('errors.ai.pickModel'))
  return {
    provider: 'ollama',
    providerId: 'ollama',
    model: settings.model,
    capabilities: { ...ALL, vision: ollamaCanSee(settings.model) }
  }
}

function cloudEngine(id: CloudProvider): LlmEngine {
  const settings = getSettings()
  const provider = PROVIDERS[id].name
  if (!providerAllowed(settings, id)) throw new Error(t('errors.cloud.turnOn', { provider }))
  const apiKey = getKey(id)
  if (!apiKey) throw new Error(t('errors.cloud.addKey', { provider }))
  const { model, capabilities } = settings.providers[id]
  if (!model) throw new Error(t('errors.cloud.pickModel', { provider }))
  return {
    provider: id === 'gemini' ? 'gemini' : 'openai',
    providerId: id,
    model,
    capabilities,
    apiKey,
    baseUrl: PROVIDERS[id].baseUrl
  }
}

function available(make: () => LlmEngine): LlmEngine | null {
  try {
    return make()
  } catch {
    return null
  }
}

// Starts loading the local model when the player opens GameMate, so it is ready by the time
// they have typed or said their question. Online AIs need no warming up.
export function warmUp(): void {
  if (isCloudProvider(getSettings().answersEngine)) return
  const engine = available(localEngine)
  if (!engine) return
  const loading =
    engine.provider === 'builtin'
      ? withEngine(engine.model, async () => {})
      : preloadModel(engine.model)
  loading.catch(() => undefined)
}

// Runs a model once right after it is downloaded: the graphics driver prepares its programs on
// the first run (which can take half a minute) and keeps them for later, so the player's first
// real question isn't slow.
export function primeModel(modelId: string): void {
  const filler = 'GameMate is a gaming companion. '.repeat(40)
  withEngine(modelId, (server) =>
    chatCompletion(
      server,
      [
        {
          role: 'user',
          content: `${filler}
Reply with just OK.`
        }
      ],
      { fast: true }
    )
  ).catch(() => undefined)
}

// Throws a message the player can act on when the chosen engine isn't set up yet, or can't do what
// the job needs. (Questions are handled by routeQuestion.)
export function engineFor(job: Job, needs: Partial<Capabilities> = {}): LlmEngine {
  const settings = getSettings()
  const chosen = job === 'answers' ? settings.answersEngine : settings.commentaryEngine
  const engine = isCloudProvider(chosen) ? cloudEngine(chosen) : localEngine()
  if (needs.vision && !engine.capabilities.vision) throw new Error(t('errors.ai.needsVision'))
  return engine
}

export function engineReady(job: Job): boolean {
  return available(() => engineFor(job)) !== null
}

// The fine-tuned comment writer writes the comments when the player turned it on, it is
// downloaded, comments are written on this PC, and they are in English (the only language it was
// trained in). Everything else, and any comment it can't write, stays with the main model.
export function commentaryWriterFor(
  settings: Pick<Settings, 'commentaryModel' | 'commentaryEngine' | 'language'>,
  installed: (id: string) => boolean = isLocalModelInstalled
): string | null {
  if (!settings.commentaryModel || settings.commentaryEngine !== 'local') return null
  if ((settings.language || 'en') !== 'en') return null
  return installed(COMMENTARY_MODEL_ID) ? COMMENTARY_MODEL_ID : null
}

// One comment from the comment writer, called the way it was trained (commentaryFormat.ts), with
// the fine-tuning for the kind of game the comment is about.
export function writeComment(modelId: string, prompt: string): Promise<string> {
  const { game, system, user, retry } = commentaryMessages(prompt)
  return withCommentaryEngine(modelId, (server) =>
    writeLine(
      server,
      [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      {
        ...(retry ? COMMENTARY_RETRY_SAMPLING : COMMENTARY_SAMPLING),
        lora: commentaryLoras(commentaryKind(game))
      },
      COMMENTARY_MAX_TOKENS
    )
  )
}

// Starts the comment writer once right after it is downloaded, for the same reason as
// primeModel: the first start prepares the graphics driver's programs.
export function primeCommentaryModel(modelId: string): void {
  withCommentaryEngine(modelId, async () => {}).catch(() => undefined)
}

export interface Route {
  engine: LlmEngine
  // The engines to ask after it, in order, when it can't be reached or is out of quota.
  fallbacks: LlmEngine[]
  // Short, player-facing reason for the choice, when the player didn't make it.
  reason?: string
}

// Engines that said "too many requests" (or are out of credit) are asked last until then, but
// never for long: the player may have raised the limit or added credit.
const MAX_REST_MS = 15 * 60_000
const resting = new Map<string, number>()
const restKey = (engine: LlmEngine): string => `${engine.providerId}:${engine.model}`
const isResting = (engine: LlmEngine): boolean => (resting.get(restKey(engine)) ?? 0) > Date.now()

export function noteFailure(engine: LlmEngine, error: unknown): void {
  if (!(error instanceof QuotaError)) return
  resting.set(restKey(engine), Math.min(error.until, Date.now() + MAX_REST_MS))
}

// A new key or model choice gets a fresh start.
export function clearRests(): void {
  resting.clear()
}

const engineName = (engine: LlmEngine): string =>
  isCloudProvider(engine.providerId) ? PROVIDERS[engine.providerId].name : engine.model

// The engines that can answer the question, in the order they are asked. "On this PC" never goes
// online; otherwise the online AIs come in the player's order and the one on this PC last, except
// in Auto mode, where it takes the quick questions first.
export function routeQuestion(question: string, hasImages: boolean, messages: number): Route {
  const settings = getSettings()
  const chosen = settings.answersEngine
  const local = available(localEngine)
  const online = readyProviders(settings)
    .map((id) => available(() => cloudEngine(id)))
    .filter((engine) => engine !== null)

  let order: LlmEngine[]
  let reason: string | undefined
  if (isCloudProvider(chosen)) {
    // Not set up any more (no key or model): the player is told, rather than another AI asked.
    const first = cloudEngine(chosen)
    order = [first, ...online.filter((e) => e.providerId !== chosen), ...(local ? [local] : [])]
  } else if (chosen === 'auto' && online.length) {
    const decision = decide({
      question,
      hasImages,
      messages,
      mentionsItem: findMentionedItems(latestRecipeVersion(), question).length > 0
    })
    order = !local ? online : decision.cloud ? [...online, local] : [local, ...online]
    reason = local ? t(`answers.reason.${decision.reason}`) : t('answers.reason.noLocalModel')
  } else {
    order = [localEngine()]
    if (chosen === 'auto') reason = t('answers.reason.onlineNotSetUp')
  }

  const fit = hasImages ? order.filter((e) => e.capabilities.vision) : order
  if (!fit.length) throw new Error(t('errors.ai.needsVision'))
  const [engine, ...fallbacks] = [
    ...fit.filter((e) => !isResting(e)),
    ...fit.filter((e) => isResting(e))
  ]
  // Why the AI the player chose isn't the one answering.
  if (chosen !== 'auto' && engine !== order[0]) {
    const provider = engineName(order[0])
    reason = t(
      fit.includes(order[0]) ? 'answers.reason.cloudUnreachable' : 'answers.reason.cantSee',
      {
        provider
      }
    )
  }
  return { engine, fallbacks, reason }
}

// Why another AI answers instead of this one.
const unreachableReason = (engine: LlmEngine): string =>
  isCloudProvider(engine.providerId)
    ? t('answers.reason.cloudUnreachable', { provider: engineName(engine) })
    : t('answers.reason.localUnreachable')

// Errors where trying the next engine makes sense (offline, limits, timeouts),
// as opposed to e.g. a rejected key the player has to fix.
export function isUnreachable(error: unknown): boolean {
  if (error instanceof UnreachableError) return true
  // Network failures that reach here without a GameMate message.
  const message = error instanceof Error ? error.message : String(error)
  return /ECONNREFUSED|fetch failed/i.test(message)
}

// Asks the engines in order until one answers. Only an engine that can't be reached hands over to
// the next: a rejected key or ■ ends it.
export async function askInOrder<T>(
  route: Route,
  ask: (engine: LlmEngine, reason?: string) => Promise<T>,
  { signal, onNext }: { signal?: AbortSignal; onNext?: () => void } = {}
): Promise<T> {
  let { engine, reason } = route
  for (const next of [...route.fallbacks, null]) {
    try {
      return await ask(engine, reason)
    } catch (error) {
      noteFailure(engine, error)
      if (!next || signal?.aborted || !isUnreachable(error)) throw error
      // What was written so far is cleared.
      onNext?.()
      reason = unreachableReason(engine)
      engine = next
    }
  }
  throw new Error('No AI to ask.')
}

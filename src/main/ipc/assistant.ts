// Questions to GameMate's AI.
import { ask, type AssistantReply } from '../ai/assistant'
import { askInOrder, routeQuestion } from '../ai/engines'
import { allGames, currentGame, gameContext, mentionedGame } from '../games/current'
import { indexAllowed, searchModpack } from '../games/mods/service'
import type { LlmEngine } from '../ai/llm'
import { listModels, type ChatMessage } from '../ai/ollamaClient'
import { recentObservations } from '../companion/observer'
import { handle } from '../system/security'
import { getKey } from '../system/secrets'
import { getSettings } from '../system/settings'
import { endAnswer, startAnswer, stopAnswer } from '../ai/stop'
import { withLatestScreenshotOnly } from '../../shared/chat'
import { resolveFollowUp } from '../search/followUp'
import { providerReady } from '../../shared/providers'

const VALID_ROLES = new Set(['user', 'assistant'])
const MAX_IMAGE_BASE64_LENGTH = 10 * 1024 * 1024
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/

function isImageList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 4 &&
    value.every(
      (img) =>
        typeof img === 'string' && img.length <= MAX_IMAGE_BASE64_LENGTH && BASE64_PATTERN.test(img)
    )
  )
}

// Renderer input is untrusted: check its shape and keep only known fields.
function parseChatMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) throw new Error('Invalid chat messages.')
  return value.map((m) => {
    if (
      typeof m !== 'object' ||
      m === null ||
      !VALID_ROLES.has(m.role) ||
      typeof m.content !== 'string' ||
      (m.images !== undefined && !isImageList(m.images))
    ) {
      throw new Error('Invalid chat messages.')
    }
    return { role: m.role, content: m.content, ...(m.images ? { images: m.images } : {}) }
  })
}

export function registerAssistantHandlers(): void {
  handle('ollama:list-models', () => listModels())

  handle('assistant:ask', async (event, messages: unknown, requestId: unknown, stream: unknown) => {
    const history = withLatestScreenshotOnly(parseChatMessages(messages))
    if (typeof requestId !== 'number') throw new Error('Invalid request.')
    // The answer is shown while it is written, when the window asked for that.
    const onText =
      stream === true
        ? (text: string): void => {
            if (!event.sender.isDestroyed()) event.sender.send('assistant:text', requestId, text)
          }
        : undefined
    // The player can stop it with ■ (assistant:stop).
    const key = `${event.sender.id}:${requestId}`
    const signal = startAnswer(key)
    try {
      return await answerQuestion(history, onText, signal)
    } finally {
      endAnswer(key)
    }
  })

  handle('assistant:stop', (event, requestId: unknown) => {
    if (typeof requestId === 'number') stopAnswer(`${event.sender.id}:${requestId}`)
  })
}

async function answerQuestion(
  history: ChatMessage[],
  onText: ((text: string) => void) | undefined,
  signal: AbortSignal
): Promise<AssistantReply> {
  const settings = getSettings()
  const { webLookup, officialLookups, detailedAnswers, webSearch, keylessSearch, language } =
    settings
  // Google searches go through Gemini, whichever AI answers: only with the player's consents, key
  // and model.
  const apiKey = webSearch && providerReady(settings, 'gemini') ? getKey('gemini') : null
  const search = apiKey ? { apiKey, model: settings.providers.gemini.model } : undefined
  // A follow-up ("and how do I craft it?") goes to the game and the AI its whole question would.
  const { question } = resolveFollowUp(history, {
    gameName: currentGame().name,
    gameIn: (text) => mentionedGame(text)?.name ?? null
  })
  const game = await gameContext(question)
  const modpack = game.minecraft?.modpack ?? null
  const last = history.at(-1)
  const route = routeQuestion(question, Boolean(last?.images?.length), history.length)
  const askWith = async (engine: LlmEngine, reason?: string): Promise<AssistantReply> => {
    // Logs how it went, never what was asked.
    const what = `${engine.providerId} ${engine.model}`
    const started = Date.now()
    const reply = await ask(
      {
        engine,
        game,
        webLookup,
        officialLookups,
        keylessSearch,
        language: language || 'en',
        detailed: detailedAnswers,
        search,
        observations: recentObservations(),
        library: allGames().map((g) => ({ id: g.id, name: g.name, wiki: g.wiki })),
        ...(modpack && indexAllowed()
          ? {
              modpackSearch: (query: string, stop?: AbortSignal) =>
                searchModpack(modpack.path, query, { signal: stop, webLookup })
            }
          : {}),
        onText,
        signal
      },
      history
    ).catch((error: unknown) => {
      console.warn(`Answer by ${what} failed:`, error instanceof Error ? error.message : error)
      throw error
    })
    console.info(`Answered by ${what} in ${((Date.now() - started) / 1000).toFixed(1)} s`)
    return reply.answeredBy ? { ...reply, answeredBy: { ...reply.answeredBy, reason } } : reply
  }
  return askInOrder(route, askWith, { signal, onNext: () => onText?.('') })
}

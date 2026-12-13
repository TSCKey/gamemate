// The built-in engine's models, and the online AIs' keys and models.
import { clearRests, primeCommentaryModel, primeModel } from '../ai/engines'
import { listGeminiModels } from '../ai/gemini'
import { listProviderModels } from '../ai/openai'
import { runningModel, stopCommentaryEngine, stopMainEngine } from '../ai/llamaEngine'
import { stopPaddle } from '../ocr/paddle'
import {
  cancelLocalModel,
  COMMENTARY_MODEL_ID,
  downloadLocalModel,
  isCatalogModelId,
  isLocalModelInstalled,
  KILLFEED_OCR_ID,
  localModelStatuses,
  removeLocalModel
} from '../ai/localModels'
import { clearKey, getKey, hasKey, setKey } from '../system/secrets'
import { handle } from '../system/security'
import { getSettings, updateSettings } from '../system/settings'
import { t } from '../system/i18n'
import {
  capabilitiesOf,
  isCloudProvider,
  PROVIDERS,
  readyProviders,
  type CloudModel,
  type CloudProvider
} from '../../shared/providers'

const modelsOf = async (id: CloudProvider, key: string): Promise<CloudModel[]> =>
  id === 'gemini'
    ? (await listGeminiModels(key)).map((model) => ({
        id: model,
        capabilities: capabilitiesOf(id, model)
      }))
    : listProviderModels(id, key)

// Renderer input is untrusted.
function providerId(value: unknown): CloudProvider {
  if (!isCloudProvider(value)) throw new Error('Unknown provider.')
  return value
}

export function registerModelHandlers(): void {
  handle('local-models:list', () => localModelStatuses())
  handle('local-models:download', async (_event, id: unknown) => {
    if (!isCatalogModelId(id)) throw new Error('Unknown model.')
    const done = await downloadLocalModel(id)
    // Downloading the comment writer means wanting it to write the comments.
    if (id === COMMENTARY_MODEL_ID) {
      if (done) {
        updateSettings({ commentaryModel: true })
        primeCommentaryModel(id)
      }
      return
    }
    // The kill-feed reader is used as soon as it is there.
    if (id === KILLFEED_OCR_ID) return
    // A freshly downloaded model is used if the chosen one isn't there yet.
    if (done && !isLocalModelInstalled(getSettings().builtinModel)) {
      updateSettings({ builtinModel: id })
    }
    const settings = getSettings()
    if (done && settings.localBackend === 'builtin' && settings.builtinModel === id) primeModel(id)
  })
  handle('local-models:cancel', async (_event, id: unknown) => {
    if (isCatalogModelId(id)) await cancelLocalModel(id)
  })
  handle('local-models:remove', async (_event, id: unknown) => {
    if (!isCatalogModelId(id)) return
    if (id === COMMENTARY_MODEL_ID) await stopCommentaryEngine()
    else if (id === KILLFEED_OCR_ID) await stopPaddle()
    else if (runningModel() === id) await stopMainEngine()
    await removeLocalModel(id)
  })
  handle('providers:status', (_event, id: unknown) => ({ hasKey: hasKey(providerId(id)) }))
  handle('providers:set-key', async (_event, value: unknown, key: unknown) => {
    const id = providerId(value)
    const provider = PROVIDERS[id].name
    if (!getSettings().providers[id].consent) {
      throw new Error(t('errors.cloud.needConsent', { provider }))
    }
    // Key formats change (newer ones contain dots), so only drop stray whitespace and quotes
    // from copy-pasting and require characters that are safe in a header; the provider does the
    // real check below.
    const trimmed =
      typeof key === 'string' ? key.replace(/\s+/g, '').replace(/^["']|["']$/g, '') : ''
    if (!/^[\x21-\x7e]{20,300}$/.test(trimmed)) {
      throw new Error(t('errors.cloud.notAKey', { provider }))
    }
    // Check the key works before saving it.
    const models = await modelsOf(id, trimmed)
    // The consent may have been withdrawn meanwhile.
    if (!getSettings().providers[id].consent) {
      throw new Error(t('errors.cloud.needConsent', { provider }))
    }
    setKey(id, trimmed)
    clearRests()
    return models
  })
  // Without a key the provider can't be used: its jobs go back to the AI on this PC.
  handle('providers:clear-key', (_event, value: unknown) => {
    const id = providerId(value)
    clearKey(id)
    const settings = updateSettings({ providers: { [id]: { model: '' } } })
    const { answersEngine, commentaryEngine } = settings
    const orphaned =
      answersEngine === id || (answersEngine === 'auto' && !readyProviders(settings).length)
    return updateSettings({
      ...(orphaned ? { answersEngine: 'local' } : {}),
      ...(commentaryEngine === id ? { commentaryEngine: 'local' } : {}),
      ...(id === 'gemini' ? { webSearch: false } : {})
    })
  })
  handle('providers:models', (_event, value: unknown) => {
    const id = providerId(value)
    // Nothing is asked without consent, not even for its models.
    const key = getSettings().providers[id].consent ? getKey(id) : null
    return key ? modelsOf(id, key) : []
  })
}

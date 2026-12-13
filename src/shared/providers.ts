// The online AIs a player can turn on, each with their own key: who runs them, where they are
// asked, and what their models can do. Adding one that speaks OpenAI's Chat Completions means an
// entry here, its consent text and its part of the Privacy Policy.

export const CLOUD_PROVIDERS = ['gemini', 'openai', 'openrouter'] as const
export type CloudProvider = (typeof CLOUD_PROVIDERS)[number]
export const isCloudProvider = (value: unknown): value is CloudProvider =>
  CLOUD_PROVIDERS.includes(value as CloudProvider)

// What an AI model can be asked to do.
export interface Capabilities {
  // Look at screenshots.
  vision: boolean
  // Call GameMate's lookups.
  tools: boolean
  // Reply in the exact form of a JSON schema.
  jsonSchema: boolean
  // Send its answer while it writes it.
  streaming: boolean
}

// A model the player's key can use.
export interface CloudModel {
  id: string
  capabilities: Capabilities
}

// One online AI's settings. Nothing is sent to it without `consent`; `enabled` pauses it without
// forgetting its key.
export interface ProviderSettings {
  consent: boolean
  enabled: boolean
  // '' until the player has a key and a model.
  model: string
  capabilities: Capabilities
}

export const PROVIDERS: Record<
  CloudProvider,
  // baseUrl: the Chat Completions address (Gemini has its own API, in ai/gemini.ts).
  { name: string; baseUrl?: string; modelPattern: RegExp }
> = {
  gemini: { name: 'Gemini', modelPattern: /^[\w.-]{0,100}$/ },
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    modelPattern: /^[\w.:-]{0,100}$/
  },
  openrouter: {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    modelPattern: /^(~?[\w.-]+\/[\w.:-]+)?$/
  }
}

const ALL: Capabilities = { vision: true, tools: true, jsonSchema: true, streaming: true }

// OpenAI's models that only read text. Everything since GPT-4o sees pictures.
const OPENAI_TEXT_ONLY = /^(gpt-3\.5|gpt-4(-\d{4}.*|-turbo-preview)?$|o1-(mini|preview)|o3-mini)/
// OpenAI's models from before replies could follow a JSON schema.
const OPENAI_NO_SCHEMA = /^(gpt-3\.5|gpt-4(-\d{4}.*|-turbo.*)?$|o1-(mini|preview))/

// What a model can do, as far as its name tells. OpenRouter says it for each model in its list,
// which is saved with the player's choice; without that, no pictures are sent to it.
export function capabilitiesOf(provider: CloudProvider, model: string): Capabilities {
  if (provider === 'gemini') return ALL
  if (provider === 'openrouter') return { ...ALL, vision: false, jsonSchema: false }
  return {
    ...ALL,
    vision: !OPENAI_TEXT_ONLY.test(model),
    jsonSchema: !OPENAI_NO_SCHEMA.test(model)
  }
}

interface WithProviders {
  providers: Record<CloudProvider, ProviderSettings>
  providerOrder: CloudProvider[]
}

// Agreed to and not paused.
export const providerAllowed = (settings: WithProviders, id: CloudProvider): boolean =>
  settings.providers[id].consent && settings.providers[id].enabled

// Ready to answer, as far as the settings tell (the key is the main process's to check).
export const providerReady = (settings: WithProviders, id: CloudProvider): boolean =>
  providerAllowed(settings, id) && settings.providers[id].model !== ''

// The online AIs that can answer, in the player's order.
export const readyProviders = (settings: WithProviders): CloudProvider[] =>
  settings.providerOrder.filter((id) => providerReady(settings, id))

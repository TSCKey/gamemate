// What the settings say about each online AI, and the model to start with.
import type { CloudModel, CloudProvider } from '../../preload/index.d'
import { LINKS } from './constants'

// A model to start with from the ones the key can use: Google's regular Flash and OpenAI's small
// models are fast and cheap. OpenRouter's cost anything from nothing to a lot: the player picks.
export function pickDefaultModel(provider: CloudProvider, models: CloudModel[]): CloudModel | null {
  if (provider === 'openrouter') return null
  if (provider === 'openai') {
    return models.find((m) => /-(luna|mini)$/.test(m.id)) ?? models[0] ?? null
  }
  const flash = models.filter(
    ({ id }) => /flash/.test(id) && !/lite|image|tts|live|audio|embed/.test(id)
  )
  return flash.find(({ id }) => !/preview|exp/.test(id)) ?? flash[0] ?? models[0] ?? null
}

// Who the data goes to, and where the key comes from.
export const ABOUT: Record<
  CloudProvider,
  {
    title: string
    company: string
    keySite: string
    keyLink: string
    terms: string
    privacy: string
    // The text about how the company handles the data, with both links in it.
    handles: string
  }
> = {
  gemini: {
    title: 'Google Gemini',
    company: 'Google',
    keySite: 'aistudio.google.com',
    keyLink: LINKS.geminiKey,
    terms: LINKS.geminiTerms,
    privacy: LINKS.googlePrivacy,
    handles: 'cloud.handles.gemini'
  },
  openai: {
    title: 'OpenAI',
    company: 'OpenAI',
    keySite: 'platform.openai.com',
    keyLink: LINKS.openaiKey,
    terms: LINKS.openaiTerms,
    privacy: LINKS.openaiPrivacy,
    handles: 'cloud.handles.openai'
  },
  openrouter: {
    title: 'OpenRouter',
    company: 'OpenRouter',
    keySite: 'openrouter.ai',
    keyLink: LINKS.openrouterKey,
    terms: LINKS.openrouterTerms,
    privacy: LINKS.openrouterPrivacy,
    handles: 'cloud.handles.openrouter'
  }
}

export const providerTitle = (id: CloudProvider): string => ABOUT[id].title

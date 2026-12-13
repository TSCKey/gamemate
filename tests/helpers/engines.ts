// AI engines for tests, as ai/engines.ts makes them from the settings.
import type { LlmEngine } from '../../src/main/ai/llm'
import {
  capabilitiesOf,
  PROVIDERS,
  type Capabilities,
  type CloudProvider
} from '../../src/shared/providers'

export const localEngine = (provider: 'builtin' | 'ollama' = 'builtin'): LlmEngine => ({
  provider,
  providerId: provider,
  model: 'test',
  capabilities: { vision: true, tools: true, jsonSchema: true, streaming: true }
})

export const cloudEngine = (
  id: CloudProvider,
  model: string,
  capabilities: Partial<Capabilities> = {}
): LlmEngine => ({
  provider: id === 'gemini' ? 'gemini' : 'openai',
  providerId: id,
  model,
  apiKey: 'key',
  baseUrl: PROVIDERS[id].baseUrl,
  capabilities: { ...capabilitiesOf(id, model), ...capabilities }
})

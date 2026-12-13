// What the windows say about the AI that answers: whether one is ready, whether screenshots can
// be sent, and its name. The main process makes the real choice (ai/engines.ts).
import type { Settings } from '../../../preload/index.d'
import { isCloudProvider, providerReady, readyProviders } from '../../../shared/providers'

export function answering(
  settings: Settings,
  local: { ready: boolean; name: string; vision: boolean }
): { ready: boolean; vision: boolean; name: string } {
  const engine = settings.answersEngine
  // "On this PC" never goes online.
  if (engine === 'local') return local
  const online = readyProviders(settings)
  const chosen = isCloudProvider(engine) ? engine : online[0]
  return {
    ready: isCloudProvider(engine)
      ? providerReady(settings, engine)
      : local.ready || online.length > 0,
    // A screenshot goes to the first of them that can see it.
    vision:
      online.some((id) => settings.providers[id].capabilities.vision) ||
      (local.ready && local.vision),
    name: (chosen && settings.providers[chosen].model) || local.name
  }
}

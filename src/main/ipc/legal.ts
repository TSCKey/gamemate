// The Terms of Use: accepting and withdrawing them, and the actions that wait for them. Until the
// player accepts, GameMate doesn't go online, look at the PC or take screenshots.
import { app } from 'electron'
import { stopEngine } from '../ai/llamaEngine'
import { stopPaddle } from '../ocr/paddle'
import { gateChannels, handle } from '../system/security'
import { applyFeatureChoices } from '../system/featureChoices'
import { acceptTerms, termsAccepted, withdrawTerms } from '../system/settings'
import { hideOverlay } from '../windows/overlay'
import { t } from '../system/i18n'

// Requests that go online, read the PC or capture the screen.
export const AFTER_TERMS = new Set([
  'assistant:ask',
  'capture:list-sources',
  'capture:screenshot',
  'screen:measure',
  'screen:grabbed',
  'overlay:take-screenshot',
  'overlay:warm-up',
  'games:scan',
  'games:running-apps',
  'games:add',
  'games:set-wiki',
  'games:wiki-choices',
  'modpacks:list',
  'modpacks:current',
  'local-models:download',
  'voice:download',
  'providers:set-key',
  'providers:models',
  'updates:check',
  'updates:download',
  'updates:install',
  'features:apply'
])

export function registerLegalHandlers(): void {
  gateChannels((channel) => {
    if (AFTER_TERMS.has(channel) && !termsAccepted()) {
      throw new Error(t('errors.terms.notAccepted'))
    }
  })
  handle('legal:accept', (_event, ageConfirmed: unknown) => {
    if (ageConfirmed !== true) throw new Error(t('errors.terms.age'))
    return acceptTerms()
  })
  handle('legal:withdraw', async () => {
    const settings = withdrawTerms()
    hideOverlay()
    // Nothing keeps working in the background until the player accepts again.
    await Promise.all([stopEngine(), stopPaddle()])
    return settings
  })
  handle('features:apply', (_event, choices: unknown) => applyFeatureChoices(choices))
  handle('app:quit', () => app.quit())
}

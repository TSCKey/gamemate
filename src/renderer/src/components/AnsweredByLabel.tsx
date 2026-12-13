import type { AnsweredBy } from '../../../preload/index.d'
import { isCloudProvider, PROVIDERS } from '../../../shared/providers'
import { t } from '../i18n'

// A small note under an answer saying which AI answered and why: in Auto mode, and when another
// AI than the chosen one had to.
function AnsweredByLabel({ by }: { by: AnsweredBy }): React.JSX.Element {
  return (
    <div className="answered-by" title={by.model}>
      {isCloudProvider(by.provider)
        ? `☁ ${PROVIDERS[by.provider].name}`
        : t('answeredByLabel.onThisPc')}
      {by.reason ? ` · ${by.reason}` : ''}
    </div>
  )
}

export default AnsweredByLabel

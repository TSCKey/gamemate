import { t } from '../i18n'

// Says where answers come from (Microsoft Store policy on generative AI): on the first-run screen
// and in Settings → AI & online.
export function AiNotice(): React.JSX.Element {
  return (
    <p className="ai-notice" role="note">
      {t('aiNotice.text')}
    </p>
  )
}

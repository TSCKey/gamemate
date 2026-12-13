import type { ChatMessage } from '../../../preload/index.d'
import { REPORT_EMAIL } from '../../../shared/report'
import { t } from '../i18n'

// Under every AI answer: opens an email draft about it in the player's mail program. Nothing is
// sent until the player sends it. onOpened lets the in-game window make room for the draft.
function ReportLink({
  question,
  answer,
  onOpened
}: {
  question: string
  answer: ChatMessage
  onOpened?: () => void
}): React.JSX.Element {
  const by = answer.answeredBy
  return (
    <button
      type="button"
      className="report-link"
      title={t('reportAnswer.help', { email: REPORT_EMAIL })}
      onClick={() => {
        window.api.reportAnswer({
          question,
          answer: answer.content,
          ai: by ? `${by.model} (${by.provider})` : ''
        })
        onOpened?.()
      }}
    >
      {t('reportAnswer.link')}
    </button>
  )
}

export default ReportLink

import type { ChatMessage as Message } from '../../../preload/index.d'
import AnsweredByLabel from './AnsweredByLabel'
import Pictures from './Pictures'
import RecipeCard from './RecipeCard'
import ReportLink from './ReportLink'
import SearchSuggestions from './SearchSuggestions'
import Sources from './Sources'
import { t } from '../i18n'

// One chat bubble. The text sets its own direction, so an Arabic answer reads right to left in an
// English window and the other way round. `question` is what an answer answers.
function ChatBubble({
  message,
  question = '',
  onAuto
}: {
  message: Message
  question?: string
  onAuto: boolean
}): React.JSX.Element {
  return (
    <div className={`bubble bubble-${message.role}`}>
      {message.images?.map((img, j) => (
        <img
          key={j}
          className="bubble-screenshot"
          src={`data:image/jpeg;base64,${img}`}
          alt={t('app.screenshotSentWithThisQuestion')}
        />
      ))}
      <div dir="auto">{message.content}</div>
      {message.recipes?.map((r, j) => (
        <RecipeCard key={j} recipe={r} />
      ))}
      <Pictures pictures={message.pictures} />
      <Sources sources={message.sources} />
      <SearchSuggestions html={message.searchSuggestions} />
      {message.answeredBy && (onAuto || message.answeredBy.reason) && (
        <AnsweredByLabel by={message.answeredBy} />
      )}
      {message.role === 'assistant' && <ReportLink question={question} answer={message} />}
    </div>
  )
}

export default ChatBubble

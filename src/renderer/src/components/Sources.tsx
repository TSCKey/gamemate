import i18next from 'i18next'
import type { WikiSource } from '../../../preload/index.d'
import { t } from '../i18n'

// A post's date in the player's language, e.g. "24 Nov 2026".
const dateOf = (iso: string): string => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(i18next.language || undefined, { dateStyle: 'medium' })
}

// Links to the pages an answer used: the game's official news and patch notes (marked Official,
// with the post's date), and wiki and mod pages with each site's license (wiki texts are shared
// under licenses that ask for attribution).
function Sources({ sources }: { sources?: WikiSource[] }): React.JSX.Element | null {
  if (!sources?.length) return null
  return (
    <div className="sources">
      {t('sources.source')}{' '}
      {sources.map((s, i) => {
        const date = s.published ? dateOf(s.published) : ''
        return (
          <span key={s.url}>
            {i > 0 && ' · '}
            {s.official && <span className="source-badge">{t('sources.official')}</span>}
            <a
              href={s.url}
              onClick={(e) => {
                e.preventDefault()
                window.api.openSource(s.url)
              }}
            >
              {s.title}
            </a>{' '}
            (
            {s.official
              ? [s.wiki, date ? t('sources.published', { date }) : ''].filter(Boolean).join(', ')
              : `${s.wiki}${s.license ? `, ${s.license}` : ''}`}
            )
          </span>
        )
      })}
    </div>
  )
}

export default Sources

// What the windows say about GameMate's own updates (the notice in the main window and Settings →
// About GameMate), from the main process's UpdateState.
import { useEffect, useState } from 'react'
import type { UpdateState } from '../../preload/index.d'
import { t } from './i18n'

// The state, kept current while the window shows it.
export function useUpdateState(): UpdateState | null {
  const [state, setState] = useState<UpdateState | null>(null)
  useEffect(() => {
    let live = true
    window.api.updates.state().then((s) => live && setState(s))
    const off = window.api.updates.onState(setState)
    return () => {
      live = false
      off()
    }
  }, [])
  return state
}

// The notice shows for a found, downloading or downloaded version until the player closes it.
export function showsUpdateNotice(state: UpdateState | null): boolean {
  if (!state?.latest || state.dismissed) return false
  return state.status === 'available' || state.status === 'downloading' || state.status === 'ready'
}

export function formatDate(
  iso: string | number | undefined,
  language: string,
  withTime = false
): string {
  if (iso === undefined || iso === '') return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(language || 'en', {
      dateStyle: 'medium',
      ...(withTime ? { timeStyle: 'short' } : {})
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}

// The release's title when it says more than "GameMate <version>".
export function releaseTitle(state: UpdateState): string | null {
  const name = state.releaseName?.trim()
  return name && name !== `GameMate ${state.latest}` ? name : null
}

export const percent = (state: UpdateState): number => Math.round((state.progress ?? 0) * 100)

// Why the last check or download didn't work, for the player.
export function problemText(state: UpdateState): string | null {
  switch (state.problem) {
    case 'offline':
      return t('updates.problem.offline')
    case 'rateLimited':
      return t('updates.problem.rateLimited')
    case 'check':
      return t('updates.problem.check')
    case 'download':
      return t('updates.problem.download')
    case 'corrupt':
      return t('updates.problem.corrupt')
    default:
      return null
  }
}

// One line on where updates stand, for Settings.
export function updateStatusText(u: UpdateState): string {
  switch (u.status) {
    case 'dev':
      return t('generalPanel.runningFromSourceCodeUpdates')
    case 'store':
      return t('updates.fromStore')
    case 'checking':
      return t('generalPanel.checkingForUpdates')
    case 'available':
      return problemText(u) ?? t('updates.availableStatus', { version: u.latest })
    case 'downloading':
      return t('generalPanel.downloadingVersion', { available: u.latest, value: percent(u) })
    case 'ready':
      return t('generalPanel.versionIsReadyItInstalls', { available: u.latest })
    case 'none':
      return t('generalPanel.gamemateIsUpToDate')
    case 'error':
      return problemText(u) ?? t('updates.problem.check')
    default:
      return t('generalPanel.updatesComeFromGamemateS')
  }
}

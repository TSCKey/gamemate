// How long the models (AI engine, speech recognition, natural voice, kill-feed reader) stay loaded
// after their last use, in seconds: the player's choice in Settings.
export const FREE_MODELS_AFTER = [30, 60, 120, 300, 900] as const
export type FreeModelsAfter = (typeof FREE_MODELS_AFTER)[number]
export const DEFAULT_FREE_MODELS_AFTER: FreeModelsAfter = 30

export function isFreeModelsAfter(value: unknown): value is FreeModelsAfter {
  return FREE_MODELS_AFTER.includes(value as FreeModelsAfter)
}

// The wait in milliseconds, from a setting that may be missing or out of date.
export function freeModelsAfterMs(seconds: unknown): number {
  return (isFreeModelsAfter(seconds) ? seconds : DEFAULT_FREE_MODELS_AFTER) * 1000
}

// Frees something (a model, a helper process, a window) once it hasn't been used for a while.
// touch() on every use; `busy` holds the freeing back while work is still going on. `ms` may be
// a function, read at every touch, so a changed setting counts from the next use on.
export function idleTimer(
  ms: number | (() => number),
  free: () => void,
  busy: () => boolean = () => false
): { touch: () => void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null
  const cancel = (): void => {
    if (timer) clearTimeout(timer)
    timer = null
  }
  const touch = (): void => {
    cancel()
    timer = setTimeout(
      () => {
        timer = null
        if (busy()) touch()
        else free()
      },
      typeof ms === 'function' ? ms() : ms
    )
    // In the main process, a waiting timer must not keep GameMate from quitting.
    ;(timer as { unref?: () => void }).unref?.()
  }
  return { touch, cancel }
}

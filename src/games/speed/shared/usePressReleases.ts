import { useEffect } from 'react'

export type PressAction = { type: 'press-end'; token: string; now: number; cancelled?: boolean } | { type: 'press-reset' }

export function usePressReleases(enabled: boolean, dispatch: (action: PressAction) => void) {
  useEffect(() => {
    if (!enabled) return
    const keyUp = (event: KeyboardEvent) => dispatch({ type: 'press-end', token: `key:${event.code || event.key.toUpperCase()}`, now: performance.now() })
    const pointerUp = (event: PointerEvent) => dispatch({ type: 'press-end', token: `pointer:${event.pointerId}`, now: performance.now(), cancelled: event.type === 'pointercancel' })
    const reset = () => dispatch({ type: 'press-reset' })
    const visibility = () => { if (document.hidden) reset() }
    window.addEventListener('keyup', keyUp)
    window.addEventListener('pointerup', pointerUp)
    window.addEventListener('pointercancel', pointerUp)
    window.addEventListener('blur', reset)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('pointerup', pointerUp)
      window.removeEventListener('pointercancel', pointerUp)
      window.removeEventListener('blur', reset)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [enabled, dispatch])
}

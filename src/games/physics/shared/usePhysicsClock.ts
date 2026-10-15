import { useEffect } from 'react'

// Absolute game time catches up after throttling; rendering never extends a run.
export function usePhysicsClock(active: boolean, tick: (now: number) => void, clearPointer?: (now: number) => void) {
  useEffect(() => {
    if (!active) return
    let frame = 0
    const paint = (now: number) => { tick(now); frame = requestAnimationFrame(paint) }
    const hidden = () => { if (document.hidden) clearPointer?.(performance.now()); tick(performance.now()) }
    const blur = () => clearPointer?.(performance.now())
    const focus = () => tick(performance.now())
    frame = requestAnimationFrame(paint)
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('blur', blur)
    window.addEventListener('focus', focus)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('blur', blur)
      window.removeEventListener('focus', focus)
    }
  }, [active, tick, clearPointer])
}

import { useEffect } from 'react'

export function useTimingClock(active: boolean, tick: (now: number) => void) {
  useEffect(() => {
    if (!active) return
    let frame = 0
    const update = (now: number) => { tick(now); frame = requestAnimationFrame(update) }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [active, tick])
}
export function useTimingInterruption(interrupt: () => void) {
  useEffect(() => {
    const visibility = () => { if (document.hidden) interrupt() }
    window.addEventListener('blur', interrupt)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('blur', interrupt)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [interrupt])
}

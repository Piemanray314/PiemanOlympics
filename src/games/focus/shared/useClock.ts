import { useEffect } from 'react'

export function useClock(active: boolean, tick: (now: number) => void) {
  useEffect(() => {
    if (!active) return
    let frame = 0
    const update = (now: number) => {
      tick(now)
      frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [active, tick])
}

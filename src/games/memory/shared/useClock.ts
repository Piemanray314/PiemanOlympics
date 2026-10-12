import { useEffect } from 'react'

export function useClock(active: boolean, tick: (now: number) => void) {
  useEffect(() => {
    if (!active) return
    let frame = 0
    let previous = -Infinity
    const update = (now: number) => {
      if (now - previous >= 30) { previous = now; tick(now) }
      frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [active, tick])
}

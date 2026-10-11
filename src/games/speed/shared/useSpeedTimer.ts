import { useEffect } from 'react'
import { executeTimer } from './timer.ts'

export function useSpeedTimer(deadline: number | null, tick: (now: number) => void) {
  useEffect(() => {
    if (deadline === null) return
    const timer = executeTimer(deadline, {
      now: () => performance.now(), schedule: (callback, delay) => window.setTimeout(callback, delay), cancel: (id) => window.clearTimeout(id),
    }, tick)
    document.addEventListener('visibilitychange', timer.check)
    window.addEventListener('focus', timer.check)
    return () => {
      timer.stop()
      document.removeEventListener('visibilitychange', timer.check)
      window.removeEventListener('focus', timer.check)
    }
  }, [deadline, tick])
}

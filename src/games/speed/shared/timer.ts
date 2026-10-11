export interface TimerClock {
  now: () => number
  schedule: (callback: () => void, delay: number) => number
  cancel: (id: number) => void
}

// Absolute deadline, never accumulated tick counts. Hidden-tab throttling cannot
// grant extra time: input and visibility/focus catch-up use the same deadline.
export function executeTimer(deadline: number, clock: TimerClock, tick: (now: number) => void) {
  let timer = 0
  let stopped = false
  function check() {
    if (stopped) return
    clock.cancel(timer)
    const now = clock.now()
    tick(now)
    if (now >= deadline) { stopped = true; return }
    timer = clock.schedule(check, Math.min(100, deadline - now))
  }
  check()
  return { check, stop: () => { stopped = true; clock.cancel(timer) } }
}

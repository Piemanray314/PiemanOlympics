type Start = () => void
type Prepare = () => void | Promise<unknown>
type Timer = ReturnType<typeof setTimeout>

export class QuickRetry {
  private pending = false
  private timer: Timer | undefined
  private generation = 0
  private start: Start | undefined
  private prepare: Prepare | undefined
  private listeners = new Set<() => void>()
  private commit: (change: () => void) => void
  private schedule: (callback: () => void) => Timer
  private clear: (timer: Timer) => void

  constructor(
    commit: (change: () => void) => void = change => change(),
    schedule = (callback: () => void) => setTimeout(callback, 1000),
    clear = (timer: Timer) => clearTimeout(timer),
  ) {
    this.commit = commit
    this.schedule = schedule
    this.clear = clear
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getSnapshot = () => this.pending

  // The menu may unmount during gameplay. Keep its Play action until it mounts
  // again on cancellation, when it supplies the current difficulty's action.
  register(start: Start, prepare?: Prepare) {
    this.start = start
    this.prepare = prepare
  }

  request(stop: () => void) {
    if (this.pending || !this.start) return false
    this.update(true)
    try {
      stop()
      // Audio permission must be renewed within the retry button's gesture.
      // Actual playback and gameplay clocks still start after the cooldown.
      try { Promise.resolve(this.prepare?.()).catch(() => {}) } catch { /* Play reports audio failures. */ }
      const generation = ++this.generation
      this.timer = this.schedule(() => {
        if (generation !== this.generation) return
        this.timer = undefined
        this.update(false)
        this.start?.()
      })
    } catch (error) {
      this.cancel()
      throw error
    }
    return true
  }

  cancel(notify = true) {
    this.generation++
    if (this.timer !== undefined) this.clear(this.timer)
    this.timer = undefined
    if (this.pending && notify) this.update(false)
    else this.pending = false
  }

  private update(pending: boolean) {
    this.commit(() => {
      this.pending = pending
      for (const listener of this.listeners) listener()
    })
  }
}

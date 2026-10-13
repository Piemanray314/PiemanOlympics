import type { GameSettings } from './gameSettings.ts'

export interface FullscreenHost {
  isFullscreen(): boolean
  request(): Promise<void>
  exit(): Promise<void>
  listen(listener: () => void): () => void
}
interface FullscreenState { active: boolean; pending: boolean }

// Presentation only: games continue to own their clocks, input and interruption rules.
export class GameFullscreen {
  private state: FullscreenState = { active: false, pending: false }
  private listeners = new Set<() => void>()
  private generation = 0
  private gameId: string | null = null
  private exitsPending = 0
  readonly settings: GameSettings
  private host: FullscreenHost
  constructor(settings: GameSettings, host: FullscreenHost) {
    this.settings = settings
    this.host = host
  }
  snapshot = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private publish(active: boolean, pending = false) {
    this.state = { active, pending }
    this.listeners.forEach(listener => listener())
  }
  connect() {
    const unlisten = this.host.listen(() => {
      if (!this.host.isFullscreen() && !this.state.pending && !this.exitsPending) this.publish(false)
    })
    return () => { unlisten(); this.gameId = null; this.leave() }
  }
  navigate(gameId: string | null, library = false) {
    if (gameId === this.gameId && gameId !== null) return
    this.gameId = gameId
    if (gameId) {
      if (!this.settings.enabled(gameId)) this.leave()
      else this.publish(true, this.state.pending)
    } else if (!library) this.leave()
  }
  openGame(gameId: string) {
    this.gameId = gameId
    if (this.settings.enabled(gameId)) this.enter()
    else this.leave()
  }
  toggle(gameId: string) {
    const enabled = !this.state.active
    this.settings.setGame(gameId, enabled)
    this.gameId = gameId
    if (enabled) this.enter()
    else this.leave()
  }
  private enter() {
    const generation = ++this.generation
    if (this.host.isFullscreen()) { this.publish(true); return }
    this.publish(true, true)
    // Called directly from the click, before navigation/lazy loading consumes activation.
    let request: Promise<void>
    try { request = this.host.request() } catch { this.publish(true); return }
    void request.catch(() => {}).then(() => {
      if (generation === this.generation) this.publish(true)
      else if (!this.state.active && this.host.isFullscreen()) this.exit()
    })
  }
  private leave() {
    this.generation++
    this.publish(false)
    if (this.host.isFullscreen()) this.exit()
  }
  private exit() {
    this.exitsPending++
    void this.host.exit().catch(() => {}).finally(() => { this.exitsPending-- })
  }
}

export function browserFullscreenHost(): FullscreenHost {
  const root = document.documentElement
  return {
    isFullscreen: () => document.fullscreenElement === root,
    request: () => root.requestFullscreen ? root.requestFullscreen() : Promise.reject(new Error('Fullscreen unavailable')),
    exit: () => document.exitFullscreen(),
    listen: listener => {
      document.addEventListener('fullscreenchange', listener)
      return () => document.removeEventListener('fullscreenchange', listener)
    },
  }
}

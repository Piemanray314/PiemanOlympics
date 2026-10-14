import { browserStorage } from './localPlayerStorage.ts'
import type { PlayerStorage } from './localPlayerStorage.ts'

export const GAME_SETTINGS_KEY = 'piemanolympics:game-settings:v1'
interface Preferences { version: 1; fullscreen: boolean; games: Record<string, boolean> }
interface SettingsState { preferences: Preferences; error: string }
const defaults = (): Preferences => ({ version: 1, fullscreen: false, games: {} })

function decode(raw: string | null): Preferences | null {
  if (raw === null) return defaults()
  try {
    const value = JSON.parse(raw)
    if (!value || value.version !== 1 || typeof value.fullscreen !== 'boolean'
      || !value.games || typeof value.games !== 'object' || Array.isArray(value.games)
      || !Object.entries(value.games).every(([id, enabled]) => /^[a-z0-9-]+$/.test(id) && typeof enabled === 'boolean')) return null
    return { version: 1, fullscreen: value.fullscreen, games: { ...value.games } }
  } catch { return null }
}

export class GameSettings {
  private state: SettingsState = { preferences: defaults(), error: '' }
  private listeners = new Set<() => void>()
  private storage: PlayerStorage | undefined
  constructor(storage: PlayerStorage | undefined = browserStorage()) {
    this.storage = storage
    this.refresh()
  }
  snapshot = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private publish(preferences: Preferences, error: string) {
    this.state = { preferences, error }
    this.listeners.forEach(listener => listener())
  }
  private read() {
    try { return this.storage ? decode(this.storage.getItem(GAME_SETTINGS_KEY)) : null }
    catch { return null }
  }
  refresh() {
    const preferences = this.read()
    if (preferences) this.publish(preferences, '')
    else this.publish(this.state.preferences, 'Fullscreen settings could not be read. Changes will last for this session only.')
  }
  enabled(gameId: string) {
    const { preferences } = this.state
    return Object.hasOwn(preferences.games, gameId) ? preferences.games[gameId] : preferences.fullscreen
  }
  private change(update: (preferences: Preferences) => Preferences) {
    const stored = this.read()
    const preferences = update(this.state.error ? this.state.preferences : stored ?? this.state.preferences)
    let saved = false
    if (stored && this.storage) {
      try { this.storage.setItem(GAME_SETTINGS_KEY, JSON.stringify(preferences)); saved = true } catch { /* Keep session preferences. */ }
    }
    this.publish(preferences, saved ? '' : 'Fullscreen settings could not be saved. Changes will last for this session only.')
  }
  setGame(gameId: string, enabled: boolean) {
    if (!/^[a-z0-9-]+$/.test(gameId)) return
    this.change(preferences => ({ ...preferences, games: { ...preferences.games, [gameId]: enabled } }))
  }
  setDefault(enabled: boolean) {
    this.change(() => ({ version: 1, fullscreen: enabled, games: {} }))
  }
}

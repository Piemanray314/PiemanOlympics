import { createContext, useContext, useSyncExternalStore } from 'react'
import type { GameSettings } from '../data/gameSettings.ts'
import type { GameFullscreen } from '../data/gameFullscreen.ts'

export const FullscreenContext = createContext<{ settings: GameSettings; screen: GameFullscreen } | null>(null)
export function useGameFullscreen() {
  const context = useContext(FullscreenContext)
  if (!context) throw new Error('Missing fullscreen provider')
  const state = useSyncExternalStore(context.screen.subscribe, context.screen.snapshot)
  const settings = useSyncExternalStore(context.settings.subscribe, context.settings.snapshot)
  return { ...context, state, preferences: settings.preferences, error: settings.error }
}

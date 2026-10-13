import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { GameSettings, GAME_SETTINGS_KEY } from '../data/gameSettings.ts'
import { GameFullscreen, browserFullscreenHost } from '../data/gameFullscreen.ts'
import { FullscreenContext } from './fullscreenContext.ts'
import './fullscreen.css'

export function FullscreenProvider({ children }: { children: ReactNode }) {
  const [value] = useState(() => {
    const settings = new GameSettings()
    return { settings, screen: new GameFullscreen(settings, browserFullscreenHost()) }
  })
  useEffect(() => value.screen.connect(), [value])
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === GAME_SETTINGS_KEY || event.key === null) value.settings.refresh()
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [value])
  return <FullscreenContext value={value}>{children}</FullscreenContext>
}

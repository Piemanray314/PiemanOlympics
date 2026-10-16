import { useLayoutEffect, useRef } from 'react'
import { gamePresentation } from './gamePresentation.ts'

export function useGamePresentation(fullscreen: boolean) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const main = ref.current?.closest<HTMLElement>('.main-game')
    if (!main) return
    const properties = ['--game-view-scale', '--game-layout-width', '--game-fullscreen-height']
    const previous = properties.map(property => main.style.getPropertyValue(property))
    const viewport = window.visualViewport
    const measure = () => {
      const { scale, width, height } = gamePresentation(window.innerWidth, viewport?.height ?? window.innerHeight, fullscreen, document.documentElement.clientWidth)
      main.style.setProperty('--game-view-scale', String(scale))
      main.style.setProperty('--game-layout-width', `${width}px`)
      main.style.setProperty('--game-fullscreen-height', `${height}px`)
    }
    measure()
    window.addEventListener('resize', measure)
    viewport?.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('resize', measure)
      viewport?.removeEventListener('resize', measure)
      properties.forEach((property, index) => {
        if (previous[index]) main.style.setProperty(property, previous[index])
        else main.style.removeProperty(property)
      })
    }
  }, [fullscreen])
  return ref
}

import { lazy } from 'react'

// Creating lazy components does not fetch implementations. Metadata never imports this map.
export const gameLoaders = {
  'reaction-simple': lazy(() => import('./reaction-simple/ReactionGame.tsx')),
  'reaction-grid': lazy(() => import('./reaction-grid/GridGame.tsx')),
  'reaction-circles': lazy(() => import('./reaction-circles/CirclesGame.tsx')),
  'reaction-sound': lazy(() => import('./reaction-sound/SoundGame.tsx')),
}

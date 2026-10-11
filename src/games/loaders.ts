import { lazy } from 'react'

// Creating lazy components does not fetch implementations. Metadata never imports this map.
export const gameLoaders = {
  'reaction-simple': lazy(() => import('./reaction/simple/Game.tsx')),
  'reaction-grid': lazy(() => import('./reaction/grid/Game.tsx')),
  'reaction-circles': lazy(() => import('./reaction/circles/Game.tsx')),
  'reaction-sound': lazy(() => import('./reaction/sound/Game.tsx')),
  'speed-unity': lazy(() => import('./speed/unity/Game.tsx')),
  'speed-unique': lazy(() => import('./speed/unique/Game.tsx')),
  'speed-match-pairs': lazy(() => import('./speed/match-pairs/Game.tsx')),
  'speed-match-remove': lazy(() => import('./speed/match-remove/Game.tsx')),
  'speed-spam': lazy(() => import('./speed/spam/Game.tsx')),
  'speed-rotation': lazy(() => import('./speed/rotation/Game.tsx')),
  'speed-alternate': lazy(() => import('./speed/alternate/Game.tsx')),
  'speed-compare': lazy(() => import('./speed/compare/Game.tsx')),
}

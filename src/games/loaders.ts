import { lazy } from 'react'

// Creating lazy components does not fetch implementations. Metadata never imports this map.
export const gameLoaders = {
  'memory-numbers': lazy(() => import('./memory/numbers/Game.tsx')),
  'memory-position': lazy(() => import('./memory/position/Game.tsx')),
  'memory-grid': lazy(() => import('./memory/grid/Game.tsx')),
  'memory-absolution': lazy(() => import('./memory/absolution/Game.tsx')),
  'reaction-simple': lazy(() => import('./reaction/simple/Game.tsx')),
  'reaction-grid': lazy(() => import('./reaction/quadrant/Game.tsx')),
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
  'aim-speed-aim': lazy(() => import('./aim/speed-aim/Game.tsx')),
  'aim-tracking': lazy(() => import('./aim/tracking/Game.tsx')),
  'aim-precision': lazy(() => import('./aim/precision/Game.tsx')),
  'aim-range': lazy(() => import('./aim/range/Game.tsx')),
  'timing-basic': lazy(() => import('./timing/basic/Game.tsx')),
  'timing-stopwatch': lazy(() => import('./timing/stopwatch/Game.tsx')),
  'timing-metronome': lazy(() => import('./timing/metronome/Game.tsx')),
}

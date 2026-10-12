import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'focus-counting',
  name: 'Counting',
  category: 'focus',
  icon: categoryAppearance.focus.icon,
  description: 'A certain number of squares will blink on screen. How many? I hope you can count fast~',
  status: 'available',
  scoringVersion: 2,
  scorePrecision: 1,
} as const satisfies GameMetadata

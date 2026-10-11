import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'speed-unity',
  name: 'Unity',
  category: 'speed',
  icon: categoryAppearance.speed.icon,
  description: 'Toggle every square to the same color as fast as possible! Inspired from Poo.',
  status: 'available',
  scoringVersion: 2,
  scorePrecision: 0,
} as const satisfies GameMetadata

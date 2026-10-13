import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'speed-spam',
  name: 'Spam',
  category: 'speed',
  icon: categoryAppearance.speed.icon,
  description: 'Input as fast as you can for 10 seconds. It\'s 1.8 Minecraft all over again :sunglasses:',
  status: 'available',
  scoringVersion: 2,
  scoreHighlight: [50, 60, 100],
  scorePrecision: 1,
} as const satisfies GameMetadata

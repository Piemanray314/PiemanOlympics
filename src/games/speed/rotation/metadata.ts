import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'speed-rotation',
  name: 'Rotation',
  category: 'speed',
  icon: categoryAppearance.speed.icon,
  description: 'Draw circles as fast as possible for 10 seconds. osu! players when they see a spinner:',
  status: 'available',
  scoringVersion: 2,
  scoreHighlight: [50, 75, 100],
  scorePrecision: 1,
} as const satisfies GameMetadata

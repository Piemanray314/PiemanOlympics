import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'speed-match-remove',
  name: 'Match Remove',
  category: 'speed',
  icon: categoryAppearance.speed.icon,
  description: 'Recognize and remove the target square as soon as possible. Yeah, that\' about it.',
  status: 'available',
  scoringVersion: 1,
  scoreHighlight: [50, 80, 100],
  scorePrecision: 1,
} as const satisfies GameMetadata

import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'color-imposter',
  name: 'Imposter',
  category: 'color',
  icon: categoryAppearance.color.icon,
  description: 'Find the color that\'s different from the rest. Stop. Don\'t be racist.',
  status: 'available',
  scoringVersion: 2,
  scoreHighlight: [50, 80, 100],
  scorePrecision: 1,
} as const satisfies GameMetadata

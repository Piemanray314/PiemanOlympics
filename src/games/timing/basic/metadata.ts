import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'timing-basic',
  name: 'Basic',
  category: 'timing',
  icon: categoryAppearance.timing.icon,
  description: "Hit the dots as they enter the circle. Wait a minute, isn't this just Taiko?",
  status: 'available',
  scoringVersion: 2,
  scoreHighlight: [100, 120, 150],
  scorePrecision: 1,
} as const satisfies GameMetadata

import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'timing-stopwatch',
  name: 'Stopwatch',
  category: 'timing',
  icon: categoryAppearance.timing.icon,
  description: "Stop the timer when it hits a certain number of seconds exactly. Can't be that hard... right?",
  status: 'available',
  scoringVersion: 1,
  scoreHighlight: [50, 100, 150],
  scorePrecision: 1,
} as const satisfies GameMetadata

import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'timing-metronome',
  name: 'Metronome',
  category: 'timing',
  icon: categoryAppearance.timing.icon,
  description: 'Time clicks to a metronome and try to stay on beat! :catJam:',
  status: 'available',
  scoringVersion: 2,
  scoreHighlight: [60, 100, 150],
  scorePrecision: 1,
} as const satisfies GameMetadata

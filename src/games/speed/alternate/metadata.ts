import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'speed-alternate',
  name: 'Alternate',
  category: 'speed',
  icon: categoryAppearance.speed.icon,
  description: 'Click the red area in repetitive motions as fast as possible. レフトサイド ライトサイド、歯をむき出して、パッパッパ',
  status: 'available',
  flashingWarning: 'Flashing screen warning: the red area changes rapidly while playing.',
  scoringVersion: 1,
  scoreHighlight: [50, 75, 100],
  scorePrecision: 1,
} as const satisfies GameMetadata

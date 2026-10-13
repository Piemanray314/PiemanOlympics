import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'aim-speed-aim',
  name: 'Speed Aim',
  category: 'aim',
  icon: categoryAppearance.aim.icon,
  description: 'Aim and click circles as fast as you can. osu! players eating well tonight ₍^. .^₎⟆',
  status: 'available',
  scoringVersion: 1,
  scoreHighlight: [50, 75, 100],
  scorePrecision: 1,
} as const satisfies GameMetadata

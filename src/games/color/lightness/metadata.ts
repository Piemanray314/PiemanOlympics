import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'color-lightness',
  name: 'Lightness',
  category: 'color',
  icon: categoryAppearance.color.icon,
  description: 'Guess the color\'s OKLab lightness if it turns grayscale. Study your color theory before complaining.',
  status: 'available',
  scoringVersion: 1,
  scoreHighlight: [75, 125, 160],
  scorePrecision: 1,
} as const satisfies GameMetadata

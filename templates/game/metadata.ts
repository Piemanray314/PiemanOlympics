import { categoryAppearance } from '../../src/games/categories.ts'
import type { GameMetadata } from '../../src/types/game.ts'

// Replace the identity and category after the owner approves the game design.
// Keep this module independent of Game.tsx, logic.ts, records.ts, and assets.
export const metadata = {
  id: 'replace-me',
  name: 'Approved game name',
  category: 'reaction',
  icon: categoryAppearance.reaction.icon,
  description: 'Replace with the owner-approved Library description.',
  status: 'coming-soon',
  scoringVersion: 1,
  scorePrecision: 1,
} as const satisfies GameMetadata

import type { GameMetadata } from '../../types/game.ts'

export const gridMetadata = {
  id: 'reaction-grid', name: 'Reaction - Grid', category: 'reaction', icon: '↯', status: 'available',
  description: 'Find and click the red quadrant across five rounds. Other colors will try to distract you, so be careful.',
  scoringVersion: 3, scorePrecision: 1,
} as const satisfies GameMetadata

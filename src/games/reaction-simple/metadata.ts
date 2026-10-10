import type { GameMetadata } from '../../types/game.ts'

export const reactionMetadata = {
  id: 'reaction-simple', name: 'Reaction - Simple', category: 'reaction', icon: '↯', status: 'available',
  description: 'Test your reaction speed across five rounds. Click when the screen changes color. As simple as it gets :)',
  scoringVersion: 4, scorePrecision: 1,
} as const satisfies GameMetadata

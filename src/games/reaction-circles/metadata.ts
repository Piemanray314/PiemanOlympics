import type { GameMetadata } from '../../types/game.ts'

export const circlesMetadata = {
  id: 'reaction-circles', name: 'Reaction - Circles', category: 'reaction', icon: '↯', status: 'available',
  description: 'Click the red circle across five rounds. There are some white circles larping though.',
  scoringVersion: 2, scorePrecision: 1,
} as const satisfies GameMetadata

import type { GameMetadata } from '../../types/game.ts'

export const soundMetadata = {
  id: 'reaction-sound', name: 'Reaction - Sound', category: 'reaction', icon: '↯', status: 'available',
  description: 'Listen and react to Pop across five rounds. Ignore distracting sounds—or wait for the second Pop on Pieman.',
  scoringVersion: 1, scorePrecision: 1,
} as const satisfies GameMetadata

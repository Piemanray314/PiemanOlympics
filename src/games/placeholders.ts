import type { GameMetadata } from '../types/game.ts'

// Library slots only: these are not approved game concepts or mechanics.
export const placeholderGames = [
  { id: 'reaction-placeholder', name: 'Reaction game', category: 'reaction', icon: '↯', description: 'A future reaction and reflexes minigame.', status: 'coming-soon' },
  { id: 'precision-placeholder', name: 'Precision game', category: 'precision', icon: '⌖', description: 'A future mouse precision minigame.', status: 'coming-soon' },
  { id: 'memory-placeholder', name: 'Memory game', category: 'memory', icon: '▦', description: 'A future memory minigame.', status: 'coming-soon' },
  { id: 'rhythm-placeholder', name: 'Timing game', category: 'rhythm', icon: '♫', description: 'A future rhythm and timing minigame.', status: 'coming-soon' },
  { id: 'typing-placeholder', name: 'Typing game', category: 'typing', icon: 'Aa', description: 'A future typing minigame.', status: 'coming-soon' },
  { id: 'logic-placeholder', name: 'Logic game', category: 'logic', icon: '?', description: 'A future logic and problem-solving minigame.', status: 'coming-soon' },
  { id: 'experimental-placeholder', name: 'Experimental game', category: 'experimental', icon: '+', description: 'A future experimental minigame.', status: 'coming-soon' },
] as const satisfies readonly GameMetadata[]

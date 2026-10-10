export const gameCategories = {
  reaction: 'Reaction and reflexes',
  precision: 'Mouse precision',
  memory: 'Memory',
  rhythm: 'Rhythm and timing',
  typing: 'Typing',
  logic: 'Logic and problem-solving',
  experimental: 'Experimental',
} as const

export type GameCategory = keyof typeof gameCategories

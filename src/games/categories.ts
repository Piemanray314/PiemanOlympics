export const gameCategories = {
  reaction: 'Reaction',
  speed: 'Speed',
  aim: 'Aim',
  memory: 'Memory',
  timing: 'Timing',
  color: 'Color',
  audio: 'Audio',
  multitask: 'Multitask',
  typing: 'Typing',
  focus: 'Focus',
  calculation: 'Calculation',
  estimate: 'Estimate',
  physics: 'Physics',
} as const

export type GameCategory = keyof typeof gameCategories

export const categoryAppearance = {
  reaction: { icon: '↯', color: 'var(--skill-reaction)', ink: '#102b40' },
  speed: { icon: '»', color: 'var(--skill-speed)', ink: '#102b40' },
  aim: { icon: '⌖', color: 'var(--skill-aim)', ink: '#fff' },
  memory: { icon: '🂡', color: 'var(--skill-memory)', ink: '#fff' },
  timing: { icon: '⛣', color: 'var(--skill-timing)', ink: '#102b40' },
  color: { icon: '❀', color: 'var(--skill-color)', ink: '#102b40' },
  audio: { icon: '♬', color: 'var(--skill-audio)', ink: '#102b40' },
  multitask: { icon: '☷', color: 'var(--skill-multitask)', ink: '#fff' },
  typing: { icon: 'Aa', color: 'var(--skill-typing)', ink: '#fff' },
  focus: { icon: '🞛', color: 'var(--skill-puzzle)', ink: '#102b40' },
  calculation: { icon: '±', color: 'var(--skill-calculation)', ink: '#fff' },
  estimate: { icon: '≈', color: 'var(--skill-estimate)', ink: '#102b40' },
  physics: { icon: '⚖︎', color: 'var(--skill-physics)', ink: '#102b40' },
} as const satisfies Record<GameCategory, { icon: string; color: string; ink: string }>

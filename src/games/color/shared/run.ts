export type Difficulty = 'normal' | 'hard' | 'pieman'
export const difficulties: Difficulty[] = ['normal', 'hard', 'pieman']
export const difficultyNames = { normal: 'Normal', hard: 'Hard', pieman: 'Pieman' }
export interface RunState { phase: 'title' | 'active' | 'final'; difficulty: Difficulty; startedAt: number; elapsedMs: number }
export const roundPoints = (points: number) => Math.round(points * 10) / 10
export function shuffled<T>(items: readonly T[], random = Math.random) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const item = result[i]
    result[i] = result[j]
    result[j] = item
  }
  return result
}

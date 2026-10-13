export interface RunState {
  phase: 'title' | 'active' | 'final'
  difficulty: 'normal' | 'hard' | 'pieman'
  startedAt: number
  elapsedMs: number
}

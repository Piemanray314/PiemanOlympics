export interface RunRecord<Details = unknown> {
  runId: string
  gameId: string
  difficultyId: string
  completedAt: string
  scoringVersion: number
  score: number
  impure?: boolean
  details: Details
}

export interface RecordRules<R extends RunRecord> {
  gameId: string
  validate: (value: unknown) => value is R
  compare: (a: R, b: R) => number
}

export type SaveOutcome = 'saved' | 'not-qualified' | 'duplicate' | 'failed'

export function formatScore(score: number, precision: 0 | 1 | 2): string {
  return score.toFixed(precision)
}

import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { envelope, rank } from '../shared/records.ts'
import { finite, type Difficulty } from '../shared/common.ts'
import { metadata } from './metadata.ts'
import { score, targets, SCORING_VERSION, type Attempt, type State } from './logic.ts'

export type StopwatchRecord = RunRecord<{ attempts: Attempt[] }>
export function validateRecord(value: unknown): value is StopwatchRecord {
  if (!envelope(value, metadata.id, SCORING_VERSION)) return false
  const mode = value.difficultyId as Difficulty
  const d = value.details as StopwatchRecord['details']
  if (!Array.isArray(d.attempts) || d.attempts.length !== 5 || !d.attempts.every(a => a && finite(a.stoppedMs) && a.stoppedMs >= 0
    && finite(a.speed) && (mode === 'pieman' ? a.speed >= 1 && a.speed <= 2 : a.speed === 1)
    && finite(a.errorMs) && a.errorMs === a.stoppedMs - targets[mode])) return false
  return value.score === score(d.attempts, mode)
}
export const recordRules: RecordRules<StopwatchRecord> = { gameId: metadata.id, validate: validateRecord, compare: rank }
export function result(state: State): Omit<StopwatchRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, scoringVersion: SCORING_VERSION, difficultyId: state.difficulty, score: score(state.attempts, state.difficulty), details: { attempts: state.attempts } }
}

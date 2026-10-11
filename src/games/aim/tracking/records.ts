import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { rank, recordEnvelope } from '../shared/records.ts'
import type { Difficulty } from '../shared/run.ts'
import { metadata } from './metadata.ts'
import { DURATION, score, type State } from './logic.ts'

export type GameRecord = RunRecord<{ onTargetMs: number; durationMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!recordEnvelope(value, metadata.id, metadata.scoringVersion)) return false
  const d = value.details as GameRecord['details']
  return Number.isFinite(d.onTargetMs) && d.onTargetMs >= 0 && d.onTargetMs <= DURATION && d.durationMs === DURATION
    && value.score === score(d.onTargetMs, value.difficultyId as Difficulty)
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare: rank }
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion,
    score: score(state.onTargetMs, state.difficulty), details: { onTargetMs: state.onTargetMs, durationMs: state.elapsedMs } }
}

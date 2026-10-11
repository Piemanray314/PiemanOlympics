import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { count, rank, recordEnvelope } from '../shared/records.ts'
import type { Difficulty } from '../shared/run.ts'
import { metadata } from './metadata.ts'
import { DURATION, score, type State } from './logic.ts'

export type GameRecord = RunRecord<{ hits: number; misses: number; durationMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!recordEnvelope(value, metadata.id, 1) && !recordEnvelope(value, metadata.id, metadata.scoringVersion)) return false
  const d = value.details as GameRecord['details']
  return count(d.hits) && count(d.misses) && d.durationMs === DURATION
    && value.score === score(d.hits, d.misses, value.difficultyId as Difficulty, value.scoringVersion)
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare: rank }
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion,
    score: score(state.hitCount, state.misses, state.difficulty), details: { hits: state.hitCount, misses: state.misses, durationMs: state.elapsedMs } }
}

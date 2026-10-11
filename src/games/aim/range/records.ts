import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { count, rank, recordEnvelope } from '../shared/records.ts'
import type { Difficulty } from '../shared/run.ts'
import { metadata } from './metadata.ts'
import { ATTEMPTS, DURATION, score, type Hit, type State } from './logic.ts'

export type GameRecord = RunRecord<{ hitTargets: Hit[]; attempts: number; durationMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!recordEnvelope(value, metadata.id, 1) && !recordEnvelope(value, metadata.id, metadata.scoringVersion)) return false
  const d = value.details as GameRecord['details']
  const difficulty = value.difficultyId as Difficulty
  const attempts = value.scoringVersion === 1 ? 30 : ATTEMPTS
  const largestRadius = value.scoringVersion === 1 ? 1 / 8 : 3 / 32
  const fastestTravel = value.scoringVersion === 1 ? 500 : 700
  return count(d.attempts) && d.attempts <= attempts && Number.isFinite(d.durationMs) && d.durationMs >= 0 && d.durationMs <= DURATION
    && (d.durationMs === DURATION || d.attempts === attempts) && Array.isArray(d.hitTargets) && d.hitTargets.length <= d.attempts
    && d.hitTargets.every(hit => hit !== null && typeof hit === 'object' && Number.isFinite(hit.travelMs) && hit.travelMs >= fastestTravel && hit.travelMs <= fastestTravel + 1000
      && Number.isFinite(hit.radius) && hit.radius >= largestRadius / 2 && hit.radius <= largestRadius && (difficulty !== 'normal' || hit.radius === largestRadius))
    && value.score === score(d.hitTargets, difficulty, value.scoringVersion)
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare: rank }
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion,
    score: score(state.hitTargets, state.difficulty), details: { hitTargets: state.hitTargets, attempts: state.attempts, durationMs: state.elapsedMs } }
}

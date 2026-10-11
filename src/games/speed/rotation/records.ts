import { isRunRecord } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { difficultyNames, type Difficulty } from '../shared/grid.ts'
import { metadata } from './metadata.ts'
import { DURATION, score, SCORING_VERSION, type State } from './logic.ts'

export type GameRecord = RunRecord<{ rotations: number; penaltyMs: number; durationMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!isRunRecord(value) || value.gameId !== metadata.id || ![1, SCORING_VERSION].includes(value.scoringVersion) || !Object.hasOwn(difficultyNames, value.difficultyId) || !value.details || typeof value.details !== 'object') return false
  const d = value.details as GameRecord['details']
  return Number.isFinite(d.rotations) && d.rotations >= 0 && Number.isFinite(d.penaltyMs) && d.penaltyMs >= 0 && d.penaltyMs <= DURATION
    && (value.difficultyId !== 'normal' || d.penaltyMs === 0) && d.durationMs === DURATION && value.score === score(d.rotations, d.penaltyMs, value.difficultyId as Difficulty, value.scoringVersion)
}
export const recordRules: RecordRules<GameRecord> = {
  gameId: metadata.id, validate: validateRecord,
  compare: (a, b) => b.score - a.score || Date.parse(a.completedAt) - Date.parse(b.completedAt) || (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: SCORING_VERSION, score: score(state.rotations, state.penaltyMs, state.difficulty), details: { rotations: state.rotations, penaltyMs: state.penaltyMs, durationMs: DURATION } }
}

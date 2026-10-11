import { isRunRecord } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { difficultyNames, type Difficulty } from '../shared/grid.ts'
import { metadata } from './metadata.ts'
import { config, score, type State } from './logic.ts'

export type GameRecord = RunRecord<{ elapsedMs: number; mistakes: number; removed: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!isRunRecord(value) || value.gameId !== metadata.id || value.scoringVersion !== metadata.scoringVersion || !Object.hasOwn(difficultyNames, value.difficultyId) || !value.details || typeof value.details !== 'object') return false
  const d = value.details as GameRecord['details']
  const mode = value.difficultyId as Difficulty
  const { columns, rows } = config[mode]
  return Number.isFinite(d.elapsedMs) && d.elapsedMs >= 0 && Number.isSafeInteger(d.mistakes) && d.mistakes >= 0
    && d.removed === columns * rows && value.score === score(d.elapsedMs, d.mistakes, mode)
}
export const recordRules: RecordRules<GameRecord> = {
  gameId: metadata.id, validate: validateRecord,
  compare: (a, b) => b.score - a.score || Date.parse(a.completedAt) - Date.parse(b.completedAt) || (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return {
    gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.elapsedMs, state.mistakes, state.difficulty),
    details: { elapsedMs: state.elapsedMs, mistakes: state.mistakes, removed: state.removed }
  }
}

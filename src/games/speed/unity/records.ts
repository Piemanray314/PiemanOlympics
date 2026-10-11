import { isRunRecord } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { difficultyNames, RUN_DURATION_MS, type Difficulty } from '../shared/grid.ts'
import { metadata } from './metadata.ts'
import { unityScore } from './logic.ts'

export type UnityRecord = RunRecord<{ boardsCompleted: number; squaresToggled: number; durationMs: number }>
export function validateRecord(value: unknown): value is UnityRecord {
  if (!isRunRecord(value) || value.gameId !== metadata.id || !Object.hasOwn(difficultyNames, value.difficultyId)
    || ![1, 2].includes(value.scoringVersion) || !value.details || typeof value.details !== 'object') return false
  const details = value.details as UnityRecord['details']
  return Number.isSafeInteger(details.boardsCompleted) && details.boardsCompleted >= 0
    && Number.isSafeInteger(details.squaresToggled) && details.squaresToggled >= details.boardsCompleted
    && details.durationMs === RUN_DURATION_MS && value.score === unityScore(details.boardsCompleted, value.difficultyId as Difficulty, value.scoringVersion)
}
export const recordRules: RecordRules<UnityRecord> = {
  gameId: metadata.id, validate: validateRecord,
  compare: (a, b) => b.score - a.score || Date.parse(a.completedAt) - Date.parse(b.completedAt)
    || (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0),
}

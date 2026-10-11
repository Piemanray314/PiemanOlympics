import { isRunRecord } from '../../../data/gameRecords.ts'
import type { RunRecord } from '../../../types/records.ts'
import { difficultyNames } from './common.ts'

export function envelope(value: unknown, id: string, version: number): value is RunRecord {
  return isRunRecord(value) && value.gameId === id && value.scoringVersion === version
    && Object.hasOwn(difficultyNames, value.difficultyId) && !!value.details && typeof value.details === 'object'
}
export function rank(a: RunRecord, b: RunRecord) {
  return b.score - a.score || Date.parse(a.completedAt) - Date.parse(b.completedAt)
    || (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0)
}

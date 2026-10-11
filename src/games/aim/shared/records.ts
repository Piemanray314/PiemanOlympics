import { isRunRecord } from '../../../data/gameRecords.ts'
import type { RunRecord } from '../../../types/records.ts'
import { difficultyNames } from './run.ts'

export function recordEnvelope(value: unknown, id: string, version: number): value is RunRecord {
  return isRunRecord(value) && value.gameId === id && value.scoringVersion === version
    && Object.hasOwn(difficultyNames, value.difficultyId) && value.details !== null && typeof value.details === 'object'
}
export function count(value: unknown): value is number { return Number.isSafeInteger(value) && (value as number) >= 0 }
export function rank(a: RunRecord, b: RunRecord) {
  return b.score - a.score || Date.parse(a.completedAt) - Date.parse(b.completedAt)
    || (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0)
}

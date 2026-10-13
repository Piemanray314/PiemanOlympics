import { isRunRecord } from '../../../types/records.ts'
import type { RunRecord } from '../../../types/records.ts'
import { difficulties } from './run.ts'

export function validEnvelope(value: unknown, gameId: string, versions: readonly number[] = [1]): value is RunRecord {
  return isRunRecord(value) && value.gameId === gameId && versions.includes(value.scoringVersion)
    && difficulties.includes(value.difficultyId as 'normal') && value.score >= 0 && !!value.details && typeof value.details === 'object'
}
export const finiteNonnegative = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
export const nonnegativeInteger = (value: unknown): value is number => finiteNonnegative(value) && Number.isSafeInteger(value)
export const compare = (a: RunRecord, b: RunRecord) => b.score - a.score || Date.parse(a.completedAt) - Date.parse(b.completedAt) || a.runId.localeCompare(b.runId)

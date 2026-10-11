import type { RecordRules, RunRecord } from '../../src/types/records.ts'
import { metadata } from './metadata.ts'

// Replace unknown with the approved raw results and summary statistics.
export type GameRecord = RunRecord<unknown>

export function validateRecord(value: unknown): value is GameRecord {
  // Deliberately reject all input until complete-run and score checks exist.
  void value
  return false
}

export const recordRules: RecordRules<GameRecord> = {
  gameId: metadata.id,
  validate: validateRecord,
  // Higher scores first; change only if the approved game ranks differently.
  compare: (a, b) => b.score - a.score
    || Date.parse(a.completedAt) - Date.parse(b.completedAt)
    || (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0),
}

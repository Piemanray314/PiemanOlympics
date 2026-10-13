import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { score } from './logic.ts'
import type { Attempt, State } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { grayFor, isRgb, isRgb888 } from '../shared/colors.ts'
import { compare, finiteNonnegative, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ attempts: Attempt[]; elapsedMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id)) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  if (!finiteNonnegative(d.elapsedMs) || !Array.isArray(d.attempts) || d.attempts.length !== 5) return false
  for (const a of d.attempts) {
    if (!a || !isRgb888(a.reference) || !finiteNonnegative(a.elapsedMs) || (a.reviewMs !== undefined && !finiteNonnegative(a.reviewMs))) return false
    if (mode === 'pieman') {
      if (!Number.isInteger(a.lockedChannel) || a.lockedChannel === null || a.lockedChannel < 0 || a.lockedChannel > 2 || !isRgb(a.guess)
        || a.guess[a.lockedChannel] !== a.reference[a.lockedChannel] || Math.abs(a.reference[a.lockedChannel] - grayFor(a.reference)) < 30) return false
    } else if (a.lockedChannel !== null || !finiteNonnegative(a.guess) || a.guess > 255) return false
  }
  return Math.abs(d.attempts.reduce((sum, a) => sum + a.elapsedMs + (a.reviewMs ?? 0), 0) - d.elapsedMs) < 1e-5 && r.score === score(d.attempts, mode)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.attempts, state.difficulty), details: { attempts: state.attempts, elapsedMs: state.elapsedMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

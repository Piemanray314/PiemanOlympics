import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { durationMs, score } from './logic.ts'
import type { Attempt, State } from './logic.ts'
import { validPuzzle } from './mixing.ts'
import { isRgb } from '../shared/colors.ts'
import type { Difficulty } from '../shared/run.ts'
import { compare, finiteNonnegative, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ attempts: Attempt[]; elapsedMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id)) return false
  const r = value as GameRecord
  const mode = r.difficultyId as Difficulty
  const d = r.details
  if (!finiteNonnegative(d.elapsedMs) || !Array.isArray(d.attempts) || d.attempts.length !== 5) return false
  if (!d.attempts.every(a => a && validPuzzle(a.puzzle, mode) && Array.isArray(a.guesses) && a.guesses.length === (mode === 'pieman' ? 2 : 1) && a.guesses.every(isRgb)
    && finiteNonnegative(a.elapsedMs) && (mode !== 'pieman' || a.elapsedMs <= durationMs) && finiteNonnegative(a.reviewMs))) return false
  return Math.abs(d.attempts.reduce((sum, a) => sum + a.elapsedMs + a.reviewMs, 0) - d.elapsedMs) < 1e-5 && r.score === score(d.attempts, mode)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.attempts, state.difficulty), details: { attempts: state.attempts, elapsedMs: state.elapsedMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

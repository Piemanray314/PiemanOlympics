import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { DURATION, matches, score } from './logic.ts'
import type { Attempt, State } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { compare, finiteNonnegative, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ attempts: Attempt[]; elapsedMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id)) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  if (d.elapsedMs !== DURATION || !Array.isArray(d.attempts) || d.attempts.length > 1024) return false
  let previous = 0
  let wrong = false
  for (const a of d.attempts) {
    if (!a || !a.card || !['topWord', 'topColor', 'bottomWord', 'bottomColor'].every(key => Number.isInteger(a.card[key as keyof typeof a.card]) && a.card[key as keyof typeof a.card] >= 0 && a.card[key as keyof typeof a.card] < 10)
      || typeof a.answer !== 'boolean' || !finiteNonnegative(a.atMs) || a.atMs >= DURATION || !finiteNonnegative(a.responseMs)
      || !Array.isArray(a.position) || a.position.length !== 2 || !a.position.every(finiteNonnegative)
      || a.atMs - a.responseMs + 1e-7 < previous + (wrong ? 1000 : 0)) return false
    previous = a.atMs
    wrong = a.answer !== matches(a.card, mode)
  }
  return r.score === score(d.attempts, mode)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.attempts, state.difficulty), details: { attempts: state.attempts, elapsedMs: state.elapsedMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

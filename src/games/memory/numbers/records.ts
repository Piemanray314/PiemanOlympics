import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { config, legacyConfig, minimumElapsedMs, score } from './logic.ts'
import type { State } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { compare, finiteNonnegative, nonnegativeInteger, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ completedRounds: number; attempted: string; correct: string; reason: 'wrong' | 'timeout'; elapsedMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id, [1, 2])) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  const minimum = minimumElapsedMs(d.completedRounds, mode, r.scoringVersion)
  return nonnegativeInteger(d.completedRounds) && finiteNonnegative(d.elapsedMs) && typeof d.attempted === 'string' && /^[0-9]*$/.test(d.attempted)
    && typeof d.correct === 'string' && /^[1-9][0-9]*$/.test(d.correct) && d.correct.length === (r.scoringVersion === 1 ? legacyConfig : config)[mode].start + d.completedRounds
    && d.elapsedMs >= minimum + (d.reason === 'timeout' ? 10000 : 0) && d.elapsedMs <= minimum + (d.completedRounds + 1) * 10000
    && (d.reason === 'timeout' || (d.reason === 'wrong' && d.attempted !== d.correct)) && r.score === score(d.completedRounds, mode)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.completedRounds, state.difficulty),
    details: { completedRounds: state.completedRounds, attempted: state.answer, correct: state.numbers[state.selected], reason: state.reason!, elapsedMs: state.elapsedMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

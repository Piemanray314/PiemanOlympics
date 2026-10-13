import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { countFor, finalSize, jitterLimit, maximumRounds, recallColors, score, sizeFor } from './logic.ts'
import type { Color, State } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { compare, finiteNonnegative, nonnegativeInteger, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ cleared: number; colors: Color[]; asked: Color; attempted: string; reason: 'wrong' | 'timeout' | 'saturated'; elapsedMs: number; automaticRounds?: number; delayMs?: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id, [1, 2, 3])) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  if (!nonnegativeInteger(d.cleared) || !finiteNonnegative(d.elapsedMs) || !Array.isArray(d.colors) || typeof d.attempted !== 'string' || !/^[0-9]*$/.test(d.attempted)) return false
  const saturated = d.reason === 'saturated'
  if (!['wrong', 'timeout', 'saturated'].includes(d.reason) || (saturated && d.cleared === 0)) return false
  const round = d.cleared + (saturated ? 0 : 1)
  if (round > (mode === 'normal' && r.scoringVersion < 3 ? 84 : maximumRounds[mode])) return false
  const size = sizeFor(round, mode)
  if (d.colors.length !== size ** 2 || !d.colors.every(c => ['white', ...recallColors].includes(c)) || !recallColors.includes(d.asked)) return false
  const colored = d.colors.filter(c => c !== 'white').length
  const blue = d.colors.filter(c => c === 'sky-blue').length
  const green = d.colors.filter(c => c === 'lime').length
  const nominal = countFor(round, mode)
  if (mode === 'pieman') {
    if (colored !== Math.min(nominal, size ** 2)) return false
  } else {
    if (d.asked !== 'sky-blue' || d.colors.includes('light-red') || (mode === 'normal' || round < 10) && green !== 0) return false
    const lower = Math.max(0, Math.min(size ** 2, Math.round(nominal - jitterLimit(mode, r.scoringVersion))))
    const upper = Math.min(size ** 2, Math.round(nominal + jitterLimit(mode, r.scoringVersion)))
    // Green can replace blue or white, so the original blue count lies in this interval.
    if (blue > upper || blue + green < lower || colored > upper + green) return false
  }
  const correct = String(d.colors.filter(c => c === d.asked).length)
  if (saturated ? size !== finalSize(mode) || colored !== size ** 2 || d.attempted !== correct : d.reason === 'wrong' && d.attempted === correct) return false
  let automatic = 0
  let delay = 0
  if (r.scoringVersion >= 2) {
    if (!nonnegativeInteger(d.automaticRounds) || d.automaticRounds > d.cleared || !finiteNonnegative(d.delayMs)
      || (d.automaticRounds === 0 && d.delayMs !== 0) || (d.reason === 'timeout' && d.attempted === correct)) return false
    automatic = d.automaticRounds
    delay = d.delayMs
  }
  const elapsed = d.elapsedMs - delay
  return elapsed + 1e-7 >= round * 3000 + automatic * 5000 + (d.reason === 'timeout' ? 5000 : 0) && elapsed <= round * 8000 + 1e-7 && r.score === score(d.cleared, mode)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.cleared, state.difficulty),
    details: { cleared: state.cleared, colors: state.colors, asked: state.asked, attempted: state.answer, reason: state.reason!, elapsedMs: state.elapsedMs, automaticRounds: state.automaticRounds, delayMs: state.delayMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

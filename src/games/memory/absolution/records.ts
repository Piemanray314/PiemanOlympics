import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { config, score } from './logic.ts'
import type { Attempt, State, Tile } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { standardColors } from '../../shared/colors.ts'
import { gameSymbols } from '../../shared/symbols.ts'
import { compare, finiteNonnegative, nonnegativeInteger, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ elapsedMs: number; mistakes: number; tiles: Tile[]; attempts: Attempt[] }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id, [1, 2, 3])) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  const c = config[mode]
  const count = c.rows * c.columns
  if (!finiteNonnegative(d.elapsedMs) || !nonnegativeInteger(d.mistakes) || !Array.isArray(d.tiles) || d.tiles.length !== count || !Array.isArray(d.attempts)) return false
  if (!d.tiles.every(t => t && standardColors.includes(t.color) && typeof t.symbol === 'string') || new Set(d.tiles.map(t => `${t.color}:${t.symbol}`)).size !== count) return false
  if (r.scoringVersion >= 2 && mode !== 'pieman' && d.tiles.some(t => t.color === 'white')) return false
  if (mode === 'normal' && !d.tiles.every(t => t.symbol === '')) return false
  if (mode !== 'normal' && !d.tiles.every(t => gameSymbols.includes(t.symbol))) return false
  if (mode === 'pieman' && !d.tiles.every(t => t.color === 'white')) return false
  if (mode === 'hard' && (new Set(d.tiles.map(t => t.color)).size !== 5 || !d.tiles.every(t => d.tiles.filter(other => other.color === t.color).length === 3))) return false
  const removed = new Set<number>()
  let target: number | null = null
  let mistakes = 0
  for (const attempt of d.attempts) {
    if (!attempt || !nonnegativeInteger(attempt.cell) || !nonnegativeInteger(attempt.target) || attempt.cell >= count || attempt.target >= count || removed.has(attempt.cell) || removed.has(attempt.target)
      || (target !== null && attempt.target !== target)) return false
    if (attempt.cell === attempt.target) { removed.add(attempt.cell); target = null }
    else { mistakes++; target = attempt.target }
  }
  return removed.size === count && mistakes === d.mistakes && r.score === score(d.elapsedMs, d.mistakes, mode, r.scoringVersion)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.elapsedMs, state.mistakes, state.difficulty),
    details: { elapsedMs: state.elapsedMs, mistakes: state.mistakes, tiles: state.tiles, attempts: state.attempts } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

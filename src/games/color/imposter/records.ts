import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { difference, durationMs, score, sizes } from './logic.ts'
import type { Board, State } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { isRgb888 } from '../shared/colors.ts'
import { compare, nonnegativeInteger, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ cleared: number; identified?: number; wrong: number; elapsedMs: number; board: Board; selected: number[]; wrongCell: number | null }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id, [1, 2])) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  if (!nonnegativeInteger(d.cleared) || !nonnegativeInteger(d.wrong) || d.wrong > 30 || d.elapsedMs !== durationMs || !d.board || !isRgb888(d.board.base)
    || d.board.number !== d.cleared + d.wrong + (d.wrongCell === null ? 1 : 0) || !Array.isArray(d.board.targets) || !Array.isArray(d.selected)) return false
  const targets = d.board.targets
  if (targets.length < 1 || targets.length > (mode === 'pieman' ? 4 : 1) || new Set(targets.map(t => t?.cell)).size !== targets.length
    || !targets.every(t => t && nonnegativeInteger(t.cell) && t.cell < sizes[mode] ** 2 && isRgb888(t.rgb)
      && t.rgb.reduce((sum, c, i) => sum + Math.abs(c - d.board.base[i]), 0) === difference(mode, d.cleared, r.scoringVersion))) return false
  if (!targets.every(t => t.rgb.filter((c, i) => c !== d.board.base[i]).length === Math.min(3, difference(mode, d.cleared, r.scoringVersion)))) return false
  if (new Set(d.selected).size !== d.selected.length || d.selected.length >= targets.length || !d.selected.every(cell => targets.some(t => t.cell === cell))) return false
  if (d.wrongCell !== null && (!nonnegativeInteger(d.wrongCell) || d.wrongCell >= sizes[mode] ** 2 || targets.some(t => t.cell === d.wrongCell) || d.wrong === 0)) return false
  if (r.scoringVersion === 2 && (!nonnegativeInteger(d.identified) || (mode !== 'pieman' ? d.identified !== d.cleared : d.identified < d.cleared + d.selected.length || d.identified > 4 * d.cleared + 3 * d.wrong + d.selected.length))) return false
  return r.score === score(d.cleared, mode, d.identified, r.scoringVersion)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: SCORING_VERSION, score: score(state.cleared, state.difficulty, state.identified),
    details: { cleared: state.cleared, identified: state.identified, wrong: state.wrong, elapsedMs: state.elapsedMs, board: state.board!, selected: state.selected, wrongCell: state.wrongCell } }
}
const SCORING_VERSION = metadata.scoringVersion
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

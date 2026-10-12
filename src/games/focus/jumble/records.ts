import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { blueCount, recallDelay, score, sizeFor } from './logic.ts'
import type { State, Tile } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { compare, finiteNonnegative, nonnegativeInteger, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ cleared: number; tiles: Tile[]; selected: number[]; wrong: number | null; elapsedMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id)) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  if (!nonnegativeInteger(d.cleared) || d.cleared > 25 || !finiteNonnegative(d.elapsedMs) || !Array.isArray(d.tiles) || !Array.isArray(d.selected)) return false
  const round = Math.min(25, d.cleared + 1)
  const size = sizeFor(round)
  if (d.tiles.length !== Math.floor(size ** 2 / 3) || !d.tiles.every((t, i) => t && t.id === i && typeof t.blue === 'boolean'
    && nonnegativeInteger(t.from) && t.from < size ** 2 && nonnegativeInteger(t.to) && t.to < size ** 2)) return false
  if (new Set(d.tiles.map(t => t.from)).size !== d.tiles.length || new Set(d.tiles.map(t => t.to)).size !== d.tiles.length
    || d.tiles.filter(t => t.blue).length !== blueCount(round, mode)) return false
  if (new Set(d.selected).size !== d.selected.length || !d.selected.every(id => nonnegativeInteger(id) && d.tiles[id]?.blue)) return false
  const complete = d.cleared === 25
  if (complete ? d.wrong !== null || d.selected.length !== blueCount(25, mode)
    : !nonnegativeInteger(d.wrong) || !d.tiles[d.wrong] || d.tiles[d.wrong].blue || d.selected.length >= blueCount(round, mode)) return false
  return d.elapsedMs >= (d.cleared + (complete ? 0 : 1)) * recallDelay(mode) + (complete ? 0 : 1000) && r.score === score(d.cleared, mode)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: SCORING_VERSION, score: score(state.cleared, state.difficulty),
    details: { cleared: state.cleared, tiles: state.tiles, selected: state.selected, wrong: state.wrong, elapsedMs: state.elapsedMs } }
}
const SCORING_VERSION = metadata.scoringVersion
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

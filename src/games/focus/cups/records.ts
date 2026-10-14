import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { minimumElapsedMs, maximumWins, score, settings } from './logic.ts'
import type { State, Swap } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { compare, finiteNonnegative, nonnegativeInteger, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ wins: number; swaps: Swap[]; gray: number; red: number | null; asked: 'gray' | 'red'; selected: number; elapsedMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id, [1, 2, 3, 4])) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  if (!nonnegativeInteger(d.wins) || !finiteNonnegative(d.elapsedMs) || !Array.isArray(d.swaps)) return false
  const capped = r.scoringVersion >= 4 && d.wins === maximumWins[mode]
  if (r.scoringVersion >= 4 && d.wins > maximumWins[mode]) return false
  const c = settings(d.wins + (capped ? 0 : 1), mode)
  const cup = (id: unknown) => nonnegativeInteger(id) && id < c.cups
  if (!cup(d.gray) || !cup(d.selected) || (d.asked !== 'gray' && d.asked !== 'red')) return false
  if (mode === 'pieman' ? !cup(d.red) || d.red === d.gray : d.red !== null || d.asked !== 'gray') return false
  if ((d.selected === (d.asked === 'gray' ? d.gray : d.red)) !== capped || d.swaps.length !== c.shuffles
    || !d.swaps.every(s => s && cup(s.a) && cup(s.b) && s.a !== s.b && typeof s.up === 'boolean')) return false
  return d.elapsedMs + 1e-7 >= minimumElapsedMs(d.wins, mode, r.scoringVersion, capped) && r.score === score(d.wins, mode, r.scoringVersion)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.wins, state.difficulty),
    details: { wins: state.wins, swaps: state.swaps, gray: state.gray, red: state.red, asked: state.asked, selected: state.selected!, elapsedMs: state.elapsedMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { counts, distance, match, radius, score } from './logic.ts'
import type { Area, Point, State } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { compare, finiteNonnegative, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ area: Area; targets: Point[]; guesses: Point[]; elapsedMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id, [1, 2, 3])) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  if (r.scoringVersion >= 3 && (!d.area || d.area.width !== 1.5 || d.area.height !== 1)) return false
  if (!d.area || !finiteNonnegative(d.area.width) || !finiteNonnegative(d.area.height) || d.area.width === 0 || d.area.height === 0 || !finiteNonnegative(d.elapsedMs)
    || !Array.isArray(d.targets) || !Array.isArray(d.guesses) || d.targets.length !== counts[mode] || d.guesses.length !== counts[mode]) return false
  const inside = (p: Point) => !!p && finiteNonnegative(p.x) && finiteNonnegative(p.y) && p.x <= d.area.width && p.y <= d.area.height
  const rad = radius(d.area)
  if (!(rad > 0) || !Number.isFinite(rad)) return false
  if (![...d.targets, ...d.guesses].every(inside) || !d.targets.every((p, i) => p.x >= rad && p.y >= rad && p.x <= d.area.width - rad && p.y <= d.area.height - rad
    && d.targets.slice(i + 1).every(other => distance(p, other) + 1e-12 >= 20 * rad))) return false
  return r.score === score(match(d.guesses, d.targets, d.area).reduce((sum, pair) => sum + pair.d, 0), mode, r.scoringVersion)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(match(state.guesses, state.targets, state.area).reduce((sum, pair) => sum + pair.d, 0), state.difficulty),
    details: { area: state.area, targets: state.targets, guesses: state.guesses, elapsedMs: state.elapsedMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

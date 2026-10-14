import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { recordEnvelope, rank } from '../shared/records.ts'
import type { Area, Point } from '../shared/geometry.ts'
import type { Difficulty } from '../shared/run.ts'
import { BALL_RADIUS, maxCharge, motion, ROUNDS, score, trace } from './logic.ts'
import type { Shot, State } from './logic.ts'
import { metadata } from './metadata.ts'

export type GameRecord = RunRecord<{ area: Area; shots: Shot[]; elapsedMs: number }>
const point = (p: Point) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y)
const close = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-7
export function validateRecord(value: unknown): value is GameRecord {
  if (!recordEnvelope(value, metadata.id, metadata.scoringVersion)) return false
  const r = value as GameRecord
  const { area, shots, elapsedMs } = r.details
  if (!area || !(area.width === 1.5 && area.height === 1 || area.width === 1 && area.height === 1.5)
    || !Array.isArray(shots) || shots.length !== ROUNDS || !Number.isFinite(elapsedMs) || elapsedMs < 0) return false
  let previous: Point | null = null
  let duration = 0
  for (const s of shots) {
    if (!s || !point(s.start) || !point(s.goal) || !point(s.drag) || !point(s.stop) || !Array.isArray(s.walls)
      || s.start.x < BALL_RADIUS || s.start.x > area.width - BALL_RADIUS || s.start.y < BALL_RADIUS || s.start.y > area.height - BALL_RADIUS
      || s.goal.x < 0.125 || s.goal.x > area.width - 0.125 || s.goal.y < 0.125 || s.goal.y > area.height - 0.125
      || Math.hypot(s.start.x - s.goal.x, s.start.y - s.goal.y) < 0.5 - 1e-7
      || Math.hypot(s.drag.x, s.drag.y) < 1e-9 || Math.hypot(s.drag.x, s.drag.y) > maxCharge(area) + 1e-7) return false
    if (previous ? !close(previous, s.start) : s.start.x < area.width / 4 || s.start.x > area.width * 3 / 4 || s.start.y < area.height / 4 || s.start.y > area.height * 3 / 4) return false
    const end = trace(s.start, s.drag, area)
    if (!close(s.stop, end.point) || JSON.stringify(s.walls) !== JSON.stringify(end.walls) || Math.abs(s.flightMs - motion(s.drag, area).flightMs) > 1e-7 || !Number.isFinite(s.flightMs)) return false
    previous = s.stop
    duration += s.flightMs
  }
  return elapsedMs + 1e-7 >= duration && r.score === score(shots, r.difficultyId as Difficulty)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.shots, state.difficulty), details: { area: state.area, shots: state.shots, elapsedMs: state.elapsedMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare: rank }

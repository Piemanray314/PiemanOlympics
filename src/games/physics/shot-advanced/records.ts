import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { recordEnvelope, rank, count } from '../shared/records.ts'
import { maxCharge } from '../shared/shotControl.ts'
import type { Point, Area } from '../shared/geometry.ts'
import type { Difficulty } from '../shared/run.ts'
import { config, outcome, score } from './logic.ts'
import type { State, Shot, Reason } from './logic.ts'
import { ballRadius, simulate } from './physics.ts'
import { metadata } from './metadata.ts'

export type GameRecord = RunRecord<{ area: Area; initialBalls: Point[]; shots: Shot[]; wins: number; lives: number; reason: Reason; elapsedMs: number }>
const point = (p: Point) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y)
export function validateRecord(value: unknown): value is GameRecord {
  if (!recordEnvelope(value, metadata.id, 1) && !recordEnvelope(value, metadata.id, metadata.scoringVersion)) return false
  const r = value as GameRecord
  const d = r.details
  const { area, initialBalls, shots } = d
  const mode = r.difficultyId as Difficulty
  if (!area || !(area.width === 1.5 && area.height === 1 || area.width === 1 && area.height === 1.5)
    || !Array.isArray(initialBalls) || initialBalls.length !== 4 || !initialBalls.every((p, i) => point(p) && p.x >= (i === 0 ? area.width / 4 : 0.125) && p.x <= (i === 0 ? area.width * 3 / 4 : area.width - 0.125) && p.y >= (i === 0 ? area.height / 4 : 0.125) && p.y <= (i === 0 ? area.height * 3 / 4 : area.height - 0.125))
    || !initialBalls.every((p, i) => initialBalls.slice(i + 1).every(b => Math.hypot(p.x - b.x, p.y - b.y) >= 4 * ballRadius(r.scoringVersion) - 1e-8))
    || !Array.isArray(shots) || shots.length === 0 || !count(d.wins) || !count(d.lives) || !Number.isFinite(d.elapsedMs) || d.elapsedMs < 0) return false
  let balls = initialBalls
  let lives = 3
  let wins = 0
  let previousEnd = 0
  let reason: Reason | null = null
  try {
    for (const shot of shots) {
      if (reason || !shot || !point(shot.drag) || Math.hypot(shot.drag.x, shot.drag.y) < 1e-9 || Math.hypot(shot.drag.x, shot.drag.y) > maxCharge(area) + 1e-8
        || !Number.isFinite(shot.atMs) || shot.atMs < 0 || shot.atMs + 1e-7 < previousEnd) return false
      const simulation = simulate(balls, shot.drag, area, r.scoringVersion)
      const result = outcome(simulation, mode, lives, r.scoringVersion)
      balls = simulation.end
      wins += Number(result.win)
      lives = result.lives
      reason = result.reason ?? (score(wins, mode) === config[mode].cap ? 'cap' : null)
      previousEnd = shot.atMs + simulation.flightMs
    }
  } catch { return false }
  return reason !== null && d.reason === reason && d.wins === wins && d.lives === lives && d.elapsedMs + 1e-7 >= previousEnd && r.score === score(wins, mode)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.wins, state.difficulty), details: { area: state.area, initialBalls: state.initialBalls, shots: state.shots, wins: state.wins, lives: state.lives, reason: state.reason as Reason, elapsedMs: state.elapsedMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare: rank }

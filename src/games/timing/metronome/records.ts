import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { envelope, rank } from '../shared/records.ts'
import { finite, type Difficulty } from '../shared/common.ts'
import { metadata } from './metadata.ts'
import { averageError, score, testStart, SCORING_VERSION, type State } from './logic.ts'

export type MetronomeRecord = RunRecord<{ bpm: number; clicks: number[]; averageErrorMs: number }>
export function validateRecord(value: unknown): value is MetronomeRecord {
  if (!envelope(value, metadata.id, 1) && !envelope(value, metadata.id, SCORING_VERSION)) return false
  const d = value.details as MetronomeRecord['details']
  const mode = value.difficultyId as Difficulty
  const low = mode === 'normal' ? 100 : 150
  if (!Number.isInteger(d.bpm) || d.bpm < low || d.bpm > low + 50 || !Array.isArray(d.clicks) || d.clicks.length !== 20
    || !d.clicks.every((click, i) => finite(click) && click >= testStart(d.bpm, mode) && (i === 0 || click >= d.clicks[i - 1]))) return false
  return d.averageErrorMs === averageError(d.clicks, d.bpm) && value.score === score(d.clicks, d.bpm, mode, value.scoringVersion)
}
export const recordRules: RecordRules<MetronomeRecord> = { gameId: metadata.id, validate: validateRecord, compare: rank }
export function result(state: State): Omit<MetronomeRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, scoringVersion: SCORING_VERSION, difficultyId: state.difficulty, score: score(state.clicks, state.bpm, state.difficulty),
    details: { bpm: state.bpm, clicks: state.clicks, averageErrorMs: averageError(state.clicks, state.bpm)! } }
}

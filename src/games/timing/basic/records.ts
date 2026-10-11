import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { envelope, rank } from '../shared/records.ts'
import { finite, type Difficulty } from '../shared/common.ts'
import { metadata } from './metadata.ts'
import { averageError, noteCount, hitWindow, score, SCORING_VERSION, type State } from './logic.ts'

export type BasicRecord = RunRecord<{ hits: (number | null)[]; spawns: number[]; averageErrorMs: number | null }>
export function validateRecord(value: unknown): value is BasicRecord {
  if (!envelope(value, metadata.id, 1) && !envelope(value, metadata.id, SCORING_VERSION)) return false
  const mode = value.difficultyId as Difficulty
  const version = value.scoringVersion
  const count = noteCount(mode, version)
  const d = value.details as BasicRecord['details']
  if (!Array.isArray(d.hits) || d.hits.length !== count || !d.hits.every(hit => hit === null || (finite(hit) && Math.abs(hit) <= hitWindow(mode, version)))
    || !Array.isArray(d.spawns) || d.spawns.length !== count || d.spawns[0] !== 0 || !d.spawns.every(finite)) return false
  for (let i = 1; i < count; i++) {
    const gap = d.spawns[i] - d.spawns[i - 1]
    if (mode === 'normal' ? gap !== 750 : mode === 'hard' ? gap !== 500 && gap !== 1000 : gap < (version === 1 ? 500 : 200) - 1e-9 || gap > 1000 + 1e-9) return false
  }
  return d.averageErrorMs === averageError(d.hits) && value.score === score(d.hits, mode, version)
}
export const recordRules: RecordRules<BasicRecord> = { gameId: metadata.id, validate: validateRecord, compare: rank }
export function result(state: State): Omit<BasicRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, scoringVersion: SCORING_VERSION, difficultyId: state.difficulty,
    score: score(state.hits, state.difficulty), details: { hits: state.hits, spawns: state.spawns, averageErrorMs: averageError(state.hits) } }
}

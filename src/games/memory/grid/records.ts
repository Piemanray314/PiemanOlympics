import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { boardSize, initialState, score, transition } from './logic.ts'
import type { Board, State } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { compare, finiteNonnegative, nonnegativeInteger, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ cleared: number; board: Board; inputs: number[]; reason: 'mistakes' | 'order' | 'complete'; elapsedMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id)) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  if (!nonnegativeInteger(d.cleared) || d.cleared > 32 || !finiteNonnegative(d.elapsedMs) || !d.board || !Array.isArray(d.inputs) || d.inputs.length > 100) return false
  const b = d.board
  const count = d.reason === 'complete' ? 36 : 5 + d.cleared
  const cells = (v: unknown): v is number[] => Array.isArray(v) && v.every(i => nonnegativeInteger(i) && i < b.size ** 2) && new Set(v).size === v.length
  if (b.size !== boardSize(count) || !cells(b.targets) || b.targets.length !== count || !cells(b.green) || !b.green.every(i => b.targets.includes(i))) return false
  if (mode === 'pieman' ? b.green.length !== Math.ceil(count / 2) : b.green.length !== 0) return false
  if (mode === 'hard' ? !b.targets.includes(b.start) || !b.targets.includes(b.end) || b.start === b.end : b.start !== -1 || b.end !== -1) return false
  let state: State = { ...initialState, ...b, phase: 'active', stage: 'recall', difficulty: mode, cleared: d.reason === 'complete' ? 31 : d.cleared }
  for (const [i, cell] of d.inputs.entries()) {
    if (state.stage !== 'recall') return false
    const next = transition(state, { type: 'input', now: i, cell, board: state.cleared })
    if (next.inputs.length !== state.inputs.length + 1) return false
    state = next
  }
  const completed = d.reason === 'complete' && d.cleared === 32 && state.stage === 'success'
  return (completed || (state.stage === 'reveal' && state.reason === d.reason)) && r.score === score(d.cleared, mode)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.cleared, state.difficulty),
    details: { cleared: state.cleared, board: { targets: state.targets, green: state.green, start: state.start, end: state.end, size: state.size }, inputs: state.inputs, reason: state.reason!, elapsedMs: state.elapsedMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

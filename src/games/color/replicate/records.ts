import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { exposureMs, score } from './logic.ts'
import type { Attempt, State } from './logic.ts'
import type { Difficulty } from '../shared/run.ts'
import { isRgb, isRgb888 } from '../shared/colors.ts'
import { changeControl, controlMaxima, createControls } from '../shared/controls.ts'
import { compare, finiteNonnegative, validEnvelope } from '../shared/records.ts'

export type GameRecord = RunRecord<{ attempts: Attempt[]; elapsedMs: number }>
export function validateRecord(value: unknown): value is GameRecord {
  if (!validEnvelope(value, metadata.id)) return false
  const r = value as GameRecord
  const d = r.details
  const mode = r.difficultyId as Difficulty
  if (!finiteNonnegative(d.elapsedMs) || !Array.isArray(d.attempts) || d.attempts.length !== 5) return false
  for (const a of d.attempts) {
    if (!a || !Array.isArray(a.references) || a.references.length !== (mode === 'normal' ? 1 : 2) || !a.references.every(isRgb888)
      || !Number.isInteger(a.asked) || a.asked < 0 || a.asked >= a.references.length || !isRgb888(a.initial) || !isRgb(a.guess)
      || !finiteNonnegative(a.elapsedMs) || a.elapsedMs < exposureMs(mode) || !Array.isArray(a.edits)) return false
    if (a.reviewMs !== undefined && !finiteNonnegative(a.reviewMs)) return false
    if (a.initial.every((c, i) => c === a.references[a.asked][i])) return false
    if (mode !== 'pieman') { if (a.edits.length !== 0) return false }
    else {
      if (a.edits.length > 3) return false
      let controls = createControls(a.initial)
      const used = new Set<number>()
      for (const edit of a.edits) {
        if (!edit || !['hsv', 'rgb'].includes(edit.mode) || !Number.isInteger(edit.index) || edit.index < 0 || edit.index > 2 || used.has(edit.index)
          || !finiteNonnegative(edit.value) || edit.value > controlMaxima[edit.mode][edit.index]) return false
        controls = { ...controls, mode: edit.mode }
        controls = changeControl(controls, edit.index, edit.value)
        used.add(edit.index)
      }
      if (controls.rgb.some((c, i) => Math.abs(c - a.guess[i]) > 1e-7)) return false
    }
  }
  return Math.abs(d.attempts.reduce((sum, a) => sum + a.elapsedMs + (a.reviewMs ?? 0), 0) - d.elapsedMs) < 1e-5 && r.score === score(d.attempts, mode)
}
export function result(state: State): Omit<GameRecord, 'runId' | 'completedAt'> {
  return { gameId: metadata.id, difficultyId: state.difficulty, scoringVersion: metadata.scoringVersion, score: score(state.attempts, state.difficulty), details: { attempts: state.attempts, elapsedMs: state.elapsedMs } }
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare }

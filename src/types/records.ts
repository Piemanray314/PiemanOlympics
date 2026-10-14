import type { RunFlag } from '../data/runFlags.ts'
import type { RunEvidence } from './telemetry.ts'
import { validEvidence } from '../data/runEvidence.ts'

export interface RunRecord<Details = unknown> {
  runId: string
  gameId: string
  difficultyId: string
  completedAt: string
  scoringVersion: number
  score: number
  impure?: boolean
  flags?: RunFlag[]
  antiCheatVersion?: 1
  telemetry?: RunEvidence
  details: Details
}

export interface RecordRules<R extends RunRecord> {
  gameId: string
  validate: (value: unknown) => value is R
  compare: (a: R, b: R) => number
}

export type SaveOutcome = 'saved' | 'not-qualified' | 'duplicate' | 'failed'

export function formatScore(score: number, precision: 0 | 1 | 2): string {
  return score.toFixed(precision)
}

export function isRunRecord(value: unknown): value is RunRecord {
  if (!value || typeof value !== 'object') return false
  const r = value as Record<string, unknown>
  return ['runId', 'gameId', 'difficultyId'].every((key) => typeof r[key] === 'string' && (r[key] as string).length > 0)
    && typeof r.completedAt === 'string' && Number.isFinite(Date.parse(r.completedAt))
    && typeof r.scoringVersion === 'number' && Number.isInteger(r.scoringVersion) && r.scoringVersion > 0
    && typeof r.score === 'number' && Number.isFinite(r.score)
    && (r.antiCheatVersion === undefined || r.antiCheatVersion === 1)
    && (r.telemetry === undefined || validEvidence(r.telemetry))
    && (r.impure === undefined || typeof r.impure === 'boolean')
    && (r.flags === undefined || (Array.isArray(r.flags) && r.flags.every(flag => ['impure', 'suspicious', 'likely-cheated'].includes(flag)) && new Set(r.flags).size === r.flags.length))
}

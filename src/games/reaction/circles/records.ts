import { isRunRecord } from '../../../data/gameRecords.ts'
import type { RecordRules } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { averageReaction, difficulties, finalScore, reactionAwardTenths, ROUND_COUNT, type Difficulty, type CirclesRecord, type RoundResult } from './logic.ts'

export function validateRecord(value: unknown): value is CirclesRecord {
  if (!isRunRecord(value) || value.gameId !== metadata.id || !Object.hasOwn(difficulties, value.difficultyId)
    || ![1, 2].includes(value.scoringVersion) || value.score < 0 || !value.details || typeof value.details !== 'object') return false
  const details = value.details as { rounds?: unknown; averageMs?: unknown }
  if (!Array.isArray(details.rounds) || details.rounds.length !== ROUND_COUNT) return false
  const mode = value.difficultyId as Difficulty
  for (const r of details.rounds) {
    if (!r || typeof r !== 'object' || typeof r.reactionMs !== 'number' || !Number.isFinite(r.reactionMs) || r.reactionMs < 0
      || !Number.isSafeInteger(r.awardTenths) || !Number.isSafeInteger(r.penaltyPoints) || r.penaltyPoints < 0
      || !Number.isInteger(r.targetCircle) || r.targetCircle < 0 || r.targetCircle > (mode === 'pieman' ? 1 : 0)
      || r.penaltyPoints % difficulties[mode].penalty !== 0 || r.awardTenths !== reactionAwardTenths(r.reactionMs, mode, value.scoringVersion)) return false
  }
  const rounds = details.rounds as RoundResult[]
  return details.averageMs === averageReaction(rounds) && value.score === finalScore(rounds)
}

export const recordRules: RecordRules<CirclesRecord> = {
  gameId: metadata.id, validate: validateRecord,
  compare: (a, b) => b.score - a.score || a.details.averageMs - b.details.averageMs
    || Date.parse(a.completedAt) - Date.parse(b.completedAt) || (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0),
}

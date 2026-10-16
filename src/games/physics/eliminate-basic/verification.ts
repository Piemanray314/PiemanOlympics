import { createSetup, ENGINE_VERSION, points, PHYSICS_REVISION } from './logic.ts'
import { metadata } from './metadata.ts'
import { recordCost, validateRecord } from './records.ts'
import type { Difficulty } from './logic.ts'
import type { GameRecord } from './records.ts'
import { currentEliminateSetup } from '../shared/eliminateRecords.ts'

export { PHYSICS_REVISION } from '../shared/eliminateLogic.ts'
export type Verification = 'unverified' | 'validated' | 'invalidated'
const ordered = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(ordered).join(',')}]`
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${ordered((value as Record<string, unknown>)[key])}`).join(',')}}`
  return JSON.stringify(value)
}
export const currentVersion = () => ordered({ engine: ENGINE_VERSION, physics: PHYSICS_REVISION, scoring: metadata.scoringVersion,
  setups: (['normal', 'hard', 'pieman'] as Difficulty[]).map(createSetup) })
export function currentRecord(record: GameRecord) {
  return record.scoringVersion === metadata.scoringVersion && record.details.engineVersion === ENGINE_VERSION && (record.details.physicsRevision ?? 1) === PHYSICS_REVISION
    && currentEliminateSetup(record, createSetup(record.difficultyId as Difficulty))
}
export function replayMatches(record: GameRecord, result: { tick: number; cost: number; cleared: number }) {
  return validateRecord(record) && record.details.status === 'cleared' && result.tick === record.details.tick
    && result.cleared === record.details.setup.level.blocks.length && result.cleared === record.details.cleared
    && result.cost === recordCost(record) && (record.scoringVersion < 6 || record.score === points(record.difficultyId as Difficulty, result.cost))
}

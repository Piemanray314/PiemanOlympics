import { isRunRecord } from '../../../types/records.ts'
import type { RecordRules, RunRecord } from '../../../types/records.ts'
import type { GameMetadata } from '../../../types/game.ts'
import { ENGINE_VERSION, PHYSICS_REVISION, eliminateMaterials, shotCost, validSetup, validShot } from './eliminateLogic.ts'
import type { Difficulty, Setup, Shot } from './eliminateLogic.ts'

export type AttemptStatus = 'running' | 'cleared' | 'stopped' | 'abandoned' | 'interrupted'
export type GameRecord = RunRecord<{ engineVersion: string; physicsRevision?: number; setup: Setup; shots: Shot[]; tick: number; cost?: number; cleared: number; status: AttemptStatus; startedAt: string; finishedAt: string | null; verification: 'unverified' }>
export interface ArchiveStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
const ordered = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(ordered).join(',')}]`
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${ordered((value as Record<string, unknown>)[key])}`).join(',')}}`
  return JSON.stringify(value)
}
export const recordCost = (record: GameRecord) => record.details.shots.reduce((sum, shot) => sum + shotCost(shot, record.details.setup.settings), 0)
export function currentEliminateSetup(record: GameRecord, setup: Setup) {
  if (ordered(record.details.setup) === ordered(setup)) return true
  if (record.details.shots.some(shot => shot.explosive)) return false
  // Adding an optional explosion does not change ordinary shots or the level.
  const ordinary = (value: Setup) => ({ ...value, settings: { ...value.settings, explosionModel: undefined } })
  return ordered(ordinary(record.details.setup)) === ordered(ordinary(setup))
}

// Every game owns its identity, scoring and setup. The archive retains the full captured level.
export function createEliminateRecords(metadata: GameMetadata & { scoringVersion: number }, createSetup: (difficulty?: Difficulty) => Setup, points: (difficulty: Difficulty, cost: number) => number) {
  const ARCHIVE_KEY = `piemanolympics:prototype:${metadata.id}:attempts:v1`
  const currentVersion = () => ordered({ gameId: metadata.id, engine: ENGINE_VERSION, physics: PHYSICS_REVISION,
    scoring: metadata.scoringVersion, setups: (['normal', 'hard', 'pieman'] as Difficulty[]).map(createSetup) })
  const recordPoints = (record: GameRecord) => points(record.difficultyId as Difficulty, recordCost(record))
  function validateRecord(value: unknown): value is GameRecord {
    if (!isRunRecord(value) || value.gameId !== metadata.id || value.scoringVersion !== metadata.scoringVersion || !Object.hasOwn(eliminateMaterials, value.difficultyId)) return false
    const d = (value as GameRecord).details
    if (!d || typeof d.engineVersion !== 'string' || !d.engineVersion || !validSetup(d.setup)
      || d.physicsRevision !== undefined && (!Number.isSafeInteger(d.physicsRevision) || d.physicsRevision < 1)
      || !Array.isArray(d.shots) || !d.shots.every(s => validShot(s, d.setup.settings)) || !Number.isSafeInteger(d.tick) || d.tick < 0
      || !Number.isInteger(d.cleared) || d.cleared < 0 || d.cleared > d.setup.level.blocks.length || d.verification !== 'unverified'
      || !['running', 'cleared', 'stopped', 'abandoned', 'interrupted'].includes(d.status)
      || !Number.isFinite(Date.parse(d.startedAt)) || !(d.finishedAt === null || Number.isFinite(Date.parse(d.finishedAt)))) return false
    return d.shots.every((s, i) => s.tick <= d.tick && (i === 0 || s.tick >= d.shots[i - 1].tick))
      && d.cost === recordCost(value as GameRecord) && value.score === recordPoints(value as GameRecord)
      && (d.status !== 'cleared' || d.cleared === d.setup.level.blocks.length && d.shots.length > 0)
      && (d.status === 'running' ? d.finishedAt === null : d.finishedAt !== null)
  }
  const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare: (a, b) => recordPoints(b) - recordPoints(a) || recordCost(a) - recordCost(b) || Date.parse(a.completedAt) - Date.parse(b.completedAt) || a.runId.localeCompare(b.runId) }
  function topRecords(records: readonly GameRecord[]) {
    const counts = new Map<string, number>()
    return [...records].filter(r => r.details.status === 'cleared').sort(recordRules.compare).filter(record => {
      const key = record.difficultyId + ':' + record.scoringVersion
      const count = counts.get(key) ?? 0
      counts.set(key, count + 1)
      return count < 10
    })
  }
  function loadArchive(storage: ArchiveStorage) {
    try {
      const text = storage.getItem(ARCHIVE_KEY)
      if (text === null) return { available: true, records: [] as GameRecord[], draft: null as GameRecord | null }
      const data = JSON.parse(text)
      if (data.schemaVersion !== 1 || !Array.isArray(data.records) || !data.records.every(validateRecord)
        || data.draft != null && !validateRecord(data.draft)) throw Error('Incompatible archive')
      return { available: true, records: topRecords(data.records), draft: (data.draft ?? null) as GameRecord | null }
    } catch { return { available: false, records: [] as GameRecord[], draft: null as GameRecord | null } }
  }
  function saveAttempt(record: GameRecord, storage: ArchiveStorage) {
    const archive = loadArchive(storage)
    if (!archive.available || !validateRecord(record)) return false
    try {
      const records = topRecords([...archive.records.filter(r => r.runId !== record.runId), structuredClone(record)])
      const draft = record.details.status === 'running' ? structuredClone(record) : archive.draft?.runId === record.runId ? null : archive.draft
      storage.setItem(ARCHIVE_KEY, JSON.stringify({ schemaVersion: 1, records, draft }))
      return true
    } catch { return false }
  }
  function currentRecord(record: GameRecord) {
    return record.scoringVersion === metadata.scoringVersion && record.details.engineVersion === ENGINE_VERSION
      && (record.details.physicsRevision ?? 1) === PHYSICS_REVISION
      && currentEliminateSetup(record, createSetup(record.difficultyId as Difficulty))
  }
  function replayMatches(record: GameRecord, result: { tick: number; cost: number; cleared: number }) {
    return validateRecord(record) && record.details.status === 'cleared' && result.tick === record.details.tick
      && result.cleared === record.details.setup.level.blocks.length && result.cleared === record.details.cleared
      && result.cost === recordCost(record) && record.score === points(record.difficultyId as Difficulty, result.cost)
  }
  return { ARCHIVE_KEY, recordPoints, recordRules, validateRecord, topRecords, loadArchive, saveAttempt, currentVersion, currentRecord, replayMatches }
}

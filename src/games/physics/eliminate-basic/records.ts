import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { isRunRecord } from '../../../types/records.ts'
import { difficulties, points, shotCost, validSetup, validShot } from './logic.ts'
import type { Difficulty, Setup, Shot } from './logic.ts'
import { metadata } from './metadata.ts'

export type AttemptStatus = 'running' | 'cleared' | 'stopped' | 'abandoned' | 'interrupted'
export type GameRecord = RunRecord<{ engineVersion: string; physicsRevision?: number; setup: Setup; shots: Shot[]; tick: number; cost?: number; cleared: number; status: AttemptStatus; startedAt: string; finishedAt: string | null; verification: 'unverified' }>
export const ARCHIVE_KEY = 'piemanolympics:prototype:physics-eliminate-basic:attempts:v1'
export const recordCost = (record: GameRecord) => record.details.shots.reduce((sum, shot) => sum + shotCost(shot, record.details.setup.settings), 0)
export const recordPoints = (record: GameRecord) => points(record.difficultyId as Difficulty, recordCost(record))
// This validates archive structure/cost, not physical legitimacy. Replay is deferred.
export function validateRecord(value: unknown): value is GameRecord {
  if (!isRunRecord(value) || value.gameId !== metadata.id || ![1, 2, 3, 4, 5, metadata.scoringVersion].includes(value.scoringVersion) || !Object.hasOwn(difficulties, value.difficultyId)) return false
  const d = (value as GameRecord).details
  if (!d || typeof d.engineVersion !== 'string' || !d.engineVersion || !validSetup(d.setup)
    || d.physicsRevision !== undefined && (!Number.isSafeInteger(d.physicsRevision) || d.physicsRevision < 1)
    || !Array.isArray(d.shots) || !d.shots.every(s => validShot(s, d.setup.settings)) || !Number.isSafeInteger(d.tick) || d.tick < 0
    || !Number.isInteger(d.cleared) || d.cleared < 0 || d.cleared > d.setup.level.blocks.length || d.verification !== 'unverified'
    || !['running', 'cleared', 'stopped', 'abandoned', 'interrupted'].includes(d.status)
    || !Number.isFinite(Date.parse(d.startedAt)) || !(d.finishedAt === null || Number.isFinite(Date.parse(d.finishedAt)))) return false
  return d.shots.every((s, i) => s.tick <= d.tick && (i === 0 || s.tick >= d.shots[i - 1].tick))
    && (d.cost === undefined || d.cost === recordCost(value as GameRecord))
    && (value.scoringVersion < 6 ? value.score === recordCost(value as GameRecord) : d.cost === recordCost(value as GameRecord) && value.score === recordPoints(value as GameRecord))
    && (d.status !== 'cleared' || d.cleared === d.setup.level.blocks.length)
    && (d.status === 'running' ? d.finishedAt === null : d.finishedAt !== null)
}
export const recordRules: RecordRules<GameRecord> = { gameId: metadata.id, validate: validateRecord, compare: (a, b) => recordPoints(b) - recordPoints(a) || recordCost(a) - recordCost(b) || Date.parse(a.completedAt) - Date.parse(b.completedAt) || a.runId.localeCompare(b.runId) }
export interface ArchiveStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export function topRecords(records: readonly GameRecord[]) {
  const kept: GameRecord[] = []
  const counts = new Map<string, number>()
  for (const record of [...records].filter(r => r.details.status === 'cleared').sort(recordRules.compare)) {
    // Version 5 has the same physics/cost inputs; show its points without rewriting its original cost score.
    const key = record.difficultyId + ':' + (record.scoringVersion >= 5 ? 'points' : record.scoringVersion)
    const count = counts.get(key) ?? 0
    if (count >= 10) continue
    kept.push(record)
    counts.set(key, count + 1)
  }
  return kept
}
export function loadArchive(storage: ArchiveStorage) {
  try {
    const text = storage.getItem(ARCHIVE_KEY)
    if (text === null) return { available: true, records: [] as GameRecord[], draft: null as GameRecord | null }
    const data = JSON.parse(text)
    if (data.schemaVersion !== 1 || !Array.isArray(data.records) || !data.records.every(validateRecord)
      || data.draft != null && !validateRecord(data.draft)) throw Error('Incompatible archive')
    return { available: true, records: topRecords(data.records), draft: (data.draft ?? null) as GameRecord | null }
  } catch { return { available: false, records: [] as GameRecord[], draft: null as GameRecord | null } }
}
export function saveAttempt(record: GameRecord, storage: ArchiveStorage) {
  const archive = loadArchive(storage)
  if (!archive.available || !validateRecord(record)) return false
  try {
    const records = topRecords([...archive.records.filter(r => r.runId !== record.runId), structuredClone(record)])
    // One temporary recovery draft is separate from the completed Top 10.
    const draft = record.details.status === 'running' ? structuredClone(record) : archive.draft?.runId === record.runId ? null : archive.draft
    storage.setItem(ARCHIVE_KEY, JSON.stringify({ schemaVersion: 1, records, draft }))
    return true
  } catch { return false }
}

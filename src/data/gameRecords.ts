import { browserStorage, type PlayerStorage } from './localPlayerStorage.ts'
import type { RecordRules, RunRecord, SaveOutcome } from '../types/records.ts'

interface RunIdSource {
  randomUUID?: () => string
  getRandomValues?: (bytes: Uint8Array<ArrayBuffer>) => void
}

// Local deduplication IDs must also work on phone previews served over HTTP.
export function createRunId(source: RunIdSource | null = globalThis.crypto ?? null): string {
  if (source?.randomUUID) return source.randomUUID()
  const bytes = new Uint8Array(16)
  if (source?.getRandomValues) source.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function recordsKey(gameId: string): string {
  return `piemanolympics:records:${gameId}:v1`
}

export function isRunRecord(value: unknown): value is RunRecord {
  if (!value || typeof value !== 'object') return false
  const r = value as Record<string, unknown>
  return ['runId', 'gameId', 'difficultyId'].every((key) => typeof r[key] === 'string' && (r[key] as string).length > 0)
    && typeof r.completedAt === 'string' && Number.isFinite(Date.parse(r.completedAt))
    && typeof r.scoringVersion === 'number' && Number.isInteger(r.scoringVersion) && r.scoringVersion > 0
    && typeof r.score === 'number' && Number.isFinite(r.score)
    && (r.impure === undefined || typeof r.impure === 'boolean')
}

// Catalog summary only: full game-specific validation remains in the lazy game.
export function bestGameScore(gameId: string, version: number, storage: PlayerStorage | undefined = browserStorage()): number | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(recordsKey(gameId))
    if (!raw) return null
    const data = JSON.parse(raw) as { version?: unknown; records?: unknown }
    if (!data || data.version !== 1 || !Array.isArray(data.records)
      || !data.records.every((r) => isRunRecord(r) && r.gameId === gameId && r.score >= 0)) return null
    const scores = data.records.filter((r: RunRecord) => r.scoringVersion === version).map((r: RunRecord) => r.score)
    return scores.length ? Math.max(...scores) : null
  } catch {
    return null
  }
}

export function loadGameRecords<R extends RunRecord>(
  rules: RecordRules<R>, storage: PlayerStorage | undefined = browserStorage(),
): { records: R[]; available: boolean } {
  if (!storage) return { records: [], available: false }
  try {
    const raw = storage.getItem(recordsKey(rules.gameId))
    if (!raw) return { records: [], available: true }
    const data: unknown = JSON.parse(raw)
    if (!data || typeof data !== 'object') throw new Error('Invalid records')
    const envelope = data as { version?: unknown; records?: unknown }
    if (envelope.version !== 1 || !Array.isArray(envelope.records)
      || !envelope.records.every((r) => isRunRecord(r) && rules.validate(r) && r.gameId === rules.gameId)) throw new Error('Invalid records')
    return { records: envelope.records, available: true }
  } catch {
    // Preserve malformed or incompatible data rather than silently overwriting it.
    return { records: [], available: false }
  }
}

export function personalTopTen<R extends RunRecord>(records: readonly R[], mode: string, version: number, rules: RecordRules<R>): R[] {
  return records.filter((r) => r.difficultyId === mode && r.scoringVersion === version).sort(rules.compare).slice(0, 10)
}

export function saveGameRecord<R extends RunRecord>(
  record: R, rules: RecordRules<R>, storage: PlayerStorage | undefined = browserStorage(),
): SaveOutcome {
  if (!isRunRecord(record) || !rules.validate(record) || record.gameId !== rules.gameId || !storage) return 'failed'
  const { records, available } = loadGameRecords(rules, storage)
  if (!available) return 'failed'
  if (records.some((r) => r.runId === record.runId)) return 'duplicate'
  const top = personalTopTen([...records, record], record.difficultyId, record.scoringVersion, rules)
  if (!top.some((r) => r.runId === record.runId)) return 'not-qualified'
  const others = records.filter((r) => r.difficultyId !== record.difficultyId || r.scoringVersion !== record.scoringVersion)
  try {
    storage.setItem(recordsKey(rules.gameId), JSON.stringify({ version: 1, records: [...others, ...top] }))
    return 'saved'
  } catch {
    return 'failed'
  }
}

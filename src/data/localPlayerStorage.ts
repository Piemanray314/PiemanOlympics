import type { LocalPlayerData, LocalScoreRecord } from '../types/player.ts'

export const LOCAL_PLAYER_STORAGE_KEY = 'piemanolympics:player:v1'

// Injecting this small browser-compatible interface keeps storage testable.
export type PlayerStorage = Pick<Storage, 'getItem' | 'setItem'>

function emptyPlayerData(): LocalPlayerData {
  return { version: 1, scores: [] }
}

function isScoreRecord(value: unknown): value is LocalScoreRecord {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return typeof record.gameId === 'string'
    && record.gameId.trim().length > 0
    && typeof record.score === 'number'
    && Number.isFinite(record.score)
    && typeof record.recordedAt === 'string'
    && Number.isFinite(Date.parse(record.recordedAt))
}

function isPlayerData(value: unknown): value is LocalPlayerData {
  if (typeof value !== 'object' || value === null) return false
  const data = value as Record<string, unknown>
  return data.version === 1 && Array.isArray(data.scores) && data.scores.every(isScoreRecord)
}

export function browserStorage(): PlayerStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

// A failed read never rewrites existing data.
export function loadLocalPlayerData(storage: PlayerStorage | undefined = browserStorage()): LocalPlayerData {
  try {
    const raw = storage?.getItem(LOCAL_PLAYER_STORAGE_KEY)
    if (!raw) return emptyPlayerData()
    const data: unknown = JSON.parse(raw)
    if (!isPlayerData(data)) return emptyPlayerData()
    return {
      version: 1,
      scores: data.scores.map(({ gameId, score, recordedAt }) => ({ gameId, score, recordedAt })),
    }
  } catch {
    return emptyPlayerData()
  }
}

// Callers can surface persistence failures instead of claiming a score was saved.
export function saveLocalPlayerData(
  data: LocalPlayerData,
  storage: PlayerStorage | undefined = browserStorage(),
): boolean {
  if (!storage || !isPlayerData(data)) return false
  try {
    storage.setItem(LOCAL_PLAYER_STORAGE_KEY, JSON.stringify({
      version: 1,
      scores: data.scores.map(({ gameId, score, recordedAt }) => ({ gameId, score, recordedAt })),
    }))
    return true
  } catch {
    return false
  }
}

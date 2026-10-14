import { api } from './account.ts'
import type { LibraryRequest, LibrarySummary } from '../types/library.ts'

export async function loadLibrarySummary(games: LibraryRequest[], playerId: string | null, signal: AbortSignal): Promise<LibrarySummary> {
  const value = await api<LibrarySummary>(`/api/v1/library?games=${encodeURIComponent(JSON.stringify(games))}`, { signal })
  signal.throwIfAborted()
  if (value.playerId !== playerId) throw new Error('Library account changed')
  return value
}

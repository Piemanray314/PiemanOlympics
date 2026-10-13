import type { GamePercentile } from './percentiles.ts'

export interface LibraryBest { score: number; difficultyId: string }
export interface LibraryRequest { gameId: string; scoringVersion: number; best: LibraryBest | null }
export interface LibrarySummary {
  playerId: string | null
  bests: { gameId: string; best: LibraryBest | null }[]
  percentiles: GamePercentile[]
}

export function higherLibraryBest(local: LibraryBest | null, online: LibraryBest | null): LibraryBest | null {
  if (!local) return online
  if (!online) return local
  if (local.score !== online.score) return local.score > online.score ? local : online
  const modes = ['normal', 'hard', 'pieman']
  return modes.indexOf(local.difficultyId) <= modes.indexOf(online.difficultyId) ? local : online
}

import type { RunFlag } from '../data/runFlags.ts'

export interface OnlineStatistics {
  skillLevel: string
  extendedSkillLevel: string
  lifetimeGames: string
  lifetimePoints: string
  level: string
  progressPercent: number
  pointsToNextLevel: string
  nextLevelPoints: string
  skillRank: number | null
  extendedSkillRank: number | null
  lifetimeGamesRank: number | null
}
export interface PublicPlayer {
  id: string
  displayName: string
  avatarUrl: string | null
  username: string
  accountNumber: string | null
  statistics: OnlineStatistics
}
export interface Player extends PublicPlayer {
  discordUsername: string | null
  discordDisplayName: string
  usernameNextChangeAt: number | null
  status: 'active' | 'suspended'
  automaticSubmissionEnabled: boolean
  moderator: boolean
}
export interface AccountState {
  status: 'loading' | 'ready' | 'unavailable'
  player: Player | null
  csrfToken: string | null
  identities: { provider: string }[]
  submissionsEnabled: boolean
  discordConfigured: boolean
  moderationDefaultReason?: string | null
}
export interface SubmissionReceipt {
  submissionId: string
  status: 'accepted' | 'pending-review' | 'rejected' | 'hidden'
  acceptedAt: string
}
export interface BoardEntry {
  rank: number
  submissionId?: string
  player: { id: string; accountNumber: string | null; displayName: string; avatarUrl: string | null; skillRank: number | null }
  points: number
  acceptedAt: string
  tags: RunFlag[]
}
export interface BoardResponse {
  entries: BoardEntry[]
  precision: 0 | 1 | 2
  nextCursor: string | null
  previousCursor?: string | null
  focusRank?: number | null
  ownEntry?: BoardEntry | null
}
export interface ActivityEntry {
  id: string
  gameId: string
  difficultyId: string
  scoringVersion: number
  points: number
  acceptedAt: string
  gameRank: number | null
  player: { displayName: string; avatarUrl: string | null; skillRank: number | null }
  tags: RunFlag[]
}
export interface ActivityResponse {
  runs: ActivityEntry[]
  records: ActivityEntry[]
}
export interface PlayerRankingEntry {
  rank: number
  value: string
  player: { id: string; accountNumber: string | null; username: string; avatarUrl: string | null }
}
export interface PlayerRankingResponse {
  metric: string
  entries: PlayerRankingEntry[]
  nextCursor: string | null
  previousCursor?: string | null
  focusRank?: number | null
  ownEntry?: PlayerRankingEntry | null
}

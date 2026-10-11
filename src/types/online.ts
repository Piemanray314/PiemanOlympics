export interface Player {
  id: string
  displayName: string
  avatarUrl: string | null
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
}
export interface SubmissionReceipt {
  submissionId: string
  status: 'accepted' | 'pending-review' | 'rejected' | 'hidden'
  acceptedAt: string
}
export interface BoardEntry {
  rank: number
  player: { id: string; displayName: string; avatarUrl: string | null }
  points: number
  acceptedAt: string
  tags: ('impure')[]
}
export interface BoardResponse {
  entries: BoardEntry[]
  precision: 0 | 1 | 2
  nextCursor: string | null
}

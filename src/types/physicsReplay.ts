import type { RunRecord } from './records.ts'

export interface PhysicsReplayEntry {
  id: string
  player: { id: string; name: string; accountNumber: string; avatarUrl: string | null }
  points: number
  cost: number
  validation: 'unverified' | 'validated' | 'invalidated'
  oldVersion: boolean
  completedAt: string
}
export interface PhysicsReplayBoard { gameId: string; entries: PhysicsReplayEntry[]; oldEntries: PhysicsReplayEntry[]; versionKey: string }
export interface PhysicsReplayDetail { entry: PhysicsReplayEntry; record: RunRecord; payloadHash: string; versionKey: string }

export interface ModerationReplay {
  id: string
  client_run_id: string
  player_id: string
  account_number: string
  display_name: string
  game_id: string
  difficulty_id: string
  points: number
  cost: number
  validation: PhysicsReplayEntry['validation']
  accepted_at: number
  version_key: string
  payload_hash: string
  old_since: number | null
  record_json: string
  deleted: boolean
  oldVersion: boolean
  expired: boolean
}

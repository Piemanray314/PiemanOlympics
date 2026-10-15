import type { RunRecord } from './records.ts'

export interface PhysicsReplayEntry {
  id: string
  player: { id: string; name: string; accountNumber: string }
  points: number
  cost: number
  validation: 'unverified' | 'validated' | 'invalidated'
  oldVersion: boolean
  completedAt: string
}
export interface PhysicsReplayBoard { entries: PhysicsReplayEntry[]; oldEntries: PhysicsReplayEntry[]; versionKey: string }
export interface PhysicsReplayDetail { entry: PhysicsReplayEntry; record: RunRecord; payloadHash: string; versionKey: string }

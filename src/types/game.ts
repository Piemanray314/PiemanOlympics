import type { GameCategory } from '../games/categories.ts'

export type GameStatus = 'coming-soon' | 'available' | 'unavailable'

export interface GameMetadata {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly category: GameCategory
  readonly icon: string
  readonly thumbnail?: string
  readonly flashingWarning?: string
  readonly status: GameStatus
  readonly scoringVersion?: number
  readonly scorePrecision?: 0 | 1 | 2
  readonly scoreHighlight?: readonly [number, number, number]
  readonly localOnly?: boolean
  readonly replaySubmission?: boolean
}

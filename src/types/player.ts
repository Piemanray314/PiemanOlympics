export interface LocalScoreRecord {
  gameId: string
  score: number
  recordedAt: string
}

export interface LocalPlayerData {
  version: 1
  scores: LocalScoreRecord[]
}

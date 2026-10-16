export interface RunEvidence {
  clicks?: number[]
  positions?: [number, number][]
  incorrect?: number
  pairsSame?: boolean
  matches?: number[]
  center?: [number, number]
  earlyHits?: number
  tracking?: [number, number]
  rotation?: [number, number][]
  typing?: [number, number, number][]
  grids?: [number, number, number, number][]
  recallMs?: number
  answers?: [number, number][]
  boards?: [number, number][]
  // Completed press: index in clicks, then raw down-to-up duration in milliseconds.
  presses?: [number, number][]
  overflow?: boolean
}

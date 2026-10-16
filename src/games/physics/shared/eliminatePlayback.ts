import { validSetup, validShot } from './eliminateLogic.ts'
import type { Setup, Shot } from './eliminateLogic.ts'
import { Simulation } from './eliminatePhysics.ts'

export const REPLAY_WARNING = 'Replays can only be viewed on the difficulty select screen.'
export const canViewReplay = (phase: string) => phase === 'title'
export class ReplayInputError extends Error {}

// Each update consumes exactly the recorded simulation steps, including shots at tick zero/end.
export class Playback {
  readonly simulation: Simulation
  private readonly shots: Shot[]
  private readonly endTick: number
  private next = 0
  private endedAt: number | null = null
  private disposed = false
  constructor(definition: Setup, shots: readonly Shot[], endTick: number) {
    if (!validSetup(definition) || !Number.isSafeInteger(endTick) || endTick < 0
      || !shots.every((shot, i) => validShot(shot, definition.settings) && shot.tick <= endTick && (i === 0 || shot.tick >= shots[i - 1].tick))) throw new ReplayInputError('Replay inputs are invalid.')
    this.shots = structuredClone([...shots])
    this.endTick = endTick
    this.simulation = new Simulation(definition)
    try { this.applyShots() } catch (error) { this.free(); throw error }
  }
  private applyShots() {
    while (this.next < this.shots.length && this.shots[this.next].tick === this.simulation.tick) {
      if (!this.simulation.launch(this.shots[this.next++])) throw new ReplayInputError('Replay contains an obstructed or invalid shot.')
    }
  }
  get finished() { return this.simulation.tick === this.endTick && this.next === this.shots.length }
  get shotsPlayed() { return this.next }
  step() {
    if (this.disposed || this.finished) return
    this.simulation.step()
    if (this.simulation.remaining === 0 && (this.simulation.tick !== this.endTick || this.next !== this.shots.length)) throw new ReplayInputError('Replay continued after the level was cleared.')
    this.applyShots()
  }
  exitDue(now: number) {
    if (this.disposed || !this.finished) return false
    this.endedAt ??= now
    return now - this.endedAt >= 2000
  }
  free() {
    if (this.disposed) return
    this.disposed = true
    this.simulation.free()
  }
}

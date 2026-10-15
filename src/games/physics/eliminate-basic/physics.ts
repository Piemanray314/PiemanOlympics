import { Simulation as EliminateSimulation } from '../shared/eliminatePhysics.ts'
import { setup } from './logic.ts'
import type { Setup } from './logic.ts'
export { initializePhysics, replay } from '../shared/eliminatePhysics.ts'
export type { ObjectView } from '../shared/eliminatePhysics.ts'

export class Simulation extends EliminateSimulation {
  constructor(definition: Setup = setup) { super(definition) }
}

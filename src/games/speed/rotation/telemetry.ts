import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { appendEvidence } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'
import { rotationsPerSecond } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.rotation ??= []
  if (action.type === 'hold' && next.phase === 'active') appendEvidence(c, 'rotation', [0, 0])
  if (action.type === 'tick' && previous.phase === 'active') appendEvidence(c, 'rotation', [next.elapsedMs, rotationsPerSecond(next)])
}

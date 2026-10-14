import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (_previous, next, _action, c) => {
  if (next.phase === 'active' || next.phase === 'final') c.evidence.tracking = [next.distanceIntegral, next.trackedMs]
}

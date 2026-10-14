import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { observeClick } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'
import { duration } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, _next, action, c) => {
  c.evidence.clicks ??= []
  if (action.type === 'retry') { c.evidence.clicks = []; return }
  if (action.type === 'input' && previous.phase === 'active' && action.now - previous.startedAt <= duration(previous.spawns, previous.difficulty)) observeClick(c, action.now)
}

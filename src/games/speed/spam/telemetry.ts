import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { observeClick } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.clicks ??= []
  c.evidence.incorrect ??= 0
  if (action.type !== 'input' || action.repeat || !['ready', 'active'].includes(previous.phase) || next.phase === 'final' || previous.lock && previous.lock !== action.token) return
  if (previous.phase === 'ready' && next.inputs === previous.inputs) return
  observeClick(c, action.now)
  c.evidence.incorrect = (c.evidence.incorrect ?? 0) + Number(next.inputs === previous.inputs)
}

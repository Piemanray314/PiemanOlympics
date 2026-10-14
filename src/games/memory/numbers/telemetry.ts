import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { appendEvidence } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.typing ??= []
  if (action.type === 'answer' && next.stage === 'recall' && next.answer !== previous.answer && next.completedRounds === previous.completedRounds) {
    c.marks.first ??= action.now
    c.marks.last = action.now
    c.marks.inputs = (c.marks.inputs ?? 0) + 1
  }
  if ('now' in action && next.completedRounds > previous.completedRounds) {
    appendEvidence(c, 'typing', [next.completedRounds, Math.max(0, (c.marks.last ?? action.now) - (c.marks.first ?? action.now)), c.marks.inputs ?? 0])
    delete c.marks.first
    delete c.marks.last
    delete c.marks.inputs
  }
}

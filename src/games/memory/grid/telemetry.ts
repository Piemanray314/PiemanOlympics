import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { appendEvidence } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.grids ??= []
  if (next.stage === 'recall' && previous.stage !== 'recall' && c.marks.board !== next.cleared) {
    c.marks.board = next.cleared
    c.marks.recall = 'now' in action ? action.now : 0
  }
  if (action.type === 'input' && next.inputs.length > previous.inputs.length && action.board === previous.cleared) {
    const round = previous.cleared + 1
    const index = (c.evidence.grids ?? []).findIndex(b => b[0] === round)
    if (index < 0) appendEvidence(c, 'grids', [round, Math.max(0, action.now - (c.marks.recall ?? action.now)), 1, 0])
    else {
      const row = c.evidence.grids![index]
      row[2]++
      row[3] = Math.max(0, action.now - c.marks.first)
    }
    if (index < 0) c.marks.first = action.now
  }
}

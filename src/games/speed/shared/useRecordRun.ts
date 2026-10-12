import { useOnlineRun } from '../../../components/onlineRunContext.ts'
import { useRunIntegrity } from '../../../components/runIntegrityContext'
import { useCallback, useRef, useState } from 'react'
import { createRunId, loadGameRecords, saveGameRecord } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord, SaveOutcome } from '../../../types/records.ts'
import type { RunState } from './run.ts'

// Games own transitions and validation. This hook only submits a completed run once.
export function useRecordRun<S extends RunState, A, R extends RunRecord>(initial: S,
  transition: (state: S, action: A) => S, rules: RecordRules<R>, result: (state: S) => Omit<R, 'runId' | 'completedAt'>) {
  const integrity = useRunIntegrity()
  const online = useOnlineRun()
  const [state, setState] = useState(initial)
  const current = useRef(state)
  const [stored, setStored] = useState(() => loadGameRecords(rules))
  const [saveOutcome, setSaveOutcome] = useState<SaveOutcome | null>(null)
  const runId = useRef('')
  const submitted = useRef(false)
  const dispatch = useCallback((action: A) => {
    const previous = current.current
    const next = transition(previous, action)
    if (next === previous) return
    if ((next.phase === 'active' || next.phase === 'ready') && (previous.phase === 'title' || previous.phase === 'final' || previous.phase === 'invalid')) {
      runId.current = createRunId()
      submitted.current = false
      setSaveOutcome(null)
    }
    integrity.advance(previous.phase, next.phase)
    online?.advance(previous.phase, next.phase, next.difficulty)
    current.current = next
    setState(next)
    if (next.phase === 'final' && !submitted.current) {
      submitted.current = true
      const overdue = Math.max(0, performance.now() - next.startedAt - next.elapsedMs)
      const record = { ...result(next), impure: integrity.impure, runId: runId.current, completedAt: new Date(Date.now() - overdue).toISOString() } as R
      setSaveOutcome(saveGameRecord(record, rules))
      online?.complete(record, rules)
      setStored(loadGameRecords(rules))
    }
  }, [transition, rules, result, integrity, online])
  return { state, current, dispatch, stored, saveOutcome }
}

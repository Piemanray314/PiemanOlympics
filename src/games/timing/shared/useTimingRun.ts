import { useCallback, useMemo, useRef, useState } from 'react'
import { useRunIntegrity } from '../../../components/runIntegrityContext'
import { createRunId, loadGameRecords, saveGameRecord } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord, SaveOutcome } from '../../../types/records.ts'
import type { TimingState } from './common.ts'

export function useTimingRun<S extends TimingState, A, R extends RunRecord>(initial: S,
  transition: (state: S, action: A) => S, rules: RecordRules<R>, result: (state: S) => Omit<R, 'runId' | 'completedAt'>) {
  const integrity = useRunIntegrity()
  const [state, setState] = useState(initial)
  const current = useRef(state)
  const [snapshot, setSnapshot] = useState(() => ({ rules, value: loadGameRecords(rules) }))
  const stored = useMemo(() => snapshot.rules === rules ? snapshot.value : loadGameRecords(rules), [rules, snapshot])
  const [saveOutcome, setSaveOutcome] = useState<SaveOutcome | null>(null)
  const runId = useRef('')
  const submitted = useRef(false)
  const dispatch = useCallback((action: A) => {
    const previous = current.current
    const next = transition(previous, action)
    if (next === previous) return
    if (['title', 'final'].includes(previous.phase) && ['active', 'preparing'].includes(next.phase)) {
      runId.current = createRunId()
      submitted.current = false
      setSaveOutcome(null)
    }
    integrity.advance(previous.phase, next.phase)
    current.current = next
    setState(next)
    if (next.phase === 'final' && !submitted.current) {
      submitted.current = true
      const record = { ...result(next), runId: runId.current, completedAt: new Date().toISOString(), impure: integrity.impure } as R
      setSaveOutcome(saveGameRecord(record, rules))
      setSnapshot({ rules, value: loadGameRecords(rules) })
    }
  }, [transition, rules, result, integrity])
  return { state, current, dispatch, stored, saveOutcome }
}

import { observe } from './telemetry.ts'
import { useCallback } from 'react'
import { TimingShell, TimingMenu, TimingHud, TimingResults, TimingInterrupted, TimingSurface } from '../shared/TimingUI'
import { useTimingClock, useTimingInterruption } from '../shared/useTimingClock'
import { useTimingRun } from '../shared/useTimingRun'
import { signedMs } from '../shared/common.ts'
import { metadata } from './metadata.ts'
import { award, descriptions, displayTime, initialState, maxPoints, opacity, score, targets, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useTimingRun(initialState, transition, recordRules, result, observe)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  const interrupt = useCallback(() => dispatch({ type: 'interrupt' }), [dispatch])
  useTimingClock(state.phase === 'active', tick)
  useTimingInterruption(interrupt)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  const last = state.attempts.at(-1)
  const points = score(state.attempts, state.difficulty)
  return <TimingShell title={metadata.name} onMenu={() => dispatch({ type: 'menu' })} difficulty={state.difficulty} rules={recordRules} stored={stored} version={metadata.scoringVersion}>
    <TimingSurface phase={state.phase} label="Stopwatch timing play area" onInput={() => dispatch({ type: 'input', now: performance.now() })}
      onContinue={() => dispatch({ type: 'continue', now: performance.now() })}>
      {state.phase === 'title' && <TimingMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]}
        onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play} instructions={<p>Stop the timer at {targets[state.difficulty] / 1000} seconds. Five attempts, no penalties.</p>} />}
      {state.phase === 'active' && <div className="timing-center"><strong className="timing-stopwatch" style={{ opacity: opacity(state.elapsedMs, state.difficulty) }}>{displayTime(state.elapsedMs, state.speed)}</strong></div>}
      {state.phase === 'round-result' && last && <><div className="timing-center"><strong className="timing-round-time">{(last.stoppedMs / 1000).toFixed(3)}s</strong><p>{signedMs(last.errorMs)}</p><p>+{award(last.errorMs, state.difficulty, last.speed).toFixed(1)} points</p></div><span className="timing-continue">Click to Continue</span></>}
      {state.phase === 'interrupted' && <TimingInterrupted round onRetry={() => dispatch({ type: 'retry', now: performance.now() })} />}
      {state.phase !== 'title' && state.phase !== 'final' && <TimingHud difficulty={state.difficulty} top={<><strong>Score: {points.toFixed(1)}</strong><span>Target: {targets[state.difficulty] / 1000}s</span></>} counter={`Round: ${state.attempts.length + (state.phase === 'round-result' ? 0 : 1)}/5`} />}
      {state.phase === 'final' && <TimingResults score={points} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <table className="timing-results-table" aria-label="Five attempt results"><thead className="visually-hidden"><tr><th>Stopped time</th><th>Points</th></tr></thead>
          <tbody>{state.attempts.map((attempt, i) => <tr key={i}><td>{(attempt.stoppedMs / 1000).toFixed(3)}s</td><td>+{award(attempt.errorMs, state.difficulty, attempt.speed).toFixed(1)}</td></tr>)}</tbody></table>
      </TimingResults>}
    </TimingSurface>
  </TimingShell>
}

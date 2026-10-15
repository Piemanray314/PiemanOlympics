import { observe } from './telemetry.ts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { TimingShell, TimingMenu, TimingHud, TimingResults, TimingInterrupted, TimingSurface } from '../shared/TimingUI'
import { useTimingClock, useTimingInterruption } from '../shared/useTimingClock'
import { useTimingRun } from '../shared/useTimingRun'
import { signedMs } from '../shared/common.ts'
import { metadata } from './metadata.ts'
import { averageError, descriptions, duration, initialState, MARKER_POSITION, maxPoints, noteCount, notePosition, score, transition, TRAVEL_MS } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useTimingRun(initialState, transition, recordRules, result, observe)
  const lane = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 1000, height: 300 })
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  const interrupt = useCallback(() => dispatch({ type: 'interrupt' }), [dispatch])
  useTimingClock(state.phase === 'active', tick)
  useTimingInterruption(interrupt)
  useEffect(() => {
    if (state.phase !== 'active') return
    const element = lane.current!
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [state.phase])
  const play = () => dispatch({ type: 'start', now: performance.now() })
  const points = score(state.hits, state.difficulty)
  const error = averageError(state.hits)
  const hitCount = state.hits.filter(value => value !== null).length
  return <TimingShell title={metadata.name} onMenu={() => dispatch({ type: 'menu' })} difficulty={state.difficulty} rules={recordRules} stored={stored} version={metadata.scoringVersion}>
    <TimingSurface phase={state.phase} label="Basic timing play area" onInput={() => dispatch({ type: 'input', now: performance.now() })}>
      {state.phase === 'title' && <TimingMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]}
        onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<p>Time {noteCount(state.difficulty)} dots at the marker. Empty taps are free; missed dots earn no points.</p>} />}
      {state.phase === 'active' && <>
        <div className="timing-basic-lane" ref={lane}><svg role="img" aria-label="Dots travelling toward the timing marker" viewBox={`0 0 ${size.width} ${size.height}`}>
          <line className="timing-lane-line" x1={0} y1={size.height / 2} x2={size.width} y2={size.height / 2} />
          <line className="timing-hit-marker" x1={size.width * MARKER_POSITION} x2={size.width * MARKER_POSITION} y1={size.height / 2 - 24} y2={size.height / 2 + 24} />
          {state.lastError !== null && <text className="timing-hit-error" x={size.width * MARKER_POSITION} y={size.height / 2 - 40}>{signedMs(state.lastError)}</text>}
          {state.spawns.map((spawn, i) => state.hits[i] === null && spawn <= state.elapsedMs && state.elapsedMs < spawn + TRAVEL_MS
            ? <circle className="timing-note" data-note={i} key={i} cx={size.width * notePosition(spawn, state.elapsedMs)} cy={size.height / 2} r={8} /> : null)}
        </svg></div>
        <TimingHud difficulty={state.difficulty} top={<><strong>Score: {points.toFixed(1)}</strong><span>Time left: {(Math.max(0, duration(state.spawns, state.difficulty) - state.elapsedMs) / 1000).toFixed(1)}s</span></>} counter={`Dots: ${state.judged.filter(Boolean).length}/${noteCount(state.difficulty)}`} />
      </>}
      {state.phase === 'interrupted' && <TimingInterrupted onRetry={() => dispatch({ type: 'retry', now: performance.now() })} />}
      {state.phase === 'final' && <TimingResults score={points} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <p>Average error: {error === null ? '—' : `${error.toFixed(1)}ms`}</p><p>Hits: {hitCount} - Misses: {noteCount(state.difficulty) - hitCount}</p>
      </TimingResults>}
    </TimingSurface>
  </TimingShell>
}

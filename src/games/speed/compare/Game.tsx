import { observe } from './telemetry.ts'
import { useCallback } from 'react'
import { SpeedShell, RunHud, SpeedSurface } from '../shared/SpeedShell'
import { SpeedMenu, SpeedResults } from '../shared/SpeedUI'
import { useRecordRun } from '../shared/useRecordRun'
import { useSpeedTimer } from '../shared/useSpeedTimer'
import { metadata } from './metadata.ts'
import { DURATION, currentScore, descriptions, initialState, maxPoints, score, transition, SCORING_VERSION } from './logic.ts'
import { recordRules, result } from './records.ts'
import './game.css'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result, observe)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useSpeedTimer(state.phase === 'active' ? state.startedAt + DURATION : null, tick)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  return <SpeedShell title={metadata.name} onMenu={() => dispatch({ type: 'menu' })} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} scoringVersion={SCORING_VERSION}>
    <SpeedSurface className="speed-compare speed-colored-field" phase={state.phase}>
      {state.phase === 'title' && <SpeedMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]} onDifficulty={(difficulty) => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        timing="15 seconds." instructions={<p>Click or tap the largest number. Wrong choice: −1 point.</p>} />}
      {state.phase === 'active' && <>
        <div className={`speed-quadrants ${state.difficulty === 'normal' ? 'speed-halves' : ''}`}>
          {state.numbers.map((number, zone) => <button type="button" className="speed-zone" key={zone} aria-label={`Area ${zone + 1}`}
            onPointerDown={(event) => { if (!event.isPrimary || event.button !== 0) return; event.preventDefault(); dispatch({ type: 'input', zone, point: [event.clientX, event.clientY], now: performance.now() }) }}>{number}</button>)}
        </div>
        <RunHud difficulty={state.difficulty} top={<><strong>Points: {currentScore(state.correct, state.wrong, state.difficulty).toFixed(1)}</strong><div>Time left: {((DURATION - state.elapsedMs) / 1000).toFixed(1)}s</div></>} bottom={`Correct: ${state.correct}`} />
      </>}
      {state.phase === 'final' && <SpeedResults score={score(state.correct, state.wrong, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="speed-result-details"><dt>Correct clicks</dt><dd>{state.correct}</dd><dt>Wrong clicks</dt><dd>{state.wrong}</dd><dt>Penalty</dt><dd>{(state.wrong * 1).toFixed(1)} points</dd></dl>
      </SpeedResults>}
    </SpeedSurface>
  </SpeedShell>
}

import { observe } from './telemetry.ts'
import { useCallback } from 'react'
import { AimShell, AimMenu, AimHud, AimField, AimResults, AimInvalid } from '../shared/AimUI'
import { screenArea } from '../shared/viewport'
import { AimSurface } from '../shared/AimSurface'
import { useAimClock } from '../shared/useAimClock'
import { useRecordRun } from '../shared/useRecordRun'
import { metadata } from './metadata.ts'
import { currentPoints, descriptions, initialState, DURATION, maxPoints, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'
import { contains, hits } from '../shared/geometry.ts'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result, observe)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  const clear = useCallback((now: number) => dispatch({ type: 'pointer', point: null, now }), [dispatch])
  const resize = useCallback(() => dispatch({ type: 'invalidate' }), [dispatch])
  useAimClock(state.phase === 'active', tick, clear)
  const play = () => dispatch({ type: 'start', area: screenArea() })
  const playing = state.phase === 'ready' || state.phase === 'active'
  return <AimShell title={metadata.name} onMenu={() => dispatch({ type: 'menu' })} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} scoringVersion={metadata.scoringVersion}>
    <AimSurface phase={state.phase}>
      {state.phase === 'title' && <AimMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]}
        onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Click or tap the circle to start 15 seconds. Hover with a mouse, or hold and follow with a finger.</p><p>Time off the circle loses points.</p></>} />}
      {playing && <>
        <AimField area={state.area} onInput={(point, now) => {
          const next = dispatch({ type: 'input', point, now })
          return !['ready', 'active'].includes(next.phase) || !contains(point, next.area) ? 'ignored' : hits(point, next.target) ? 'hit' : 'miss'
        }}
          onMove={(point, now) => dispatch({ type: 'pointer', point, now })} onLeave={clear} onResize={resize}>
          <circle className="aim-target" data-target="0" cx={state.target.x} cy={state.target.y} r={state.target.radius} />
        </AimField>
        {state.phase === 'ready' && <p className="aim-ready">Click or tap the circle to start.</p>}
        <AimHud difficulty={state.difficulty} points={currentPoints(state)} duration={DURATION} elapsedMs={state.elapsedMs} counter={`On target: ${(state.onTargetMs / 1000).toFixed(1)}s`} />
      </>}
      {state.phase === 'invalid' && <AimInvalid reason={state.reason} onReturn={() => dispatch({ type: 'menu' })} onPlay={play} />}
      {state.phase === 'final' && <AimResults precision={metadata.scorePrecision} score={score(state.onTargetMs, state.difficulty)} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dt>Time on target</dt><dd>{(state.onTargetMs / 1000).toFixed(2)}s</dd><dt>Accuracy</dt><dd>{(state.onTargetMs / DURATION * 100).toFixed(1)}%</dd>
      </AimResults>}
    </AimSurface>
  </AimShell>
}

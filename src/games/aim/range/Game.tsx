import { observe } from './telemetry.ts'
import { useCallback } from 'react'
import { AimShell, AimMenu, AimHud, AimField, AimResults, AimInvalid } from '../shared/AimUI'
import { screenArea } from '../shared/viewport'
import { AimSurface } from '../shared/AimSurface'
import { useAimClock } from '../shared/useAimClock'
import { useRecordRun } from '../shared/useRecordRun'
import { metadata } from './metadata.ts'
import { ATTEMPTS, descriptions, initialState, DURATION, maxPoints, score, targetPosition, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, current, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result, observe)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  const resize = useCallback(() => dispatch({ type: 'invalidate' }), [dispatch])
  useAimClock(state.phase === 'active', tick)
  const play = () => dispatch({ type: 'start', now: performance.now(), area: screenArea() })
  const points = score(state.hitTargets, state.difficulty)
  return <AimShell title={metadata.name} onMenu={() => dispatch({ type: 'menu' })} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} scoringVersion={metadata.scoringVersion}>
    <AimSurface phase={state.phase}>
      {state.phase === 'title' && <AimMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]}
        onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>30 seconds or 20 clicks, whichever comes first. Misses use an attempt but cost no points.</p>{state.difficulty === 'pieman' && <p>Targets remain clickable behind the gray cover.</p>}</>} />}
      {state.phase === 'active' && <>
        <AimField area={state.area} onInput={(point, now) => {
          const previous = current.current
          const next = dispatch({ type: 'input', point, now })
          return next.hitTargets.length > previous.hitTargets.length ? 'hit' : next.attempts > previous.attempts ? 'miss' : 'ignored'
        }} onResize={resize}>
          {state.targets.map(target => { const circle = targetPosition(target, state.elapsedMs, state.area); return <circle className="aim-target" data-target={target.id} key={target.id} cx={circle.x} cy={circle.y} r={circle.radius} /> })}
          {state.difficulty === 'pieman' && <rect className="aim-cover" x={state.area.width / 3} y={0} width={state.area.width / 3} height={state.area.height} />}
        </AimField>
        <AimHud difficulty={state.difficulty} points={points} duration={DURATION} elapsedMs={state.elapsedMs} counter={`Attempts: ${state.attempts}/${ATTEMPTS}`} />
      </>}
      {state.phase === 'invalid' && <AimInvalid reason={state.reason} onReturn={() => dispatch({ type: 'menu' })} onPlay={play} />}
      {state.phase === 'final' && <AimResults precision={metadata.scorePrecision} score={points} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dt>Targets hit</dt><dd>{state.hitTargets.length}</dd><dt>Attempts</dt><dd>{state.attempts}/{ATTEMPTS}</dd><dt>Misses</dt><dd>{state.attempts - state.hitTargets.length}</dd>
      </AimResults>}
    </AimSurface>
  </AimShell>
}

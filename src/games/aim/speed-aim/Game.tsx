import { observe } from './telemetry.ts'
import { useCallback } from 'react'
import { AimShell, AimMenu, AimHud, AimField, AimResults, AimInvalid } from '../shared/AimUI'
import { screenArea } from '../shared/viewport'
import { AimSurface } from '../shared/AimSurface'
import { useAimClock } from '../shared/useAimClock'
import { useRecordRun } from '../shared/useRecordRun'
import { metadata } from './metadata.ts'
import { config, currentScore, descriptions, initialState, DURATION, score, transition, visibleTarget } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, current, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result, observe)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  const resize = useCallback(() => dispatch({ type: 'invalidate' }), [dispatch])
  useAimClock(state.phase === 'active', tick)
  const play = () => dispatch({ type: 'start', now: performance.now(), area: screenArea() })
  const points = score(state.hitCount, state.misses, state.difficulty)
  return <AimShell title={metadata.name} onMenu={() => dispatch({ type: 'menu' })} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} scoringVersion={metadata.scoringVersion}>
    <AimSurface phase={state.phase}>
      {state.phase === 'title' && <AimMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={config[state.difficulty].cap}
        onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Click or tap circles. Misses cost 0.5 points.</p>{state.difficulty === 'pieman' && <p>Circles shrink over one second and respawn for without penalty.</p>}<p>15 seconds from Play.</p></>} />}
      {state.phase === 'active' && <>
        <AimField area={state.area} onInput={(point, now) => {
          const previous = current.current
          const next = dispatch({ type: 'input', point, now })
          return next.hitCount > previous.hitCount ? 'hit' : next.misses > previous.misses ? 'miss' : 'ignored'
        }} onResize={resize}>
          {state.targets.map((target, index) => { const circle = visibleTarget(target, state.elapsedMs, state.difficulty); return <circle className="aim-target" data-target={index} key={index} cx={circle.x} cy={circle.y} r={circle.radius} /> })}
        </AimField>
        <AimHud difficulty={state.difficulty} points={currentScore(state.hitCount, state.misses, state.difficulty)} duration={DURATION} elapsedMs={state.elapsedMs} counter={`Hits: ${state.hitCount}`} />
      </>}
      {state.phase === 'invalid' && <AimInvalid reason={state.reason} onReturn={() => dispatch({ type: 'menu' })} onPlay={play} />}
      {state.phase === 'final' && <AimResults precision={metadata.scorePrecision} score={points} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dt>Circles hit</dt><dd>{state.hitCount}</dd><dt>Misses</dt><dd>{state.misses}</dd>
      </AimResults>}
    </AimSurface>
  </AimShell>
}

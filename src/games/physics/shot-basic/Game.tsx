import { useCallback } from 'react'
import { PhysicsShell, PhysicsMenu, PhysicsResults, PhysicsInvalid } from '../shared/PhysicsUI'
import { PhysicsSurface } from '../shared/PhysicsSurface'
import { screenArea } from '../shared/viewport'
import { usePhysicsClock } from '../shared/usePhysicsClock'
import { useRecordRun } from '../shared/useRecordRun'
import { GameHud } from '../../../components/GameHud'
import { difficultyNames } from '../shared/run.ts'
import { ShotField } from '../shared/ShotField'
import { awards, BALL_RADIUS, descriptions, GOAL_RADIUS, initialState, ROUNDS, score, transition } from './logic.ts'
import { metadata } from './metadata.ts'
import { recordRules, result } from './records.ts'
import { ShotCharge } from '../shared/ShotCharge'
import './game.css'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  const resize = useCallback(() => { dispatch({ type: 'invalidate' }) }, [dispatch])
  const cancel = useCallback(() => { dispatch({ type: 'cancel' }) }, [dispatch])
  usePhysicsClock(state.phase === 'active' && state.stage === 'moving', tick)
  const play = () => dispatch({ type: 'start', now: performance.now(), area: screenArea() })
  const points = score(state.shots, state.difficulty)
  return <PhysicsShell title={metadata.name} precision={metadata.scorePrecision} scoringVersion={metadata.scoringVersion} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={() => dispatch({ type: 'menu' })}>
    <PhysicsSurface phase={state.phase}>
      {state.phase === 'title' && <PhysicsMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={awards[state.difficulty] * ROUNDS} onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Hold, pull back, then release to shoot in the opposite direction.</p><p>8 shots. Get the ball as close to the dot as possible.</p>{state.difficulty === 'hard' && <p>At least one wall bounce is required.</p>}{state.difficulty === 'pieman' && <p>Exactly 3 bounces, on 3 different walls, are required.</p>}</>} />}
      {state.phase === 'active' && <>
        <ShotField area={state.area} enabled={state.stage === 'aim'} onCharge={drag => dispatch({ type: 'charge', drag })} onShoot={drag => dispatch({ type: 'shoot', drag, now: performance.now() })} onCancel={cancel} onResize={resize}>
          <circle className="shot-goal" cx={state.goal.x} cy={state.goal.y} r={GOAL_RADIUS} />
          <ShotCharge ball={state.ball} charge={state.charge} />
          <circle className="shot-ball" cx={state.ball.x} cy={state.ball.y} r={BALL_RADIUS} />
        </ShotField>
        <GameHud top={<><strong>Points: {points.toFixed(1)}</strong><span>{state.stage === 'aim' ? 'Pull back to shoot' : 'Ball in motion'}</span></>} left={`Difficulty: ${difficultyNames[state.difficulty]}`} right={`Shot: ${state.shots.length + 1} / ${ROUNDS}`} />
      </>}
      {state.phase === 'invalid' && <PhysicsInvalid reason={state.reason} onReturn={() => dispatch({ type: 'menu' })} onPlay={play} />}
      {state.phase === 'final' && <PhysicsResults score={points} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dt>Shots completed</dt><dd>{state.shots.length}</dd>
      </PhysicsResults>}
    </PhysicsSurface>
  </PhysicsShell>
}

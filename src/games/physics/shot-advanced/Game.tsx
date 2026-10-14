import { useCallback } from 'react'
import { PhysicsShell, PhysicsMenu, PhysicsResults, PhysicsInvalid } from '../shared/PhysicsUI'
import { PhysicsSurface } from '../shared/PhysicsSurface'
import { screenArea } from '../shared/viewport'
import { usePhysicsClock } from '../shared/usePhysicsClock'
import { useRecordRun } from '../shared/useRecordRun'
import { ShotField } from '../shared/ShotField'
import { ShotCharge } from '../shared/ShotCharge'
import { BALL_RADIUS } from '../shared/shotControl.ts'
import { difficultyNames } from '../shared/run.ts'
import { GameHud } from '../../../components/GameHud'
import { config, descriptions, initialState, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'
import { metadata } from './metadata.ts'
import './game.css'

const reasons = { orange: 'The white ball hit the orange ball.', miss: 'The white ball missed both red balls.', lives: 'No lives remaining.', cap: 'Maximum points reached!' }
export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  const resize = useCallback(() => { dispatch({ type: 'invalidate' }) }, [dispatch])
  const cancel = useCallback(() => { dispatch({ type: 'cancel' }) }, [dispatch])
  usePhysicsClock(state.phase === 'active' && state.stage === 'moving', tick)
  const play = () => dispatch({ type: 'start', now: performance.now(), area: screenArea() })
  const points = score(state.wins, state.difficulty)
  return <PhysicsShell title={metadata.name} scoringVersion={metadata.scoringVersion} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={() => dispatch({ type: 'menu' })}>
    <PhysicsSurface phase={state.phase}>
      {state.phase === 'title' && <PhysicsMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={config[state.difficulty].cap} onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Hold, pull back, then release to shoot the white ball.</p><p>Hit both reds in one shot. Hitting orange or missing both reds ends the game.</p>{state.difficulty !== 'normal' && <p>Hitting only one red costs a life. 3 lives.</p>}{state.difficulty === 'pieman' && <p>Score after at least 3 cushions before the second red. Both reds always protect your life.</p>}<p>{config[state.difficulty].award} points per scoring shot. Points become Softcapped at {config[state.difficulty].soft}.</p></>} />}
      {state.phase === 'active' && <>
        <ShotField area={state.area} enabled={state.stage === 'aim'} onCharge={drag => dispatch({ type: 'charge', drag })} onShoot={drag => dispatch({ type: 'shoot', drag, now: performance.now() })} onCancel={cancel} onResize={resize}>
          {state.balls.map((ball, i) => <circle key={i} data-ball={i} className={`advanced-ball advanced-ball-${i === 0 ? 'white' : i === 3 ? 'orange' : 'red'}`} cx={ball.x} cy={ball.y} r={BALL_RADIUS} />)}
          <ShotCharge ball={state.balls[0]} charge={state.charge} />
        </ShotField>
        <GameHud top={<><strong>Points: {points.toFixed(1)}{points >= config[state.difficulty].soft && ' · Softcapped'}</strong><span>{state.stage === 'moving' ? 'Balls in motion' : 'Pull back to shoot'}{state.difficulty !== 'normal' && ` · Lives: ${state.lives}`}</span></>} left={`Difficulty: ${difficultyNames[state.difficulty]}`} right={`Shot: ${state.shots.length + (state.stage === 'aim' ? 1 : 0)}`} />
      </>}
      {state.phase === 'invalid' && <PhysicsInvalid reason={state.reason} onReturn={() => dispatch({ type: 'menu' })} onPlay={play} />}
      {state.phase === 'final' && <PhysicsResults score={points} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dt>Result</dt><dd>{reasons[state.reason as keyof typeof reasons]}</dd><dt>Scoring shots</dt><dd>{state.wins}</dd><dt>Shots played</dt><dd>{state.shots.length}</dd>
      </PhysicsResults>}
    </PhysicsSurface>
  </PhysicsShell>
}

import { useCallback, useRef } from 'react'
import { MemoryShell, MemorySurface, MemoryMenu, MemoryResults, MemoryHud } from '../shared/MemoryUI'
import { useRecordRun } from '../shared/useRecordRun'
import { useClock } from '../shared/useClock'
import { metadata } from './metadata.ts'
import { counts, descriptions, initialState, lineOpacity, match, maxPoints, radius, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result)
  const surface = useRef<HTMLDivElement>(null)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useClock(state.phase === 'active', tick)
  const play = () => {
    const box = surface.current!.getBoundingClientRect()
    dispatch({ type: 'start', now: performance.now(), area: { width: Math.max(1, box.width - 32) / Math.max(1, box.height - 180), height: 1 } })
  }
  const pairs = state.stage === 'reveal' ? match(state.guesses, state.targets, state.area) : []
  const total = pairs.reduce((sum, pair) => sum + pair.d, 0)
  return <MemoryShell version={metadata.scoringVersion} title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <div ref={surface}><MemorySurface phase={state.phase}>
      {state.phase === 'title' && <MemoryMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]} onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Memorize {counts[state.difficulty]} dots, then press Recall and place {counts[state.difficulty]} guesses.</p><p>{state.difficulty === 'pieman' ? '5 seconds to memorize. Recall early if you are ready.' : 'Take as long as you need to memorize.'}</p></>} />}
      {state.phase === 'active' && <>
        <div className="memory-position-region"><svg className="memory-position-field" aria-label="Position play area" viewBox={`0 0 ${state.area.width} ${state.area.height}`} style={{ width: `min(100cqw, ${100 * state.area.width / state.area.height}cqh)`, height: 'auto', aspectRatio: state.area.width / state.area.height }}>
          <rect data-memory-input width={state.area.width} height={state.area.height} fill="transparent" onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return
            event.preventDefault()
            const matrix = event.currentTarget.ownerSVGElement?.getScreenCTM()
            if (!matrix) return
            const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
            dispatch({ type: 'input', now: performance.now(), point: { x: p.x, y: p.y } })
          }} />
          <g className="memory-position-lines">{pairs.map((pair, i) => lineOpacity(pair.d) > 0 && <line key={i} x1={state.guesses[i].x} y1={state.guesses[i].y} x2={state.targets[pair.target].x} y2={state.targets[pair.target].y} opacity={lineOpacity(pair.d)} />)}</g>
          {(state.stage === 'reveal' || (state.stage === 'memorize' && (state.difficulty !== 'pieman' || state.elapsedMs < 5000))) && state.targets.map((p, i) => <circle key={i} className="memory-position-dot" cx={p.x} cy={p.y} r={radius(state.area)} />)}
          {state.guesses.map((p, i) => <circle key={i} className="memory-position-guess" cx={p.x} cy={p.y} r={radius(state.area)} />)}
        </svg></div>
        <MemoryHud difficulty={state.difficulty} top={state.stage === 'memorize' && state.difficulty === 'pieman' ? <span>Time left: {(Math.max(0, 5000 - state.elapsedMs) / 1000).toFixed(1)}s</span> : <strong>{state.stage === 'memorize' ? 'Memorize' : state.stage === 'recall' ? 'Recall' : `Score: ${score(total, state.difficulty).toFixed(1)}`}</strong>} counter={`Guesses: ${state.guesses.length}/${counts[state.difficulty]}`} />
        {state.stage === 'memorize' && <button type="button" className="game-button memory-action" onClick={() => dispatch({ type: 'recall', now: performance.now() })}>Recall</button>}
        {state.stage === 'reveal' && <button type="button" className="game-button memory-action" onClick={() => dispatch({ type: 'continue', now: performance.now() })}>Click to Continue</button>}
      </>}
      {state.phase === 'final' && <MemoryResults score={score(total, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="memory-result-details"><dt>Total distance</dt><dd>{total.toFixed(2)} dot radii</dd></dl>
      </MemoryResults>}
    </MemorySurface></div>
  </MemoryShell>
}

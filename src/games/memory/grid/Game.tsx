import { useCallback } from 'react'
import { MemoryShell, MemorySurface, MemoryMenu, MemoryResults, MemoryHud, MemoryBoard } from '../shared/MemoryUI'
import { useRecordRun } from '../shared/useRecordRun'
import { useClock } from '../shared/useClock'
import { colorHex } from '../../shared/colors.ts'
import { metadata } from './metadata.ts'
import { descriptions, initialState, maxPoints, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useClock(state.phase === 'active', tick)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  const reveal = state.stage === 'show' || state.stage === 'reveal'
  return <MemoryShell title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <MemorySurface phase={state.phase}>
      {state.phase === 'title' && <MemoryMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]} onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Squares appear for 2 seconds after a 1 second wait.</p><p>Recall every marked square. Three errors end the run.</p>{state.difficulty === 'hard' && <p>A wrong first square or an early E ends the run immediately.</p>}{state.difficulty === 'pieman' && <p>Alternate green and blue, starting with green.</p>}<p>Clear the 36-square board to finish.</p></>} />}
      {state.phase === 'active' && <>
        <MemoryBoard columns={state.size}>{Array.from({ length: state.size ** 2 }, (_, i) => {
          const visible = (reveal && state.targets.includes(i)) || state.selected.includes(i)
          const color = visible ? state.green.includes(i) ? 'lime' : 'sky-blue' : state.wrong.includes(i) ? 'light-gray' : 'white'
          const mark = reveal && state.difficulty === 'hard' ? i === state.start ? 'S' : i === state.end ? 'E' : '' : state.stage === 'success' && i === state.selected.at(-1) ? '✓' : ''
          const input = () => dispatch({ type: 'input', now: performance.now(), cell: i, board: state.cleared })
          return <button type="button" key={`${i}:${state.flash === i ? state.mistakes : 0}`} className="memory-cell" data-memory-input data-flash={state.flash === i} style={{ background: colorHex(color), color: '#173b59' }} aria-label={`Square ${i + 1}${mark ? ` ${mark}` : ''}`} disabled={state.stage !== 'recall' || state.selected.includes(i) || state.wrong.includes(i)}
            onPointerDown={event => { if (!event.isPrimary || event.button !== 0) return; event.preventDefault(); input() }} onClick={event => { if (event.detail === 0) input() }}>{mark}</button>
        })}</MemoryBoard>
        <MemoryHud difficulty={state.difficulty} top={<><strong>Score: {score(state.cleared, state.difficulty)}</strong><span>{state.stage === 'blank' ? 'Get ready' : state.stage === 'show' ? 'Memorize' : state.stage === 'success' ? 'Correct!' : state.stage === 'reveal' ? state.reason === 'complete' ? 'All boards cleared!' : 'Run concluded' : `Recall${state.difficulty === 'pieman' ? state.selected.length % 2 === 0 ? ' · Green next' : ' · Blue next' : ''}`}</span></>} counter={`Squares: ${state.targets.length} · Errors: ${state.mistakes}/3`} />
        {state.stage === 'reveal' && <button type="button" className="game-button memory-action" onClick={() => dispatch({ type: 'continue', now: performance.now() })}>Click to Continue</button>}
      </>}
      {state.phase === 'final' && <MemoryResults score={score(state.cleared, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="memory-result-details"><dt>Boards cleared</dt><dd>{state.cleared}</dd><dt>Final board</dt><dd>{state.targets.length} squares</dd></dl>
      </MemoryResults>}
    </MemorySurface>
  </MemoryShell>
}

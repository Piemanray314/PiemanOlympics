import { useCallback } from 'react'
import { FocusShell, FocusSurface, FocusMenu, FocusResults, FocusHud, FocusBoard } from '../shared/FocusUI'
import { useRecordRun } from '../../../components/useGameRecordRun'
import { useClock } from '../shared/useClock'
import { metadata } from './metadata.ts'
import { blueCount, descriptions, initialState, points, score, tilePosition, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useClock(state.phase === 'active', tick)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  return <FocusShell title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <FocusSurface phase={state.phase}>
      {state.phase === 'title' && <FocusMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={points[state.difficulty] * 25}
        onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play} instructions={<><p>Track the blue squares as they move, then select them.</p><p>One incorrect square ends the run. Clear 25 rounds to finish.</p>{state.difficulty === 'pieman' && <p>The squares move twice.</p>}</>} />}
      {state.phase === 'active' && <>
        <FocusBoard columns={state.size} onInput={id => dispatch({ type: 'input', id, round: state.cleared, now: performance.now() })} tiles={state.tiles.map(tile => ({
          id: tile.id, position: tilePosition(tile, state), disabled: state.stage !== 'recall' || state.selected.includes(tile.id),
          label: `Square ${tile.id + 1}`, color: tile.id === state.wrong ? 'light-gray' : tile.blue && (state.stage === 'show' || state.stage === 'failure' || state.selected.includes(tile.id)) ? 'sky-blue' : 'white',
        }))} />
        <FocusHud difficulty={state.difficulty} top={<><strong>Score: {score(state.cleared, state.difficulty)}</strong><span>{state.stage === 'show' ? 'Memorize' : state.stage === 'recall' ? 'Recall' : state.stage === 'failure' ? 'Incorrect square' : 'Keep track'}</span></>}
          counter={`Round: ${state.cleared + 1}/25 - Blue: ${blueCount(state.cleared + 1, state.difficulty)}`} />
      </>}
      {state.phase === 'final' && <FocusResults score={score(state.cleared, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="focus-result-details"><dt>Boards cleared</dt><dd>{state.cleared}</dd></dl>
      </FocusResults>}
    </FocusSurface>
  </FocusShell>
}

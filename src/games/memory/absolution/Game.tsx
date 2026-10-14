import { observe } from './telemetry.ts'
import { useCallback } from 'react'
import { MemoryShell, MemorySurface, MemoryMenu, MemoryResults, MemoryHud, MemoryBoard } from '../shared/MemoryUI'
import { useRecordRun } from '../shared/useRecordRun'
import { useClock } from '../shared/useClock'
import { colorHex, colorInk } from '../../shared/colors.ts'
import { textSymbol } from '../../shared/symbols.ts'
import { metadata } from './metadata.ts'
import { config, descriptions, initialState, penaltySeconds, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result, observe)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useClock(state.phase === 'active', tick)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  const c = config[state.difficulty]
  const target = state.tiles[state.target]
  return <MemoryShell version={metadata.scoringVersion} title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <MemorySurface phase={state.phase}>
      {state.phase === 'title' && <MemoryMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={c.cap} onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Memorize every square, then press Recall. Click the square matching the preview.</p><p>The stopwatch starts at Play. Incorrect squares stay revealed. Penalties increase: 1 second, then 2, then 3, and so on.</p></>} />}
      {state.phase === 'active' && <>
        {state.stage === 'recall' && target && <div className="memory-preview" aria-label="Recall this square" style={{ background: colorHex(target.color), color: colorInk(target.color) }}>{textSymbol(target.symbol)}</div>}
        <MemoryBoard columns={c.columns} rows={c.rows} onInput={cell => dispatch({ type: 'input', now: performance.now(), cell, target: state.target })} tiles={state.tiles.flatMap((tile, i) => {
          const removed = state.removed.includes(i)
          const show = state.stage === 'memorize' || state.revealed.includes(i)
          return removed ? [] : [{ id: i, color: show ? tile.color : 'white', symbol: show ? tile.symbol : '', label: `Square ${i + 1}`, disabled: state.stage === 'memorize' }]
        })} />
        <MemoryHud difficulty={state.difficulty} top={<><strong>Elapsed time: {(state.elapsedMs / 1000 + penaltySeconds(state.mistakes)).toFixed(1)}s</strong><span>{state.stage === 'memorize' ? 'Memorize' : `Penalties: +${penaltySeconds(state.mistakes)}s`}</span></>} counter={`Removed: ${state.removed.length}/${state.tiles.length}`} />
        {state.stage === 'memorize' && <button type="button" className="game-button memory-action" onClick={() => dispatch({ type: 'recall', now: performance.now() })}>Recall</button>}
      </>}
      {state.phase === 'final' && <MemoryResults score={score(state.elapsedMs, state.mistakes, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="memory-result-details"><dt>Elapsed time</dt><dd>{(state.elapsedMs / 1000).toFixed(2)}s</dd><dt>Penalty time</dt><dd>+{penaltySeconds(state.mistakes)}s</dd><dt>Total time</dt><dd>{(state.elapsedMs / 1000 + penaltySeconds(state.mistakes)).toFixed(2)}s</dd></dl>
      </MemoryResults>}
    </MemorySurface>
  </MemoryShell>
}

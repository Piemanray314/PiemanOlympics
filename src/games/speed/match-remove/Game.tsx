import { observe } from './telemetry.ts'
import { useCallback } from 'react'
import { colorHex, colorInk } from '../../shared/colors.ts'
import { textSymbol } from '../../shared/symbols.ts'
import { SpeedShell, RunHud, SpeedSurface } from '../shared/SpeedShell'
import { SpeedMenu, SpeedResults } from '../shared/SpeedUI'
import { SymbolBoard } from '../shared/SymbolBoard'
import { useRecordRun } from '../shared/useRecordRun'
import { useSpeedTimer } from '../shared/useSpeedTimer'
import { metadata } from './metadata.ts'
import { config, descriptions, initialState, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'
import './game.css'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result, observe)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useSpeedTimer(state.phase === 'active' ? Infinity : null, tick)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  const target = state.cells.find((cell) => cell.id === state.target)
  return <SpeedShell title={metadata.name} onMenu={() => dispatch({ type: 'menu' })} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} scoringVersion={metadata.scoringVersion}>
    <SpeedSurface className="speed-match-remove" phase={state.phase}>
      {state.phase === 'title' && <SpeedMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={config[state.difficulty].cap}
        onDifficulty={(difficulty) => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        timing="Clear one board as fast as possible."
        instructions={<><p>Click or tap the square shown in the target above the board.</p><p>Wrong match: +1 second to scoring time.</p></>} />}
      {state.phase === 'active' && <>
        <RunHud difficulty={state.difficulty} top={<><strong>Elapsed: {(state.elapsedMs / 1000).toFixed(1)}s</strong><span>Penalty: +{state.mistakes}s</span></>} bottom={`Squares remaining: ${state.cells.length}`} />
        {target && <div className="speed-target" aria-label="Target" style={{ background: colorHex(target.color), color: colorInk(target.color) }}>{textSymbol(target.symbol)}</div>}
        <SymbolBoard {...config[state.difficulty]} cells={state.cells} onInput={(id) => dispatch({ type: 'input', id, now: performance.now() })} />
      </>}
      {state.phase === 'final' && <SpeedResults score={score(state.elapsedMs, state.mistakes, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome}
        onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="speed-result-details"><dt>Elapsed time</dt><dd>{(state.elapsedMs / 1000).toFixed(1)}s</dd><dt>Time penalty</dt><dd>+{state.mistakes}s</dd><dt>Scoring time</dt><dd>{(state.elapsedMs / 1000 + state.mistakes).toFixed(1)}s</dd></dl>
      </SpeedResults>}
    </SpeedSurface>
  </SpeedShell>
}

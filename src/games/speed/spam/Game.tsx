import { observe } from './telemetry.ts'
import { useCallback, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { SpeedShell, RunHud, SpeedSurface } from '../shared/SpeedShell'
import { SpeedMenu, SpeedResults } from '../shared/SpeedUI'
import { useRecordRun } from '../shared/useRecordRun'
import { useSpeedTimer } from '../shared/useSpeedTimer'
import { metadata } from './metadata.ts'
import { DURATION, descriptions, initialState, maxPoints, score, transition, SCORING_VERSION } from './logic.ts'
import { recordRules, result } from './records.ts'
import { appendedCharacter } from './input.ts'
import { useGameplayFocus } from '../../../components/useGameplayFocus.ts'
import { usePressReleases } from '../shared/usePressReleases.ts'
import './game.css'

export default function Game() {
  const { state, current, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result, observe)
  const field = useRef<HTMLDivElement>(null)
  const keyboard = useRef<HTMLInputElement>(null)
  const cursor = useRef<number | undefined>(undefined)
  const composing = useRef(false)
  const committed = useRef<string | null>(null)
  const preedit = useRef('')
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useSpeedTimer(state.phase === 'active' ? state.startedAt + DURATION : null, tick)
  const playing = state.phase === 'ready' || state.phase === 'active'
  useGameplayFocus(keyboard, playing && state.difficulty !== 'hard')
  useGameplayFocus(field, playing && state.difficulty === 'hard')
  usePressReleases(playing, dispatch)
  const mobile = () => window.matchMedia('(pointer: coarse)').matches
  useEffect(() => {
    if (!playing) return
    const onKey = (event: KeyboardEvent) => {
      if (!field.current?.contains(document.activeElement) && document.activeElement !== keyboard.current) return
      if (event.key === 'Tab' || event.key === 'Escape') return
      if (event.repeat) { event.preventDefault(); return }
      if (event.isComposing || event.key === 'Unidentified' || event.key === 'Process' || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return
      if (current.current.difficulty === 'hard' && mobile()) return
      // The native text input's input event handles soft keyboards with no useful keydown.
      event.preventDefault()
      const token = `key:${event.code || event.key.toUpperCase()}`
      dispatch({ type: 'input', now: performance.now(), token, pressToken: token, key: event.key, zone: cursor.current, mobileKeyboard: mobile() })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [playing, current, dispatch])
  useEffect(() => {
    if (!playing) keyboard.current?.blur()
  }, [playing])
  const play = () => {
    cursor.current = undefined
    composing.current = false
    committed.current = null
    preedit.current = ''
    flushSync(() => dispatch({ type: 'start' }))
    // Native keyboard focus must occur synchronously in this user gesture.
    if (state.difficulty !== 'hard') keyboard.current?.focus({ preventScroll: true })
    else field.current?.focus({ preventScroll: true })
  }
  const locate = (x: number, y: number) => {
    const box = field.current!.getBoundingClientRect()
    if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) return undefined
    return (y >= box.top + box.height / 2 ? 2 : 0) + (x >= box.left + box.width / 2 ? 1 : 0)
  }
  const typeText = (text: string) => {
    if (!playing || Array.from(text).length !== 1 || (state.difficulty === 'pieman' && !/^[a-z]$/i.test(text))) return
    const key = /^[a-z]$/i.test(text) ? `Key${text.toUpperCase()}` : /^\d$/.test(text) ? `Digit${text}` : text === ' ' ? 'Space' : text
    dispatch({ type: 'input', now: performance.now(), token: `key:${key}`, key: text })
  }
  return <SpeedShell title={metadata.name} onMenu={() => dispatch({ type: 'menu' })} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} scoringVersion={SCORING_VERSION}>
    <SpeedSurface className="speed-spam speed-colored-field" phase={state.phase}>
      {state.phase === 'title' && <SpeedMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]}
        onDifficulty={(difficulty) => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        timing="10 seconds, starting with your first accepted input."
        instructions={<><p>{state.difficulty === 'pieman' ? 'Type the shown letter. Case does not matter.' : 'Your first accepted input locks one key or mouse/touch type.'}</p><p>Held-key repeats do not count.</p>{state.difficulty === 'hard' && <p>Keyboard inputs count only with the cursor over red. Mobile: taps only.</p>}</>} />}
      {playing && <>
        <div ref={field} className="speed-spam-field" tabIndex={-1} onPointerMove={(event) => { if (event.pointerType === 'mouse') cursor.current = locate(event.clientX, event.clientY) }}
          onPointerLeave={() => { cursor.current = undefined }}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0 || current.current.difficulty === 'pieman') return
            event.preventDefault()
            field.current?.focus({ preventScroll: true })
            const zone = locate(event.clientX, event.clientY)
            if (event.pointerType === 'mouse') cursor.current = zone
            dispatch({ type: 'input', token: `pointer:${event.pointerType}`, pressToken: `pointer:${event.pointerId}`, zone, now: performance.now() })
          }}>
          {state.difficulty === 'hard' && <div className="speed-quadrants">{[0, 1, 2, 3].map((zone) => <div className="speed-zone" data-red={zone === state.red} key={zone} />)}</div>}
        </div>
        {state.difficulty === 'pieman' && <div className="speed-letter" aria-label={`Type ${state.letter}`}>{state.letter}</div>}
        {state.phase === 'ready' && <p className="speed-ready">{state.difficulty === 'pieman' ? 'Type the shown letter to start.' : 'Your first accepted input starts the clock.'}</p>}
        <RunHud difficulty={state.difficulty} top={<><strong>Inputs: {state.inputs}</strong><div>Time left: {((DURATION - state.elapsedMs) / 1000).toFixed(1)}s</div></>} bottom={state.lock ? `Input: ${state.lock.replace(/^(key:|pointer:)/, '')}` : `Inputs: ${state.inputs}`} />
      </>}
      {/* Keep this mounted before Play so mobile focus can open the keyboard. */}
      {state.difficulty !== 'hard' && state.phase !== 'final' && <input ref={keyboard} className="speed-key-input" aria-label="Keyboard input" placeholder="Tap here to open keyboard"
        style={{ visibility: playing ? 'visible' : 'hidden' }} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} inputMode="text"
        onCompositionStart={() => { composing.current = true; committed.current = null; preedit.current = '' }} onCompositionEnd={(event) => {
          composing.current = false
          committed.current = event.data
          const inserted = appendedCharacter(preedit.current, event.data)
          if (inserted) typeText(inserted)
          preedit.current = ''
          event.currentTarget.value = ''
        }}
        onInput={(event) => {
          const input = event.nativeEvent as InputEvent
          const text = input.data
          if (composing.current || input.isComposing) {
            const next = event.currentTarget.value
            const inserted = appendedCharacter(preedit.current, next)
            if (inserted) typeText(inserted)
            preedit.current = next
            return
          }
          const duplicateCommit = text === committed.current && event.currentTarget.value === ''
          event.currentTarget.value = ''
          committed.current = null
          if (!playing || !text || Array.from(text).length !== 1) return
          if (!duplicateCommit) typeText(text)
        }} onPaste={(event) => event.preventDefault()} />}
      {state.phase === 'final' && <SpeedResults score={score(state.inputs, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="speed-result-details"><dt>Total inputs</dt><dd>{state.inputs}</dd><dt>Inputs per second</dt><dd>{(state.inputs / 10).toFixed(1)}</dd></dl>
      </SpeedResults>}
    </SpeedSurface>
  </SpeedShell>
}

import { useEffect, useRef, type ReactNode } from 'react'
import { GameLayout } from '../../../components/GameLayout'
import { useQuickRetryStart } from '../../../components/quickRetryContext.ts'
import { GameHud } from '../../../components/GameHud'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../../components/Leaderboard'
import { saveMessages } from '../../../components/gameMessages'
import { personalTopTen } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord, SaveOutcome } from '../../../types/records.ts'
import { difficultyNames, type Difficulty, type Phase } from './common.ts'
import './timing.css'

export function TimingShell<R extends RunRecord>({ title, difficulty, rules, stored, version, children, onMenu }: {
  title: string; difficulty: Difficulty; rules: RecordRules<R>; stored: { records: R[]; available: boolean }; version: number; children: ReactNode; onMenu: () => void
}) {
  return <GameLayout title={title} onMenu={onMenu} personalRecords={<PersonalLeaderboard records={personalTopTen(stored.records, difficulty, version, rules)} precision={1} mode={difficultyNames[difficulty]} unavailable={!stored.available} />}
    onlineLeaderboard={<OnlineLeaderboard />}>{children}</GameLayout>
}
export function TimingMenu({ title, difficulty, descriptions, instructions, maxPoints, onDifficulty, onPlay, prepareRetry }: {
  title: string; difficulty: Difficulty; descriptions: Record<Difficulty, string>; instructions: ReactNode; maxPoints: number
  onDifficulty: (difficulty: Difficulty) => void; onPlay: () => void
  prepareRetry?: () => void | Promise<unknown>
}) {
  useQuickRetryStart(onPlay, prepareRetry)
  return <div className="timing-menu"><h2>{title}</h2>
    <div className="timing-difficulties" aria-label="Difficulty">{(Object.keys(difficultyNames) as Difficulty[]).map(mode =>
      <button type="button" className="game-button" key={mode} aria-pressed={mode === difficulty} onClick={() => onDifficulty(mode)}>{difficultyNames[mode]}</button>)}</div>
    <div className="timing-description">{Object.values(descriptions).map(text => <p className="timing-description-reserve" aria-hidden="true" key={text}>{text}</p>)}<p>{descriptions[difficulty]}</p></div>
    <div className="timing-instructions">{instructions}<p>Click, tap, or use Space.</p><p>Max total points: {maxPoints}.</p></div>
    <button type="button" className="game-button timing-play" onClick={onPlay}>Play</button>
  </div>
}
export function TimingHud({ difficulty, top, counter }: { difficulty: Difficulty; top: ReactNode; counter: string }) {
  return <GameHud top={top} left={`Difficulty: ${difficultyNames[difficulty]}`} right={counter} />
}
export function TimingResults({ score, saveOutcome, children, onReturn, onPlay }: {
  score: number; saveOutcome: SaveOutcome | null; children: ReactNode; onReturn: () => void; onPlay: () => void
}) {
  return <div className="timing-final"><h2>Your Results</h2>{children}<strong className="timing-final-score">Final Score: {score.toFixed(1)}</strong>
    {saveOutcome && <p className="timing-save-message" role="status">{saveMessages[saveOutcome]}</p>}
    <div className="timing-result-buttons"><button type="button" className="game-button" onClick={onReturn}>Return</button><button type="button" className="game-button" onClick={onPlay}>Play Again</button></div>
  </div>
}
export function TimingInterrupted({ round = false, onRetry, error }: { round?: boolean; onRetry: () => void; error?: string | null }) {
  return <div className="timing-interrupted"><h2>{round ? 'Round interrupted' : 'Run interrupted'}</h2>
    <p>{round ? 'Your completed attempts are preserved.' : 'This run was not saved.'}</p>
    {error && <p role="alert">{error}</p>}<button type="button" className="game-button" onClick={onRetry}>{round ? 'Retry Round' : 'Retry'}</button></div>
}
export function TimingSurface({ phase, label, children, onInput, onContinue, pulse = false }: {
  phase: Phase; label: string; children: ReactNode; onInput: () => void; onContinue?: () => void; pulse?: boolean
}) {
  const surface = useRef<HTMLDivElement>(null)
  const gesture = useRef<Phase | null>(null)
  const held = useRef(false)
  const pointer = useRef<number | null>(null)
  const gameplayGesture = useRef(false)
  const usable = ['active', 'warmup', 'round-result'].includes(phase)
  useEffect(() => { if (usable) surface.current?.focus({ preventScroll: true }) }, [usable, phase])
  return <div ref={surface} className="timing-surface" data-phase={phase} data-pulse={pulse} tabIndex={-1} aria-label={label}
    onContextMenu={event => { if (usable) event.preventDefault() }}
    onPointerDown={event => {
      gameplayGesture.current = usable && event.isPrimary && event.button === 0
      if (!usable || !event.isPrimary || event.button !== 0 || pointer.current !== null) return
      event.preventDefault()
      gesture.current = phase
      pointer.current = event.pointerId
      event.currentTarget.setPointerCapture(event.pointerId)
      event.currentTarget.focus({ preventScroll: true })
      if (phase !== 'round-result') onInput()
    }}
    onPointerUp={event => {
      if (event.pointerId !== pointer.current) return
      pointer.current = null
      if (gesture.current === 'round-result') onContinue?.()
      gesture.current = null
    }}
    onPointerCancel={() => { pointer.current = null; gesture.current = null }}
    onClickCapture={event => {
      if (!gameplayGesture.current) return
      gameplayGesture.current = false
      event.preventDefault()
      event.stopPropagation()
    }}
    onLostPointerCapture={() => { pointer.current = null }}
    onKeyDown={event => {
      if (event.target !== event.currentTarget) return
      if (event.key === 'Enter') { event.preventDefault(); return }
      if (event.key !== ' ') return
      event.preventDefault()
      if (!usable || held.current || event.repeat) return
      held.current = true
      if (phase === 'round-result') onContinue?.()
      else onInput()
    }}
    onKeyUp={event => { if (event.key === ' ') held.current = false }}
    onBlur={() => { held.current = false; pointer.current = null; gesture.current = null }}>
    {children}
  </div>
}

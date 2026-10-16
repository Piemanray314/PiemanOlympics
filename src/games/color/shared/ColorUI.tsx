import { useRef } from 'react'
import { TileGrid } from '../../shared/TileGrid'
import type { GridTile } from '../../shared/TileGrid'
import type { ReactNode } from 'react'
import { GameLayout } from '../../../components/GameLayout'
import { useQuickRetryStart } from '../../../components/quickRetryContext.ts'
import { GameHud } from '../../../components/GameHud'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../../components/Leaderboard'
import { saveMessages } from '../../../components/gameMessages'
import { personalTopTen } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord, SaveOutcome } from '../../../types/records.ts'
import { difficulties, difficultyNames } from './run.ts'
import type { Difficulty } from './run.ts'
import './color.css'

export function ColorShell<R extends RunRecord>({ title, difficulty, rules, stored, children, precision, onMenu, version = 1 }: {
  title: string; difficulty: Difficulty; rules: RecordRules<R>; stored: { records: R[]; available: boolean }; children: ReactNode; precision: 0 | 1; onMenu?: () => void; version?: number
}) {
  return <GameLayout title={title} onMenu={onMenu} personalRecords={<PersonalLeaderboard records={personalTopTen(stored.records, difficulty, version, rules)} precision={precision} mode={difficultyNames[difficulty]} unavailable={!stored.available} />}
    onlineLeaderboard={<OnlineLeaderboard />}>{children}</GameLayout>
}
export function ColorSurface({ phase, children }: { phase: string; children: ReactNode }) {
  const gesture = useRef(false)
  return <div className="color-surface" data-phase={phase} onKeyDownCapture={event => {
    if (phase === 'active' && ['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)
      && (event.target as Element).closest('[data-grid-input], .color-slider, .color-sv, .color-actions button')) {
      event.preventDefault()
      event.stopPropagation()
    }
  }} onPointerDownCapture={event => {
    gesture.current = event.isPrimary && event.button === 0 && !!(event.target as Element).closest('[data-grid-input], .color-slider, .color-sv')
    if (gesture.current && (event.target as Element).closest('[data-grid-input]')) event.currentTarget.setPointerCapture(event.pointerId)
  }} onClickCapture={event => {
    if (!gesture.current) return
    gesture.current = false
    event.preventDefault()
    event.stopPropagation()
  }}>{children}</div>
}
export function ColorMenu({ title, difficulty, descriptions, maxPoints, instructions, onDifficulty, onPlay }: {
  title: string; difficulty: Difficulty; descriptions: Record<Difficulty, string>; maxPoints: number | null; instructions: ReactNode; onDifficulty: (difficulty: Difficulty) => void; onPlay: () => void
}) {
  useQuickRetryStart(onPlay)
  return <div className="color-menu"><h2>{title}</h2>
    <div className="color-difficulties" aria-label="Difficulty">{difficulties.map(mode => <button type="button" className="game-button" key={mode} aria-pressed={difficulty === mode} onClick={() => onDifficulty(mode)}>{difficultyNames[mode]}</button>)}</div>
    <div className="color-description">{Object.values(descriptions).map(text => <p key={text} aria-hidden="true" className="color-description-reserve">{text}</p>)}<p>{descriptions[difficulty]}</p></div>
    <div className="color-instructions">{instructions}<p>Max total points: {maxPoints ?? 'Uncapped'}.</p></div>
    <button type="button" className="game-button color-play" onClick={onPlay}>Play</button>
  </div>
}
export function ColorHud({ difficulty, top, counter }: { difficulty: Difficulty; top: ReactNode; counter: ReactNode }) {
  return <GameHud top={top} left={`Difficulty: ${difficultyNames[difficulty]}`} right={counter} />
}
export function ColorResults({ score, precision, saveOutcome, children, onReturn, onPlay }: {
  score: number; precision: 0 | 1; saveOutcome: SaveOutcome | null; children: ReactNode; onReturn: () => void; onPlay: () => void
}) {
  return <div className="color-final"><h2>Your Results</h2>{children}<strong className="color-final-score">Final Score: {score.toFixed(precision)}</strong>
    {saveOutcome && <p className="color-save-message" role="status">{saveMessages[saveOutcome]}</p>}
    <div className="color-result-buttons"><button type="button" className="game-button" onClick={onReturn}>Return</button><button type="button" className="game-button" onClick={onPlay}>Play Again</button></div>
  </div>
}
export function ColorBoard({ columns, rows = columns, tiles, onInput }: { columns: number; rows?: number; tiles: GridTile[]; onInput: (id: number, point?: readonly [number, number]) => void }) {
  return <div className="color-board-region"><TileGrid columns={columns} rows={rows} tiles={tiles} onInput={onInput} /></div>
}

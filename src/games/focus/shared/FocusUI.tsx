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
import './focus.css'

export function FocusShell<R extends RunRecord>({ title, difficulty, rules, stored, children, precision, onMenu, version = 1 }: {
  title: string; difficulty: Difficulty; rules: RecordRules<R>; stored: { records: R[]; available: boolean }; children: ReactNode; precision: 0 | 1; onMenu?: () => void; version?: number
}) {
  return <GameLayout title={title} onMenu={onMenu} personalRecords={<PersonalLeaderboard records={personalTopTen(stored.records, difficulty, version, rules)} precision={precision} mode={difficultyNames[difficulty]} unavailable={!stored.available} />}
    onlineLeaderboard={<OnlineLeaderboard />}>{children}</GameLayout>
}
export function FocusSurface({ phase, children }: { phase: string; children: ReactNode }) {
  const gesture = useRef(false)
  return <div className="focus-surface" data-phase={phase} onPointerDownCapture={event => {
    gesture.current = event.isPrimary && event.button === 0 && !!(event.target as Element).closest('[data-focus-input], [data-grid-input]')
    if (gesture.current) event.currentTarget.setPointerCapture(event.pointerId)
  }} onClickCapture={event => {
    if (!gesture.current) return
    gesture.current = false
    event.preventDefault()
    event.stopPropagation()
  }}>{children}</div>
}
export function FocusMenu({ title, difficulty, descriptions, maxPoints, instructions, onDifficulty, onPlay }: {
  title: string; difficulty: Difficulty; descriptions: Record<Difficulty, string>; maxPoints: number | null; instructions: ReactNode; onDifficulty: (difficulty: Difficulty) => void; onPlay: () => void
}) {
  useQuickRetryStart(onPlay)
  return <div className="focus-menu"><h2>{title}</h2>
    <div className="focus-difficulties" aria-label="Difficulty">{difficulties.map(mode => <button type="button" className="game-button" key={mode} aria-pressed={difficulty === mode} onClick={() => onDifficulty(mode)}>{difficultyNames[mode]}</button>)}</div>
    <div className="focus-description">{Object.values(descriptions).map(text => <p key={text} aria-hidden="true" className="focus-description-reserve">{text}</p>)}<p>{descriptions[difficulty]}</p></div>
    <div className="focus-instructions">{instructions}<p>Max total points: {maxPoints ?? 'Uncapped'}.</p></div>
    <button type="button" className="game-button focus-play" onClick={onPlay}>Play</button>
  </div>
}
export function FocusHud({ difficulty, top, counter }: { difficulty: Difficulty; top: ReactNode; counter: ReactNode }) {
  return <GameHud top={top} left={`Difficulty: ${difficultyNames[difficulty]}`} right={counter} />
}
export function FocusResults({ score, precision, saveOutcome, children, onReturn, onPlay }: {
  score: number; precision: 0 | 1; saveOutcome: SaveOutcome | null; children: ReactNode; onReturn: () => void; onPlay: () => void
}) {
  return <div className="focus-final"><h2>Your Results</h2>{children}<strong className="focus-final-score">Final Score: {score.toFixed(precision)}</strong>
    {saveOutcome && <p className="focus-save-message" role="status">{saveMessages[saveOutcome]}</p>}
    <div className="focus-result-buttons"><button type="button" className="game-button" onClick={onReturn}>Return</button><button type="button" className="game-button" onClick={onPlay}>Play Again</button></div>
  </div>
}
export function FocusBoard({ columns, rows = columns, tiles, onInput }: { columns: number; rows?: number; tiles: GridTile[]; onInput: (id: number) => void }) {
  return <div className="focus-board-region"><TileGrid columns={columns} rows={rows} tiles={tiles} onInput={onInput} /></div>
}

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
import './memory.css'

export function MemoryShell<R extends RunRecord>({ title, difficulty, rules, stored, children, precision, onMenu, version = 1 }: {
  title: string; difficulty: Difficulty; rules: RecordRules<R>; stored: { records: R[]; available: boolean }; children: ReactNode; precision: 0 | 1; onMenu?: () => void; version?: number
}) {
  return <GameLayout title={title} onMenu={onMenu} personalRecords={<PersonalLeaderboard records={personalTopTen(stored.records, difficulty, version, rules)} precision={precision} mode={difficultyNames[difficulty]} unavailable={!stored.available} />}
    onlineLeaderboard={<OnlineLeaderboard />}>{children}</GameLayout>
}
export function MemorySurface({ phase, children }: { phase: string; children: ReactNode }) {
  const gesture = useRef(false)
  return <div className="memory-surface" data-phase={phase} onPointerDownCapture={event => {
    gesture.current = event.isPrimary && event.button === 0 && !!(event.target as Element).closest('[data-memory-input], [data-grid-input]')
    if (gesture.current) event.currentTarget.setPointerCapture(event.pointerId)
  }} onClickCapture={event => {
    if (!gesture.current) return
    gesture.current = false
    event.preventDefault()
    event.stopPropagation()
  }}>{children}</div>
}
export function MemoryMenu({ title, difficulty, descriptions, maxPoints, instructions, onDifficulty, onPlay }: {
  title: string; difficulty: Difficulty; descriptions: Record<Difficulty, string>; maxPoints: number | null; instructions: ReactNode; onDifficulty: (difficulty: Difficulty) => void; onPlay: () => void
}) {
  useQuickRetryStart(onPlay)
  return <div className="memory-menu"><h2>{title}</h2>
    <div className="memory-difficulties" aria-label="Difficulty">{difficulties.map(mode => <button type="button" className="game-button" key={mode} aria-pressed={difficulty === mode} onClick={() => onDifficulty(mode)}>{difficultyNames[mode]}</button>)}</div>
    <div className="memory-description">{Object.values(descriptions).map(text => <p key={text} aria-hidden="true" className="memory-description-reserve">{text}</p>)}<p>{descriptions[difficulty]}</p></div>
    <div className="memory-instructions">{instructions}<p>Max total points: {maxPoints ?? 'Uncapped'}.</p></div>
    <button type="button" className="game-button memory-play" onClick={onPlay}>Play</button>
  </div>
}
export function MemoryHud({ difficulty, top, counter }: { difficulty: Difficulty; top: ReactNode; counter: ReactNode }) {
  return <GameHud top={top} left={`Difficulty: ${difficultyNames[difficulty]}`} right={counter} />
}
export function MemoryResults({ score, precision, saveOutcome, children, onReturn, onPlay }: {
  score: number; precision: 0 | 1; saveOutcome: SaveOutcome | null; children: ReactNode; onReturn: () => void; onPlay: () => void
}) {
  return <div className="memory-final"><h2>Your Results</h2>{children}<strong className="memory-final-score">Final Score: {score.toFixed(precision)}</strong>
    {saveOutcome && <p className="memory-save-message" role="status">{saveMessages[saveOutcome]}</p>}
    <div className="memory-result-buttons"><button type="button" className="game-button" onClick={onReturn}>Return</button><button type="button" className="game-button" onClick={onPlay}>Play Again</button></div>
  </div>
}
export function MemoryBoard({ columns, rows = columns, tiles, onInput }: { columns: number; rows?: number; tiles: GridTile[]; onInput: (id: number) => void }) {
  return <div className="memory-board-region"><TileGrid columns={columns} rows={rows} tiles={tiles} onInput={onInput} /></div>
}

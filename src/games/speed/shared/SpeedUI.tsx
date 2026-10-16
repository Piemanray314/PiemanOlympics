import type { ReactNode } from 'react'
import { useQuickRetryStart } from '../../../components/quickRetryContext.ts'
import { saveMessages } from '../../../components/gameMessages'
import { GameHud } from '../../../components/GameHud'
import type { SaveOutcome } from '../../../types/records.ts'
import { difficultyNames, type Difficulty } from './grid.ts'
import './speed.css'

export function SpeedMenu({ title, difficulty, descriptions, instructions, maxPoints, onDifficulty, onPlay, timing = '40 seconds.' }: {
  title: string
  difficulty: Difficulty
  descriptions: Record<Difficulty, string>
  instructions: ReactNode
  maxPoints: number | null
  onDifficulty: (difficulty: Difficulty) => void
  onPlay: () => void
  timing?: string
}) {
  useQuickRetryStart(onPlay)
  return <div className="speed-menu">
    <h2>{title}</h2>
    <div className="speed-difficulties" aria-label="Difficulty">{(Object.keys(difficultyNames) as Difficulty[]).map((mode) => (
      <button className="game-button" type="button" key={mode} aria-pressed={difficulty === mode}
        onClick={() => onDifficulty(mode)}>{difficultyNames[mode]}</button>
    ))}</div>
    <div className="speed-description">{Object.values(descriptions).map((text) => <p key={text} aria-hidden="true" className="speed-description-reserve">{text}</p>)}<p>{descriptions[difficulty]}</p></div>
    <div className="speed-instructions">{instructions}<p>Max total points: {maxPoints ?? 'Uncapped'}.</p><p>{timing}</p></div>
    <button className="game-button speed-play" type="button" onClick={onPlay}>Play</button>
  </div>
}

export function SpeedHud({ difficulty, score, remainingMs, boardNumber, precision }: {
  difficulty: Difficulty; score: number; remainingMs: number; boardNumber: number; precision: 0 | 1
}) {
  return <GameHud top={<><strong>Score: {score.toFixed(precision)}</strong><span>Time left: {(Math.max(0, remainingMs) / 1000).toFixed(1)}s</span></>}
    left={`Difficulty: ${difficultyNames[difficulty]}`} right={`Board: ${boardNumber}`} />
}


export function SpeedResults({ children, score, precision, saveOutcome, onReturn, onPlay }: {
  children: ReactNode; score: number; precision: 0 | 1; saveOutcome: SaveOutcome | null; onReturn: () => void; onPlay: () => void
}) {
  return <div className="speed-final"><h2>Your Results</h2>{children}
    <strong className="speed-final-score">Final Score: {score.toFixed(precision)}</strong>
    {saveOutcome && <p className="speed-save-message" role="status">{saveMessages[saveOutcome]}</p>}
    <div className="speed-result-buttons"><button className="game-button" type="button" onClick={onReturn}>Return</button>
      <button className="game-button" type="button" onClick={onPlay}>Play Again</button></div>
  </div>
}

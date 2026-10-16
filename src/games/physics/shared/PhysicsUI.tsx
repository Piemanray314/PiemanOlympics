import type { ReactNode } from 'react'
import { GameLayout } from '../../../components/GameLayout'
import { useQuickRetryStart } from '../../../components/quickRetryContext.ts'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../../components/Leaderboard'
import { saveMessages } from '../../../components/gameMessages'
import { personalTopTen } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord, SaveOutcome } from '../../../types/records.ts'
import { difficultyNames, type Difficulty } from './run.ts'
import './physics.css'

export function PhysicsShell<R extends RunRecord>({ title, difficulty, rules, stored, scoringVersion, precision, children, onMenu }: {
  title: string; difficulty: Difficulty; rules: RecordRules<R>; stored: { records: R[]; available: boolean }; scoringVersion: number; precision: 0 | 1 | 2; children: ReactNode; onMenu: () => void
}) {
  return <GameLayout title={title} onMenu={onMenu} personalRecords={<PersonalLeaderboard records={personalTopTen(stored.records, difficulty, scoringVersion, rules)} precision={precision} mode={difficultyNames[difficulty]} unavailable={!stored.available} />}
    onlineLeaderboard={<OnlineLeaderboard />}>{children}</GameLayout>
}
export function PhysicsMenu({ title, difficulty, descriptions, maxPoints, instructions, onDifficulty, onPlay }: {
  title: string; difficulty: Difficulty; descriptions: Record<Difficulty, string>; maxPoints: number; instructions: ReactNode
  onDifficulty: (difficulty: Difficulty) => void; onPlay: () => void
}) {
  useQuickRetryStart(onPlay)
  return <div className="physics-menu"><h2>{title}</h2>
    <div className="physics-difficulties" aria-label="Difficulty">{(Object.keys(difficultyNames) as Difficulty[]).map(mode =>
      <button type="button" className="game-button" key={mode} aria-pressed={mode === difficulty} onClick={() => onDifficulty(mode)}>{difficultyNames[mode]}</button>)}</div>
    <div className="physics-description">{Object.values(descriptions).map(text => <p className="physics-description-reserve" aria-hidden="true" key={text}>{text}</p>)}<p>{descriptions[difficulty]}</p></div>
    <div className="physics-instructions">{instructions}<p>Max total points: {maxPoints}.</p></div>
    <button type="button" className="game-button physics-play" onClick={onPlay}>Play</button>
  </div>
}
export function PhysicsResults({ score, precision, saveOutcome, children, onReturn, onPlay }: {
  score: number; precision: 0 | 1 | 2; saveOutcome: SaveOutcome | null; children: ReactNode; onReturn: () => void; onPlay: () => void
}) {
  return <div className="physics-final"><h2>Your Results</h2><dl className="physics-result-details">{children}</dl><strong className="physics-final-score">Final Score: {score.toFixed(precision)}</strong>
    {saveOutcome && <p className="physics-save-message" role="status">{saveMessages[saveOutcome]}</p>}
    <div className="physics-result-buttons"><button className="game-button" onClick={onReturn}>Return</button><button className="game-button" onClick={onPlay}>Play Again</button></div>
  </div>
}
export function PhysicsInvalid({ reason, onReturn, onPlay }: { reason: string; onReturn: () => void; onPlay: () => void }) {
  return <div className="physics-invalid"><h2>Run interrupted</h2><p>{reason}</p><p>This run was not saved.</p><button className="game-button" onClick={onReturn}>Return</button> <button className="game-button" onClick={onPlay}>Retry</button></div>
}

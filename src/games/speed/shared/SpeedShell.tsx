import { useRef, type ReactNode } from 'react'
import { GameHud } from '../../../components/GameHud'
import { GameLayout } from '../../../components/GameLayout'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../../components/Leaderboard'
import { personalTopTen } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord } from '../../../types/records.ts'
import { difficultyNames, type Difficulty } from './grid.ts'
import './speed.css'
import './speedControls.css'

export function SpeedShell<R extends RunRecord>({ title, difficulty, rules, stored, children, scoringVersion, precision, onMenu }: {
  title: string; difficulty: Difficulty; rules: RecordRules<R>; stored: { records: R[]; available: boolean }; children: ReactNode; scoringVersion: number; precision: 0 | 1 | 2; onMenu: () => void
}) {
  return <GameLayout title={title} onMenu={onMenu} personalRecords={<PersonalLeaderboard
    records={personalTopTen(stored.records, difficulty, scoringVersion, rules)} precision={precision} mode={difficultyNames[difficulty]} unavailable={!stored.available} />}
    onlineLeaderboard={<OnlineLeaderboard />}>{children}</GameLayout>
}
export function RunHud({ difficulty, top, bottom }: { difficulty: Difficulty; top: ReactNode; bottom: ReactNode }) {
  return <GameHud top={top} left={`Difficulty: ${difficultyNames[difficulty]}`} right={bottom} />
}

export function SpeedSurface({ phase, className, children }: { phase: string; className: string; children: ReactNode }) {
  const gameplayGesture = useRef(false)
  return <div className={`speed-surface ${className}`} data-phase={phase} onPointerDownCapture={(event) => {
    gameplayGesture.current = ['active', 'ready'].includes(phase) && event.isPrimary && event.button === 0 && !(event.target as Element).closest('input')
    if (!gameplayGesture.current) return
    // Capture on the persistent surface before a clicked cell disappears. The
    // gesture must not release/click a newly mounted results button underneath.
    event.currentTarget.setPointerCapture(event.pointerId)
  }} onClickCapture={(event) => {
    // Touch browsers can retarget the compatibility click to a results button
    // after the final tile disappears, even while the pointer was captured.
    if (!gameplayGesture.current) return
    gameplayGesture.current = false
    event.preventDefault()
    event.stopPropagation()
  }}>{children}</div>
}

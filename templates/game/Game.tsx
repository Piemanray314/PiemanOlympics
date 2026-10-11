import { GameLayout } from '../../src/components/GameLayout'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../src/components/Leaderboard'
import { metadata } from './metadata.ts'

// This is an unregistered shell, not a playable game or an approved design.
// Add the category's menu, passive GameHud, inputs, results, and cleanup here.
export default function Game() {
  return (
    <GameLayout
      title={metadata.name}
      personalRecords={<PersonalLeaderboard records={[]} precision={metadata.scorePrecision} mode="Normal" unavailable />}
      onlineLeaderboard={<OnlineLeaderboard />}
    >
      <div>
        <h2>{metadata.name}</h2>
        <p>{metadata.description}</p>
      </div>
    </GameLayout>
  )
}

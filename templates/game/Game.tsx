import { GameLayout } from '../../src/components/GameLayout'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../src/components/Leaderboard'
import { metadata } from './metadata.ts'

// This is an unregistered shell, not a playable game or an approved design.
// Add difficulty-specific Max total points, the passive GameHud, inputs,
// results, and cleanup here. Do not invent caps for uncapped scoring.
// Keep small instructions to controls, basic gameplay, penalties and maximums.
// Show difficulty-specific details only in their mode; keep technical rules in docs.
// In the state holder, useRunIntegrity() advances with each accepted phase change.
// Save its impure flag with completed records; retries retain it, new runs reset it.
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

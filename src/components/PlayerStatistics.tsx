import type { PublicPlayer } from '../types/online.ts'

export function PlayerStatistics({ player }: { player: PublicPlayer }) {
  const stats = player.statistics
  return <>
    <div className="profile-header">
      <div className="profile-identity">
      {player.avatarUrl && <img src={player.avatarUrl} alt="" width="64" height="64" referrerPolicy="no-referrer" />}
      <div><strong>{player.username}</strong>{player.accountNumber && <span className="profile-account-number">Player #{player.accountNumber}</span>}</div>
      </div>
    <section className="profile-level" aria-label="Player level">
      <div className="profile-level-heading"><strong>Level {stats.level}</strong><span title="Lifetime points required for the next level">{stats.nextLevelPoints}</span></div>
      <progress value={stats.progressPercent} max="100" aria-label="Progress to the next player level" />
      <p>{stats.pointsToNextLevel} points till next level</p>
    </section>
    </div>
    <dl className="profile-statistics">
      <div><dt>Skill Level <small>Total score across each game</small></dt><dd>{stats.skillLevel}<span>{stats.skillRank === null ? 'Unranked' : `Global Rank #${stats.skillRank}`}</span></dd></div>
      <div><dt>Extended Skill Level <small>Total score across each difficulty.</small></dt><dd>{stats.extendedSkillLevel}<span>{stats.extendedSkillRank === null ? 'Unranked' : `Global Rank #${stats.extendedSkillRank}`}</span></dd></div>
      <div><dt>Lifetime Games <small>Total games played logged in</small></dt><dd>{stats.lifetimeGames}<span>{stats.lifetimeGamesRank === null ? 'Unranked' : `Global Rank #${stats.lifetimeGamesRank}`}</span></dd></div>
      <div><dt>Lifetime Points <small>Total points accumulated logged in.</small></dt><dd>{stats.lifetimePoints}</dd></div>
    </dl>
  </>
}

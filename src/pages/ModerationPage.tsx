import { useAccount } from '../components/accountContext.ts'
import { ModerationPanel } from '../components/ModerationPanel.tsx'

export function ModerationPage() {
  const { account } = useAccount()
  return <section className="page-intro online-page moderation-page">
    <h1>Moderation</h1>
    {account.status === 'loading' ? <p role="status">Checking moderator access…</p>
      : account.status === 'unavailable' ? <p role="status">Online services are unavailable.</p>
        : account.player?.moderator && account.player.status === 'active'
          ? <ModerationPanel key={account.player.id} />
          : <p role="status">Moderator access is required. <a href="#profile">Return to Profile</a></p>}
  </section>
}

import { useEffect, useState } from 'react'
import { useAccount } from '../components/accountContext.ts'
import { ModerationPanel } from '../components/ModerationPanel.tsx'
import { api } from '../data/account.ts'

export function ProfilePage() {
  const { store, account } = useAccount()
  const publicId = window.location.hash.startsWith('#profile/') ? window.location.hash.slice(9) : null
  const [publicProfile, setPublicProfile] = useState<{ id: string; displayName: string; avatarUrl: string | null } | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  useEffect(() => {
    if (!publicId) return
    const controller = new AbortController()
    void api<{ id: string; displayName: string; avatarUrl: string | null }>(`/api/v1/players/${encodeURIComponent(publicId)}`, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setPublicProfile(value) })
      .catch(() => { if (!controller.signal.aborted) setMessage('Player profile unavailable.') })
    return () => controller.abort()
  }, [publicId])
  async function action(work: () => Promise<unknown>) {
    setBusy(true)
    setMessage('')
    try { await work() } catch (error) { setMessage(error instanceof Error ? error.message : 'Account request failed.') }
    finally { setBusy(false) }
  }
  if (publicId) return <section className="page-intro online-page"><h1>Player Profile</h1>
    {publicProfile?.id === publicId ? <div className="profile-identity">{publicProfile.avatarUrl && <img src={publicProfile.avatarUrl} alt="" width="64" height="64" referrerPolicy="no-referrer" />}<strong>{publicProfile.displayName}</strong></div> : <p role="status">{message || 'Loading profile…'}</p>}
    <a href="#leaderboards">View global leaderboards</a></section>
  return <section className="page-intro online-page">
    <h1>Profile</h1>
    {account.status === 'loading' ? <p role="status">Checking sign-in…</p> : account.status === 'unavailable' ? <p role="status">Online services are unavailable. You can continue playing and saving records in this browser.</p>
      : !account.player ? <>
        <p>Sign in with Discord to create or retrieve your Pieman Olympics profile.</p>
        <p>Read the <a href="#privacy">Privacy Policy</a> and <a href="#terms">Terms of Service</a> before signing in.</p>
        <p>Completed eligible runs submit automatically while signed in. Your name, avatar, points, server timestamp and Impure information may appear publicly. You can turn automatic submission off in your profile.</p>
        <button className="game-button" disabled={busy || !account.discordConfigured} onClick={() => void action(() => store.login())}>Sign in with Discord</button>
        {!account.discordConfigured && <p>Discord login has not been configured for this environment.</p>}
      </> : <>
        <div className="profile-identity">{account.player.avatarUrl && <img src={account.player.avatarUrl} alt="" width="64" height="64" referrerPolicy="no-referrer" />}<strong>{account.player.displayName}</strong></div>
        {account.player.status === 'suspended' && <p>Online submissions are suspended for this account.</p>}
        <label className="online-setting"><input type="checkbox" checked={account.player.automaticSubmissionEnabled} disabled={busy} onChange={event => void action(() => store.setAutomatic(event.target.checked))} />Automatically submit eligible completed runs</label>
        <p>Your public leaderboard entries include your profile, points, server timestamp and applicable Impure information. Online eligibility is shown before each run. Existing browser records are never imported automatically.</p>
        <p>Linked login providers: {account.identities.map(identity => identity.provider).join(', ')}</p>
        <div className="online-actions"><button className="game-button" disabled={busy} onClick={() => void action(() => store.logout())}>Sign out</button>
          <button className="game-button" disabled={busy} onClick={() => void action(() => store.login('reauth'))}>Reauthenticate with Discord</button></div>
        <p>Account deletion and moderation require recent reauthentication.</p>
        {!confirmDelete ? <button className="game-button" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete online account…</button> : <div>
          <p>Delete your online profile, linked identities, sessions and submitted scores? Your browser records stay in this browser. Recovery copies expire according to the environment’s backup retention policy.</p>
          <div className="online-actions"><button className="game-button" disabled={busy} onClick={() => void action(async () => {
            await store.write('/api/v1/me', 'DELETE', { confirm: 'delete-account' })
            await store.refresh()
            setConfirmDelete(false)
          })}>Confirm account deletion</button>
            <button className="game-button" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</button></div>
        </div>}
        {account.player.moderator && account.player.status === 'active' && <ModerationPanel />}
      </>}
    {message && <p role="status">{message}</p>}
    <p className="muted">Guest play and personal browser records remain available without an account.</p>
    <a href="#library">Back to the game library</a>
  </section>
}

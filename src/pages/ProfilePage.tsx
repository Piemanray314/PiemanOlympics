import { useEffect, useRef, useState } from 'react'
import { useAccount } from '../components/accountContext.ts'
import { api } from '../data/account.ts'
import { PlayerStatistics } from '../components/PlayerStatistics.tsx'
import { PlayerSearch } from '../components/PlayerSearch.tsx'
import type { PublicPlayer } from '../types/online.ts'
import { usernameError } from '../types/username.ts'
import { useGameFullscreen } from '../components/fullscreenContext.ts'
import { publicProfileEndpoint, publicProfileHref } from '../types/profile.ts'

export function ProfilePage() {
  const { store, account } = useAccount()
  const publicId = window.location.hash.startsWith('#profile/') ? window.location.hash.slice(9) : null
  const [publicProfile, setPublicProfile] = useState<{ path: string; player?: PublicPlayer; error?: string } | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [username, setUsername] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const nextChange = account.player?.usernameNextChangeAt ?? null
  const nameError = username ? usernameError(username) : null
  useEffect(() => {
    if (nextChange === null || nextChange <= now) return
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(2147483647, nextChange - Date.now())))
    return () => clearTimeout(timer)
  }, [nextChange, now])
  const actionController = useRef<AbortController | null>(null)
  useEffect(() => () => actionController.current?.abort(), [])
  useEffect(() => {
    if (!publicId) return
    const controller = new AbortController()
    void api<PublicPlayer>(publicProfileEndpoint(publicId), { signal: controller.signal })
      .then(value => {
        if (controller.signal.aborted) return
        setPublicProfile({ path: publicId, player: value })
        const href = publicProfileHref(value.accountNumber)
        if (publicId === value.id && href && window.location.hash === `#profile/${publicId}`) window.location.replace(href)
      })
      .catch(() => { if (!controller.signal.aborted) setPublicProfile({ path: publicId, error: 'Player profile unavailable.' }) })
    return () => controller.abort()
  }, [publicId])
  async function action(work: (signal: AbortSignal) => Promise<unknown>) {
    const controller = new AbortController()
    actionController.current?.abort()
    actionController.current = controller
    setBusy(true)
    setMessage('')
    try { await work(controller.signal) } catch (error) { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Account request failed.') }
    finally { if (!controller.signal.aborted) setBusy(false) }
  }
  if (publicId) return <section className="page-intro online-page profile-page"><h1 className="visually-hidden">Player Profile</h1>
    <a className="profile-return" href="#profile">← Return</a>
    {publicProfile?.path === publicId && publicProfile.player ? <PlayerStatistics player={publicProfile.player} /> : <p role="status">{publicProfile?.path === publicId ? publicProfile.error || 'Loading profile…' : 'Loading profile…'}</p>}
    <a href="#leaderboards">View global leaderboards</a><PlayerSearch /></section>
  return <section className="page-intro online-page profile-page">
    <h1 className="visually-hidden">Profile</h1>
    {account.status === 'loading' ? <p role="status">Checking sign-in…</p> : account.status === 'unavailable' ? <p role="status">Online services are unavailable. You can continue playing and saving records in this browser.</p>
      : !account.player ? <>
        <p>Sign in with Discord to create or retrieve your Pieman Olympics profile !</p>
        <p>By signing in, you agree to the <a href="#privacy">Privacy Policy</a> and <a href="#terms">Terms of Service</a>.</p>
        <p>Completed runs submit automatically while signed in. Your name, avatar, points, and server timestamp may appear publicly. You can turn automatic submission off in your profile.</p>
        <button className="game-button" disabled={busy || !account.discordConfigured} onClick={() => void action(signal => store.login('login', signal))}>Sign in with Discord</button>
        {!account.discordConfigured && <p>Discord login has not been configured for this environment.</p>}
      </> : <>
        <PlayerStatistics player={account.player} />
        {account.player.status === 'suspended' && <p>Online submissions are suspended for this account.</p>}
        <PlayerSearch />
        <GameSettingsPanel busy={busy} onAutomatic={enabled => void action(signal => store.setAutomatic(enabled, signal))} />
        <section className="profile-settings" aria-label="Account Settings"><h2>Account Settings</h2>
        <form onSubmit={event => { event.preventDefault(); if (nameError || !username || (nextChange !== null && nextChange > Date.now())) return; void action(async signal => {
          await store.write('/api/v1/me/username', 'PATCH', { username }, signal)
          await store.refresh(signal)
          if (!signal.aborted) setUsername('')
        }) }}>
          <label>New site username<input value={username} onChange={event => setUsername(event.target.value)} minLength={2} maxLength={20} required autoComplete="off" aria-invalid={!!nameError} aria-describedby={nameError ? 'username-error' : undefined} /></label>
          {nameError && <p id="username-error" className="profile-name-error" role="alert">{nameError}</p>}
          {nextChange !== null && nextChange > now && <p>Next change available: {new Date(nextChange).toLocaleString()}</p>}
          <button className="game-button" disabled={busy || !!nameError || !username || (nextChange !== null && nextChange > now) || account.player.status !== 'active'}>Change username</button>
        </form>
        <p>Your public leaderboard entries include your profile, points, server timestamp and applicable run flags. Online eligibility is shown before each run. Existing browser records are never imported automatically.</p>
        <p>Linked login providers: {account.identities.map(identity => identity.provider).join(', ')}</p>
        <div className="online-actions"><button className="game-button" disabled={busy} onClick={() => void action(signal => store.logout(signal))}>Sign out</button>
          <button className="game-button" disabled={busy} onClick={() => void action(signal => store.login('reauth', signal))}>Reauthenticate with Discord</button></div>
        <p>Account deletion and moderation require Discord authentication in this tab. It lasts until you close the tab or sign out.</p>
        {!confirmDelete ? <button className="game-button" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete online account…</button> : <div>
          <p>Delete your online profile, linked identities, sessions and submitted scores? Your browser records stay in this browser. Recovery copies expire according to the environment’s backup retention policy.</p>
          <div className="online-actions"><button className="game-button" disabled={busy} onClick={() => void action(async signal => {
            await store.write('/api/v1/me', 'DELETE', { confirm: 'delete-account' }, signal)
            await store.refresh(signal)
            if (!signal.aborted) setConfirmDelete(false)
          })}>Confirm account deletion</button>
            <button className="game-button" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</button></div>
        </div>}
        {account.player.moderator && account.player.status === 'active' && <p><a href="#moderation">Review flagged runs in Moderation →</a></p>}
        </section>
      </>}
    {!account.player && <><PlayerSearch /><GameSettingsPanel busy={busy} onAutomatic={enabled => void action(signal => store.setAutomatic(enabled, signal))} /></>}
    {message && <p role="status">{message}</p>}
    <p className="muted">Guest play and personal browser records remain available without an account.</p>
    <a href="#library">Back to the game library</a>
  </section>
}

function GameSettingsPanel({ busy, onAutomatic }: { busy: boolean; onAutomatic: (enabled: boolean) => void }) {
  const { account } = useAccount()
  const { settings, preferences, error } = useGameFullscreen()
  return <section className="profile-settings" aria-label="Game Settings"><h2>Game Settings</h2>
    <label className="online-setting"><input type="checkbox" checked={account.player?.automaticSubmissionEnabled ?? false} disabled={busy || !account.player} onChange={event => onAutomatic(event.target.checked)} />Automatically submit eligible completed runs</label>
    <label className="online-setting"><input type="checkbox" checked={preferences.fullscreen} onChange={event => settings.setDefault(event.target.checked)} />Default fullscreen across all games</label>
    <p className="muted">Changing this applies to every game and resets individual fullscreen choices.</p>
    {error && <p role="status">{error}</p>}
  </section>
}

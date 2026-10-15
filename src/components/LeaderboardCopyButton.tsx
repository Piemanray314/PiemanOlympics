import { useEffect, useRef, useState } from 'react'

export function LeaderboardCopyButton({ id, kind = 'submission' }: { id: string; kind?: 'submission' | 'replay' }) {
  const [state, setState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle')
  const active = useRef(false)
  const copying = useRef(false)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  async function copy() {
    if (copying.current) return
    copying.current = true
    setState('copying')
    try {
      await navigator.clipboard.writeText(id)
      if (active.current) setState('copied')
    } catch {
      if (active.current) setState('failed')
    } finally { copying.current = false }
  }
  return <span className="leaderboard-copy-control">
    <button type="button" className="game-button leaderboard-copy" disabled={state === 'copying'} aria-label={`Copy ${kind} ID ${id}`} title={`Copy ${kind} ID`} onClick={() => void copy()}>{state === 'copied' ? 'Copied' : 'Copy'}</button>
    <span role="status">{state === 'failed' ? <>Copy failed. Select this ID: <code>{id}</code></> : ''}</span>
  </span>
}

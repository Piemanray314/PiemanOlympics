import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../data/account.ts'
import { PhysicsReplayAccess } from '../data/physicsReplayAccess.ts'
import type { PhysicsReplayAuthorization } from '../data/physicsReplayAccess.ts'
import type { PhysicsReplayBoard, PhysicsReplayDetail } from '../types/physicsReplay.ts'
import type { RunRecord } from '../types/records.ts'
import { useAccount } from './accountContext.ts'

export function usePhysicsReplays(difficulty: string, fingerprint: string, gameId = 'physics-eliminate-basic', enabled = true) {
  const { account, store } = useAccount()
  const [access] = useState(() => new PhysicsReplayAccess(store))
  const [board, setBoard] = useState<{ gameId: string; difficulty: string; data: PhysicsReplayBoard } | null>(null)
  const [message, setMessage] = useState('')
  const [needsReauthentication, setNeedsReauthentication] = useState(false)
  const mode = useRef(difficulty)
  const alive = useRef(false)
  const requests = useRef(new Set<AbortController>())
  const read = useRef<AbortController | null>(null)
  const version = useRef<{ fingerprint: string; key: Promise<string> } | null>(null)
  useEffect(() => {
    alive.current = true
    const unsubscribe = access.connect(() => {
      // Settings, logout and refreshed permissions invalidate queued writes/reads.
      for (const controller of requests.current) controller.abort()
    })
    const pending = requests.current
    return () => { alive.current = false; unsubscribe(); for (const controller of pending) controller.abort(); pending.clear() }
  }, [access])
  const versionKey = useCallback(() => {
    if (version.current?.fingerprint !== fingerprint) version.current = { fingerprint, key: crypto.subtle.digest('SHA-256', new TextEncoder().encode(fingerprint))
      .then(bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')) }
    return version.current.key
  }, [fingerprint])
  const reload = useCallback(async () => {
    read.current?.abort()
    if (!enabled) return
    const controller = new AbortController()
    read.current = controller
    requests.current.add(controller)
    const selected = mode.current
    try {
      const result = await api<PhysicsReplayBoard>(`/api/v1/physics-replays?${new URLSearchParams({ gameId, difficulty: selected })}`, { signal: controller.signal })
      if (result.gameId !== gameId) throw Error('Leaderboard game changed. Refresh and try again.')
      if (alive.current && !controller.signal.aborted && selected === mode.current) setBoard({ gameId, difficulty: selected, data: result })
    } catch (error) {
      if (alive.current && !controller.signal.aborted) { setBoard(null); setMessage(error instanceof Error ? error.message : 'Global replays are unavailable.') }
    } finally { requests.current.delete(controller) }
  }, [enabled, gameId])
  useEffect(() => { mode.current = difficulty; void reload(); return () => read.current?.abort() }, [difficulty, reload, account.player?.id])
  const captureUpload = useCallback(() => enabled ? access.capture() : null, [access, enabled])
  const submit = useCallback(async (record: RunRecord, authorization: PhysicsReplayAuthorization | null) => {
    if (!enabled || record.gameId !== gameId || !access.matches(authorization)) return
    const controller = new AbortController()
    requests.current.add(controller)
    try {
      const key = await versionKey()
      controller.signal.throwIfAborted()
      const result = await store.write<{ retained: boolean; counted: boolean }>('/api/v1/physics-replays', 'POST', { record, versionKey: key }, controller.signal)
      if (alive.current && !controller.signal.aborted) {
        setMessage(result.counted ? `Points recorded.${result.retained ? ' Replay uploaded to Global Top 10.' : ' Clear finished outside Global Top 10.'}` : 'This run is excluded from player totals. Local records are independent.')
        void reload()
        void store.refresh()
      }
    } catch (error) { if (alive.current && !controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Replay upload failed. Local records are independent.') }
    finally { requests.current.delete(controller) }
  }, [access, enabled, gameId, reload, store, versionKey])
  const loadReplay = useCallback(async (id: string) => {
    if (!enabled) throw Error('This level is local only.')
    const controller = new AbortController()
    requests.current.add(controller)
    try {
      const detail = await api<PhysicsReplayDetail>(`/api/v1/physics-replays/${id}`, { signal: controller.signal })
      if (detail.record.gameId !== gameId || detail.entry.id !== id) throw Error('Replay belongs to a different game.')
      return detail
    }
    finally { requests.current.delete(controller) }
  }, [enabled, gameId])
  const validate = useCallback(async (detail: PhysicsReplayDetail, matches: boolean, moderatorId: string | null) => {
    const current = store.snapshot()
    if (!enabled || detail.record.gameId !== gameId || !moderatorId || current.player?.id !== moderatorId || !current.player.moderator || current.player.status !== 'active') return
    const controller = new AbortController()
    requests.current.add(controller)
    try {
      const result = await store.write<{ validation: string }>(`/api/v1/physics-replays/${detail.entry.id}/validation`, 'POST', {
        payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: matches ? 'validated' : 'invalidated',
      }, controller.signal)
      if (alive.current && !controller.signal.aborted) { setNeedsReauthentication(false); setMessage(result.validation === 'validated' ? 'Run validated.' : 'Run invalidated.'); void reload(); void store.refresh() }
    } catch (error) {
      if (alive.current && !controller.signal.aborted) {
        const reauthenticate = error instanceof ApiError && [403, 409].includes(error.status) && /reauthenticate/i.test(error.message)
        setNeedsReauthentication(reauthenticate)
        setMessage(reauthenticate ? 'Sign in again, then watch the replay to save its validation.' : error instanceof Error ? error.message : 'Validation could not be saved.')
      }
    }
    finally { requests.current.delete(controller) }
  }, [enabled, gameId, reload, store])
  const reauthenticate = useCallback(async () => {
    const controller = new AbortController()
    requests.current.add(controller)
    try { await store.login('reauth', controller.signal) }
    catch (error) { if (alive.current && !controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Sign-in could not start.') }
    finally { requests.current.delete(controller) }
  }, [store])
  const player = account.player
  const matchingBoard = enabled && board?.gameId === gameId && board.difficulty === difficulty
  return { board: matchingBoard ? board.data : null, message, submit, captureUpload, loadReplay, validate, needsReauthentication, reauthenticate,
    uploadPlayerId: matchingBoard && player?.status === 'active' && player.automaticSubmissionEnabled && account.submissionsEnabled ? player.id : null,
    moderatorId: player?.status === 'active' && player.moderator ? player.id : null }
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../data/account.ts'
import { PhysicsReplayAccess } from '../data/physicsReplayAccess.ts'
import type { PhysicsReplayAuthorization } from '../data/physicsReplayAccess.ts'
import type { PhysicsReplayBoard, PhysicsReplayDetail } from '../types/physicsReplay.ts'
import type { RunRecord } from '../types/records.ts'
import { useAccount } from './accountContext.ts'

export function usePhysicsReplays(difficulty: string, fingerprint: string, gameId = 'physics-eliminate-basic') {
  const { account, store } = useAccount()
  const [access] = useState(() => new PhysicsReplayAccess(store))
  const [board, setBoard] = useState<{ gameId: string; difficulty: string; data: PhysicsReplayBoard } | null>(null)
  const [message, setMessage] = useState('')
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
  }, [gameId])
  useEffect(() => { mode.current = difficulty; void reload(); return () => read.current?.abort() }, [difficulty, reload, account.player?.id])
  const captureUpload = useCallback(() => access.capture(), [access])
  const submit = useCallback(async (record: RunRecord, authorization: PhysicsReplayAuthorization | null) => {
    if (record.gameId !== gameId || !access.matches(authorization)) return
    const controller = new AbortController()
    requests.current.add(controller)
    try {
      const key = await versionKey()
      controller.signal.throwIfAborted()
      const result = await store.write<{ retained: boolean }>('/api/v1/physics-replays', 'POST', { record, versionKey: key }, controller.signal)
      if (alive.current && !controller.signal.aborted) {
        setMessage(result.retained ? 'Replay uploaded to Global Top 10. Awaiting validation.' : 'Clear finished outside Global Top 10. Local records are independent.')
        void reload()
      }
    } catch (error) { if (alive.current && !controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Replay upload failed. Local records are independent.') }
    finally { requests.current.delete(controller) }
  }, [access, gameId, reload, store, versionKey])
  const loadReplay = useCallback(async (id: string) => {
    const controller = new AbortController()
    requests.current.add(controller)
    try {
      const detail = await api<PhysicsReplayDetail>(`/api/v1/physics-replays/${id}`, { signal: controller.signal })
      if (detail.record.gameId !== gameId || detail.entry.id !== id) throw Error('Replay belongs to a different game.')
      return detail
    }
    finally { requests.current.delete(controller) }
  }, [gameId])
  const validate = useCallback(async (detail: PhysicsReplayDetail, matches: boolean, moderatorId: string | null) => {
    const current = store.snapshot()
    if (detail.record.gameId !== gameId || !moderatorId || current.player?.id !== moderatorId || !current.player.moderator || current.player.status !== 'active' || detail.entry.oldVersion) return
    const controller = new AbortController()
    requests.current.add(controller)
    try {
      const result = await store.write<{ validation: string }>(`/api/v1/physics-replays/${detail.entry.id}/validation`, 'POST', {
        payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: matches ? 'validated' : 'invalidated',
      }, controller.signal)
      if (alive.current && !controller.signal.aborted) { setMessage(result.validation === 'validated' ? 'Run validated.' : 'Run invalidated.'); void reload() }
    } catch (error) { if (alive.current && !controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Validation could not be saved.') }
    finally { requests.current.delete(controller) }
  }, [gameId, reload, store])
  const player = account.player
  const matchingBoard = board?.gameId === gameId && board.difficulty === difficulty
  return { board: matchingBoard ? board.data : null, message, submit, captureUpload, loadReplay, validate,
    uploadPlayerId: matchingBoard && player?.status === 'active' && player.automaticSubmissionEnabled && account.submissionsEnabled ? player.id : null,
    moderatorId: player?.status === 'active' && player.moderator ? player.id : null }
}

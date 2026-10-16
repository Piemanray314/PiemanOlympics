import type { RunEvidence } from '../types/telemetry.ts'

export const MAX_EVIDENCE_EVENTS = 1024
export interface EvidenceCollector {
  start: number
  evidence: RunEvidence
  marks: Record<string, number>
}
export type EvidenceObserver<S, A> = (previous: S, next: S, action: A, collector: EvidenceCollector) => void
export const createEvidence = (start: number): EvidenceCollector => ({ start, evidence: {}, marks: {} })
export function appendEvidence<K extends 'clicks' | 'matches' | 'positions' | 'rotation' | 'typing' | 'grids' | 'answers' | 'boards' | 'presses'>(c: EvidenceCollector, key: K, value: NonNullable<RunEvidence[K]>[number]) {
  const values = c.evidence[key] ?? []
  if (values.length >= MAX_EVIDENCE_EVENTS) c.evidence.overflow = true
  else (values as unknown[]).push(value)
  Object.assign(c.evidence, { [key]: values })
}
export function observeClick(c: EvidenceCollector, now: number) { appendEvidence(c, 'clicks', Math.max(0, now - c.start)) }
export function observePress(c: EvidenceCollector, token: string | undefined, now: number) {
  if (!token || c.marks[`press-time:${token}`] !== undefined) return
  c.marks[`press-time:${token}`] = now
  c.marks[`press-index:${token}`] = (c.evidence.clicks?.length ?? 0) - 1
}
export function releasePress(c: EvidenceCollector, token: string, now: number, cancelled = false) {
  const start = c.marks[`press-time:${token}`]
  const index = c.marks[`press-index:${token}`]
  delete c.marks[`press-time:${token}`]
  delete c.marks[`press-index:${token}`]
  if (!cancelled && start !== undefined && index >= 0 && Number.isFinite(now) && now >= start) appendEvidence(c, 'presses', [index, now - start])
}
export function resetPresses(c: EvidenceCollector) {
  for (const key of Object.keys(c.marks)) if (key.startsWith('press-time:') || key.startsWith('press-index:')) delete c.marks[key]
}
export function observePosition(c: EvidenceCollector, point: readonly [number, number]) {
  if (!point.every(Number.isFinite)) return
  const positions = c.evidence.positions ??= []
  if (positions.length < 10 && !positions.some(p => p[0] === point[0] && p[1] === point[1])) positions.push([...point])
  const previous = c.marks.pairX === undefined ? null : [c.marks.pairX, c.marks.pairY]
  if (previous) {
    c.evidence.pairsSame = (c.evidence.pairsSame ?? true) && previous[0] === point[0] && previous[1] === point[1]
    delete c.marks.pairX
    delete c.marks.pairY
  } else {
    c.marks.pairX = point[0]
    c.marks.pairY = point[1]
  }
}
export function validEvidence(value: unknown): value is RunEvidence {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const e = value as Record<string, unknown>
  const scalars = new Set(['incorrect', 'earlyHits', 'recallMs'])
  const widths: Record<string, number> = { positions: 2, rotation: 2, typing: 3, grids: 4, center: 0, tracking: 0, answers: 2, boards: 2, presses: 2 }
  const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0
  for (const [key, v] of Object.entries(e)) {
    if (key === 'overflow' || key === 'pairsSame') { if (typeof v !== 'boolean') return false }
    else if (scalars.has(key)) { if (!number(v)) return false }
    else if (['clicks', 'matches'].includes(key)) {
      if (!Array.isArray(v) || v.length > MAX_EVIDENCE_EVENTS || !v.every((n, i) => number(n) && (i === 0 || n >= v[i - 1]))) return false
    } else if (Object.hasOwn(widths, key)) {
      if (!Array.isArray(v) || v.length > (key === 'positions' ? 10 : MAX_EVIDENCE_EVENTS)) return false
      if (widths[key] === 0 ? v.length !== 2 || !v.every(number) : !v.every(row => Array.isArray(row) && row.length === widths[key] && row.every(number))) return false
      if (['rotation', 'typing', 'grids', 'answers', 'boards'].includes(key) && !v.every((row, i) => i === 0 || row[0] >= v[i - 1][0])) return false
    } else return false
  }
  return true
}

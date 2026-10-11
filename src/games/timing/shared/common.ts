export type Difficulty = 'normal' | 'hard' | 'pieman'
export const difficultyNames = { normal: 'Normal', hard: 'Hard', pieman: 'Pieman' } as const
export type Phase = 'title' | 'preparing' | 'warmup' | 'active' | 'round-result' | 'interrupted' | 'final'
export interface TimingState { difficulty: Difficulty; phase: Phase }
export const emptyState: TimingState = { difficulty: 'normal', phase: 'title' }
export function tenth(value: number) { return Math.floor(Math.max(0, value) * 10 + 0.5) / 10 }
export function signedMs(value: number) { const rounded = Math.round(value); return `${rounded < 0 ? '−' : '+'}${Math.abs(rounded)}ms` }
export function meanAbsolute(values: readonly number[]) { return values.length ? values.reduce((sum, value) => sum + Math.abs(value), 0) / values.length : null }
export function finite(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) }
export function randomBetween(low: number, high: number, random = Math.random) { return low + Math.min(1, Math.max(0, random())) * (high - low) }

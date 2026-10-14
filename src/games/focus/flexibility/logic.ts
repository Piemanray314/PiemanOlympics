import { metadata } from './metadata.ts'
import type { Difficulty, RunState } from '../shared/run.ts'
import { roundPoints } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const DURATION = 20000
export const words = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Pink', 'White', 'Gray', 'Black'] as const
export const colors = ['light-red', 'orange', 'yellow', 'lime', 'sky-blue', 'purple', 'pink', 'white', 'light-gray', 'dark-gray'] as const
export const descriptions = {
  normal: 'Click the checkmark if the text aligns with the color.',
  hard: 'Checkmark if the bottom word is the color if what the top word says.',
  pieman: "Perfect synergy! Text must match the other's color",
}
export const config = { normal: { award: 0.6, cap: 50 }, hard: { award: 0.9, cap: 75 }, pieman: { award: 1.2, cap: 120 } }
export interface Card { topWord: number; topColor: number; bottomWord: number; bottomColor: number }
export interface Attempt { card: Card; answer: boolean; atMs: number; responseMs: number; position: [number, number] }
export interface State extends RunState { card: Card; cardId: number; cardAt: number; errorUntil: number; wrongButton: boolean | null; attempts: Attempt[] }
const emptyCard: Card = { topWord: 0, topColor: 0, bottomWord: 0, bottomColor: 0 }
export const initialState: State = { phase: 'title', difficulty: 'normal', startedAt: 0, elapsedMs: 0, card: emptyCard, cardId: 0, cardAt: 0, errorUntil: 0, wrongButton: null, attempts: [] }
export function matches(card: Card, mode: Difficulty) {
  return mode === 'normal' ? card.topWord === card.topColor : card.topWord === card.bottomColor && (mode !== 'pieman' || card.bottomWord === card.topColor)
}
export function makeCard(mode: Difficulty, random = Math.random): Card {
  const pick = () => Math.floor(random() * 10)
  const different = (n: number) => (n + 1 + Math.floor(random() * 9)) % 10
  const truth = random() < 0.5
  const topWord = pick()
  const bottomWord = pick()
  if (mode === 'normal') return { topWord, topColor: truth ? topWord : different(topWord), bottomWord, bottomColor: pick() }
  const card = { topWord, topColor: mode === 'pieman' ? bottomWord : pick(), bottomWord, bottomColor: topWord }
  if (!truth) {
    const violation = mode === 'pieman' ? Math.floor(random() * 3) : 0
    if (violation !== 1) card.bottomColor = different(topWord)
    if (mode === 'pieman' && violation !== 0) card.topColor = different(bottomWord)
  }
  return card
}
export function score(attempts: readonly Attempt[], mode: Difficulty) {
  return roundPoints(Math.min(config[mode].cap, attempts.filter(a => a.answer === matches(a.card, mode)).length * config[mode].award))
}
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number } | { type: 'tick'; now: number } | { type: 'input'; now: number; cardId: number; answer: boolean; position: [number, number] }
export function transition(state: State, action: Action, random = Math.random): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return { ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now, cardAt: action.now, card: makeCard(state.difficulty, random) }
  if (state.phase !== 'active' || !('now' in action) || action.now < state.startedAt + state.elapsedMs) return state
  const elapsedMs = Math.min(DURATION, action.now - state.startedAt)
  if (elapsedMs >= DURATION) return { ...state, elapsedMs, phase: 'final' }
  if (state.wrongButton !== null) {
    if (action.type !== 'tick' || action.now < state.errorUntil) return { ...state, elapsedMs }
    return { ...state, elapsedMs, wrongButton: null, card: makeCard(state.difficulty, random), cardId: state.cardId + 1, cardAt: action.now }
  }
  if (action.type === 'tick') return { ...state, elapsedMs }
  if (action.type !== 'input' || action.cardId !== state.cardId || state.attempts.length >= 1024) return state
  const attempt: Attempt = { card: state.card, answer: action.answer, atMs: elapsedMs, responseMs: action.now - state.cardAt, position: action.position }
  const attempts = [...state.attempts, attempt]
  if (action.answer !== matches(state.card, state.difficulty)) return { ...state, elapsedMs, attempts, wrongButton: action.answer, errorUntil: action.now + 1000 }
  return { ...state, elapsedMs, attempts, card: makeCard(state.difficulty, random), cardId: state.cardId + 1, cardAt: action.now }
}

// Isolated game simulations for Node/native-D1 tests, never a production import.
import { createEvidence } from '../src/data/runEvidence.ts'
import type { RunRecord } from '../src/types/records.ts'

export async function evidenceFixture(game: string, difficulty = 'normal') {
  const [category, ...parts] = game.split('/')
  const name = parts.join('/')
  const logic = await import(new URL(`../src/games/${category}/${name}/logic.ts`, import.meta.url).href)
  const records = await import(new URL(`../src/games/${category}/${name}/records.ts`, import.meta.url).href)
  const telemetry = await import(new URL(`../src/games/${category}/${name}/telemetry.ts`, import.meta.url).href)
  let state = typeof logic.initialState === 'function' ? logic.initialState(difficulty) : { ...logic.initialState, difficulty }
  const collector = createEvidence(0)
  const step = (action: object) => {
    const previous = state
    state = logic.transition(state, action, () => 0.5)
    telemetry.observe(previous, state, action, collector)
  }
  const start = { type: 'start', now: 0, random: () => 0.5, area: { width: 1.5, height: 1 } }
  if (game === 'timing/metronome') {
    step({ type: 'prepare' })
    step({ type: 'begin', now: 0, bpm: 150 })
    for (let i = 0; i < 20; i++) step({ type: 'input', now: logic.testStart(150, difficulty) + i * 400 })
  } else {
    step(start)
    if (game === 'speed/match-remove') {
      for (let i = 0; state.phase !== 'final'; i++) step({ type: 'input', id: state.target, now: i + 1, random: () => 0 })
    } else if (game === 'speed/spam') {
      step({ type: 'input', now: 0, token: difficulty === 'pieman' ? `key:${state.letter}` : 'pointer:0', pressToken: 'fixture', zone: state.red, key: state.letter })
      step({ type: 'press-end', token: 'fixture', now: 20 })
      for (let i = 1; i < 10; i++) {
        step({ type: 'tick', now: i * 1000 })
        step({ type: 'input', now: i * 1000 + 1, token: difficulty === 'pieman' ? `key:${state.letter}` : 'pointer:0', pressToken: 'fixture', zone: state.red, key: state.letter })
        step({ type: 'press-end', token: 'fixture', now: i * 1000 + 21 })
      }
      step({ type: 'tick', now: 10000 })
    } else if (game === 'speed/rotation') {
      step({ type: 'hold', now: 0, point: { x: 30, y: 30 }, width: 300, height: 200 })
      for (let now = 100; now <= 10000; now += 100) step({ type: 'tick', now })
    } else if (game === 'speed/alternate' || game === 'speed/compare') {
      for (let i = 0; i < 12; i++) {
        step({ type: 'input', now: i * 100, zone: game === 'speed/alternate' ? state.red : state.numbers.indexOf(Math.max(...state.numbers)), point: [i, i], pressToken: 'fixture' })
        if (game === 'speed/alternate') step({ type: 'press-end', token: 'fixture', now: i * 100 + 20 })
      }
      step({ type: 'tick', now: game === 'speed/alternate' ? 10000 : 15000 })
    } else if (game === 'aim/tracking') {
      step({ type: 'input', now: 0, point: { x: state.target.x, y: state.target.y } })
      step({ type: 'tick', now: 15000 })
    } else if (game.startsWith('aim/')) {
      if (game !== 'aim/range') {
        for (let i = 0; i < 10; i++) {
          step({ type: 'tick', now: i * 100 + 1, random: () => 0.5 })
          const target = state.target ?? state.targets[0]
          step({ type: 'input', now: i * 100 + 1, point: { x: target.x, y: target.y }, random: () => 0.5 })
        }
      }
      step({ type: 'tick', now: game === 'aim/range' ? 30000 : 15000, random: () => 0.5 })
    } else if (game === 'memory/numbers') {
      step({ type: 'tick', now: difficulty === 'normal' ? 3000 : 6000 })
      step({ type: 'answer', value: '0', now: 6001 })
      step({ type: 'confirm', now: 6002 })
    } else if (game === 'memory/position') {
      step({ type: 'recall', now: 5000 })
      for (let i = 0; i < state.targets.length; i++) step({ type: 'input', now: 5001 + i * 100, point: state.targets[i] })
      step({ type: 'continue', now: 7000 })
    } else if (game === 'memory/grid') {
      step({ type: 'tick', now: 3000 })
      const wrong = Array.from({ length: state.size ** 2 }, (_, i) => i).filter(i => !state.targets.includes(i)).slice(0, 3)
      for (let i = 0; i < 3; i++) step({ type: 'input', now: 3100 + i, cell: wrong[i], board: 0 })
      step({ type: 'continue', now: 3200 })
    } else if (game === 'memory/absolution') {
      step({ type: 'recall', now: 10000, random: () => 0 })
      for (let i = 0; state.phase === 'active'; i++) step({ type: 'input', now: 11000 + i, cell: state.target, target: state.target, random: () => 0 })
    } else if (game === 'focus/cups') {
      while (state.stage !== 'choose') step({ type: 'tick', now: state.deadline })
      const chosen = state.asked === 'gray' ? state.gray : state.red
      step({ type: 'input', now: state.elapsedMs + 11000, id: (chosen + 1) % logic.settings(1, difficulty).cups, round: 0 })
      while (state.phase === 'active') step({ type: 'tick', now: state.deadline })
    } else if (game === 'color/imposter') {
      for (const target of [...state.board.targets]) step({ type: 'input', cell: target.cell, board: state.board.number, point: [0.5, 0.5], now: 100 })
      step({ type: 'tick', now: 30000 })
    } else if (game === 'timing/basic') step({ type: 'tick', now: logic.duration(state.spawns, difficulty) + 1 })
    else if (game === 'timing/stopwatch') {
      for (let i = 0; i < 5; i++) {
        if (i > 0) step({ type: 'continue', now: i * 9000, random: () => 0.5 })
        step({ type: 'input', now: i * 9000 + 8000 })
      }
    }
  }
  if (state.phase !== 'final') throw new Error(`Fixture did not finish: ${game}/${difficulty}`)
  const record: RunRecord = { ...records.result(state), antiCheatVersion: 1, telemetry: collector.evidence, runId: crypto.randomUUID(), completedAt: new Date().toISOString() }
  if (!records.validateRecord(record)) throw new Error(`Fixture failed scoring validation: ${game}/${difficulty}`)
  return { record, state, collector }
}

// Completed, deterministic patterns for client/server detector parity and native D1 checks.
export async function inputPatternFixture(game: 'speed/spam' | 'speed/alternate' | 'color/imposter', pattern: 'balanced' | 'concentrated' | 'interval' = 'balanced') {
  const logic = await import(new URL(`../src/games/${game}/logic.ts`, import.meta.url).href)
  const records = await import(new URL(`../src/games/${game}/records.ts`, import.meta.url).href)
  const telemetry = await import(new URL(`../src/games/${game}/telemetry.ts`, import.meta.url).href)
  let state = typeof logic.initialState === 'function' ? logic.initialState() : { ...logic.initialState }
  const collector = createEvidence(0)
  const step = (action: object) => {
    const next = logic.transition(state, action, () => 0.5)
    telemetry.observe(state, next, action, collector)
    state = next
  }
  step({ type: 'start', now: 0, random: () => 0.5 })
  const count = game === 'speed/spam' ? 80 : game === 'speed/alternate' ? 40 : 31
  let now = 0
  for (let i = 0; i < count; i++) {
    if (game === 'color/imposter') {
      now += pattern === 'interval' ? 700 + i % 4 * 50 : i % 2 ? 700 : 1000
      step({ type: 'input', cell: state.board.targets[0].cell, board: state.board.number, now,
        point: pattern === 'concentrated' ? [0.5, 0.5] : [0.2, 0.2] })
    } else {
      now = i * (game === 'speed/spam' ? 125 : 240)
      step(game === 'speed/spam' ? { type: 'input', token: 'key:KeyA', pressToken: 'key:KeyA', now }
        : { type: 'input', zone: state.red, point: [i, i], pressToken: 'pointer:1', now })
      step({ type: 'press-end', token: game === 'speed/spam' ? 'key:KeyA' : 'pointer:1', now: now + (pattern === 'concentrated' ? 22 : 12 + i % 4 * 10) })
    }
  }
  step({ type: 'tick', now: game === 'color/imposter' ? 30000 : 10000 })
  const record: RunRecord = { ...records.result(state), antiCheatVersion: 1, telemetry: collector.evidence, runId: crypto.randomUUID(), completedAt: new Date().toISOString() }
  if (state.phase !== 'final' || !records.validateRecord(record)) throw new Error(`Invalid input pattern fixture: ${game}/${pattern}`)
  return record
}

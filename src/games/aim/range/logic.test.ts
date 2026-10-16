import assert from 'node:assert/strict'
import test from 'node:test'
import { landscape, portrait } from '../shared/geometry.ts'
import { ATTEMPTS, DURATION, initialState, score, targetPoints, targetPosition, transition } from './logic.ts'

test('Range speed/radius awards interpolate and maximum totals use twenty attempts', () => {
  assert.equal(targetPoints({ travelMs: 700, radius: 3/32 }, 'normal'), 3)
  assert.equal(targetPoints({ travelMs: 1200, radius: 3/32 }, 'normal'), 2)
  assert.equal(targetPoints({ travelMs: 1700, radius: 3/32 }, 'normal'), 1)
  assert.equal(targetPoints({ travelMs: 700, radius: 3/64 }, 'hard'), 5)
  assert.equal(targetPoints({ travelMs: 1200, radius: 9/128 }, 'hard'), 3)
  for (const difficulty of ['normal','hard','pieman'] as const) assert.equal(score(Array.from({length:20}, () => ({travelMs:700,radius:difficulty==='normal'?3/32:3/64})),difficulty), {normal:60,hard:100,pieman:120}[difficulty])
})

test('original Range awards and thirty-attempt caps stay unchanged', () => {
  assert.equal(targetPoints({ travelMs: 500, radius: 1 / 8 }, 'normal', 1), 3)
  assert.equal(targetPoints({ travelMs: 1000, radius: 3 / 32 }, 'hard', 1), 3)
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    const targets = Array.from({ length: 30 }, () => ({ travelMs: 500, radius: difficulty === 'normal' ? 1 / 8 : 1 / 16 }))
    assert.equal(score(targets, difficulty, 1), { normal: 90, hard: 150, pieman: 180 }[difficulty])
  }
})

test('all spawned circles are 25% smaller and crossing times span 0.7–1.7 seconds', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) for (const random of [() => 0, () => 1]) {
    const state = transition({ ...initialState, difficulty }, { type: 'start', now: 0, area: landscape, random })
    assert.equal(state.targets[0].radius, difficulty === 'normal' ? 3 / 32 : (random() ? 3 / 32 : 3 / 64))
    assert.equal(state.targets[0].travelMs, random() ? 1700 : 700)
    const expired = transition(state, { type: 'tick', now: state.targets[0].travelMs, random })
    assert.ok(!expired.targets.some(target => target.id === 0))
  }
})
test('trajectories enter and exit off-screen smoothly while staying vertically enclosed', () => {
  for (const area of [landscape, portrait]) for (const fromLeft of [true, false]) {
    const target = { id: 0, born: 0, travelMs: 1700, radius: 3 / 32, fromLeft, startY: 3 / 32, endY: area.height - 3 / 32 }
    const start = targetPosition(target, 0, area)
    const end = targetPosition(target, 1700, area)
    assert.equal(start.x, fromLeft ? -target.radius : area.width + target.radius)
    assert.equal(end.x, fromLeft ? area.width + target.radius : -target.radius)
    for (let now = 25; now < 1700; now += 25) {
      const c = targetPosition(target, now, area)
      assert.ok(c.y >= c.radius - 1e-12 && c.y + c.radius <= area.height + 1e-12)
      const previous = targetPosition(target, now - 25, area)
      assert.ok(Math.abs(c.x - previous.x) < .03)
    }
  }
})

test('spawns start immediately at 500ms spacing, older overlaps win and covered hits count', () => {
  let state=transition({ ...initialState,difficulty:'pieman' }, {type:'start',now:0,area:landscape,random:()=>.5})
  assert.equal(state.targets.length,1)
  state=transition(state,{type:'tick',now:500,random:()=>.5})
  assert.equal(state.targets.length,2)
  const older={...state.targets[0],startY:.5,endY:.5,fromLeft:true}
  const younger={...older,id:1}
  state={...state,targets:[older,younger]}
  const hit=transition(state,{type:'input',now:500,point:targetPosition(older,500,state.area),random:()=>.5})
  assert.equal(hit.hitTargets.length,1)
  assert.deepEqual(hit.targets.map(t=>t.id),[1])
})
test('misses consume attempts with no deduction; run ends on attempt twenty or original deadline', () => {
  let state=transition(initialState,{type:'start',now:0,area:landscape,random:()=>.5})
  for(let i=0;i<ATTEMPTS;i++) state=transition(state,{type:'input',now:0,point:{x:0,y:0}})
  assert.equal(state.phase,'final')
  assert.equal(state.attempts,20)
  assert.equal(score(state.hitTargets,'normal'),0)
  assert.equal(transition(state,{type:'input',now:0,point:{x:0,y:0}}).attempts,20)
  state=transition(initialState,{type:'start',now:0,area:landscape})
  state=transition(state,{type:'tick',now:DURATION+900})
  assert.equal(state.phase,'final')
  assert.equal(state.elapsedMs,DURATION)
  assert.equal(transition(state,{type:'menu'}).phase,'title')
})

test('early hits include exactly 200ms after a target spawns, without changing awards or spawn cadence', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) for (const age of [199.999, 200, 200.001, 499, 500]) {
    const state = transition({ ...initialState, difficulty }, { type: 'start', now: 1000, area: landscape, random: () => 0.5 })
    const target = state.targets[0]
    const hit = transition(state, { type: 'input', now: 1000 + age, point: targetPosition(target, age, state.area), random: () => 0.5 })
    assert.equal(hit.hitTargets.length, 1)
    assert.equal(hit.earlyHits, Number(age <= 200), `${difficulty}/${age}`)
    assert.equal(hit.nextSpawn, age < 500 ? 500 : 1000)
    assert.equal(score(hit.hitTargets, difficulty), targetPoints(target, difficulty))
  }
})

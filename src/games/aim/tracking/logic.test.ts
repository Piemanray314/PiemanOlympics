import assert from 'node:assert/strict'
import test from 'node:test'
import { landscape, portrait } from '../shared/geometry.ts'
import { advance, currentPoints, DURATION, initialState, maxPoints, score, transition } from './logic.ts'

test('Tracking waits for target click, starts at maximum, scores proportional time-on-target', () => {
  for(const difficulty of ['normal','hard','pieman'] as const) {
    const ready=transition({...initialState,difficulty},{type:'start',area:landscape,random:()=>.5})
    assert.equal(ready.phase,'ready')
    assert.equal(transition(ready,{type:'input',now:1000,point:{x:0,y:0}}).phase,'ready')
    const active=transition(ready,{type:'input',now:1000,point:ready.target,random:()=>.5})
    assert.equal(active.phase,'active')
    assert.equal(currentPoints(active),maxPoints[difficulty])
    assert.equal(score(0,difficulty),0)
    assert.equal(score(DURATION,difficulty),maxPoints[difficulty])
    assert.equal(score(DURATION/2,difficulty),maxPoints[difficulty]/2)
  }
})
test('motion bounces inside both aspect ratios, doubles speed, and catches up independently of frame timing', () => {
  for(const area of [landscape,portrait]) for(const difficulty of ['normal','hard','pieman'] as const) {
    let state=transition({...initialState,difficulty},{type:'start',area,random:()=>.5})
    state=transition(state,{type:'input',now:0,point:state.target,random:()=>.5})
    const batch=advance(state,DURATION,()=>.5)
    let stepped=state
    for(let at=5;at<=DURATION;at+=5) {
      stepped=advance(stepped,at,()=>.5)
      const c=stepped.target
      assert.ok(c.x>=c.radius-1e-10 && c.x+c.radius<=area.width+1e-10 && c.y>=c.radius-1e-10 && c.y+c.radius<=area.height+1e-10)
    }
    assert.deepEqual(batch,stepped)
    assert.equal(batch.phase,'final')
  }
  const base={...initialState,phase:'active' as const,startedAt:0,pointer:null,heading:0,target:{x:.5,y:.5,radius:1/8}}
  const first=advance(base,5)
  const last=advance({...base,elapsedMs:14995},15000)
  assert.ok(Math.abs((last.target.x-.5)/(first.target.x-.5)-2)<.001)
})
test('Hard sway changes direction smoothly; Pieman reverses on scheduled boundaries', () => {
  const base={...initialState,phase:'active' as const,startedAt:0,heading:0,target:{x:.5,y:.5,radius:1/8}}
  const normal=advance(base,250)
  const hard=advance({...base,difficulty:'hard'},250)
  assert.equal(normal.target.y,.5)
  assert.ok(hard.target.y>.5)
  const pieman=advance({...base,difficulty:'pieman',nextFlip:500},505,()=>.5)
  assert.ok(Math.abs(pieman.heading-Math.PI)<1e-12)
  assert.equal(pieman.nextFlip,2000)
})
test('pointer release/focus loss counts off-target while deadline continues; resize invalidates and retry resets', () => {
  let state=transition(initialState,{type:'start',area:landscape,random:()=>.5})
  state=transition(state,{type:'input',now:0,point:state.target})
  state=transition(state,{type:'pointer',now:10,point:null})
  const onTarget=state.onTargetMs
  state=transition(state,{type:'tick',now:DURATION+100})
  assert.equal(state.onTargetMs,onTarget)
  assert.equal(state.elapsedMs,DURATION)
  assert.equal(state.phase,'final')
  let ready=transition(initialState,{type:'start',area:portrait})
  ready=transition(ready,{type:'invalidate'})
  assert.equal(ready.phase,'invalid')
  assert.equal(transition(ready,{type:'start',area:landscape}).phase,'ready')
})

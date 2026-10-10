import assert from 'node:assert/strict'
import test from 'node:test'
import { distractorSounds, generateSchedule } from './schedule.ts'

test('Normal has one Pop after 1–6 seconds; Hard stops at uniformly chosen position 1–5', () => {
  for (let i = 0; i < 1000; i++) {
    const normal = generateSchedule('normal')
    assert.equal(normal.events.length, 1)
    assert.equal(normal.events[0].sound, 'pop')
    assert.ok(normal.events[0].atMs >= 1000 && normal.events[0].atMs < 6000)
    const hard = generateSchedule('hard')
    assert.ok(hard.events.length >= 1 && hard.events.length <= 5)
    assert.equal(hard.targetIndex, hard.events.length - 1)
    let previous = 0
    hard.events.forEach((event, index) => {
      assert.ok(event.atMs - previous >= 800 - 1e-9 && event.atMs - previous <= 2000)
      assert.equal(event.sound === 'pop', index === hard.targetIndex)
      if (event.sound !== 'pop') assert.ok(distractorSounds.includes(event.sound))
      previous = event.atMs
    })
  }
  for (let position = 0; position < 5; position++) {
    let call = 0
    assert.equal(generateSchedule('hard', () => call++ === 0 ? (position + 0.5) / 5 : 0).targetIndex, position)
  }
})

test('Pieman selects every distinct Pop pair from ten slots and stops at the second', () => {
  const pairs = new Map<string, number>()
  for (let a = 0; a < 10; a++) for (let b = 0; b < 9; b++) {
    const values = [(a + 0.5) / 10, (b + 0.5) / 9]
    const schedule = generateSchedule('pieman', () => values.shift() ?? 0)
    const popIndices = schedule.events.flatMap((event, i) => event.sound === 'pop' ? [i] : [])
    assert.equal(popIndices.length, 2)
    assert.equal(schedule.targetIndex, popIndices[1])
    assert.equal(schedule.events.length, popIndices[1] + 1)
    assert.ok(popIndices[0] < popIndices[1] && popIndices[1] < 10)
    const key = popIndices.join(',')
    pairs.set(key, (pairs.get(key) ?? 0) + 1)
  }
  assert.equal(pairs.size, 45)
  assert.ok([...pairs.values()].every((count) => count === 2))
  for (let i = 0; i < 500; i++) {
    let previous = 0
    for (const event of generateSchedule('pieman').events) {
      assert.ok(event.atMs - previous >= 500 - 1e-9 && event.atMs - previous <= 1500)
      previous = event.atMs
    }
  }
})

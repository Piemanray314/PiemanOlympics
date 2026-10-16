import assert from 'node:assert/strict'
import test from 'node:test'
import { createSetup, points } from './logic.ts'
import { testLevelPhysics } from '../../../../tests/fixtures/eliminateLevels.ts'

testLevelPhysics(createSetup, points, [20, 35, 50])

test('the main body and caps stand on a triple-width base with two 3×3 stacks of 3×3 blocks', () => {
  for (const [mode, count] of [['normal', 5], ['hard', 3], ['pieman', 1]] as const) {
    const { level } = createSetup(mode)
    assert.deepEqual(level.platforms, [{ x: 75, y: 96, width: 90, height: 4 }])
    assert.equal(level.blocks.length, count + 3 + 18)
    const body = level.blocks.slice(0, count)
    assert(body.every(block => block.width === 30 / count && block.height === 30 && block.y === 79))
    assert.equal(body[0].x - body[0].width / 2, 60)
    assert.equal(body.at(-1)!.x + body.at(-1)!.width / 2, 90)
    assert(level.blocks.slice(count, count + 3).every(block => block.width === 30 && block.height === 2 && block.x === 75))
    for (const [i, left] of [40, 101].entries()) {
      const stack = level.blocks.slice(count + 3 + i * 9, count + 3 + (i + 1) * 9)
      assert.equal(stack.length, 9)
      assert(stack.every(block => block.width === 3 && block.height === 3))
      assert.deepEqual([...new Set(stack.map(block => block.x))], [left + 1.5, left + 4.5, left + 7.5])
      assert.deepEqual([...new Set(stack.map(block => block.y))], [92.5, 89.5, 86.5])
    }
  }
})

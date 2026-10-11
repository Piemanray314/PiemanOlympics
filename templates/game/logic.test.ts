import assert from 'node:assert/strict'
import test from 'node:test'
import { score } from './logic.ts'
import { validateRecord } from './records.ts'

test('unconfigured template cannot award or accept scores', () => {
  assert.throws(() => score(), /owner-approved scoring/)
  assert.equal(validateRecord(null), false)
  assert.equal(validateRecord({ score: 100 }), false)
})

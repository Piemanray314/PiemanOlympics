import assert from 'node:assert/strict'
import test from 'node:test'
import { createRunId } from '../src/data/gameRecords.ts'

test('run IDs use the native UUID method with its receiver', () => {
  const source = { randomUUID() { assert.equal(this, source); return 'native-id' } }
  assert.equal(createRunId(source), 'native-id')
})

test('run IDs work without randomUUID using all 16 random bytes', () => {
  const source = { getRandomValues(bytes: Uint8Array) { assert.equal(this, source); bytes.set(Array.from({ length: 16 }, (_, i) => i)); return bytes } }
  assert.equal(createRunId(source), '000102030405060708090a0b0c0d0e0f')
})

test('local run IDs remain usable when crypto is entirely unavailable', () => {
  assert.match(createRunId(null), /^[0-9a-f]{32}$/)
})

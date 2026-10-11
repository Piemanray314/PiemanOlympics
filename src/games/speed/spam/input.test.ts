import assert from 'node:assert/strict'
import test from 'node:test'
import { appendedCharacter } from './input.ts'

test('soft-keyboard composing updates count individual appended characters without recounting commits', () => {
  assert.equal(appendedCharacter('', 'a'), 'a')
  assert.equal(appendedCharacter('a', 'aa'), 'a')
  assert.equal(appendedCharacter('aa', 'aaa'), 'a')
  assert.equal(appendedCharacter('aaa', 'aaa'), null)
  assert.equal(appendedCharacter('aaa', 'aa'), null)
  assert.equal(appendedCharacter('a', 'cat'), null)
  assert.equal(appendedCharacter('', 'paste'), null)
})

import assert from 'node:assert/strict'
import { loadGameRecords, recordsKey, saveGameRecord } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord } from '../../../types/records.ts'

// Shared storage assertions for the four independent Memory record validators.
export function checkStorage<R extends RunRecord>(valid: R, rules: RecordRules<R>) {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  assert.equal(saveGameRecord(valid, rules, storage), 'saved')
  assert.equal(saveGameRecord(valid, rules, storage), 'duplicate')
  assert.deepEqual(loadGameRecords(rules, storage).records[0].details, valid.details)
  assert.equal(saveGameRecord(valid, rules, { ...storage, setItem: () => { throw new Error('quota') } }), 'duplicate')
  assert.equal(saveGameRecord({ ...valid, runId: 'second-run' }, rules, { ...storage, setItem: () => { throw new Error('quota') } }), 'failed')
  storage.setItem(recordsKey(rules.gameId), 'malformed')
  assert.equal(saveGameRecord(valid, rules, storage), 'failed')
  assert.equal(storage.getItem(recordsKey(rules.gameId)), 'malformed')
  assert.equal(rules.validate({ ...valid, scoringVersion: 999 }), false)
  assert.equal(rules.validate({ ...valid, score: valid.score + 0.1 }), false)
  assert.equal(rules.validate({ ...valid, flags: ['unknown'] }), false)
  assert.equal(rules.compare(valid, { ...valid, runId: 'later', completedAt: '2026-10-13T00:00:00.000Z' }) < 0, true)
}

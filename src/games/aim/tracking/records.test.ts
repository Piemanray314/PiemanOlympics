import assert from 'node:assert/strict'
import test from 'node:test'
import { bestGameScore, loadGameRecords, personalTopTen, recordsKey, saveGameRecord } from '../../../data/gameRecords.ts'
import type { PlayerStorage } from '../../../data/localPlayerStorage.ts'
import type { Difficulty } from '../shared/run.ts'
import { initialState } from './logic.ts'
import { recordRules, result, validateRecord, type GameRecord } from './records.ts'

function record(i = 0, difficulty: Difficulty = 'normal'): GameRecord {
  return { ...result({ ...initialState, difficulty, onTargetMs: 1000 + i * 100, elapsedMs: 15000 }), runId: 'run-' + i + difficulty, completedAt: '2026-10-10T15:00:00.000Z' }
}
function storage(): PlayerStorage {
  const values = new Map<string, string>()
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
}
test('tracking: completed records validate across modes; corrupt details and scores are rejected', () => {
  const valid = record()
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, onTargetMs: 15001 } }), false)
  assert.equal(validateRecord({ ...valid, details: [] }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, durationMs: 100 } }), false)
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) assert.ok(validateRecord(record(0, mode)))
  for (const bad of [{ ...valid, gameId: 'other' }, { ...valid, difficultyId: 'other' }, { ...valid, scoringVersion: 2 }, { ...valid, score: valid.score + 1 }, { ...valid, details: null }, { ...valid, details: { ...valid.details, durationMs: -1 } }]) assert.equal(validateRecord(bad), false)
})
test('tracking: Top 10, mode separation, deterministic ties, deduplication and catalog Best', () => {
  const local = storage()
  for (let i = 0; i < 15; i++) saveGameRecord(record(i), recordRules, local)
  const records = loadGameRecords(recordRules, local).records
  assert.equal(records.length, 10)
  assert.deepEqual(personalTopTen(records, 'normal', 1, recordRules), [...records].sort(recordRules.compare))
  const top = personalTopTen(records, 'normal', 1, recordRules)[0]
  assert.equal(saveGameRecord(top, recordRules, local), 'duplicate')
  assert.equal(bestGameScore(recordRules.gameId, 1, local), top.score)
  assert.equal(saveGameRecord(record(20, 'hard'), recordRules, local), 'saved')
  assert.equal(loadGameRecords(recordRules, local).records.length, 11)
  assert.equal(local.getItem(recordsKey('reaction-simple')), null)
  const a = { ...record(), runId: 'a' }, b = { ...record(), runId: 'b' }
  assert.ok(recordRules.compare(a, b) < 0)
  assert.ok(recordRules.compare(a, { ...b, completedAt: '2026-10-10T15:01:00.000Z' }) < 0)
})
test('tracking: malformed, incompatible, blocked and quota-failed storage remains intact', () => {
  for (const raw of ['{bad', JSON.stringify({ version: 2, records: [] }), JSON.stringify({ version: 1, records: [{ ...record(), score: 9999 }] })]) {
    const local = storage()
    local.setItem(recordsKey(recordRules.gameId), raw)
    assert.equal(loadGameRecords(recordRules, local).available, false)
    assert.equal(saveGameRecord(record(), recordRules, local), 'failed')
    assert.equal(local.getItem(recordsKey(recordRules.gameId)), raw)
  }
  const blocked: PlayerStorage = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  const full: PlayerStorage = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  assert.equal(loadGameRecords(recordRules, blocked).available, false)
  assert.equal(saveGameRecord(record(), recordRules, blocked), 'failed')
  assert.equal(saveGameRecord(record(), recordRules, full), 'failed')
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { bestGameScore, loadGameRecords, personalTopTen, recordsKey, saveGameRecord } from '../../../data/gameRecords.ts'
import type { PlayerStorage } from '../../../data/localPlayerStorage.ts'
import type { Difficulty } from '../shared/run.ts'
import { initialState, score } from './logic.ts'
import { recordRules, result, validateRecord, type GameRecord } from './records.ts'
import { originalRangeRecords } from './legacy.fixtures.ts'

function record(i = 0, difficulty: Difficulty = 'normal'): GameRecord {
  return { ...result({ ...initialState, difficulty, attempts: 20, elapsedMs: 6000, hitTargets: Array.from({length: Math.min(20, 10+i)}, () => ({travelMs: 1200, radius: 3/32})) }), runId: 'run-' + i + difficulty, completedAt: '2026-10-10T15:00:00.000Z' }
}
function storage(): PlayerStorage {
  const values = new Map<string, string>()
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
}
test('range: completed records validate across modes; corrupt details and scores are rejected', () => {
  const valid = record()
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, attempts: 21 } }), false)
  assert.equal(validateRecord({ ...valid, details: [] }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, durationMs: 100 } }), true)
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) assert.ok(validateRecord(record(0, mode)))
  for (const bad of [{ ...valid, gameId: 'other' }, { ...valid, difficultyId: 'other' }, { ...valid, scoringVersion: 3 }, { ...valid, score: valid.score + 1 }, { ...valid, details: null }, { ...valid, details: { ...valid.details, durationMs: -1 } }]) assert.equal(validateRecord(bad), false)
})

test('range: original size, travel and thirty-attempt records remain intact', () => {
  const local = storage()
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    const hitTargets = Array.from({ length: 30 }, () => ({ travelMs: 500, radius: difficulty === 'normal' ? 1 / 8 : 1 / 16 }))
    const original = { ...record(0, difficulty), runId: 'original-' + difficulty, scoringVersion: 1, score: score(hitTargets, difficulty, 1), details: { hitTargets, attempts: 30, durationMs: 6000 } }
    assert.ok(validateRecord(original))
    assert.equal(validateRecord({ ...original, scoringVersion: 2 }), false)
    assert.equal(saveGameRecord(original, recordRules, local), 'saved')
    assert.equal(saveGameRecord(record(0, difficulty), recordRules, local), 'saved')
  }
  const records = loadGameRecords(recordRules, local).records
  assert.equal(records.length, 6)
  assert.equal(personalTopTen(records, 'pieman', 1, recordRules)[0].score, 180)
  assert.equal(bestGameScore(recordRules.gameId, 2, local), record(0, 'pieman').score)
})

test('range: real fractional legacy results load and allow current saves without changing originals', () => {
  const local = storage()
  const key = recordsKey(recordRules.gameId)
  local.setItem(key, JSON.stringify({ version: 1, records: originalRangeRecords }))
  const loaded = loadGameRecords(recordRules, local)
  assert.equal(loaded.available, true)
  assert.deepEqual(loaded.records, originalRangeRecords)
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    assert.equal(saveGameRecord(record(0, mode), recordRules, local), 'saved')
  }
  const saved = loadGameRecords(recordRules, local)
  assert.equal(saved.available, true)
  assert.equal(saved.records.length, 8)
  assert.deepEqual(saved.records.filter(r => r.scoringVersion === 1), originalRangeRecords)
})
test('range: Top 10, mode separation, deterministic ties, deduplication and catalog Best', () => {
  const local = storage()
  for (let i = 0; i < 15; i++) saveGameRecord(record(i), recordRules, local)
  const records = loadGameRecords(recordRules, local).records
  assert.equal(records.length, 10)
  assert.deepEqual(personalTopTen(records, 'normal', 2, recordRules), [...records].sort(recordRules.compare))
  const top = personalTopTen(records, 'normal', 2, recordRules)[0]
  assert.equal(saveGameRecord(top, recordRules, local), 'duplicate')
  assert.equal(bestGameScore(recordRules.gameId, 2, local), top.score)
  assert.equal(saveGameRecord(record(20, 'hard'), recordRules, local), 'saved')
  assert.equal(loadGameRecords(recordRules, local).records.length, 11)
  assert.equal(local.getItem(recordsKey('reaction-simple')), null)
  const a = { ...record(), runId: 'a' }, b = { ...record(), runId: 'b' }
  assert.ok(recordRules.compare(a, b) < 0)
  assert.ok(recordRules.compare(a, { ...b, completedAt: '2026-10-10T15:01:00.000Z' }) < 0)
})
test('range: malformed, incompatible, blocked and quota-failed storage remains intact', () => {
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

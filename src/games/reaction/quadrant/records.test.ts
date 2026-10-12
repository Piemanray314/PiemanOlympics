import assert from 'node:assert/strict'
import test from 'node:test'
import { bestGameScore, loadGameRecords, personalTopTen, recordsKey, saveGameRecord } from '../../../data/gameRecords.ts'
import { averageReaction, finalScore, reactionAwardTenths, SCORING_VERSION, type Difficulty, type QuadrantRecord, type Quadrant } from './logic.ts'
import { recordRules, validateRecord } from './records.ts'

function record(id = 'run', ms = 229.123456, difficulty: Difficulty = 'normal', scoringVersion = SCORING_VERSION): QuadrantRecord {
  const rounds = Array.from({ length: 5 }, (_, i) => ({ reactionMs: ms, awardTenths: reactionAwardTenths(ms, difficulty, scoringVersion), penaltyPoints: 0, targetQuadrant: i % 4 as Quadrant }))
  return { runId: id, gameId: 'reaction-grid', difficultyId: difficulty, scoringVersion, completedAt: '2026-10-10T12:00:00Z', score: finalScore(rounds), details: { rounds, averageMs: averageReaction(rounds) } }
}
function memoryStorage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}

test('Quadrant retains 10 per mode, prevents duplicates, shows best across modes, and isolates other games', () => {
  const storage = memoryStorage()
  storage.setItem(recordsKey('reaction-simple'), 'untouched-simple-records')
  storage.setItem('piemanolympics:player:v1', 'untouched-legacy-player')
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) {
    for (let i = 0; i < 15; i++) assert.equal(saveGameRecord(record(`${mode}-${i}`, 200 - i, mode), recordRules, storage), 'saved')
  }
  const loaded = loadGameRecords(recordRules, storage)
  assert.equal(loaded.records.length, 30)
  assert.equal(personalTopTen(loaded.records, 'normal', SCORING_VERSION, recordRules).length, 10)
  assert.equal(personalTopTen(loaded.records, 'normal', SCORING_VERSION, recordRules)[0].runId, 'normal-14')
  assert.equal(saveGameRecord(record('normal-14'), recordRules, storage), 'duplicate')
  const before = storage.getItem(recordsKey('reaction-grid'))
  assert.equal(saveGameRecord(record('slow', 1000), recordRules, storage), 'not-qualified')
  assert.equal(storage.getItem(recordsKey('reaction-grid')), before)
  assert.equal(bestGameScore('reaction-grid', SCORING_VERSION, storage), loaded.records.find((r) => r.runId === 'pieman-14')?.score)
  assert.equal(storage.getItem(recordsKey('reaction-simple')), 'untouched-simple-records')
  assert.equal(storage.getItem('piemanolympics:player:v1'), 'untouched-legacy-player')
})

test('raw Quadrant times and target quadrants survive storage; only valid complete results qualify', () => {
  const r = record()
  const storage = memoryStorage()
  assert.equal(saveGameRecord(r, recordRules, storage), 'saved')
  assert.deepEqual(loadGameRecords(recordRules, storage).records[0], r)
  for (const invalid of [
    { ...r, gameId: 'reaction-simple' }, { ...r, scoringVersion: 4 }, { ...r, difficultyId: 'other' }, { ...r, score: NaN },
    { ...r, details: { ...r.details, averageMs: 0 } },
    { ...r, details: { ...r.details, rounds: r.details.rounds.slice(0, 4) } },
    ...[{ targetQuadrant: 4 }, { targetQuadrant: 0.5 }, { targetQuadrant: '0' }, { awardTenths: 1000 }, { penaltyPoints: -1 }, { reactionMs: Infinity }].map((change) => ({ ...r, details: { ...r.details, rounds: r.details.rounds.map((round) => ({ ...round, ...change })) } })),
  ]) assert.equal(validateRecord(invalid), false)
  const pieman = record('pieman', 100, 'pieman')
  assert.equal(validateRecord({ ...pieman, details: { ...pieman.details, rounds: pieman.details.rounds.map((round) => ({ ...round, penaltyPoints: 1 })) } }), false)
})

test('Quadrant preserves legacy scoring records and ranks new scores separately', () => {
  const storage = memoryStorage()
  const legacy = record('legacy', 250, 'normal', 1)
  const previous = record('previous', 250, 'normal', 2)
  const current = record('current', 300)
  assert.equal(saveGameRecord(legacy, recordRules, storage), 'saved')
  assert.equal(saveGameRecord(previous, recordRules, storage), 'saved')
  assert.equal(saveGameRecord(current, recordRules, storage), 'saved')
  const loaded = loadGameRecords(recordRules, storage)
  assert.equal(loaded.available, true)
  assert.deepEqual(loaded.records.find((r) => r.runId === 'legacy'), legacy)
  assert.deepEqual(loaded.records.find((r) => r.runId === 'previous'), previous)
  assert.equal(personalTopTen(loaded.records, 'normal', SCORING_VERSION, recordRules)[0].runId, 'current')
  assert.equal(bestGameScore('reaction-grid', SCORING_VERSION, storage), 25)
  assert.notEqual(legacy.score, current.score)
})

test('Quadrant ties are deterministic and malformed, blocked, or full storage is preserved honestly', () => {
  assert.ok(recordRules.compare(record('fast', 80), record('slow', 90)) < 0)
  assert.ok(recordRules.compare({ ...record('early'), completedAt: '2026-10-09T12:00:00Z' }, record('late')) < 0)
  assert.ok(recordRules.compare(record('a'), record('b')) < 0)
  const storage = memoryStorage()
  for (const raw of ['bad-json', '{}', '{"version":2,"records":[]}', JSON.stringify({ version: 1, records: [{ ...record(), scoringVersion: 4 }] })]) {
    storage.setItem(recordsKey('reaction-grid'), raw)
    assert.equal(loadGameRecords(recordRules, storage).available, false)
    assert.equal(saveGameRecord(record(), recordRules, storage), 'failed')
    assert.equal(storage.getItem(recordsKey('reaction-grid')), raw)
  }
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.equal(saveGameRecord(record(), recordRules, blocked), 'failed')
  const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  assert.equal(saveGameRecord(record(), recordRules, full), 'failed')
  assert.equal(saveGameRecord(record(), recordRules), 'failed')
})

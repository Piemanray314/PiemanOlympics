import assert from 'node:assert/strict'
import test from 'node:test'
import { bestGameScore, loadGameRecords, personalTopTen, recordsKey, saveGameRecord } from '../../data/gameRecords.ts'
import { averageReaction, finalScore, reactionAwardTenths, SCORING_VERSION, type Difficulty, type ReactionRecord } from './logic.ts'
import { reactionRecordRules, validateReactionRecord } from './records.ts'
import { formatScore, type RecordRules, type RunRecord } from '../../types/records.ts'

function record(id = 'run-1', ms = 100, mode: Difficulty = 'normal', completedAt = '2026-10-10T12:00:00.000Z', scoringVersion = SCORING_VERSION): ReactionRecord {
  const rounds = Array.from({ length: 5 }, () => ({ reactionMs: ms, awardTenths: reactionAwardTenths(ms, mode, scoringVersion), penaltyPoints: 0 }))
  return { runId: id, gameId: 'reaction-simple', difficultyId: mode, scoringVersion, completedAt, score: finalScore(rounds), details: { rounds, averageMs: averageReaction(rounds) } }
}
function memoryStorage() {
  const values = new Map<string, string>()
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}
test('best 10 per difficulty, duplicate prevention, and no storage rewrite for nonqualifying runs', () => {
  const storage = memoryStorage()
  for (let i = 0; i < 15; i++) assert.equal(saveGameRecord(record(`r${i}`, 200 - i), reactionRecordRules, storage), 'saved')
  assert.equal(saveGameRecord(record('hard', 100, 'hard'), reactionRecordRules, storage), 'saved')
  const data = loadGameRecords(reactionRecordRules, storage)
  const top = personalTopTen(data.records, 'normal', SCORING_VERSION, reactionRecordRules)
  assert.equal(top.length, 10)
  assert.equal(top[0].runId, 'r14')
  assert.equal(top.at(-1)?.runId, 'r5')
  assert.equal(data.records.length, 11)
  assert.equal(saveGameRecord(record('r14', 100), reactionRecordRules, storage), 'duplicate')
  const before = storage.getItem(recordsKey('reaction-simple'))
  assert.equal(saveGameRecord(record('slow', 1000), reactionRecordRules, storage), 'not-qualified')
  assert.equal(storage.getItem(recordsKey('reaction-simple')), before)
})
test('tie order: score, raw average, earlier timestamp, then stable run ID', () => {
  const fast = record('fast', 80), slow = record('slow', 90)
  assert.equal(fast.score, slow.score)
  assert.ok(reactionRecordRules.compare(fast, slow) < 0)
  const early = record('early', 80, 'normal', '2026-10-09T00:00:00.000Z')
  assert.ok(reactionRecordRules.compare(early, fast) < 0)
  assert.ok(reactionRecordRules.compare(record('a'), record('b')) < 0)
  assert.equal(reactionRecordRules.compare(fast, fast), 0)
})
test('complete valid records only; raw reaction measurements round-trip unchanged', () => {
  const r = record('raw', 156.123456789)
  assert.ok(validateReactionRecord(r))
  const storage = memoryStorage()
  saveGameRecord(r, reactionRecordRules, storage)
  assert.deepEqual(loadGameRecords(reactionRecordRules, storage).records[0], r)
  for (const invalid of [
    { ...r, score: NaN }, { ...r, score: -1 }, { ...r, scoringVersion: 5 }, { ...r, gameId: 'other' },
    { ...r, details: { ...r.details, rounds: r.details.rounds.slice(0, 4) } },
    { ...r, details: { ...r.details, averageMs: 0 } },
    { ...r, details: { ...r.details, rounds: r.details.rounds.map((round) => ({ ...round, awardTenths: 999 })) } },
  ]) assert.equal(validateReactionRecord(invalid), false)
})
test('corrupted, incompatible, missing, unavailable, and quota-failed storage', () => {
  const storage = memoryStorage()
  assert.deepEqual(loadGameRecords(reactionRecordRules, storage), { available: true, records: [] })
  for (const raw of ['bad-json', '{}', '{"version":2,"records":[]}', JSON.stringify({ version: 1, records: [{ ...record(), scoringVersion: 5 }] })]) {
    storage.setItem(recordsKey('reaction-simple'), raw)
    assert.equal(loadGameRecords(reactionRecordRules, storage).available, false)
    assert.equal(saveGameRecord(record(), reactionRecordRules, storage), 'failed')
    assert.equal(storage.getItem(recordsKey('reaction-simple')), raw)
  }
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.equal(loadGameRecords(reactionRecordRules, blocked).available, false)
  assert.equal(saveGameRecord(record(), reactionRecordRules, blocked), 'failed')
  const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  assert.equal(saveGameRecord(record(), reactionRecordRules, full), 'failed')
  assert.equal(saveGameRecord(record(), reactionRecordRules), 'failed')
})
test('shared ranking supports lower-is-better, preserves version partitions, and formats 0–2 decimals', () => {
  const rules: RecordRules<RunRecord> = { gameId: 'future', validate: (r): r is RunRecord => typeof r === 'object' && r !== null, compare: (a, b) => a.score - b.score }
  const storage = memoryStorage()
  const base = { ...record(), gameId: 'future', scoringVersion: 1, details: {} }
  saveGameRecord({ ...base, runId: 'v1', score: 20 }, rules, storage)
  saveGameRecord({ ...base, runId: 'v2', score: 5, scoringVersion: 2 }, rules, storage)
  saveGameRecord({ ...base, runId: 'v1-better', score: 10 }, rules, storage)
  const data = loadGameRecords(rules, storage)
  assert.equal(data.records.length, 3)
  assert.deepEqual(personalTopTen(data.records, 'normal', 1, rules).map((r) => r.runId), ['v1-better', 'v1'])
  assert.equal(formatScore(7, 0), '7')
  assert.equal(formatScore(7, 1), '7.0')
  assert.equal(formatScore(7, 2), '7.00')
})

test('catalog best spans difficulties, preserves old scores, and handles unavailable storage', () => {
  const storage = memoryStorage()
  const id = 'reaction-simple'
  assert.equal(bestGameScore(id, SCORING_VERSION, storage), null)
  const legacy = record('legacy', 100, 'pieman', '2026-10-09T12:00:00.000Z', 1)
  assert.ok(validateReactionRecord(legacy))
  const previous = record('previous', 300, 'normal', '2026-10-09T12:00:00.000Z', 2)
  assert.ok(validateReactionRecord(previous))
  const version3 = record('version-3', 400, 'normal', '2026-10-09T12:00:00.000Z', 3)
  assert.ok(validateReactionRecord(version3))
  for (const r of [legacy, previous, version3, record('normal'), record('hard', 100, 'hard'), record('pieman', 100, 'pieman')]) {
    assert.equal(saveGameRecord(r, reactionRecordRules, storage), 'saved')
  }
  assert.equal(bestGameScore(id, SCORING_VERSION, storage), 75)
  assert.equal(bestGameScore(id, 1, storage), 85)
  assert.equal(bestGameScore(id, 2, storage), 0)
  assert.deepEqual(loadGameRecords(reactionRecordRules, storage).records.find((r) => r.runId === 'previous'), previous)
  assert.deepEqual(loadGameRecords(reactionRecordRules, storage).records.find((r) => r.runId === 'legacy'), legacy)
  assert.deepEqual(loadGameRecords(reactionRecordRules, storage).records.find((r) => r.runId === 'version-3'), version3)
  assert.equal(bestGameScore(id, SCORING_VERSION, { getItem: () => { throw new Error('blocked') }, setItem: () => {} }), null)
  storage.setItem(recordsKey(id), '{bad json')
  assert.equal(bestGameScore(id, SCORING_VERSION, storage), null)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { loadGameRecords, recordsKey, saveGameRecord, personalTopTen } from '../../../data/gameRecords.ts'
import type { PlayerStorage } from '../../../data/localPlayerStorage.ts'
import type { Difficulty } from '../shared/common.ts'
import { testStart, interval, score, SCORING_VERSION, maxPoints } from './logic.ts'
import { recordRules, validateRecord, type MetronomeRecord } from './records.ts'

function record(mode: Difficulty = 'normal'): MetronomeRecord {
  const r: MetronomeRecord = { runId: 'run-' + mode, gameId: 'timing-metronome', difficultyId: mode, completedAt: '2026-10-11T00:00:00.000Z',
    scoringVersion: SCORING_VERSION, score: maxPoints[mode], details: { bpm: mode === 'normal' ? 120 : 180, clicks: Array.from({ length: 20 }, (_, i) => testStart(mode === 'normal' ? 120 : 180, mode) + i * interval(mode === 'normal' ? 120 : 180)), averageErrorMs: 0 } }
  r.details.averageErrorMs = r.details.clicks.slice(1).reduce((sum, c, i) => sum + Math.abs(c - r.details.clicks[i] - interval(r.details.bpm)), 0) / 19
  return r
}
test('metronome: validate complete raw results across difficulties and reject altered scores/envelopes', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const r = record(mode)
    assert.ok(validateRecord(r))
    assert.ok(validateRecord({ ...r, impure: true }))
    for (const bad of [null, { ...r, scoringVersion: 3 }, { ...r, score: r.score + 1 }, { ...r, difficultyId: 'other' }, { ...r, details: [] }, { ...r, completedAt: 'bad' }, { ...r, impure: 'yes' }]) assert.equal(validateRecord(bad), false)
  }
})
test('metronome: save once, preserve difficulty partitions, rank deterministically and retain Impure', () => {
  const values = new Map<string, string>()
  const storage: PlayerStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const r = { ...record(mode), impure: true }
    assert.equal(saveGameRecord(r, recordRules, storage), 'saved')
    assert.equal(saveGameRecord(r, recordRules, storage), 'duplicate')
    for (let i = 0; i < 12; i++) saveGameRecord({ ...r, runId: 'copy-' + i + mode }, recordRules, storage)
    assert.equal(personalTopTen(loadGameRecords(recordRules, storage).records, mode, SCORING_VERSION, recordRules).length, 10)
  }
  const loaded = loadGameRecords(recordRules, storage)
  assert.equal(loaded.records.length, 30)
  assert.ok(loaded.records.every(r => r.impure))
})
test('metronome: blocked/corrupt/quota storage remains untouched and never claims a save', () => {
  const blocked: PlayerStorage = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.equal(loadGameRecords(recordRules, blocked).available, false)
  assert.equal(saveGameRecord(record(), recordRules, blocked), 'failed')
  let writes = 0
  const corrupt: PlayerStorage = { getItem: () => '{broken', setItem: () => { writes++ } }
  assert.equal(saveGameRecord(record(), recordRules, corrupt), 'failed')
  assert.equal(writes, 0)
  const quota: PlayerStorage = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  assert.equal(saveGameRecord(record(), recordRules, quota), 'failed')
  assert.equal(recordsKey(recordRules.gameId), 'piemanolympics:records:timing-metronome:v1')
})

test('metronome: preserve original scores alongside separately ranked revised scores', () => {
  const values = new Map<string, string>()
  const storage: PlayerStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const legacy = { ...record(mode), runId: 'legacy-' + mode, scoringVersion: 1 }
    legacy.details.clicks = Array.from({ length: 20 }, (_, i) => testStart(legacy.details.bpm, mode) + i * (interval(legacy.details.bpm) + 20))
    legacy.details.averageErrorMs = legacy.details.clicks.slice(1).reduce((sum, click, i) => sum + Math.abs(click - legacy.details.clicks[i] - interval(legacy.details.bpm)), 0) / 19
    legacy.score = score(legacy.details.clicks, legacy.details.bpm, mode, 1)
    assert.ok(validateRecord(legacy))
    assert.equal(saveGameRecord(legacy, recordRules, storage), 'saved')
    assert.equal(saveGameRecord(record(mode), recordRules, storage), 'saved')
    const loaded = loadGameRecords(recordRules, storage)
    assert.equal(loaded.available, true)
    assert.deepEqual(loaded.records.find(r => r.runId === legacy.runId), legacy)
    assert.equal(personalTopTen(loaded.records, mode, 1, recordRules).length, 1)
    assert.equal(personalTopTen(loaded.records, mode, SCORING_VERSION, recordRules).length, 1)
  }
})

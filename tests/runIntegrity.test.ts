import assert from 'node:assert/strict'
import test from 'node:test'
import { RunIntegrity } from '../src/data/runIntegrity.ts'
import { isRunRecord, loadGameRecords, saveGameRecord } from '../src/data/gameRecords.ts'
import { recordRules, type BasicRecord } from '../src/games/timing/basic/records.ts'
import { schedule } from '../src/games/timing/basic/logic.ts'

test('every running phase marks focus loss Impure; retries/continuation retain it and new runs reset', () => {
  for (const phase of ['ready', 'active', 'frozen', 'preparing', 'waiting', 'red', 'warmup', 'round-result']) {
    const integrity = new RunIntegrity()
    let notifications = 0
    const unsubscribe = integrity.subscribe(() => notifications++)
    integrity.advance('title', phase)
    integrity.loseFocus()
    integrity.loseFocus()
    assert.equal(integrity.snapshot(), true)
    assert.equal(notifications, 1)
    integrity.advance(phase, 'interrupted')
    integrity.advance('interrupted', phase)
    assert.equal(integrity.impure, true)
    integrity.advance(phase, 'final')
    integrity.advance('final', phase)
    assert.equal(integrity.impure, false)
    unsubscribe()
  }
})
test('menu/final focus loss cannot taint an inactive run, and invalid-run retry retains Impure', () => {
  const integrity = new RunIntegrity()
  integrity.loseFocus()
  assert.equal(integrity.impure, false)
  integrity.advance('title', 'active')
  integrity.loseFocus()
  integrity.advance('active', 'invalid')
  integrity.advance('invalid', 'ready')
  assert.equal(integrity.impure, true)
  integrity.advance('ready', 'title')
  integrity.loseFocus()
  assert.equal(integrity.impure, false)
})
test('Impure metadata remains compatible with original records and does not change ranking/scoring', () => {
  const valid: BasicRecord = { runId: 'original', gameId: 'timing-basic', difficultyId: 'normal', completedAt: '2026-10-11T00:00:00.000Z', scoringVersion: 1, score: 100, details: { hits: Array(10).fill(0), spawns: schedule('normal'), averageErrorMs: 0 } }
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  assert.ok(isRunRecord(valid))
  assert.equal(saveGameRecord(valid, recordRules, storage), 'saved')
  const impure: BasicRecord = { ...valid, runId: 'impure', impure: true }
  assert.equal(saveGameRecord(impure, recordRules, storage), 'saved')
  assert.equal(loadGameRecords(recordRules, storage).records.find(r => r.runId === 'impure')?.impure, true)
  assert.equal(recordRules.compare(valid, impure), 1)
  assert.equal(isRunRecord({ ...valid, impure: 'true' }), false)
  assert.equal(saveGameRecord({ ...impure, impure: 1 } as unknown as typeof impure, recordRules, storage), 'failed')
})

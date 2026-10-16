import assert from 'node:assert/strict'
import test from 'node:test'
import { LocalDatabase } from '../tooling/sqlite.ts'
import { applyMigrations } from '../tooling/migrations.ts'
import { inputPatternFixture } from '../tooling/evidenceFixture.ts'
import { createWorker } from '../worker/index.ts'
import { validateSubmission } from '../worker/games.ts'
import { canonical, hash, randomToken } from '../worker/security.ts'
import { minimumRunDuration } from '../worker/runDuration.ts'
import { behavioralFlags } from '../src/data/antiCheatFlags.ts'
import type { Env } from '../worker/platform.ts'
import type { RunRecord } from '../src/types/records.ts'

async function fixture() {
  const db = new LocalDatabase()
  applyMigrations(db.database)
  const env: Env = { DB: db, APP_ENV: 'local', PUBLIC_ORIGIN: 'http://localhost:8787', LOCAL_DEVELOPMENT: 'true', SUBMISSIONS_ENABLED: 'true' }
  const now = Date.now()
  const token = randomToken()
  const sessionHash = await hash(token)
  await db.prepare("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('input-fixture','Synthetic',?,?)").bind(now,now).run()
  await db.prepare("INSERT INTO sessions(token_hash,player_id,csrf_token,created_at,last_active_at,expires_at,authenticated_at) VALUES (?,'input-fixture','csrf',?,?,?,?)")
    .bind(sessionHash,now,now,now+86400000,now).run()
  const worker = createWorker()
  async function ticket(record: RunRecord) {
    const id = crypto.randomUUID()
    const issued = Date.now() - minimumRunDuration(record) - 1000
    await db.prepare(`INSERT INTO run_tickets(id,player_id,session_hash,game_id,difficulty_id,scoring_version,issued_at,expires_at,authorization_version,anti_cheat_version,claimed_at)
      VALUES (?,'input-fixture',?,?,?,?,?,?,1,1,?)`).bind(id,sessionHash,record.gameId,record.difficultyId,record.scoringVersion,issued,now+86400000,issued).run()
    return id
  }
  async function submit(record: RunRecord, ticketId: string) {
    const response = await worker.fetch(new Request(env.PUBLIC_ORIGIN+'/api/v1/submissions',{method:'POST',headers:{Origin:env.PUBLIC_ORIGIN,Cookie:`po_local_session=${token}`,'X-CSRF-Token':'csrf','Content-Type':'application/json'},body:JSON.stringify({ticketId,record})}),env)
    return { status:response.status, data:await response.json() as {submissionId?:string;error?:string} }
  }
  return { db, ticket, submit }
}

test('fresh submissions reject missing capture data; accepted legacy receipts still retry idempotently', async t => {
  const f = await fixture()
  t.after(()=>f.db.close())
  const record = await inputPatternFixture('speed/spam')
  const old = { ...record, telemetry: { ...record.telemetry } }
  delete old.telemetry.presses
  const ticketId = await f.ticket(old)
  const denied = await f.submit(old,ticketId)
  assert.equal(denied.status,400)
  assert.match(denied.data.error!,/Refresh/)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) count FROM submissions').get()!.count,0)
  const raw = canonical(validateSubmission(old))
  await f.db.prepare(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status)
    VALUES ('legacy-receipt',?,'input-fixture',?,?,?,?,?,?,?, ?,0,'accepted')`)
    .bind(ticketId,old.runId,old.gameId,old.difficultyId,old.scoringVersion,old.score,Date.now(),raw,await hash(raw)).run()
  const retries = await Promise.all(Array.from({length:4},()=>f.submit(old,ticketId)))
  assert(retries.every(response=>response.status===200&&response.data.submissionId==='legacy-receipt'))
  assert.equal(f.db.database.prepare('SELECT COUNT(*) count FROM submissions').get()!.count,1)
})

test('server flags agree with client flags for complete Imposter and key/button hold patterns', async t => {
  const f = await fixture()
  t.after(()=>f.db.close())
  for (const game of ['speed/spam','speed/alternate','color/imposter'] as const) {
    for (const pattern of ['balanced','concentrated'] as const) {
      const record = await inputPatternFixture(game,pattern)
      const ticketId = await f.ticket(record)
      const response = await f.submit(record,ticketId)
      assert.equal(response.status,201,JSON.stringify(response.data))
      const stored = f.db.database.prepare('SELECT run_flags FROM submissions WHERE id = ?').get(response.data.submissionId!)!
      assert.deepEqual(JSON.parse(String(stored.run_flags)),behavioralFlags(record))
      assert.equal(JSON.parse(String(stored.run_flags)).includes('likely-cheated'),pattern==='concentrated')
      assert.equal((await f.submit(record,ticketId)).status,200)
    }
  }
  const interval = await inputPatternFixture('color/imposter','interval')
  const response = await f.submit(interval,await f.ticket(interval))
  assert.equal(response.status,201)
  assert.deepEqual(JSON.parse(String(f.db.database.prepare('SELECT run_flags FROM submissions WHERE id = ?').get(response.data.submissionId!)!.run_flags)),['suspicious'])
})

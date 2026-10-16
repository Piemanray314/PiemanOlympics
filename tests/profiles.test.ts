import assert from 'node:assert/strict'
import test from 'node:test'
import { tabAuthenticationProof } from '../worker/tabAuthentication.ts'
import { readFileSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'
import { applyMigrations } from '../tooling/migrations.ts'
import { createWorker } from '../worker/index.ts'
import { changeUsername, customUsername, playerLevel, playerRankings, pruneDetails, statistics, searchPlayers } from '../worker/profiles.ts'
import { boardRequest, focusedOffset } from '../worker/boardWindow.ts'
import type { BoardResponse, PlayerRankingResponse } from '../src/types/online.ts'
import { onlineGames } from '../worker/games.ts'
import { canonical, hash, randomToken } from '../worker/security.ts'
import { unityScore } from '../src/games/speed/unity/logic.ts'
import { AUTHORIZATION_VERSION } from '../src/data/rankedAuthorization.ts'
import { minimumRunDuration } from '../worker/runDuration.ts'
import type { Env } from '../worker/platform.ts'
import type { RunRecord } from '../src/types/records.ts'

async function fixture() {
  const db = new LocalDatabase()
  applyMigrations(db.database)
  const env: Env = { APP_ENV: 'local', DB: db, PUBLIC_ORIGIN: 'http://localhost:8787', LOCAL_DEVELOPMENT: 'true', SUBMISSIONS_ENABLED: 'true' }
  const app = createWorker()
  async function player(moderator = false, id = crypto.randomUUID()) {
    const now = Date.now()
    const token = randomToken()
    const csrf = randomToken()
    await db.prepare('INSERT INTO players(id, display_name, discord_username, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(id, '<b>Discord display</b>', 'discord_name', now, now).run()
    await db.prepare('INSERT INTO player_identities(id, player_id, provider_key, provider_subject, linked_at) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), id, 'discord', moderator ? 'local-moderator-fixture' : `private-${id}`, now).run()
    await db.prepare('INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(await hash(token), id, csrf, now, now, now + 604800000, now).run()
    return { id, token, csrf, authenticatedAt: now, reauth: await tabAuthenticationProof(await hash(token), now) }
  }
  type User = Awaited<ReturnType<typeof player>>
  async function request(path: string, method = 'GET', value?: unknown, user?: User, extra?: Record<string,string>) {
    if (path === '/api/v1/runs') value = { authorizationVersion: AUTHORIZATION_VERSION, antiCheatVersion: 1, ...value as object }
    const response = await app.fetch(new Request(`${env.PUBLIC_ORIGIN}${path}`, { method,
      headers: { Origin: env.PUBLIC_ORIGIN, 'Content-Type': 'application/json', ...(user ? { Cookie: `po_local_session=${user.token}`, 'X-CSRF-Token': user.csrf, 'X-Reauthentication-Token': user.reauth } : {}), ...extra },
      ...(value === undefined ? {} : { body: JSON.stringify(value) }),
    }), env)
    return { status: response.status, data: await response.json() as Record<string, unknown> }
  }
  async function authorize(ticketId: unknown, record: RunRecord, user: User) {
    assert.equal((await request('/api/v1/runs/claim', 'POST', { ticketId }, user)).status, 200)
    await db.prepare('UPDATE run_tickets SET anti_cheat_version = 0, issued_at = ? WHERE id = ?').bind(Date.now() - minimumRunDuration(record) - 10, ticketId).run()
  }
  async function submit(user: User, record = unity()) {
    const ticket = await request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: record.difficultyId, scoringVersion: record.scoringVersion }, user)
    assert.equal(ticket.status, 201)
    await authorize(ticket.data.ticketId, record, user)
    const input = { ticketId: ticket.data.ticketId, record }
    const saved = await request('/api/v1/submissions', 'POST', input, user)
    assert.equal(saved.status, 201)
    return { ...saved, input }
  }
  async function seed(user: User, points: number, game = 'speed-unity', difficulty = 'normal', version = 2, acceptedAt = Date.now(), status = 'accepted', flag: string | null = null) {
    const id = crypto.randomUUID()
    const record = { ...unity(), gameId: game, difficultyId: difficulty, scoringVersion: version, score: points }
    const raw = canonical(record)
    await db.prepare(`INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at, record_json, payload_hash, impure, review_status, moderation_flag)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`).bind(id, crypto.randomUUID(), user.id, record.runId, game, difficulty, version, points, acceptedAt, raw, await hash(raw), status, flag).run()
    return id
  }
  return { db, env, app, player, request, submit, seed, authorize }
}
function unity(boards = 10, difficulty = 'normal'): RunRecord {
  return { runId: crypto.randomUUID(), gameId: 'speed-unity', difficultyId: difficulty, scoringVersion: 2, completedAt: new Date().toISOString(), score: unityScore(boards, difficulty as 'normal', 2), details: { boardsCompleted: boards, squaresToggled: boards * 100, durationMs: 40000 } }
}
function spam(inputs = 10): RunRecord {
  return { ...unity(), gameId: 'speed-spam', score: inputs / 4, details: { inputs, durationMs: 10000 } }
}

test('Library percentiles aggregate one current best per active player across difficulties without exposing identities', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const [a, b, c, suspended, historical] = await Promise.all(Array.from({ length: 5 }, () => f.player()))
  await f.seed(a, 10)
  await f.seed(a, 20, 'speed-unity', 'hard')
  await f.seed(b, 20)
  await f.seed(c, 40)
  await f.seed(c, 500, 'speed-unity', 'hard', 2, Date.now(), 'rejected')
  await f.seed(suspended, 100)
  await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").bind(suspended.id).run()
  await f.seed(historical, 1000, 'speed-unity', 'normal', 1)
  const query = (scores: unknown) => '/api/v1/game-percentiles?scores=' + encodeURIComponent(JSON.stringify(scores))
  const response = await f.request(query([{ gameId: 'speed-unity', score: 20 }, { gameId: 'focus-cups', score: 50 }]))
  assert.equal(response.status, 200)
  assert.deepEqual(response.data, { percentiles: [{ gameId: 'speed-unity', total: 3, above: 1, tied: 2 }, { gameId: 'focus-cups', total: 0, above: 0, tied: 0 }] })
  assert.deepEqual((await f.request(query([{ gameId: 'speed-unity', score: 40 }]))).data.percentiles, [{ gameId: 'speed-unity', total: 3, above: 0, tied: 1 }])
  for (const scores of [[{ gameId: 'bad', score: 1 }], [{ gameId: 'speed-unity', score: -1 }], [{ gameId: 'speed-unity', score: '1' }], [{ gameId: 'speed-unity', score: 1e10 }], Array(27).fill({ gameId: 'speed-unity', score: 1 }), Array(2).fill({ gameId: 'speed-unity', score: 1 })]) {
    assert.equal((await f.request(query(scores))).status, 400)
  }
  assert.equal((await f.request('/api/v1/game-percentiles?scores=invalid')).status, 400)
})

test('Library merges session-owned current online bests with locals and compares the winning score', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const [owner, other, leader] = await Promise.all([f.player(), f.player(), f.player()])
  await f.seed(owner, 10)
  await f.seed(owner, 20, 'speed-unity', 'hard')
  await f.seed(owner, 20, 'speed-unity', 'pieman')
  await f.seed(owner, 1000, 'speed-unity', 'normal', 1)
  await f.seed(owner, 500, 'speed-unity', 'normal', 2, Date.now(), 'rejected')
  await f.seed(owner, 400, 'speed-unity', 'normal', 2, Date.now(), 'hidden')
  await f.seed(other, 5)
  await f.seed(leader, 40)
  const query = (best: unknown) => '/api/v1/library?games=' + encodeURIComponent(JSON.stringify([
    { gameId: 'speed-unity', scoringVersion: 2, best },
    { gameId: 'color-lightness', scoringVersion: 1, best: null },
  ]))
  const online = await f.request(query(null), 'GET', undefined, owner)
  assert.equal(online.status, 200)
  assert.deepEqual(online.data, { playerId: owner.id, bests: [
    { gameId: 'speed-unity', best: { score: 20, difficultyId: 'hard' } },
    { gameId: 'color-lightness', best: null },
  ], percentiles: [{ gameId: 'speed-unity', total: 3, above: 1, tied: 1 }] })
  const local = await f.request(query({ score: 50, difficultyId: 'normal' }), 'GET', undefined, owner)
  assert.deepEqual(local.data.bests, [
    { gameId: 'speed-unity', best: { score: 50, difficultyId: 'normal' } },
    { gameId: 'color-lightness', best: null },
  ])
  assert.deepEqual(local.data.percentiles, [{ gameId: 'speed-unity', total: 3, above: 0, tied: 0 }])
  const tied = await f.request(query({ score: 20, difficultyId: 'normal' }), 'GET', undefined, owner)
  assert.deepEqual((tied.data.bests as { best: unknown }[])[0].best, { score: 20, difficultyId: 'normal' })
  assert.deepEqual((await f.request(query(null))).data, { playerId: null, bests: [
    { gameId: 'speed-unity', best: null }, { gameId: 'color-lightness', best: null },
  ], percentiles: [] })
  const privateAttempt = await f.request(query(null) + '&playerId=' + owner.id, 'GET', undefined, other)
  assert.equal(privateAttempt.data.playerId, other.id)
  assert.deepEqual((privateAttempt.data.bests as { best: unknown }[])[0].best, { score: 5, difficultyId: 'normal' })
  const guest = await f.request(query({ score: 0, difficultyId: 'normal' }))
  assert.equal(guest.data.playerId, null)
  assert.deepEqual(guest.data.percentiles, [{ gameId: 'speed-unity', total: 3, above: 3, tied: 0 }])
})

test('Library summary validates bounded current-game requests and reflects moderation reversals', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const owner = await f.player()
  await f.seed(owner, 10)
  const best = await f.seed(owner, 80, 'speed-unity', 'hard')
  const request = { gameId: 'speed-unity', scoringVersion: 2, best: null }
  const query = (games: unknown) => '/api/v1/library?games=' + encodeURIComponent(JSON.stringify(games))
  await f.db.prepare("UPDATE submissions SET review_status = 'rejected' WHERE id = ?").bind(best).run()
  assert.deepEqual(((await f.request(query([request]), 'GET', undefined, owner)).data.bests as { best: unknown }[])[0].best, { score: 10, difficultyId: 'normal' })
  const games = onlineGames.map(({ metadata }) => ({ gameId: metadata.id, scoringVersion: metadata.scoringVersion, best: null }))
  assert.equal(((await f.request(query(games), 'GET', undefined, owner)).data.bests as unknown[]).length, games.length)
  for (const invalid of [[{ ...request, scoringVersion: 1 }], [{ ...request, gameId: 'missing' }], [request, request],
    Array(31).fill(request), [{ ...request, best: { score: -1, difficultyId: 'normal' } }],
    [{ ...request, best: { score: 1e10, difficultyId: 'normal' } }], [{ ...request, best: { score: 1, difficultyId: 'other' } }]]) {
    assert.equal((await f.request(query(invalid), 'GET', undefined, owner)).status, 400)
  }
  assert.equal((await f.request('/api/v1/library?games=invalid')).status, 400)
  await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").bind(owner.id).run()
  const suspended = await f.request(query([request]), 'GET', undefined, owner)
  assert.deepEqual((suspended.data.bests as { best: unknown }[])[0].best, { score: 10, difficultyId: 'normal' })
  assert.deepEqual(suspended.data.percentiles, [{ gameId: 'speed-unity', total: 0, above: 0, tied: 0 }])
})

test('focused windows select first/last ten or place a middle target fifth, with safe page parameters', () => {
  for (const [rank, total, offset] of [[1,40,0],[10,40,0],[11,40,6],[20,40,15],[30,40,25],[31,40,30],[40,40,30],[5,5,0],[11,15,5]]) {
    assert.equal(focusedOffset(rank,total,10),offset)
  }
  for (const query of ['limit=0','limit=11','limit=Infinity','cursor=-1','cursor=1.5','cursor=9007199254740992','focus=bad']) {
    assert.throws(() => boardRequest(new URL('https://example.com/?'+query)))
  }
})

test('common and game boards center exact username searches, paginate ten, and return an off-page own row', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const users: Awaited<ReturnType<typeof f.player>>[] = []
  const now = Date.now()
  for (let i = 1; i <= 40; i++) {
    const user = await f.player(false,`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`)
    await f.seed(user,41-i,'speed-unity','normal',2,now+i)
    users.push(user)
  }
  const owner = users[34]
  const game = '/api/v1/leaderboards?gameId=speed-unity&difficultyId=normal&scoringVersion=2&period=all-time'
  for (const path of ['/api/v1/player-rankings?metric=skill','/api/v1/player-rankings?metric=extended','/api/v1/player-rankings?metric=games','/api/v1/player-rankings?metric=level',game]) {
    const first = (await f.request(path+'&limit=10','GET',undefined,owner)).data as unknown as BoardResponse | PlayerRankingResponse
    assert.deepEqual(first.entries.map(row=>row.rank),[1,2,3,4,5,6,7,8,9,10])
    assert.equal(first.previousCursor,null)
    assert.equal(first.nextCursor,'10')
    assert.equal(first.ownEntry!.rank,35)
    assert.equal(first.ownEntry!.player.id,owner.id)
    for (const [index,start] of [[0,1],[9,1],[19,16],[39,31]]) {
      const board = (await f.request(path+'&limit=10&focus='+users[index].id,'GET',undefined,owner)).data as unknown as BoardResponse
      assert.deepEqual(board.entries.map(row=>row.rank),Array.from({length:10},(_,i)=>start+i))
      assert.equal(board.focusRank,index+1)
      assert(board.entries.some(row=>row.player.id===users[index].id))
      assert.equal(board.ownEntry?.player.id ?? null,start===31?null:owner.id)
      if (index===19) {
        assert.equal(board.previousCursor,'5')
        assert.equal(board.nextCursor,'25')
        const next = (await f.request(path+'&limit=10&cursor='+board.nextCursor)).data as unknown as BoardResponse
        assert.equal(next.entries[0].rank,26)
        const previous = (await f.request(path+'&limit=10&cursor='+next.previousCursor)).data as unknown as BoardResponse
        assert.equal(previous.entries[0].rank,16)
      }
      if (index===39) assert.equal(board.nextCursor,null)
    }
    assert.equal(((await f.request(path+'&limit=10')).data as unknown as BoardResponse).ownEntry,null)
  }
  const search = await f.request('/api/v1/players?query=pLaYeR%2020&exact=true')
  assert.equal((search.data.players as {id:string}[])[0].id,users[19].id)
  assert.equal((search.data.players as unknown[]).length,1)
  assert.equal((await searchPlayers(f.env,'player 2')).players.length,11)
  assert.equal((await searchPlayers(f.env,'player 2',true)).players.length,1)
  assert.deepEqual((await f.request('/api/v1/players?query=Player%20200&exact=true')).data.players,[])
  await f.db.prepare("UPDATE players SET status='suspended' WHERE id=?").bind(owner.id).run()
  assert.equal((await searchPlayers(f.env,'Player 35',true)).players.length,0)
  const suspended = (await f.request(game+'&limit=10&focus='+owner.id)).data as unknown as BoardResponse
  assert.equal(suspended.focusRank,null)
  assert.equal(suspended.entries[0].rank,1)
})

test('Level ties use exact Lifetime Points, then UUID, ignoring original acceptance time', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const a = await f.player(false,'00000000-0000-4000-8000-000000000001')
  const b = await f.player(false,'00000000-0000-4000-8000-000000000002')
  const c = await f.player(false,'00000000-0000-4000-8000-000000000003')
  const d = await f.player(false,'00000000-0000-4000-8000-000000000004')
  await f.seed(a,500,'speed-unity','normal',2,2000)
  await f.seed(b,500,'speed-unity','normal',2,1000)
  await f.seed(c,500.1,'speed-unity','normal',2,3000)
  const pending = await f.seed(d,600,'speed-unity','normal',2,500,'pending-review','uncapped-150')
  const get = () => playerRankings(f.env,new URL('https://example.com/?metric=level&limit=10&focus='+a.id),d.id)
  let result = await get()
  assert.deepEqual(result.entries.map(row=>row.player.id),[c.id,a.id,b.id])
  assert(result.entries.every(row=>row.value==='2'))
  assert.equal(result.focusRank,2)
  assert.equal(result.ownEntry,null)
  await f.db.prepare("UPDATE submissions SET review_status='accepted' WHERE id=?").bind(pending).run()
  result = await get()
  assert.deepEqual(result.entries.map(row=>row.player.id),[d.id,c.id,a.id,b.id])
  await f.db.prepare("UPDATE submissions SET review_status='hidden' WHERE id=?").bind(pending).run()
  assert.equal((await get()).entries.length,3)
  await f.db.prepare('DELETE FROM players WHERE id=?').bind(c.id).run()
  assert.deepEqual((await get()).entries.map(row=>row.player.id),[a.id,b.id])
  // Wide parts remain exact beyond the JavaScript safe-integer range.
  await f.db.prepare('UPDATE player_statistics SET lifetime_high=900719925, lifetime_low=? WHERE player_id=?').bind(4740993,a.id).run()
  await f.db.prepare('UPDATE player_statistics SET lifetime_high=900719925, lifetime_low=? WHERE player_id=?').bind(4740994,b.id).run()
  assert.deepEqual((await get()).entries.map(row=>row.player.id),[b.id,a.id])
  const plan = f.db.database.prepare('EXPLAIN QUERY PLAN SELECT player_id FROM player_statistics WHERE public_ranked=1 ORDER BY lifetime_high DESC,lifetime_low DESC,player_id ASC LIMIT 10').all()
  assert.match(JSON.stringify(plan),/USING COVERING INDEX statistics_levels/)
  assert(!JSON.stringify(plan).includes('TEMP B-TREE'))
})

test('Level ranking migration adds only its index and preserves existing personal data and allocator state', async t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  for (const name of ['0001_accounts.sql','0002_player_profiles.sql','0003_spaced_player_names.sql']) db.database.exec(readFileSync(new URL(`../migrations/${name}`,import.meta.url),'utf8'))
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('existing','Original Discord name',1,1)")
  db.database.exec("UPDATE player_profiles SET username='Custom.Name',username_changed_at=2 WHERE player_id='existing'")
  const tables = db.database.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row=>String(row.name))
  const snapshot = () => tables.map(name=>db.database.prepare(`SELECT * FROM "${name}"`).all())
  const before = snapshot()
  const sql = readFileSync(new URL('../migrations/0004_level_rankings.sql',import.meta.url),'utf8')
  const statement = sql.split('\n').filter(line=>!line.trim().startsWith('--')).join('\n').trim()
  assert.match(statement,/^CREATE INDEX statistics_levels ON player_statistics\(lifetime_high DESC, lifetime_low DESC, player_id ASC\) WHERE public_ranked = 1;$/)
  db.database.exec(sql)
  assert.deepEqual(snapshot(),before)
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(),[])
})

test('level thresholds use lifetime points exactly, including fractional boundaries and large integers', () => {
  for (let level = 1n; level <= 100n; level++) {
    const threshold = 2500n * (level - 1n) * level
    assert.equal(playerLevel(threshold).level, String(level))
    assert.equal(playerLevel(threshold).progressPercent, 0)
    if (level > 1n) assert.equal(playerLevel(threshold - 1n).level, String(level - 1n))
    assert.equal(playerLevel(threshold + 1n).level, String(level))
  }
  assert.equal(playerLevel(4999n).level, '1')
  assert.equal(playerLevel(5000n).level, '2')
  const large = 1000000000000n
  assert.equal(playerLevel(2500n * (large - 1n) * large).level, String(large))
  assert.throws(() => playerLevel(-1n))
})

test('atomic numbered accounts survive concurrent creation, rename and deletion without reusing numbers', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const users = await Promise.all(Array.from({ length: 20 }, () => f.player()))
  const rows = f.db.database.prepare('SELECT account_number, username FROM player_profiles ORDER BY account_number').all()
  assert.deepEqual(rows.map(row => row.account_number), Array.from({length:20},(_,i)=>i+1))
  assert.deepEqual(rows.map(row => row.username), Array.from({length:20},(_,i)=>`Player ${i+1}`))
  const fresh = await f.request('/api/v1/me', 'GET', undefined, users[0])
  const player = fresh.data.player as { accountNumber: string; statistics: { level: string; lifetimeGames: string; skillRank: unknown } }
  assert.equal(player.accountNumber, '1')
  assert.equal(player.statistics.level, '1')
  assert.equal(player.statistics.lifetimeGames, '0')
  assert.equal(player.statistics.skillRank, null)
  await changeUsername(f.env, users[0].id, 'custom_name', Date.now())
  assert.equal((await f.request('/api/v1/players/'+users[0].id)).data.accountNumber, '1')
  for (const user of users) assert.equal((await f.request('/api/v1/me', 'DELETE', {confirm:'delete-account'},user)).status,200)
  const next = await f.player()
  assert.equal((await f.request('/api/v1/me','GET',undefined,next)).data.player && f.db.database.prepare('SELECT account_number FROM player_profiles').get()!.account_number,21)
  assert.deepEqual(f.db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('numbered public profile routes preserve existing privacy, account identity and board links', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const users = await Promise.all(Array.from({ length: 15 }, () => f.player()))
  for (const number of [1, 15]) {
    const numbered = await f.request(`/api/v1/players/user/${number}`)
    const legacy = await f.request('/api/v1/players/' + users[number - 1].id)
    assert.equal(numbered.status, 200)
    assert.deepEqual(numbered.data, legacy.data)
    assert.equal(numbered.data.accountNumber, String(number))
  }
  for (const invalid of ['0', '01', '-1', '1e2', '9223372036854775808', 'not-a-number']) {
    assert.equal((await f.request('/api/v1/players/user/' + invalid)).status, 400)
  }
  assert.equal((await f.request('/api/v1/players/user/16')).status, 404)
  await f.seed(users[0], 20)
  const gameBoard = '/api/v1/leaderboards?gameId=speed-unity&difficultyId=normal&scoringVersion=2&period=all-time'
  const skillBoard = '/api/v1/player-rankings?metric=skill'
  for (const path of [gameBoard, skillBoard]) {
    const response = await f.request(path)
    assert.equal(response.status, 200)
    assert.equal((response.data.entries as { player: { accountNumber: string | null } }[])[0].player.accountNumber, '1')
  }
  await f.db.prepare('UPDATE players SET profile_suppressed = 1 WHERE id = ?').bind(users[0].id).run()
  const masked = await f.request('/api/v1/players/user/1')
  assert.equal(masked.data.accountNumber, null)
  assert.equal(masked.data.displayName, 'Player')
  assert.equal(masked.data.avatarUrl, null)
  for (const path of [gameBoard, skillBoard]) {
    assert.equal(((await f.request(path)).data.entries as { player: { accountNumber: string | null } }[])[0].player.accountNumber, null)
  }
  await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").bind(users[14].id).run()
  assert.equal((await f.request('/api/v1/players/user/15')).status, 404)
  assert.equal((await f.request('/api/v1/me', 'DELETE', { confirm: 'delete-account' }, users[0])).status, 200)
  assert.equal((await f.request('/api/v1/players/user/1')).status, 404)
  const next = await f.player()
  assert.equal((await f.request('/api/v1/players/user/16')).data.id, next.id)
  assert.equal((await f.request('/api/v1/players/user/1')).status, 404, 'Deleted profile URLs never identify a replacement account')
})

test('username validation, case-insensitive conflicts, races and exact 24-hour cooldown are enforced on the server', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  for (const value of ['x','a'.repeat(21),'../admin','a..b','admin','SUPPORT','Player1','Player 314','player000314','<script>x</script>','a b','日本']) assert.throws(() => customUsername(value))
  assert.equal(customUsername('a'.repeat(20)), 'a'.repeat(20))
  assert.throws(() => customUsername('Player 314'), /Player-number names are reserved/)
  assert.throws(() => customUsername('a-b'), /Only alphanumeric, underscores, and periods are allowed/)
  assert.equal(customUsername('  Good_Name.1  '),'Good_Name.1')
  const [a,b] = await Promise.all([f.player(),f.player()])
  const raced = await Promise.all([f.request('/api/v1/me/username','PATCH',{username:'Same.Name'},a),f.request('/api/v1/me/username','PATCH',{username:'same.name'},b)])
  assert.deepEqual(raced.map(value=>value.status).sort(),[200,409])
  const winner = raced[0].status === 200 ? a : b
  const changed = f.db.database.prepare('SELECT username_changed_at FROM player_profiles WHERE player_id = ?').get(winner.id)!.username_changed_at as number
  await assert.rejects(changeUsername(f.env,winner.id,'different',changed+86400000-1),/24 hours/)
  await changeUsername(f.env,winner.id,'different',changed+86400000)
  await changeUsername(f.env,winner.id,'DIFFERENT',changed+2*86400000)
  await assert.rejects(changeUsername(f.env,winner.id,'Different',changed+3*86400000-1),/24 hours/)
  await assert.rejects(changeUsername(f.env,winner.id,'DIFFERENT',changed+3*86400000),/different username/)
  assert.equal((await f.request('/api/v1/me/username','PATCH',{username:'whatever'})).status,401)
  assert.equal((await f.request('/api/v1/me/username','PATCH',{username:'whatever'},winner,{'X-CSRF-Token':'bad'})).status,403)
  const result = await searchPlayers(f.env,'DIFF')
  assert.equal((result.players[0] as {username:string}).username,'DIFFERENT')
  const publicData = JSON.stringify((await f.request('/api/v1/players/'+winner.id)).data)
  assert(!publicData.includes('private-') && !publicData.includes('discord_name') && !publicData.includes('Discord display') && !publicData.includes('csrf'))
  await f.db.prepare('UPDATE players SET profile_suppressed = 1 WHERE id = ?').bind(winner.id).run()
  assert.deepEqual((await searchPlayers(f.env,'diff')).players,[])
})

test('all accepted completed runs count, including zero/fractional/non-best runs; skills use current versions only', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  await f.submit(user,unity())
  await f.submit(user,spam())
  await f.submit(user,spam())
  await f.submit(user,spam(0))
  let stats = await statistics(f.env,user.id)
  assert.deepEqual([stats.lifetimeGames,stats.lifetimePoints,stats.skillLevel,stats.extendedSkillLevel],['4','19','16.5','16.5'])
  await f.submit(user,unity(10,'hard'))
  stats = await statistics(f.env,user.id)
  assert.deepEqual([stats.lifetimeGames,stats.lifetimePoints,stats.skillLevel,stats.extendedSkillLevel],['5','39','22.5','36.5'])
  await f.seed(user,30,'speed-unique','normal',1)
  stats = await statistics(f.env,user.id)
  assert.deepEqual([stats.lifetimeGames,stats.lifetimePoints,stats.skillLevel,stats.extendedSkillLevel],['6','69','22.5','36.5'])
  const catalog = f.db.database.prepare('SELECT game_id, scoring_version FROM profile_scoring ORDER BY game_id').all().map(row => ({ ...row }))
  assert.deepEqual(catalog, onlineGames.map(game=>({game_id:game.metadata.id,scoring_version:game.metadata.scoringVersion})).sort((a,b)=>a.game_id.localeCompare(b.game_id)))
})

test('concurrent retries contribute once and failed database writes roll back ledger, bests and counters', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const record = unity()
  const ticket = await f.request('/api/v1/runs','POST',{gameId:record.gameId,difficultyId:'normal',scoringVersion:2},user)
  await f.authorize(ticket.data.ticketId, record, user)
  const input = {ticketId:ticket.data.ticketId,record}
  f.db.database.exec("CREATE TRIGGER fail_statistics BEFORE UPDATE ON player_statistics WHEN NEW.lifetime_games = 1 BEGIN SELECT RAISE(ABORT, 'test counter failure'); END")
  assert.equal((await f.request('/api/v1/submissions','POST',input,user)).status,503)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM submissions').get()!.n,0)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM player_bests').get()!.n,0)
  f.db.database.exec('DROP TRIGGER fail_statistics')
  const retries = await Promise.all(Array.from({length:10},()=>f.request('/api/v1/submissions','POST',input,user)))
  assert.equal(new Set(retries.map(row=>row.data.submissionId)).size,1)
  assert(retries.every(row=>[200,201].includes(row.status)))
  assert.deepEqual([(await statistics(f.env,user.id)).lifetimeGames,(await statistics(f.env,user.id)).lifetimePoints],['1','14'])
})

test('moderation approval, exclusion and reinstatement update all aggregates once and preserve original run information', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const moderator = await f.player(true)
  await f.submit(user)
  const high = await f.submit(user,unity(200))
  const original = f.db.database.prepare('SELECT points, accepted_at, record_json, payload_hash FROM submissions WHERE id = ?').get(String(high.data.submissionId))
  assert.equal((await statistics(f.env,user.id)).lifetimeGames,'2')
  const act = (action:string) => f.request('/api/v1/admin/submissions','POST',{id:high.data.submissionId,action,reason:'Local review'},moderator)
  assert.equal((await act('approve')).status,200)
  await act('approve')
  assert.deepEqual([(await statistics(f.env,user.id)).lifetimeGames,(await statistics(f.env,user.id)).lifetimePoints,(await statistics(f.env,user.id)).skillLevel],['2','294','280'])
  assert.deepEqual(f.db.database.prepare('SELECT points, accepted_at, record_json, payload_hash FROM submissions WHERE id = ?').get(String(high.data.submissionId)),original)
  await act('hide')
  assert.deepEqual([(await statistics(f.env,user.id)).lifetimeGames,(await statistics(f.env,user.id)).skillLevel],['1','14'])
  await act('reinstate')
  await act('reject')
  await act('reject')
  assert.equal((await statistics(f.env,user.id)).lifetimePoints,'14')
  f.db.database.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON moderation_actions BEGIN SELECT RAISE(ABORT,'test audit failure'); END")
  assert.equal((await act('approve')).status,503)
  assert.equal((await statistics(f.env,user.id)).lifetimePoints,'14')
  assert.equal(f.db.database.prepare('SELECT review_status FROM submissions WHERE id = ?').get(String(high.data.submissionId))!.review_status,'rejected')
})

test('global ranks use exact metric, earliest eligible original acceptance time, then UUID, with zero-score participation', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const a = await f.player(false,'00000000-0000-4000-8000-000000000001')
  const b = await f.player(false,'00000000-0000-4000-8000-000000000002')
  const c = await f.player()
  const empty = await f.player()
  const ai = await f.seed(a,14,'speed-unity','normal',2,1000)
  await f.seed(b,14,'speed-unity','normal',2,1000)
  await f.seed(c,0,'speed-spam','normal',2,500)
  for (const metric of ['skill','extended']) {
    const board = await f.request('/api/v1/player-rankings?metric='+metric)
    assert.deepEqual((board.data.entries as {player:{id:string}}[]).map(row=>row.player.id),[a.id,b.id,c.id])
  }
  assert.equal((await statistics(f.env,a.id)).skillRank,1)
  assert.equal((await statistics(f.env,c.id)).skillRank,3)
  assert.equal((await statistics(f.env,empty.id)).skillRank,null)
  const games = await f.request('/api/v1/player-rankings?metric=games')
  assert.equal((games.data.entries as {player:{id:string}}[])[0].player.id,c.id)
  await f.db.prepare("UPDATE submissions SET review_status = 'hidden' WHERE id = ?").bind(ai).run()
  assert.equal((await statistics(f.env,b.id)).skillRank,1)
  assert.equal((await statistics(f.env,a.id)).skillRank,null)
  await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").bind(b.id).run()
  assert.equal((await statistics(f.env,c.id)).skillRank,1)
  await f.db.prepare("UPDATE players SET status = 'active' WHERE id = ?").bind(b.id).run()
  assert.equal((await statistics(f.env,b.id)).skillRank,1)
  const gameBoard = await f.request('/api/v1/leaderboards?gameId=speed-unity&difficultyId=normal&scoringVersion=2&period=all-time')
  assert.equal((gameBoard.data.entries as {player:{skillRank:number}}[])[0].player.skillRank,1)
})

test('shorter-period bests are independent of all-time bests and moderation approval keeps the original period', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const midnight = new Date().setUTCHours(0,0,0,0)
  const older = await f.seed(user,28,'speed-unity','normal',2,midnight-1)
  await f.seed(user,14,'speed-unity','normal',2,midnight)
  const board = (period:string) => f.request(`/api/v1/leaderboards?gameId=speed-unity&difficultyId=normal&scoringVersion=2&period=${period}`)
  assert.equal(((await board('all-time')).data.entries as {points:number}[])[0].points,28)
  assert.equal(((await board('daily')).data.entries as {points:number}[])[0].points,14)
  await f.db.prepare("UPDATE submissions SET review_status='pending-review' WHERE id=?").bind(older).run()
  assert.equal(((await board('all-time')).data.entries as {points:number}[])[0].points,14)
  await f.db.prepare("UPDATE submissions SET review_status='accepted' WHERE id=?").bind(older).run()
  assert.equal(((await board('daily')).data.entries as {points:number}[])[0].points,14)
})

test('30-day pruning preserves receipts, current bests, pending/flagged/investigation details and reversible totals', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const moderator = await f.player(true)
  const old = Date.now()-40*86400000
  const lowRun = await f.submit(user,unity(9))
  const low = String(lowRun.data.submissionId)
  await f.db.prepare('UPDATE submissions SET accepted_at = ? WHERE id = ?').bind(old,low).run()
  const hold = await f.seed(user,10,'speed-unity','normal',2,old)
  const high = await f.seed(user,14)
  const pending = await f.seed(user,280,'speed-unity','normal',2,old,'pending-review','uncapped-150')
  const flagged = await f.seed(user,280,'speed-unity','hard',2,old,'rejected','uncapped-150')
  assert.equal((await f.request('/api/v1/admin/submissions','POST',{id:hold,action:'hold-details',reason:'Investigating'},moderator)).status,200)
  const before = await statistics(f.env,user.id)
  await pruneDetails(f.env,Date.now())
  assert.equal(await statistics(f.env,user.id).then(row=>row.lifetimePoints),before.lifetimePoints)
  const row = f.db.database.prepare('SELECT record_json, payload_hash, completed_at, details_pruned_at FROM submissions WHERE id=?').get(low)!
  assert(row.details_pruned_at)
  assert(!Object.hasOwn(JSON.parse(row.record_json as string),'details'))
  assert(row.payload_hash && row.completed_at)
  const retry = await f.request('/api/v1/submissions','POST',lowRun.input,user)
  assert.equal(retry.status,200)
  assert.equal(retry.data.submissionId,low)
  assert.equal(retry.data.acceptedAt,new Date(old).toISOString())
  for (const id of [hold,high,pending,flagged]) assert.equal(f.db.database.prepare('SELECT details_pruned_at FROM submissions WHERE id=?').get(id)!.details_pruned_at,null)
  await f.db.prepare("UPDATE submissions SET review_status='hidden' WHERE id=?").bind(high).run()
  assert.equal((await statistics(f.env,user.id)).skillLevel,'12')
  await f.db.prepare("UPDATE submissions SET review_status='hidden' WHERE id=?").bind(low).run()
  assert.equal((await statistics(f.env,user.id)).lifetimePoints,'10')
  await f.db.prepare("UPDATE submissions SET review_status='accepted' WHERE id=?").bind(low).run()
  assert.equal((await statistics(f.env,user.id)).lifetimePoints,'22')
  assert.equal((await f.request('/api/v1/me','DELETE',{confirm:'delete-account'},user)).status,200)
  for (const table of ['player_profiles','player_statistics','player_bests','submissions']) assert.equal(f.db.database.prepare(`SELECT COUNT(*) n FROM ${table} WHERE player_id=?`).get(user.id)!.n,0)
  assert(f.db.database.prepare('SELECT player_id FROM deletion_receipts WHERE player_id=?').get(user.id))
})

test('wide exact lifetime sums exceed JS and SQLite single-integer ranges without capping individual scores', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const score = Number.MAX_SAFE_INTEGER
  for (let i=0;i<110;i++) await f.seed(user,score,'speed-unity','normal',2,Date.now(),'accepted','uncapped-150')
  assert.equal((await statistics(f.env,user.id)).lifetimePoints,String(BigInt(score)*110n))
  assert.equal((await statistics(f.env,user.id)).skillLevel,String(score))
  const id = f.db.database.prepare('SELECT id FROM submissions WHERE player_id=? LIMIT 1').get(user.id)!.id as string
  await f.db.prepare("UPDATE submissions SET review_status='rejected' WHERE id=?").bind(id).run()
  assert.equal((await statistics(f.env,user.id)).lifetimePoints,String(BigInt(score)*109n))
})

test('additive migration backfills existing accounts and eligible history without changing UUIDs or original scores', () => {
  const db = new LocalDatabase()
  try {
    db.database.exec(readFileSync(new URL('../migrations/0001_accounts.sql',import.meta.url),'utf8'))
    db.database.exec("INSERT INTO players VALUES ('b','Manual B',NULL,0,'active',1,2000,2000),('a','Manual A',NULL,0,'active',1,1000,1000)")
    db.database.exec(`INSERT INTO submissions VALUES ('s','ticket','a','run','speed-spam','normal',2,2.5,1000,'{"completedAt":"1970-01-01T00:00:01.000Z","details":{"inputs":10}}','hash',0,'accepted',NULL)`)
    db.database.exec(readFileSync(new URL('../migrations/0002_player_profiles.sql',import.meta.url),'utf8'))
    assert.deepEqual(db.database.prepare('SELECT player_id,account_number,username FROM player_profiles ORDER BY account_number').all().map(row=>({...row})),[{player_id:'a',account_number:1,username:'Player1'},{player_id:'b',account_number:2,username:'Player2'}])
    assert.deepEqual(db.database.prepare('SELECT id,display_name FROM players ORDER BY id').all().map(row=>({...row})),[{id:'a',display_name:'Manual A'},{id:'b',display_name:'Manual B'}])
    assert.equal(db.database.prepare('SELECT points FROM submissions').get()!.points,2.5)
    assert.deepEqual({...db.database.prepare('SELECT lifetime_games,lifetime_low,skill_units FROM player_statistics WHERE player_id=?').get('a')},{lifetime_games:1,lifetime_low:25,skill_units:25})
  } finally {db.close()}
})

test('Memory flag migration preserves original runs, pending states and totals while adding catalog entries and all flags', () => {
  const db = new LocalDatabase()
  try {
    for (const name of ['0001_accounts', '0002_player_profiles', '0003_spaced_player_names', '0004_level_rankings']) db.database.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'))
    db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('owner','Original',1000,1000)")
    const insert = db.database.prepare(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status,moderation_flag)
      VALUES (?,?,'owner',?,'speed-unity','normal',2,?,1000,'{"completedAt":"1970-01-01T00:00:01.000Z"}','original-hash',?,?,?)`)
    insert.run('one','ticket-one','run-one',81,0,'accepted',null)
    insert.run('two','ticket-two','run-two',101,1,'pending-review','uncapped-150')
    insert.run('three','ticket-three','run-three',80,1,'accepted',null)
    const columns = 'id,points,accepted_at,record_json,payload_hash,impure,review_status,moderation_flag'
    const before = db.database.prepare(`SELECT ${columns} FROM submissions ORDER BY id`).all()
    const stats = db.database.prepare('SELECT * FROM player_statistics').all()
    db.database.exec(readFileSync(new URL('../migrations/0005_memory_flags.sql', import.meta.url), 'utf8'))
    assert.deepEqual(db.database.prepare(`SELECT ${columns} FROM submissions ORDER BY id`).all(), before)
    assert.deepEqual(db.database.prepare('SELECT * FROM player_statistics').all(), stats)
    assert.deepEqual(db.database.prepare('SELECT id,run_flags FROM submissions ORDER BY id').all().map(row => [row.id, JSON.parse(String(row.run_flags))]), [['one',['suspicious']],['three',['impure']],['two',['likely-cheated','suspicious','impure']]])
    assert.equal(db.database.prepare("SELECT COUNT(*) n FROM profile_scoring WHERE game_id LIKE 'memory-%'").get()!.n, 4)
    assert.equal(db.database.prepare('PRAGMA foreign_key_check').all().length, 0)
  } finally { db.close() }
})

test('permanent numbers and compact run identities cannot be mutated, while derived reads use indexes', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const id = await f.seed(user, 14)
  assert.throws(() => f.db.database.prepare('UPDATE player_profiles SET account_number = 314 WHERE player_id = ?').run(user.id), /Permanent account identity/)
  assert.throws(() => f.db.database.prepare('UPDATE submissions SET points = 15 WHERE id = ?').run(id), /Accepted run identity/)
  assert.equal((await statistics(f.env, user.id)).lifetimePoints, '14')
  const plans = [
    ["SELECT player_id FROM player_profiles WHERE username >= 'player' COLLATE NOCASE AND username < 'playerz' COLLATE NOCASE ORDER BY username COLLATE NOCASE LIMIT 20", /SEARCH player_profiles USING INDEX/],
    ['SELECT player_id FROM player_statistics WHERE public_ranked = 1 AND skill_units > 0 ORDER BY skill_units DESC, first_eligible_at ASC, player_id ASC LIMIT 50', /USING COVERING INDEX statistics_skill/],
    ["SELECT submission_id FROM player_bests WHERE game_id = 'speed-unity' AND difficulty_id = 'normal' AND scoring_version = 2 AND period = 'all-time' AND period_start = 0 ORDER BY points_units DESC, accepted_at, submission_id LIMIT 50", /USING COVERING INDEX bests_board/],
    ["SELECT SUM(b.points_units) FROM player_bests b JOIN profile_scoring c ON c.game_id = b.game_id AND c.scoring_version = b.scoring_version WHERE b.player_id = 'id' AND b.period = 'all-time'", /USING COVERING INDEX bests_all_time/],
  ] as const
  for (const [sql, index] of plans) assert.match(f.db.database.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map(row => row.detail).join('\n'), index)
})

test('eligible compact ledger independently rebuilds exact aggregates after pruning and repeated moderation', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const ids: string[] = []
  for (let i = 0; i < 40; i++) ids.push(await f.seed(user, i / 10, 'speed-spam', i % 2 ? 'normal' : 'hard', i % 3 ? 2 : 1,
    Date.now() - 40 * 86400000 + i, i % 4 ? 'accepted' : 'pending-review'))
  async function compare() {
    const rows = f.db.database.prepare("SELECT game_id, difficulty_id, scoring_version, CAST(points_units AS TEXT) units FROM submissions WHERE player_id = ? AND review_status = 'accepted'").all(user.id)
    const games = new Map<string, bigint>()
    const difficulties = new Map<string, bigint>()
    let lifetime = 0n
    for (const row of rows) {
      const units = BigInt(row.units as string)
      lifetime += units
      if (row.scoring_version !== onlineGames.find(game => game.metadata.id === row.game_id)?.metadata.scoringVersion) continue
      const game = row.game_id as string
      const pair = `${game}:${row.difficulty_id}`
      if (!games.has(game) || units > games.get(game)!) games.set(game, units)
      if (!difficulties.has(pair) || units > difficulties.get(pair)!) difficulties.set(pair, units)
    }
    const stats = await statistics(f.env, user.id)
    const decimal = (units: bigint) => `${units / 10n}${units % 10n ? `.${units % 10n}` : ''}`
    assert.equal(stats.lifetimeGames, String(rows.length))
    assert.equal(stats.lifetimePoints, decimal(lifetime))
    assert.equal(stats.skillLevel, decimal([...games.values()].reduce((sum, value) => sum + value, 0n)))
    assert.equal(stats.extendedSkillLevel, decimal([...difficulties.values()].reduce((sum, value) => sum + value, 0n)))
  }
  await compare()
  await pruneDetails(f.env, Date.now())
  assert.ok(f.db.database.prepare('SELECT COUNT(*) n FROM submissions WHERE details_pruned_at IS NOT NULL').get()!.n as number > 0)
  for (const [i, id] of ids.entries()) {
    await f.db.prepare('UPDATE submissions SET review_status = ? WHERE id = ?').bind(i % 2 ? 'hidden' : 'accepted', id).run()
    await compare()
  }
  for (const id of ids) {
    await f.db.prepare("UPDATE submissions SET review_status = 'accepted' WHERE id = ?").bind(id).run()
    await compare()
  }
})

test('spaced default-name migration preserves custom capitalization, account numbers and allocation high-water', () => {
  const db = new LocalDatabase()
  try {
    for (const name of ['0001_accounts.sql','0002_player_profiles.sql']) db.database.exec(readFileSync(new URL(`../migrations/${name}`,import.meta.url),'utf8'))
    db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES('one','Discord One',1,1),('two','Discord Two',2,2)")
    db.database.exec("UPDATE player_profiles SET username='Piemanray314',username_changed_at=123 WHERE player_id='two'")
    db.database.exec(readFileSync(new URL('../migrations/0003_spaced_player_names.sql',import.meta.url),'utf8'))
    assert.deepEqual(db.database.prepare('SELECT player_id,account_number,username,username_changed_at FROM player_profiles ORDER BY account_number').all().map(row=>({...row})),[
      {player_id:'one',account_number:1,username:'Player 1',username_changed_at:null},
      {player_id:'two',account_number:2,username:'Piemanray314',username_changed_at:123},
    ])
    db.database.exec("DELETE FROM players WHERE id='two'; INSERT INTO players(id,display_name,created_at,updated_at) VALUES('three','Discord Three',3,3)")
    assert.deepEqual({...db.database.prepare("SELECT account_number,username FROM player_profiles WHERE player_id='three'").get()},{account_number:3,username:'Player 3'})
    assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(),[])
  } finally { db.close() }
})

import { evidenceFixture } from './evidenceFixture.ts'
// Exercises workerd and local D1 only, using disposable synthetic players.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { hash, randomToken } from '../worker/security.ts'
import { tabAuthenticationProof } from '../worker/tabAuthentication.ts'
import { unityScore } from '../src/games/speed/unity/logic.ts'
import { minimumRunDuration } from '../worker/runDuration.ts'
import type { RunRecord } from '../src/types/records.ts'
import { AUTHORIZATION_VERSION } from '../src/data/rankedAuthorization.ts'
import type { Player } from '../src/types/online.ts'

assert.match(readFileSync('wrangler.local.jsonc', 'utf8'), /00000000-0000-0000-0000-000000000000/)
const origin = 'http://localhost:5173'
const base = 'http://localhost:8787'
const site = await fetch(`${base}/`)
assert.equal(site.status, 200)
const html = await site.text()
assert.ok(html.includes('<div id="root"></div>'))
const asset = /src="([^"]+\.js)"/.exec(html)?.[1]
assert.ok(asset, 'Site HTML must retain its built frontend entry')
assert.equal((await fetch(new URL(asset, base))).status, 200)
const now = Date.now()
const users = await Promise.all([false, true, false, false, false, false, false].map(async moderator => {
  const id = crypto.randomUUID()
  const token = randomToken()
  const csrf = randomToken()
  return { id, token, csrf, moderator, tokenHash: await hash(token), reauth: await tabAuthenticationProof(await hash(token), now) }
}))
const sql = users.map(user => `
  INSERT INTO players(id, display_name, created_at, updated_at) VALUES ('${user.id}', 'Disposable smoke player', ${now}, ${now});
  INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at)
    VALUES ('${user.tokenHash}', '${user.id}', '${user.csrf}', ${now}, ${now}, ${now + 604800000}, ${now});
  INSERT INTO player_identities(id,player_id,provider_key,provider_subject,linked_at) VALUES ('${crypto.randomUUID()}', '${user.id}', 'discord', '${user.moderator ? 'local-moderator-fixture' : user.id}', ${now});
`).join('\n')
const sqlPath = resolve('.wrangler/local-smoke.sql')
mkdirSync('.wrangler', { recursive: true })
writeFileSync(sqlPath, sql)
try {
  execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'pieman-olympics-local', '--local', '--config', 'wrangler.local.jsonc', '--file', sqlPath], {
    stdio: 'pipe', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', XDG_CONFIG_HOME: resolve('.wrangler/config'), WRANGLER_LOG_PATH: resolve('.wrangler/logs') },
  })
} finally { unlinkSync(sqlPath) }

async function request(path: string, method = 'GET', value?: unknown, user = users[0]) {
  if (path === '/api/v1/runs') value = { authorizationVersion: AUTHORIZATION_VERSION, antiCheatVersion: 1, ...value as object }
  const response = await fetch(`${base}${path}`, { method, headers: {
    Origin: origin, Cookie: `po_local_session=${user.token}`, 'X-CSRF-Token': user.csrf, 'X-Reauthentication-Token': user.reauth, 'Content-Type': 'application/json',
  }, ...(value === undefined ? {} : { body: JSON.stringify(value) }) })
  const data = await response.json() as Record<string, unknown>
  assert.ok(response.ok, `Local API ${method} ${path}: ${response.status} ${JSON.stringify(data)}`)
  return data
}
function ageTicket(ticketId: unknown, elapsedMs: number, policy = 0) {
  // Backdate only this isolated synthetic ticket, avoiding a 40-second wait
  // for each integration fixture while preserving the production API rules.
  assert.match(String(ticketId), /^[a-f0-9-]{36}$/)
  writeFileSync(sqlPath, `UPDATE run_tickets SET anti_cheat_version = ${policy}, issued_at = ${Date.now() - elapsedMs - 10} WHERE id = '${ticketId}';`)
  try {
    execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'pieman-olympics-local', '--local', '--config', 'wrangler.local.jsonc', '--file', sqlPath], {
      stdio: 'pipe', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', XDG_CONFIG_HOME: resolve('.wrangler/config'), WRANGLER_LOG_PATH: resolve('.wrangler/logs') },
    })
  } finally { unlinkSync(sqlPath) }
}
const board = '/api/v1/leaderboards?gameId=speed-unity&difficultyId=normal&scoringVersion=2&period=all-time'
try {
  const me = async () => (await request('/api/v1/me')).player as Player
  const fresh = await me()
  assert.equal(fresh.id, users[0].id)
  assert.equal(fresh.username, `Player ${fresh.accountNumber}`)
  assert.equal(fresh.statistics.lifetimeGames, '0')
  const username = `local_${crypto.randomUUID().replaceAll('-', '').slice(0, 14)}`
  await request('/api/v1/me/username', 'PATCH', { username })
  assert.equal((await me()).accountNumber, fresh.accountNumber)
  assert.equal((await me()).username, username)
  assert.ok((await me()).usernameNextChangeAt! > Date.now())
  assert.ok(((await request(`/api/v1/players?query=${username.toUpperCase()}`)).players as { id: string }[]).some(player => player.id === users[0].id))
  async function input(boards: number) {
    const ticket = await request('/api/v1/runs', 'POST', { gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2, authorizationVersion: AUTHORIZATION_VERSION })
    assert.equal(ticket.authorizationVersion, 1)
    const claimInput = { ticketId: ticket.ticketId }
    const claims = await Promise.all(Array.from({ length: 4 }, () => request('/api/v1/runs/claim', 'POST', claimInput)))
    assert.equal(new Set(claims.map(c => c.claimedAt)).size, 1)
    const premature = await fetch(`${base}/api/v1/submissions`, { method: 'POST', headers: {
      Origin: origin, Cookie: `po_local_session=${users[0].token}`, 'X-CSRF-Token': users[0].csrf, 'Content-Type': 'application/json',
    }, body: JSON.stringify({ ticketId: ticket.ticketId, record: {
      runId: crypto.randomUUID(), gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2,
      completedAt: new Date().toISOString(), score: unityScore(boards, 'normal', 2),
      details: { boardsCompleted: boards, squaresToggled: boards * 100, durationMs: 40000 },
    } }) })
    assert.equal(premature.status, 400)
    assert.match(String((await premature.json() as { error: string }).error), /minimum possible duration/)
    ageTicket(ticket.ticketId, 40000)
    return { ticketId: ticket.ticketId, record: {
      runId: crypto.randomUUID(), gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2,
      completedAt: new Date().toISOString(), score: unityScore(boards, 'normal', 2),
      details: { boardsCompleted: boards, squaresToggled: boards * 100, durationMs: 40000 },
    } }
  }
  await request('/api/v1/submissions', 'POST', await input(10))
  await request('/api/v1/submissions', 'POST', await input(0))
  assert.equal((await me()).statistics.lifetimeGames, '2')
  assert.equal((await me()).statistics.lifetimePoints, '14')
  assert.equal((await me()).statistics.skillLevel, '14')
  const libraryQuery = (best: { score: number; difficultyId: string } | null) => '/api/v1/library?games=' + encodeURIComponent(JSON.stringify([{ gameId: 'speed-unity', scoringVersion: 2, best }]))
  const accountBest = await request(libraryQuery(null))
  assert.equal(accountBest.playerId, users[0].id)
  assert.deepEqual(accountBest.bests, [{ gameId: 'speed-unity', best: { score: 14, difficultyId: 'normal' } }])
  const combinedBest = await request(libraryQuery({ score: 17, difficultyId: 'hard' }))
  assert.deepEqual(combinedBest.bests, [{ gameId: 'speed-unity', best: { score: 17, difficultyId: 'hard' } }])
  const expectedComparison = await request('/api/v1/game-percentiles?scores=' + encodeURIComponent(JSON.stringify([{ gameId: 'speed-unity', score: 17 }])))
  assert.deepEqual(combinedBest.percentiles, expectedComparison.percentiles)
  const guestBest = await (await fetch(base + libraryQuery(null))).json()
  assert.deepEqual(guestBest, { playerId: null, bests: [{ gameId: 'speed-unity', best: null }], percentiles: [] })
  assert.equal((await me()).statistics.skillLevel, '14')
  const high = await input(200)
  const retries = await Promise.all(Array.from({ length: 6 }, () => request('/api/v1/submissions', 'POST', high)))
  assert.equal(new Set(retries.map(row => row.submissionId)).size, 1)
  assert.equal(new Set(retries.map(row => row.acceptedAt)).size, 1)
  assert.ok(retries.every(row => row.status === 'accepted'))
  assert.equal((await me()).statistics.lifetimeGames, '3')
  const ownEntry = async () => ((await request(board)).entries as { player: { id: string }; points: number; acceptedAt: string; tags: string[] }[]).find(row => row.player.id === users[0].id)!
  assert.equal((await ownEntry()).points, 280)
  await request('/api/v1/admin/submissions', 'POST', { id: retries[0].submissionId, action: 'approve', reason: 'Disposable local test' }, users[1])
  assert.equal((await ownEntry()).points, 280)
  assert.equal((await ownEntry()).acceptedAt, retries[0].acceptedAt)
  assert.deepEqual((await ownEntry()).tags, ['likely-cheated', 'suspicious'])
  assert.equal((await me()).statistics.lifetimeGames, '3')
  assert.equal((await me()).statistics.lifetimePoints, '294')
  assert.equal((await me()).statistics.skillLevel, '280')
  await request('/api/v1/admin/submissions', 'POST', { id: retries[0].submissionId, action: 'mark-clean', reason: 'Disposable clean review' }, users[1])
  assert.deepEqual((await ownEntry()).tags, [])
  assert.equal((await me()).statistics.lifetimePoints, '294')
  await request('/api/v1/admin/submissions', 'POST', { id: retries[0].submissionId, action: 'restore-flags', reason: 'Disposable tag restoration' }, users[1])
  assert.deepEqual((await ownEntry()).tags, ['likely-cheated', 'suspicious'])
  const unconfirmed = await fetch(base + '/api/v1/admin/submissions', { method: 'POST', headers: {
    Origin: origin, Cookie: `po_local_session=${users[1].token}`, 'X-CSRF-Token': users[1].csrf, 'Content-Type': 'application/json',
  }, body: JSON.stringify({ id: retries[0].submissionId, action: 'delete-score', reason: 'Missing confirmation' }) })
  assert.equal(unconfirmed.status, 400)
  assert.equal((await ownEntry()).points, 280)
  assert.equal((await request('/api/v1/submissions', 'POST', high)).status, 'accepted')
  await request('/api/v1/admin/submissions', 'POST', { id: retries[0].submissionId, action: 'delete-score', confirm: 'delete-score', reason: 'Disposable local test' }, users[1])
  assert.equal((await ownEntry()).points, 14)
  assert.equal((await me()).statistics.lifetimeGames, '2')
  assert.equal((await me()).statistics.lifetimePoints, '14')
  assert.equal((await me()).statistics.level, '1')
  assert.ok((await me()).statistics.skillRank)
  let memoryPoints = 0
  for (const name of ['numbers', 'position', 'grid', 'absolution']) {
    const logic = await import(new URL(`../src/games/memory/${name}/logic.ts`, import.meta.url).href)
    const records = await import(new URL(`../src/games/memory/${name}/records.ts`, import.meta.url).href)
    for (const difficulty of ['normal', 'hard', 'pieman']) {
      let state = logic.transition({ ...logic.initialState, difficulty }, { type: 'start', now: 0, area: { width: 1.5, height: 1 } })
      if (name === 'numbers') {
        const deadline = difficulty === 'normal' ? 13000 : 16000
        state = logic.transition(state, { type: 'answer', now: deadline - 1, value: state.numbers[state.selected] })
        state = logic.transition(state, { type: 'tick', now: deadline })
        assert.equal(state.automaticRounds, 1)
        state = logic.transition(state, { type: 'tick', now: deadline + logic.exposureMs(1, difficulty) * (difficulty === 'normal' ? 1 : 2) + 10000 })
      }
      if (name === 'position') {
        state = logic.transition(state, { type: 'recall', now: 1 })
        state.targets.forEach((point: unknown, i: number) => { state = logic.transition(state, { type: 'input', now: i + 2, point }) })
        state = logic.transition(state, { type: 'continue', now: 100 })
      }
      if (name === 'grid') {
        state = logic.transition(state, { type: 'tick', now: 3000 })
        const wrong = Array.from({ length: 16 }, (_, i) => i).filter(i => !state.targets.includes(i)).slice(0, 3)
        wrong.forEach((cell, i) => { state = logic.transition(state, { type: 'input', now: 3100 + i, cell, board: 0 }) })
        state = logic.transition(state, { type: 'continue', now: 3200 })
      }
      if (name === 'absolution') {
        state = logic.transition(state, { type: 'recall', now: 10000, random: () => 0 })
        for (let cell = 0; cell < state.tiles.length; cell++) state = logic.transition(state, { type: 'input', now: 11000 + cell, cell, target: cell, random: () => 0 })
      }
      const record = { ...records.result(state), runId: crypto.randomUUID(), completedAt: new Date().toISOString(), impure: true }
      assert(records.validateRecord(record), `${name}/${difficulty}`)
      const ticket = await request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: difficulty, scoringVersion: record.scoringVersion })
      await request('/api/v1/runs/claim', 'POST', { ticketId: ticket.ticketId })
      ageTicket(ticket.ticketId, minimumRunDuration(record as RunRecord))
      const result = await request('/api/v1/submissions', 'POST', { ticketId: ticket.ticketId, record })
      assert.equal(result.status, 'accepted')
      const memoryBoard = await request(`/api/v1/leaderboards?gameId=${record.gameId}&difficultyId=${difficulty}&scoringVersion=${record.scoringVersion}`)
      assert.deepEqual((memoryBoard.entries as { tags: string[] }[])[0].tags, ['impure'])
      memoryPoints += record.score
    }
  }
  for (const name of ['jumble', 'cups', 'counting']) {
    const logic = await import(new URL(`../src/games/focus/${name}/logic.ts`, import.meta.url).href)
    const records = await import(new URL(`../src/games/focus/${name}/records.ts`, import.meta.url).href)
    for (const difficulty of ['normal', 'hard', 'pieman']) {
      let state = logic.transition({ ...logic.initialState, difficulty }, { type: 'start', now: 0 })
      if (name === 'jumble') {
        state = logic.transition(state, { type: 'input', now: 4000, id: difficulty === 'normal' ? 1 : 2, round: 0 })
        state = logic.transition(state, { type: 'tick', now: 5000 })
      } else if (name === 'cups') {
        state = logic.transition(state, { type: 'tick', now: 100000 })
        const target = state.asked === 'gray' ? state.gray : state.red
        state = logic.transition(state, { type: 'input', now: 100001, id: target === 0 ? 1 : 0, round: 0 })
        state = logic.transition(state, { type: 'tick', now: 101251 })
      } else {
        state = logic.transition(state, { type: 'answer', value: state.correct, now: 3000 })
        state = logic.transition(state, { type: 'tick', now: 8000 })
        assert.equal(state.cleared, 1)
        assert.equal(state.automaticRounds, 1)
        state = logic.transition(state, { type: 'tick', now: 16000 })
      }
      const record = { ...records.result(state), runId: crypto.randomUUID(), completedAt: new Date().toISOString(), impure: true }
      assert(records.validateRecord(record), `${name}/${difficulty}`)
      const ticket = await request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: difficulty, scoringVersion: record.scoringVersion }, users[1])
      await request('/api/v1/runs/claim', 'POST', { ticketId: ticket.ticketId }, users[1])
      ageTicket(ticket.ticketId, minimumRunDuration(record as RunRecord))
      const input = { ticketId: ticket.ticketId, record }
      const saved = await request('/api/v1/submissions', 'POST', input, users[1])
      assert.equal(saved.status, 'accepted')
      assert.deepEqual(await request('/api/v1/submissions', 'POST', input, users[1]), saved)
      const board = await request(`/api/v1/leaderboards?gameId=${record.gameId}&difficultyId=${difficulty}&scoringVersion=${record.scoringVersion}`)
      assert.deepEqual((board.entries as { tags: string[] }[])[0].tags, ['impure'])
    }
  }
  assert.equal((await me()).statistics.lifetimeGames, '14')
  assert.equal(((await request('/api/v1/me', 'GET', undefined, users[1])).player as Player).statistics.lifetimeGames, '9')
  const comparison = await request('/api/v1/game-percentiles?scores=' + encodeURIComponent(JSON.stringify([{ gameId: 'focus-counting', score: 6 }])))
  assert.deepEqual(comparison.percentiles, [{ gameId: 'focus-counting', total: 1, above: 0, tied: 1 }])
  assert.equal(Number((await me()).statistics.lifetimePoints), Math.round((14 + memoryPoints) * 10) / 10)
  for (const name of ['imposter', 'replicate', 'lightness', 'mixing']) {
    const logic = await import(new URL(`../src/games/color/${name}/logic.ts`, import.meta.url).href)
    const records = await import(new URL(`../src/games/color/${name}/records.ts`, import.meta.url).href)
    for (const difficulty of ['normal', 'hard', 'pieman']) {
      let state = logic.transition(logic.initialState(difficulty), { type: 'start', now: 0 }, () => 0.5)
      if (name === 'imposter') {
        if (difficulty === 'normal') state = { ...state, cleared: 200, identified: 200, board: logic.generateBoard(difficulty, 200, 201, () => 0.5) }
        state = logic.transition(state, { type: 'tick', now: 30000 })
      } else {
        let now = 0
        for (let round = 0; round < 5; round++) {
          now += name === 'replicate' ? difficulty === 'normal' ? 3000 : 4000 : 1
          if (name === 'replicate' && difficulty === 'pieman') {
            state = logic.transition(state, { type: 'tick', now })
            state = logic.transition(state, { type: 'toggle', round, now })
            const original = state.controls.rgb[1]
            state = logic.transition(state, { type: 'begin', index: 1, round, now })
            state = logic.transition(state, { type: 'adjust', index: 1, value: 0, round, now })
            state = logic.transition(state, { type: 'adjust', index: 1, value: original, round, now })
            state = logic.transition(state, { type: 'commit', index: 1, round, now })
          }
          state = logic.transition(state, { type: 'submit', round, now }, () => 0.5)
          state = logic.transition(state, { type: 'continue', round, now }, () => 0.5)
        }
      }
      const record = { ...records.result(state), runId: crypto.randomUUID(), completedAt: new Date().toISOString(), impure: true }
      assert(records.validateRecord(record), `${name}/${difficulty}`)
      const ticket = await request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: difficulty, scoringVersion: record.scoringVersion }, users[2])
      await request('/api/v1/runs/claim', 'POST', { ticketId: ticket.ticketId }, users[2])
      ageTicket(ticket.ticketId, minimumRunDuration(record as RunRecord))
      const input = { ticketId: ticket.ticketId, record }
      const saved = await request('/api/v1/submissions', 'POST', input, users[2])
      assert.equal(saved.status, 'accepted')
      assert.deepEqual(await request('/api/v1/submissions', 'POST', input, users[2]), saved)
      const colorBoard = await request(`/api/v1/leaderboards?gameId=${record.gameId}&difficultyId=${difficulty}&scoringVersion=${record.scoringVersion}`)
      const entry = (colorBoard.entries as { player: { id: string }; tags: string[] }[]).find(row => row.player.id === users[2].id)!
      assert.deepEqual(entry.tags, name === 'imposter' && difficulty === 'normal' ? ['likely-cheated', 'suspicious', 'impure'] : ['impure'])
    }
  }
  assert.equal(((await request('/api/v1/me', 'GET', undefined, users[2])).player as Player).statistics.lifetimeGames, '12')
  process.stdout.write('Local workerd/D1 smoke passed: numbered accounts, username search/cooldown, zero-point lifetime runs, atomic retries, accepted flagged scores, original timestamps, moderation fallback and aggregates.\n')
  process.stdout.write('All twelve Memory game/difficulty submissions, flags, boards and lifetime aggregates passed against native local D1.\n')
  process.stdout.write('All nine Focus game/difficulty submissions, idempotent retries and public boards passed against native local D1.\n')
  process.stdout.write('All twelve Color game/difficulty submissions, informational flags, idempotent retries and public boards passed against native local D1.\n')
  const evidenceGames = ['speed/match-remove', 'speed/spam', 'speed/rotation', 'speed/alternate', 'speed/compare', 'aim/speed-aim', 'aim/precision', 'aim/range', 'aim/tracking', 'memory/numbers', 'memory/position', 'memory/grid', 'memory/absolution', 'focus/cups', 'color/imposter', 'timing/basic', 'timing/stopwatch', 'timing/metronome']
  for (const [i, game] of evidenceGames.entries()) {
    const user = users[3 + i % 4]
    for (const difficulty of ['normal', 'hard', 'pieman']) {
      const { record } = await evidenceFixture(game, difficulty)
      const ticket = await request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: difficulty, scoringVersion: record.scoringVersion }, user)
      await request('/api/v1/runs/claim', 'POST', { ticketId: ticket.ticketId }, user)
      ageTicket(ticket.ticketId, minimumRunDuration(record), 1)
      const input = { ticketId: ticket.ticketId, record }
      const receipt = await request('/api/v1/submissions', 'POST', input, user)
      assert.equal(receipt.status, 'accepted')
      assert.deepEqual(await request('/api/v1/submissions', 'POST', input, user), receipt)
    }
  }
  process.stdout.write('All 54 current-policy evidence submissions and receipt retries passed against native workerd/D1.\n')
  const activity = await request('/api/v1/activity') as { runs: { id: string; gameRank: number }[]; records: { id: string; gameRank: number }[] }
  assert.equal(activity.runs.length, 10)
  assert.equal(activity.records.length, 10)
  assert(activity.records.every(row => row.gameRank === 1))
  assert.equal(new Set(activity.runs.map(row => row.id)).size, 10)
  process.stdout.write('Home activity feeds, achievement snapshots and ten-row limits passed against native local D1.\n')
} finally {
  for (const user of users) await request('/api/v1/me', 'DELETE', { confirm: 'delete-account' }, user)
  for (const user of users) assert.equal((await fetch(`${base}/api/v1/players/${user.id}`)).status, 404)
  process.stdout.write('Disposable local accounts and their public profiles removed successfully.\n')
}

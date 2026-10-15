// Disposable, loopback-only browser test server. Never used by the Worker entry.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { resolve, extname, sep } from 'node:path'
import { LocalDatabase } from './sqlite.ts'
import { applyMigrations } from './migrations.ts'
import { createWorker } from '../worker/index.ts'
import { canonical, hash } from '../worker/security.ts'
import { submissionFlags } from '../worker/games.ts'
import type { Env } from '../worker/platform.ts'

const database = new LocalDatabase()
applyMigrations(database.database)
if (process.env.PO_TEST_PHYSICS === 'true') {
  const { seedPhysicsReplayBrowserFixture } = await import('./physicsReplayBrowserFixture.ts')
  await seedPhysicsReplayBrowserFixture(database)
}
const now = Date.now()
const player = crypto.randomUUID()
await database.prepare('INSERT INTO players(id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(player, 'Local Test Player', now, now).run()
await database.prepare('INSERT INTO player_identities(id, player_id, provider_key, provider_subject, linked_at) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), player, 'discord', 'local-moderator-fixture', now).run()
for (const [boards, points, status] of [[10, 14, 'accepted'], [200, 280, 'pending-review'], [100, 140, 'accepted']] as const) {
  const id = crypto.randomUUID()
  const record = { runId: crypto.randomUUID(), gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2, score: points, completedAt: new Date(now).toISOString(), impure: boards === 100, details: { boardsCompleted: boards, squaresToggled: boards * 100, durationMs: 40000 } }
  const raw = canonical(record)
  await database.prepare(`INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at, record_json, payload_hash, impure, review_status, moderation_flag, run_flags)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, crypto.randomUUID(), player, record.runId, record.gameId, record.difficultyId, 2, points, now, raw, await hash(raw), record.impure ? 1 : 0, status, status === 'pending-review' ? 'uncapped-150' : null, JSON.stringify(submissionFlags(record))).run()
}
await database.prepare("INSERT INTO moderation_actions(id,target_player_id,action,reason,created_at) VALUES (?,?,'likely-cheated-attempt',?,?)")
  .bind(crypto.randomUUID(), player, canonical({ gameId: 'memory-grid', difficultyId: 'normal', score: -1, flags: ['likely-cheated'] }), now).run()
if (process.env.PO_TEST_LIBRARY === 'true') {
  const other = crypto.randomUUID()
  await database.prepare('INSERT INTO players(id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(other, 'Synthetic comparison player', now, now).run()
  for (const [owner, gameId, points] of [[player, 'memory-position', 0], [other, 'memory-position', 25], [player, 'memory-absolution', 75]] as const) {
    const id = crypto.randomUUID()
    const record = { runId: crypto.randomUUID(), gameId, difficultyId: 'normal', scoringVersion: 3, completedAt: new Date(now).toISOString(), score: points }
    const raw = canonical(record)
    await database.prepare(`INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at, record_json, payload_hash, impure, review_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'accepted')`)
      .bind(id, crypto.randomUUID(), owner, record.runId, record.gameId, 'normal', 3, points, now, raw, await hash(raw)).run()
  }
}
// Optional population for pagination/search/layout checks, entirely synthetic.
if (process.env.PO_TEST_RANKINGS === 'true') {
  for (let i = 1; i <= 40; i++) {
    const id = crypto.randomUUID()
    await database.prepare('INSERT INTO players(id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(id, 'Synthetic Player', now+i, now+i).run()
    if (process.env.PO_TEST_LONG_NAMES === 'true' && (i === 1 || i === 11)) {
      // Current 20-character names and preserved longer legacy names on different pages.
      const username = i === 1 ? 'Long_LeaderboardName' : `Legacy_${'W'.repeat(25)}`
      await database.prepare('UPDATE player_profiles SET username = ? WHERE player_id = ?').bind(username, id).run()
    }
    const boards = 41-i
    const record = { runId: crypto.randomUUID(), gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2, score: Number((boards*1.4).toFixed(1)), completedAt: new Date(now+i).toISOString(), details: { boardsCompleted: boards, squaresToggled: boards*100, durationMs: 40000 } }
    const raw = canonical(record)
    await database.prepare(`INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at, record_json, payload_hash, impure, review_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'accepted')`)
      .bind(crypto.randomUUID(), crypto.randomUUID(), id, record.runId, record.gameId, record.difficultyId, 2, record.score, now+i, raw, await hash(raw)).run()
  }
}
const root = resolve('dist')
if (process.env.PO_TEST_ACTIVITY === 'true') {
  for (let i = 0; i < 13; i++) {
    const id = crypto.randomUUID()
    const record = { runId: crypto.randomUUID(), gameId: 'speed-unique', difficultyId: i % 2 ? 'hard' : 'normal', scoringVersion: 2, score: i, completedAt: new Date(now + i).toISOString() }
    const raw = canonical(record)
    await database.prepare(`INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at, record_json, payload_hash, impure, review_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'accepted')`)
      .bind(id, crypto.randomUUID(), player, record.runId, record.gameId, record.difficultyId, 2, i, now + i, raw, await hash(raw)).run()
  }
  await database.prepare('UPDATE player_profiles SET username = ? WHERE player_id = ?').bind('Recent_RecordsPlayer', player).run()
}
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' }
const port = Number(process.env.PO_TEST_PORT ?? 8790)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid browser fixture port')
const env: Env = { APP_ENV: 'local', DB: database, PUBLIC_ORIGIN: `http://localhost:${port}`, LOCAL_DEVELOPMENT: 'true', SUBMISSIONS_ENABLED: 'true', ASSETS: {
  async fetch(request) {
    const pathname = new URL(request.url).pathname
    const file = resolve(root, pathname === '/' ? 'index.html' : `.${pathname}`)
    if (!file.startsWith(`${root}${sep}`)) return new Response('Not found', { status: 404 })
    try { return new Response(readFileSync(file), { headers: { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' } }) }
    catch { return new Response('Not found', { status: 404 }) }
  },
} }
const worker = createWorker({ discord: {
  authorizationUrl: (state, callback) => `${callback}?state=${state}&code=fixture`,
  identify: async () => ({ subject: 'local-moderator-fixture', username: 'discord_fixture', displayName: 'Local Test Player', avatarUrl: null }),
} })
const server = createServer(async (request, response) => {
  try {
    if (process.env.PO_TEST_REQUEST_LOG === 'true' && request.url?.startsWith('/api/')) process.stdout.write(`Fixture request: ${request.method} ${request.url.split('?')[0]}\n`)
    // Reproduce an empty/intercepted legacy feed without changing real Worker responses.
    if (process.env.PO_TEST_EMPTY_ACTIVITY === 'true' && request.method === 'GET' && request.url === '/api/v1/activity') {
      response.writeHead(204)
      response.end()
      return
    }
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const input = new Request(`${env.PUBLIC_ORIGIN}${request.url}`, {
      method: request.method, headers: request.headers as HeadersInit,
      ...(['GET', 'HEAD'].includes(request.method ?? 'GET') ? {} : { body: Buffer.concat(chunks) }),
    })
    const output = await worker.fetch(input, env)
    response.statusCode = output.status
    for (const [name, value] of output.headers) if (name !== 'set-cookie') response.setHeader(name, value)
    const cookies = output.headers.getSetCookie()
    if (cookies.length) response.setHeader('Set-Cookie', cookies)
    response.end(Buffer.from(await output.arrayBuffer()))
  } catch {
    response.writeHead(500)
    response.end('Local fixture failed')
  }
})
server.listen(port, 'localhost', () => process.stdout.write(`Disposable browser fixture ready at http://localhost:${port} (mock OAuth, in-memory database)\n`))
process.on('SIGINT', () => server.close(() => {
  database.close()
  process.exit(0)
}))

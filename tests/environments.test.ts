import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync } from 'node:fs'
import { loadConfigs, remoteArguments, validateBranch, validateConfigs } from '../tooling/environments.ts'
import { createWorker } from '../worker/index.ts'
import type { Env } from '../worker/platform.ts'

function readyConfigs() {
  return loadConfigs()
}

test('Discord announcement configs require distinct environment pins and never inline webhook secrets', () => {
  const configs = loadConfigs()
  configs.staging.vars!.RECORD_ANNOUNCEMENTS_ENABLED = 'true'
  configs.staging.vars!.DISCORD_RECORD_WEBHOOK_ID = ''
  assert.throws(() => validateConfigs(configs), /pin the approved/)
  configs.staging.vars!.DISCORD_RECORD_WEBHOOK_ID = '111111111111111111'
  validateConfigs(configs)
  configs.production.vars!.DISCORD_RECORD_WEBHOOK_ID = '111111111111111111'
  assert.throws(() => validateConfigs(configs), /separate Discord webhook/)
  configs.production.vars!.DISCORD_RECORD_WEBHOOK_ID = '222222222222222222'
  configs.staging.vars!.DISCORD_RECORD_WEBHOOK_URL = 'must-never-be-inline'
  assert.throws(() => validateConfigs(configs))
})

test('checked-in environments isolate previews and retain the production identity/domain', () => {
  validateConfigs(loadConfigs())
  for (const name of ['wrangler.json', 'wrangler.jsonc', 'wrangler.toml']) {
    assert.equal(existsSync(name), false, 'Do not silently replace current default Git deployment configuration')
  }
  const incomplete = loadConfigs()
  incomplete.staging.account_id = 'REPLACE_WITH_CLOUDFLARE_ACCOUNT_ID'
  assert.throws(() => validateConfigs(incomplete, 'staging'), /fill in approved resource/)
  incomplete.staging.account_id = loadConfigs().staging.account_id
  incomplete.production.d1_databases![0].database_id = 'REPLACE_WITH_PRODUCTION_D1_ID'
  assert.throws(() => validateConfigs(incomplete, 'production'), /fill in approved resource/)
  validateConfigs(readyConfigs(), 'staging')
  validateConfigs(readyConfigs(), 'production')
})

test('remote validation rejects shared D1, wrong domains, local security and preview bindings', () => {
  let configs = readyConfigs()
  configs.staging.d1_databases![0].database_id = configs.production.d1_databases![0].database_id
  assert.throws(() => validateConfigs(configs, 'staging'), /different databases/)
  configs = readyConfigs()
  configs.staging.vars!.PUBLIC_ORIGIN = configs.production.vars!.PUBLIC_ORIGIN
  assert.throws(() => validateConfigs(configs, 'staging'))
  configs = readyConfigs()
  configs.production.vars!.LOCAL_DEVELOPMENT = 'true'
  assert.throws(() => validateConfigs(configs, 'production'))
  configs = readyConfigs()
  configs.production.previews.d1_databases = configs.production.d1_databases
  assert.throws(() => validateConfigs(configs), /no backend bindings/)
  configs = readyConfigs()
  configs.preview.main = 'worker/index.ts'
  assert.throws(() => validateConfigs(configs), /static assets only/)
  configs = readyConfigs()
  configs.staging.vars!.DISCORD_CLIENT_SECRET = 'must-not-be-inline'
  assert.throws(() => validateConfigs(configs))
  configs = readyConfigs()
  configs.staging.routes = configs.production.routes
  assert.throws(() => validateConfigs(configs), /must not claim/)
})

test('remote branch guard allows dev staging and main production only', () => {
  validateBranch('staging', 'dev')
  validateBranch('production', 'main')
  for (const branch of ['dev', 'main', '', 'HEAD', 'feature/test']) {
    if (branch !== 'dev') assert.throws(() => validateBranch('staging', branch), /Wrong branch/)
    if (branch !== 'main') assert.throws(() => validateBranch('production', branch), /Wrong branch/)
  }
})

test('remote commands select the explicit target and reject deployment from another branch or account', () => {
  const configs = readyConfigs()
  assert.deepEqual(remoteArguments(configs, 'staging', 'deploy', 'dev'), ['deploy', '--config', 'wrangler.staging.jsonc'])
  assert.deepEqual(remoteArguments(configs, 'staging', 'migrate'), ['d1', 'migrations', 'apply', 'piemanolympics-staging', '--remote', '--config', 'wrangler.staging.jsonc'])
  assert.deepEqual(remoteArguments(configs, 'staging', 'list'), ['d1', 'migrations', 'list', 'piemanolympics-staging', '--remote', '--config', 'wrangler.staging.jsonc'])
  assert.deepEqual(remoteArguments(configs, 'production', 'deploy', 'main'), ['deploy', '--config', 'wrangler.production.jsonc'])
  assert.deepEqual(remoteArguments(configs, 'production', 'migrate'), ['d1', 'migrations', 'apply', 'piemanolympics-production', '--remote', '--config', 'wrangler.production.jsonc'])
  assert.throws(() => remoteArguments(configs, 'staging', 'deploy', 'main'), /Wrong branch/)
  assert.throws(() => remoteArguments(configs, 'production', 'deploy', 'dev'), /Wrong branch/)
  assert.throws(() => remoteArguments(configs, 'staging', 'deploy'), /Wrong branch/)
  configs.staging.account_id = 'b'.repeat(32)
  assert.throws(() => remoteArguments(configs, 'staging', 'deploy', 'dev'), /verified staging account/)
  configs.staging.account_id = loadConfigs().staging.account_id
  configs.staging.vars!.PUBLIC_ORIGIN = 'https://piemanolympics-staging.other.workers.dev'
  assert.throws(() => remoteArguments(configs, 'staging', 'deploy', 'dev'), /registered staging origin/)
})

test('production submissions preserve the live domain and address, isolate D1 and protect callback logs', () => {
  const config = loadConfigs().production
  assert.equal(config.account_id, '558f74ec8b3bb1ad1fa7d97a9daed978')
  assert.equal(config.d1_databases![0].database_id, 'fa771415-f873-4c58-ab96-da27e50c8656')
  assert.equal(config.vars!.SUBMISSIONS_ENABLED, 'true')
  assert(!Object.hasOwn(config, 'secrets'), 'Allow the first API upload before runtime secrets can be entered')
  for (const mutate of [
    (configs: ReturnType<typeof loadConfigs>) => { configs.production.account_id = 'a'.repeat(32) },
    (configs: ReturnType<typeof loadConfigs>) => { configs.production.d1_databases![0].database_id = '22222222-2222-4222-8222-222222222222' },
    (configs: ReturnType<typeof loadConfigs>) => { configs.production.preview_urls = true },
    (configs: ReturnType<typeof loadConfigs>) => { configs.production.observability!.redact_query_string = false },
    (configs: ReturnType<typeof loadConfigs>) => { configs.production.observability!.logs!.invocation_logs = true },
  ]) {
    const configs = loadConfigs()
    mutate(configs)
    assert.throws(() => validateConfigs(configs, 'production'))
  }
})

test('staging targets the owner-created database and permits bootstrap before Discord secrets exist', () => {
  const config = loadConfigs().staging
  assert.equal(config.name, 'piemanolympics-staging')
  assert.equal(config.vars!.APP_ENV, 'staging')
  assert.equal(config.d1_databases![0].database_name, 'piemanolympics-staging')
  assert.equal(config.d1_databases![0].database_id, '061fc22a-b73e-4021-8c45-9598a40fbeeb')
  assert(!Object.hasOwn(config, 'secrets'), 'Do not require unconfigured secrets before the first upload')
  const configs = readyConfigs()
  configs.staging.d1_databases![0].database_id = '33333333-3333-4333-8333-333333333333'
  assert.throws(() => validateConfigs(configs, 'staging'), /owner-approved staging database/)
})

test('preview API and scheduled handler never touch even an accidentally supplied database', async () => {
  const db = {
    prepare: () => { throw new Error('Preview accessed a database') },
    batch: async () => { throw new Error('Preview accessed a database') },
  }
  const env: Env = { APP_ENV: 'preview', DB: db, PUBLIC_ORIGIN: 'https://olympics.piemanray314.com' }
  const app = createWorker()
  for (const path of ['/api/v1/me', '/api/v1/leaderboards', '/auth/discord/callback']) {
    const response = await app.fetch(new Request(`https://olympics.piemanray314.com${path}`), env)
    assert.equal(response.status, 503)
  }
  await app.scheduled(null, env)
  const missing = { APP_ENV: 'preview' } as Env
  assert.equal((await app.fetch(new Request('https://example.com/api/v1/me'), missing)).status, 503)
  await app.scheduled(null, missing)
})

test('backend environments continue delegating site and game assets to ASSETS', async () => {
  const paths: string[] = []
  const app = createWorker()
  const env = {
    APP_ENV: 'preview',
    ASSETS: { fetch: async (request: Request) => {
      paths.push(new URL(request.url).pathname)
      return new Response('static asset', { headers: { 'Content-Type': 'text/html' } })
    } },
  } as Env
  for (const path of ['/', '/assets/game.js', '/fonts/outfit.woff2']) {
    assert.equal(await (await app.fetch(new Request(`https://example.com${path}`), env)).text(), 'static asset')
  }
  assert.deepEqual(paths, ['/', '/assets/game.js', '/fonts/outfit.woff2'])
})

// These JSONC files deliberately use plain JSON so checks need no extra parser.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export type Target = 'local' | 'staging' | 'production' | 'preview'
export interface Config {
  name: string
  account_id?: string
  main?: string
  workers_dev?: boolean
  preview_urls?: boolean
  observability?: { redact_query_string?: boolean; logs?: { invocation_logs?: boolean } }
  routes?: { pattern: string; custom_domain: boolean }[]
  assets: { directory: string; binding?: string; run_worker_first?: string[] }
  vars?: Record<string, string>
  d1_databases?: { binding: string; database_name: string; database_id: string; migrations_dir: string }[]
  previews: { vars?: Record<string, string>; d1_databases?: unknown[] }
}
export type Configs = Record<Target, Config>
export type RemoteAction = 'deploy' | 'migrate' | 'list'
export const stagingAccountId = '558f74ec8b3bb1ad1fa7d97a9daed978'
export const stagingOrigin = 'https://piemanolympics-staging.piemanray.workers.dev'
export const stagingDatabaseName = 'piemanolympics-staging'
export const stagingDatabaseId = '061fc22a-b73e-4021-8c45-9598a40fbeeb'
export const productionAccountId = '558f74ec8b3bb1ad1fa7d97a9daed978'
export const productionOrigin = 'https://olympics.piemanray314.com'
export const productionDatabaseName = 'piemanolympics-production'
export const productionDatabaseId = 'fa771415-f873-4c58-ab96-da27e50c8656'
export const targets: Target[] = ['local', 'staging', 'production', 'preview']
export function loadConfigs(): Configs {
  return Object.fromEntries(targets.map(target => [target, JSON.parse(readFileSync(`wrangler.${target}.jsonc`, 'utf8'))])) as Configs
}
export function validateConfigs(configs: Configs, ready?: 'staging' | 'production') {
  for (const target of targets) {
    const config = configs[target]
    const allowed = ['$schema', 'name', 'account_id', 'main', 'compatibility_date', 'workers_dev', 'preview_urls', 'routes', 'assets', 'vars', 'secrets', 'd1_databases', 'triggers', 'previews', 'dev', 'observability']
    assert(Object.keys(config).every(key => allowed.includes(key)), `${target}: unexpected configuration/binding`)
    assert.equal(config.assets.directory, './dist')
    assert.deepEqual(config.previews, target === 'preview' ? {} : {
      vars: { APP_ENV: 'preview', SUBMISSIONS_ENABLED: 'false' }, d1_databases: [],
    }, `${target}: previews must have no backend bindings`)
    if (target === 'preview') {
      assert.equal(config.name, 'piemanolympics')
      assert.equal(config.main, undefined, 'Preview must be static assets only')
      assert.equal(config.d1_databases, undefined)
      assert.equal(config.vars, undefined)
      assert.deepEqual(config.assets, { directory: './dist' })
      assert(!Object.hasOwn(config, 'secrets') && !config.routes && !config.account_id)
      continue
    }
    assert.equal(config.main, 'worker/index.ts')
    assert.equal(config.assets.binding, 'ASSETS')
    assert.deepEqual(config.assets.run_worker_first, ['/api/*', '/auth/*'])
    assert.deepEqual(Object.keys(config.vars ?? {}).sort(), ['APP_ENV', 'DISCORD_RECORD_WEBHOOK_ID', 'LOCAL_DEVELOPMENT', 'PUBLIC_ORIGIN', 'RECORD_ANNOUNCEMENTS_ENABLED', 'SUBMISSIONS_ENABLED'])
    assert(['true', 'false'].includes(config.vars!.RECORD_ANNOUNCEMENTS_ENABLED))
    const webhookId = config.vars!.DISCORD_RECORD_WEBHOOK_ID
    assert(webhookId === '' || /^\d{17,20}$/.test(webhookId), `${target}: invalid webhook ID pin`)
    if (config.vars!.RECORD_ANNOUNCEMENTS_ENABLED === 'true') assert(webhookId, `${target}: pin the approved environment webhook before enabling announcements`)
    if (webhookId) {
      for (const other of targets.filter(value => value !== target && value !== 'preview')) {
        assert.notEqual(webhookId, configs[other].vars?.DISCORD_RECORD_WEBHOOK_ID, 'Each environment must use a separate Discord webhook')
      }
    }
    assert.equal(config.vars!.APP_ENV, target)
    assert.equal(config.vars!.LOCAL_DEVELOPMENT, target === 'local' ? 'true' : 'false')
    assert(['true', 'false'].includes(config.vars!.SUBMISSIONS_ENABLED))
    assert.equal(config.d1_databases?.length, 1)
    const db = config.d1_databases![0]
    assert.equal(db.binding, 'DB')
    assert.equal(db.migrations_dir, 'migrations')
    if (target === 'local') {
      assert.equal(config.name, 'pieman-olympics-local')
      assert.equal(db.database_name, 'pieman-olympics-local')
      assert.equal(db.database_id, '00000000-0000-0000-0000-000000000000')
      assert.equal(config.account_id, undefined)
      assert.equal(config.vars!.PUBLIC_ORIGIN, 'http://localhost:5173')
    } else {
      assert.equal(config.name, target === 'staging' ? 'piemanolympics-staging' : 'piemanolympics')
      assert.equal(db.database_name, target === 'staging' ? stagingDatabaseName : productionDatabaseName)
      assert.notEqual(db.database_id, configs.local.d1_databases![0].database_id)
      assert.notEqual(db.database_id, configs[target === 'staging' ? 'production' : 'staging'].d1_databases![0].database_id, 'Staging and production must use different databases')
      if (target === 'staging') assert.equal(db.database_id, stagingDatabaseId, 'Use only the owner-approved staging database UUID')
      const origin = new URL(config.vars!.PUBLIC_ORIGIN)
      assert.equal(origin.protocol, 'https:')
      assert.equal(origin.origin, config.vars!.PUBLIC_ORIGIN)
      if (target === 'staging') {
        assert.match(origin.hostname, /^piemanolympics-staging\.[a-z0-9-]+\.workers\.dev$/)
        assert.deepEqual(config.routes, [], 'Staging must not claim a production domain')
        assert.equal(config.workers_dev, true)
      } else {
        assert.equal(origin.origin, productionOrigin)
        assert.deepEqual(config.routes, [{ pattern: 'olympics.piemanray314.com', custom_domain: true }])
        assert.equal(config.workers_dev, true, 'Preserve the existing production workers.dev address')
        assert.equal(config.preview_urls, false, 'Production version previews must be disabled')
        assert.equal(config.observability?.redact_query_string, true, 'Do not log OAuth callback query strings')
        assert.equal(config.observability?.logs?.invocation_logs, false, 'Do not persist OAuth callback invocation logs')
      }
      if (ready === target) {
        assert(!/replace[-_]with/i.test(JSON.stringify(config)), `${target}: fill in approved resource IDs and origin before remote operations`)
        assert.match(config.account_id ?? '', /^[a-f0-9]{32}$/i, 'Invalid Cloudflare account ID')
        assert.match(db.database_id, /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i, 'Invalid D1 ID')
        if (target === 'staging') {
          assert.equal(config.account_id, stagingAccountId, 'Use only the verified staging account')
          assert.equal(config.vars!.PUBLIC_ORIGIN, stagingOrigin, 'Use only the registered staging origin')
        } else {
          assert.equal(config.account_id, productionAccountId, 'Use only the verified production account')
          assert.equal(db.database_id, productionDatabaseId, 'Use only the verified production database UUID')
        }
      }
    }
  }
}
export function validateBranch(target: 'staging' | 'production', branch: string) {
  assert.equal(branch, target === 'staging' ? 'dev' : 'main', `Wrong branch for ${target}`)
}

export function remoteArguments(configs: Configs, target: 'staging' | 'production', action: RemoteAction, branch?: string) {
  validateConfigs(configs, target)
  if (action === 'deploy') validateBranch(target, branch ?? '')
  const config = `wrangler.${target}.jsonc`
  return action === 'deploy'
    ? ['deploy', '--config', config]
    : ['d1', 'migrations', action === 'migrate' ? 'apply' : 'list', configs[target].d1_databases![0].database_name, '--remote', '--config', config]
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ready = process.argv[2]
  assert(ready === undefined || ready === 'staging' || ready === 'production', 'Usage: node tooling/environments.ts [staging|production]')
  validateConfigs(loadConfigs(), ready)
  console.log(ready ? `${ready} configuration is ready for an explicitly approved remote operation` : 'Environment isolation checks passed (remote placeholders may remain)')
}

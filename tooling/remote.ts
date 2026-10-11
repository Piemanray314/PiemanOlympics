// Only invoked by explicitly named remote scripts. Never part of build/check.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { loadConfigs, remoteArguments } from './environments.ts'

const [target, action] = process.argv.slice(2)
assert(target === 'staging' || target === 'production', 'Choose staging or production explicitly')
assert(action === 'deploy' || action === 'migrate' || action === 'list', 'Choose deploy, migrate or list explicitly')
const configs = loadConfigs()
const branch = action === 'deploy'
  ? process.env.WORKERS_CI_BRANCH ?? execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim()
  : undefined
const db = configs[target].d1_databases![0].database_name
const args = remoteArguments(configs, target, action, branch)
console.log(`Explicit remote ${action}: ${configs[target].name}, database ${db}`)
const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], { stdio: 'inherit' })
if (result.error) throw result.error
process.exit(result.status ?? 1)

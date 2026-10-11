// Only invoked by explicitly named remote scripts. Never part of build/check.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { loadConfigs, validateBranch, validateConfigs } from './environments.ts'

const [target, action] = process.argv.slice(2)
assert(target === 'staging' || target === 'production', 'Choose staging or production explicitly')
assert(action === 'deploy' || action === 'migrate' || action === 'list', 'Choose deploy, migrate or list explicitly')
const configs = loadConfigs()
validateConfigs(configs, target)
if (action === 'deploy') {
  const branch = process.env.WORKERS_CI_BRANCH ?? execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim()
  validateBranch(target, branch)
}
const config = `wrangler.${target}.jsonc`
const db = configs[target].d1_databases![0].database_name
const args = action === 'deploy'
  ? ['deploy', '--config', config]
  : ['d1', 'migrations', action === 'migrate' ? 'apply' : 'list', db, '--remote', '--config', config]
console.log(`Explicit remote ${action}: ${configs[target].name}, database ${db}`)
const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], { stdio: 'inherit' })
if (result.error) throw result.error
process.exit(result.status ?? 1)

import assert from 'node:assert/strict'
import { existsSync, globSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { gameCategories } from '../src/games/categories.ts'
import { gameRegistry } from '../src/games/registry.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const gamesRoot = path.join(root, 'src/games')

function imports(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const modules: { name: string; dynamic: boolean; typeOnly: boolean; key?: string }[] = []
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      modules.push({ name: node.moduleSpecifier.text, dynamic: false, typeOnly: node.importClause?.isTypeOnly ?? false })
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(node.arguments[0])) {
      let parent = node.parent
      while (parent && !ts.isPropertyAssignment(parent)) parent = parent.parent
      const key = parent && ts.isPropertyAssignment(parent) && ts.isStringLiteral(parent.name) ? parent.name.text : undefined
      modules.push({ name: node.arguments[0].text, dynamic: true, typeOnly: false, key })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return modules
}

test('each category and registered game has a category-owned metadata module', async () => {
  const metadataPaths = imports(path.join(gamesRoot, 'registry.ts')).filter(module => !module.typeOnly)
  assert.equal(metadataPaths.length, gameRegistry.length)
  for (const category of Object.keys(gameCategories)) assert.ok(existsSync(path.join(gamesRoot, category)), category)
  for (const module of metadataPaths) {
    assert.match(module.name, /^\.\/[a-z-]+\/[a-z-]+\/metadata\.ts$/)
    const file = path.resolve(gamesRoot, module.name)
    const { metadata } = await import(fileURL(file))
    const game = gameRegistry.find(game => game.id === metadata.id)
    assert.deepEqual(metadata, game)
    assert.equal(module.name.split('/')[1], game!.category)
    // Metadata may depend on pure category constants and types, never gameplay.
    assert.ok(imports(file).every(dependency => dependency.typeOnly || dependency.name === '../../categories.ts'))
  }
})

function fileURL(file: string) {
  // Dynamic imports need file URLs on Windows drive paths.
  return new URL(path.relative(root, file).split(path.sep).join('/'), new URL('../', import.meta.url)).href
}

test('only registered available games have lazy loaders and a complete core module', async () => {
  const loaders = imports(path.join(gamesRoot, 'loaders.ts')).filter(module => module.dynamic)
  const available = gameRegistry.filter(game => game.status === 'available')
  assert.equal(loaders.length, available.length)
  for (const module of loaders) {
    assert.match(module.name, /^\.\/[a-z-]+\/[a-z-]+\/Game\.tsx$/)
    const directory = path.dirname(path.resolve(gamesRoot, module.name))
    const { metadata } = await import(fileURL(path.join(directory, 'metadata.ts')))
    assert.equal(module.key, metadata.id)
    assert.ok(available.some(game => game.id === metadata.id))
    for (const filename of ['Game.tsx', 'logic.ts', 'records.ts', 'logic.test.ts', 'records.test.ts']) {
      assert.ok(existsSync(path.join(directory, filename)), `${metadata.id}: ${filename}`)
    }
    const logic = await import(fileURL(path.join(directory, 'logic.ts')))
    const { recordRules, validateRecord } = await import(fileURL(path.join(directory, 'records.ts')))
    assert.equal(logic.SCORING_VERSION, metadata.scoringVersion)
    assert.equal(recordRules.gameId, metadata.id)
    assert.equal(recordRules.validate, validateRecord)
    assert.equal(validateRecord(null), false)
  }
})

test('games cannot import sibling games or another category implementation', () => {
  for (const relative of globSync('src/games/*/*/*.{ts,tsx}', { cwd: root })) {
    const file = path.join(root, relative)
    const [category, owner] = path.relative(gamesRoot, file).split(path.sep)
    for (const dependency of imports(file)) {
      if (!dependency.name.startsWith('.')) continue
      const target = path.relative(gamesRoot, path.resolve(path.dirname(file), dependency.name))
      if (target.startsWith('..')) continue
      const [targetCategory, targetOwner] = target.split(path.sep)
      assert.ok(targetCategory === 'shared' || targetCategory === category || target === 'categories.ts', `${relative} imports ${dependency.name}`)
      if (targetCategory === category) assert.ok(targetOwner === owner || targetOwner === 'shared', `${relative} imports sibling ${dependency.name}`)
    }
  }
})

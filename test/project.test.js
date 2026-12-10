'use strict'

const assert = require('node:assert/strict')
const { execFileSync, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')

const project = require('../src/project')
const { parseJsonc } = require('../src/jsonc')

const ID = '3c9e5a10-2b4d-4f6e-8a1c-cf0000000001'
const GUARD = `(21yunbox-china-optimizer --project ${ID} || exit 0)`

function tmpProject(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-co-'))
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content)
  return dir
}

test('chain: the original command still fails the build; our step never does', () => {
  assert.equal(project.chain('astro build', ID), `astro build && ${GUARD}`)
  assert.equal(project.chain('', ID), `21yunbox-china-optimizer --project ${ID} || exit 0`)
  // 真的丟給 sh 跑：原本失敗 → 失敗；原本成功、我們的指令不存在 → 成功
  const sh = (cmd) => spawnSync('sh', ['-c', cmd], { stdio: 'ignore' }).status
  assert.equal(sh(project.chain('false', ID)), 1)
  assert.equal(sh(project.chain('true', ID)), 0)
  assert.equal(sh(project.chain('', ID)), 0)
})

test('package.json: build script gets the step, formatting kept', () => {
  const before = '{\n    "name": "acme",\n    "scripts": {\n        "build": "astro build"\n    }\n}\n'
  const after = project.wirePackageJson(before, ID)
  assert.equal(JSON.parse(after).scripts.build, `astro build && ${GUARD}`)
  assert.match(after, /^\{\n {4}"name"/)
  assert.ok(after.endsWith('}\n'))
  assert.throws(() => project.wirePackageJson('{"scripts":{}}', ID), project.CannotWire)
})

test('wrangler.toml without [build]: appends one', () => {
  const before = 'name = "acme-worker"\nmain = "src/index.ts"\ncompatibility_date = "2026-11-01"\n\n[vars]\nA = "1"\n'
  const after = project.wireToml(before, ID)
  assert.ok(after.startsWith(before))
  assert.ok(after.endsWith(`\n[build]\ncommand = "21yunbox-china-optimizer --project ${ID} || exit 0"\n`))
})

test('wrangler.toml with [build]: chains the existing command, or adds one', () => {
  const withCmd = 'name = "w"\n\n[build]\ncommand = "npm run build" # bundle\nwatch_dir = "src"\n\n[vars]\nA = "1"\n'
  const a = project.wireToml(withCmd, ID)
  assert.match(a, new RegExp(`\\ncommand = "npm run build && \\(21yunbox-china-optimizer --project ${ID} \\|\\| exit 0\\)" # bundle\\n`))
  assert.match(a, /\nwatch_dir = "src"\n\n\[vars\]\nA = "1"\n$/)

  const literal = "[build]\ncommand = 'make \"all\"'\n"
  assert.match(project.wireToml(literal, ID), /command = "make \\"all\\" && \(21yunbox-china-optimizer/)

  const noCmd = 'name = "w"\n[build]\ncwd = "app"\n'
  assert.equal(project.wireToml(noCmd, ID), `name = "w"\n[build]\ncommand = "21yunbox-china-optimizer --project ${ID} || exit 0"\ncwd = "app"\n`)

  assert.throws(() => project.wireToml('build = { command = "x" }\n', ID), project.CannotWire)
  assert.throws(() => project.wireToml('[build]\ncommand = """\nx\n"""\n', ID), project.CannotWire)
})

test('wrangler.jsonc: adds "build" at the top, comments kept, still valid', () => {
  const before = '// Worker config\n{\n\t"$schema": "node_modules/wrangler/config-schema.json",\n\t"name": "acme-worker", // the name\n\t"main": "src/index.ts",\n}\n'
  const after = project.wireJsonc(before, ID)
  assert.ok(after.startsWith('// Worker config\n{\n\t"$schema": "node_modules/wrangler/config-schema.json",\n\t"build": { "command": '))
  assert.match(after, /"name": "acme-worker", \/\/ the name/)
  const parsed = parseJsonc(after)
  assert.equal(parsed.build.command, `21yunbox-china-optimizer --project ${ID} || exit 0`)
  assert.equal(parsed.name, 'acme-worker')
  assert.deepEqual(parseJsonc(project.wireJsonc('{}', ID)).build, { command: `21yunbox-china-optimizer --project ${ID} || exit 0` })
  assert.throws(() => project.wireJsonc('{"build": {"command": "x"}}', ID), project.CannotWire)
  // 純 JSON（wrangler.json）插進去也還是合法 JSON
  JSON.parse(project.wireJsonc('{\n  "name": "w"\n}\n', ID))
})

test('inspect: Workers vs Pages, name, and an existing project ID', () => {
  const workers = tmpProject({ 'wrangler.toml': 'name = "acme-worker"\nmain = "src/index.ts"\n', 'package.json': '{"name":"pkg"}' })
  assert.deepEqual([project.inspect(workers).type, project.inspect(workers).name], ['workers', 'acme-worker'])

  const pages = tmpProject({ 'wrangler.jsonc': '{ "name": "acme-pages", "pages_build_output_dir": "./dist" }', 'package.json': '{"scripts":{"build":"vite build"}}' })
  assert.deepEqual([project.inspect(pages).type, project.inspect(pages).name], ['pages', 'acme-pages'])

  const plain = tmpProject({ 'package.json': '{"name":"site","scripts":{"build":"astro build"}}' })
  assert.deepEqual([project.inspect(plain).type, project.inspect(plain).name], ['pages', 'site'])

  const wired = tmpProject({ 'package.json': JSON.stringify({ scripts: { build: `astro build && ${GUARD}` } }) })
  assert.equal(project.inspect(wired).projectId, ID)
})

test('wire: writes once, then reports the same ID (idempotent); dry run writes nothing', () => {
  const dir = tmpProject({ 'wrangler.toml': 'name = "acme-worker"\nmain = "src/index.ts"\n' })
  const dry = project.wire(dir, { dryRun: true })
  assert.equal(fs.readFileSync(path.join(dir, 'wrangler.toml'), 'utf8'), 'name = "acme-worker"\nmain = "src/index.ts"\n')
  assert.match(dry.projectId, /^[0-9a-f-]{36}$/)

  const first = project.wire(dir)
  assert.equal(first.already, false)
  assert.equal(first.type, 'workers')
  const second = project.wire(dir)
  assert.equal(second.already, true)
  assert.equal(second.projectId, first.projectId)
  assert.equal(project.inspect(dir).projectId, first.projectId)
})

test('wire: Pages project without package.json cannot be wired automatically', () => {
  const dir = tmpProject({ 'index.html': '<h1>hi</h1>' })
  assert.throws(() => project.wire(dir), project.CannotWire)
})

test('the hook line in wrangler.toml is what wrangler would run (sh)', () => {
  const dir = tmpProject({ 'wrangler.toml': 'name = "w"\n[build]\ncommand = "echo built"\n' })
  project.wire(dir, { projectId: ID })
  const command = /command = "(.*)"/.exec(fs.readFileSync(path.join(dir, 'wrangler.toml'), 'utf8'))[1]
  // 套件沒裝（指令找不到）也照樣成功
  const out = execFileSync('sh', ['-c', command.replace(/\\"/g, '"')], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  assert.equal(out.trim(), 'built')
})

test('Workers on the Cloudflare Vite plugin: hook into the build script, not wrangler [build]', () => {
  const dir = tmpProject({
    'wrangler.jsonc': '{ "name": "rr-app", "main": "./workers/app.ts" }',
    'package.json': JSON.stringify({ scripts: { build: 'react-router build' }, devDependencies: { '@cloudflare/vite-plugin': '^1.0.0' } }, null, 2),
  })
  const info = project.inspect(dir)
  assert.deepEqual([info.type, info.hookIn], ['workers', 'package.json'])
  const res = project.wire(dir, { projectId: ID })
  assert.ok(res.file.endsWith('package.json'))
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).scripts.build, `react-router build && ${GUARD}`)
  assert.equal(fs.readFileSync(path.join(dir, 'wrangler.jsonc'), 'utf8'), '{ "name": "rr-app", "main": "./workers/app.ts" }')
})

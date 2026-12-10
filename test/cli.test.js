'use strict'

const assert = require('node:assert/strict')
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { test, before, after } = require('node:test')

const { main, inCi } = require('../src/cli')

const ID = '3c9e5a10-2b4d-4f6e-8a1c-cf0000000001'
const BIN = path.join(__dirname, '..', 'bin', '21yunbox-china-optimizer.js')

let server
let base
const seen = []
let reply = { status: 200, body: { status: 'received', since: '2026-12-07', requested: '2026-12-07' } }

before(async () => {
  server = http.createServer((req, res) => {
    seen.push(req.url)
    if (reply === 'hang') return // 不回：測逾時
    res.writeHead(reply.status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(reply.body))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/api/connect/v1/cloudflare/status`
})
after(() => {
  server.closeAllConnections?.()
  server.close()
})

function capture() {
  const lines = []
  const out = (s) => lines.push(String(s))
  out.text = () => lines.join('\n')
  return out
}

test('CI detection: Pages, Workers Builds, generic CI', () => {
  assert.equal(inCi({ CF_PAGES: '1' }), true)
  assert.equal(inCi({ WORKERS_CI: '1' }), true)
  assert.equal(inCi({ CI: 'true' }), true)
  assert.equal(inCi({}), false)
})

test('hook outside CI: silent, no network', async () => {
  const out = capture()
  seen.length = 0
  const code = await main(['--project', ID], { env: {}, out, apiUrl: base })
  assert.equal(code, 0)
  assert.equal(out.text(), '')
  assert.equal(seen.length, 0)
})

test('hook in Cloudflare CI: looks up by project ID and prints the status', async () => {
  const out = capture()
  seen.length = 0
  reply = { status: 200, body: { status: 'received', since: '2026-12-07', requested: '2026-12-07' } }
  const code = await main(['--project', ID], { env: { WORKERS_CI: '1' }, out, apiUrl: base })
  assert.equal(code, 0)
  assert.match(out.text(), /21YunBox China Optimizer: Request received Dec 7, 2026\./)
  assert.equal(seen.length, 1)
  const url = new URL(seen[0], 'http://x')
  assert.equal(url.pathname, '/api/connect/v1/cloudflare/status')
  assert.equal(url.searchParams.get('project'), ID)
  assert.match(url.searchParams.get('v'), /^cf-\d+\.\d+\.\d+$/)
})

test('hook: 21app down, 500, or slow → one line, exit 0', async () => {
  for (const r of [{ status: 500, body: {} }, { status: 429, body: { status: 'unknown' } }]) {
    reply = r
    const out = capture()
    assert.equal(await main(['--project', ID], { env: { CF_PAGES: '1' }, out, apiUrl: base }), 0)
    assert.match(out.text(), /Couldn't check the status this time\. Your deploy isn't affected\./)
  }
  const out = capture()
  assert.equal(await main(['--project', ID], { env: { CF_PAGES: '1' }, out, apiUrl: 'http://127.0.0.1:1/x' }), 0)
  assert.match(out.text(), /Your deploy isn't affected/)
})

test('hook: a hanging 21app is cut off after the timeout (bin, real process)', async () => {
  reply = 'hang'
  seen.length = 0
  const started = Date.now()
  // 用非同步的 spawn：spawnSync 會卡住這個行程，假的 21app 就收不到連線
  const child = spawn(process.execPath, [BIN, '--project', ID], {
    env: { ...process.env, CF_PAGES: '1', YB_CHINA_OPTIMIZER_API_URL: base },
  })
  let stdout = ''
  child.stdout.on('data', (d) => { stdout += d })
  const status = await new Promise((resolve) => child.on('close', resolve))
  reply = { status: 200, body: { status: 'none' } }
  assert.equal(status, 0)
  assert.equal(seen.length, 1)
  assert.match(stdout, /Your deploy isn't affected/)
  const took = Date.now() - started
  assert.ok(took >= 2900 && took < 8000, `took ${took} ms`)
})

test('bin: never fails a build, even with a broken API URL or no project ID', () => {
  for (const args of [['--project', ID], [], ['--project']]) {
    const res = spawnSync(process.execPath, [BIN, ...args], {
      env: { ...process.env, CF_PAGES: '1', YB_CHINA_OPTIMIZER_API_URL: 'not a url' },
      encoding: 'utf8',
    })
    assert.equal(res.status, 0, res.stderr)
  }
})

test('offline: no lookup, shows how to get started', async () => {
  const out = capture()
  seen.length = 0
  await main(['--project', ID], { env: { CF_PAGES: '1', YB_CHINA_OPTIMIZER_OFFLINE: 'true' }, out, apiUrl: base })
  assert.equal(seen.length, 0)
  assert.match(out.text(), /Status check turned off/)
})

test('init + status: wires a Workers project, prints the project ID, status finds it again', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-co-cli-'))
  fs.writeFileSync(path.join(dir, 'wrangler.jsonc'), '{\n  "name": "acme-worker",\n  "main": "src/index.ts"\n}\n')
  const out = capture()
  assert.equal(await main(['init'], { env: {}, cwd: dir, out }), 0)
  const id = /Project ID: ([0-9a-f-]{36})/.exec(out.text())[1]
  assert.match(out.text(), /Added the 21YunBox China Optimizer step to wrangler\.jsonc \(Cloudflare Workers\)/)
  assert.match(out.text(), /Project name: acme-worker/)
  assert.match(out.text(), /Also run: npm install -D @21yunbox\/cloudflare-china-optimizer/)

  const again = capture()
  await main(['init'], { env: {}, cwd: dir, out: again })
  assert.match(again.text(), new RegExp(`already set up[\\s\\S]*Project ID: ${id}`))

  seen.length = 0
  reply = { status: 200, body: { status: 'in_review', since: '2026-12-08', requested: '2026-12-07' } }
  const st = capture()
  assert.equal(await main(['status'], { env: {}, cwd: dir, out: st, apiUrl: base }), 0)
  assert.match(st.text(), /Our compliance team is reviewing this site\./)
  assert.equal(new URL(seen[0], 'http://x').searchParams.get('project'), id)
})

test('init: tells the agent what to do when it cannot wire the project', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-co-cli-'))
  const out = capture()
  assert.equal(await main(['init'], { env: {}, cwd: dir, out }), 1)
  assert.match(out.text(), /Couldn't add the 21YunBox China Optimizer step: No package\.json here/)
})

test('previews and local wrangler runs stay silent; production deploys print', async () => {
  const { isPreview } = require('../src/cli')
  assert.equal(isPreview({ WRANGLER_COMMAND: 'deploy' }), false)
  for (const cmd of ['dev', 'types', 'versions upload']) assert.equal(isPreview({ WRANGLER_COMMAND: cmd }), true, cmd)
  assert.equal(isPreview({ PAGES_ENVIRONMENT: 'preview' }), true)
  assert.equal(isPreview({ PAGES_ENVIRONMENT: 'production' }), false)
  assert.equal(isPreview({}), false)

  seen.length = 0
  const quiet = capture()
  await main(['--project', ID], { env: { WORKERS_CI: '1', WRANGLER_COMMAND: 'versions upload' }, out: quiet, apiUrl: base })
  assert.equal(quiet.text(), '')
  assert.equal(seen.length, 0)
  reply = { status: 200, body: { status: 'live', since: '2026-12-08', requested: '2026-12-01' } }
  const loud = capture()
  await main(['--project', ID], { env: { WORKERS_CI: '1', WRANGLER_COMMAND: 'deploy' }, out: loud, apiUrl: base })
  assert.match(loud.text(), /The 21YunBox Optimizer delivers this site in mainland China\./)
})

test('Workers Builds preview via `wrangler preview` (WRANGLER_COMMAND=deploy) stays silent', async () => {
  seen.length = 0
  const out = capture()
  const code = await main(['--project', ID], { env: { WORKERS_CI: '1', WRANGLER_COMMAND: 'deploy' }, out, apiUrl: base, subcommand: 'preview' })
  assert.equal(code, 0)
  assert.equal(out.text(), '')
  assert.equal(seen.length, 0)
})

'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

const { wranglerSubcommand, SUBCOMMAND_RE } = require('../src/ancestry')
const { isPreview } = require('../src/cli')

// 假的 /proc：pid → { cmdline（\0 分隔）, ppid }
function fakeProc(table) {
  return (path) => {
    const m = /^\/proc\/(\d+)\/(cmdline|stat)$/.exec(path)
    if (!m || !table[m[1]]) throw new Error(`ENOENT ${path}`)
    const row = table[m[1]]
    if (m[2] === 'cmdline') return row.args.join('\0') + '\0'
    return `${m[1]} (${row.comm || 'node'}) S ${row.ppid} 1 1 0 -1`
  }
}

// Workers Builds 的預覽版：sh（跑 [build]）← wrangler cli.js preview ← npm exec wrangler preview
const PREVIEW_CHAIN = {
  300: { comm: 'sh', ppid: 200, args: ['/bin/sh', '-c', 'node print-env.js && (21yunbox-china-optimizer --project X || exit 0)'] },
  200: { ppid: 100, args: ['node', '--no-warnings', '/opt/buildhome/repo/node_modules/wrangler/wrangler-dist/cli.js', 'preview'] },
  100: { comm: 'npm exec wrangl', ppid: 1, args: ['npm', 'exec', 'wrangler', 'preview'] },
}

test('finds the wrangler subcommand that started the build step', () => {
  assert.equal(wranglerSubcommand({ startPid: 300, readFile: fakeProc(PREVIEW_CHAIN) }), 'preview')
  const deploy = { ...PREVIEW_CHAIN, 200: { ppid: 1, args: ['node', '/x/node_modules/.bin/wrangler', 'deploy'] } }
  assert.equal(wranglerSubcommand({ startPid: 300, readFile: fakeProc(deploy) }), 'deploy')
  const upload = { ...PREVIEW_CHAIN, 200: { ppid: 1, args: ['node', '/x/node_modules/.bin/wrangler', 'versions', 'upload', '--tag', 'a'] } }
  assert.equal(wranglerSubcommand({ startPid: 300, readFile: fakeProc(upload) }), 'versions upload')
})

test('no wrangler above us, or no /proc: unknown (null), never throws', () => {
  const plain = { 300: { ppid: 1, args: ['/bin/sh', '-c', 'npm run build'] } }
  assert.equal(wranglerSubcommand({ startPid: 300, readFile: fakeProc(plain) }), null)
  assert.equal(wranglerSubcommand({ startPid: 300, readFile: () => { throw new Error('no /proc') } }), null)
  assert.equal(wranglerSubcommand({ startPid: 300, readFile: fakeProc({}) }), null)
  // 真的跑一次（macOS 上沒有 /proc，Linux 上上面沒有 wrangler）：都是 null
  assert.equal(wranglerSubcommand(), null)
})

test('the pattern ignores look-alikes', () => {
  assert.equal(SUBCOMMAND_RE.exec('node wrangler deploy --env preview')[1], 'deploy')
  assert.equal(SUBCOMMAND_RE.exec('node /x/wrangler.js --config a.toml preview')[1], 'preview')
  assert.equal(SUBCOMMAND_RE.exec('npm run build'), null)
  assert.equal(SUBCOMMAND_RE.exec('node yb-wrangler-helper.js previewer'), null)
})

test('preview rule: WRANGLER_COMMAND=deploy started by `wrangler preview` is a preview', () => {
  const env = { WORKERS_CI: '1', WRANGLER_COMMAND: 'deploy' }
  assert.equal(isPreview(env, { subcommand: 'preview' }), true)
  assert.equal(isPreview(env, { subcommand: 'versions upload' }), true)
  assert.equal(isPreview(env, { subcommand: 'deploy' }), false)
  assert.equal(isPreview(env, { subcommand: null }), false) // 分不出來：照印
  assert.equal(isPreview({ CF_PAGES: '1' }, { subcommand: null }), false) // Pages：分不出來，照印
})

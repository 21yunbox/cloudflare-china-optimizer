// 21yunbox-china-optimizer：三種用法
//
//   21yunbox-china-optimizer --project <ID>   接在 build 裡的那一步（init 寫進去的）。只在 CI 裡的正式部署印狀態
//                                             （Cloudflare Pages、Workers Builds、GitHub Actions 等）；本機 build、wrangler dev、
//                                             預覽版不出聲、不連網（見 isPreview）。
//   21yunbox-china-optimizer init             接上專案：產生專案 ID、把上面那一步加進 build，印出專案 ID（送申請要用）
//   21yunbox-china-optimizer status           隨時手動查一次（本機也會印）
//
// 跑在 build 裡的那一步永遠 exit 0：查不到、逾時、我們自己的程式出錯，都只印一行「Your deploy isn't affected.」。
'use strict'

const { wranglerSubcommand } = require('./ancestry')
const project = require('./project')
const summary = require('./summary')
const { lookupStatus } = require('./lookup')
const { version } = require('../package.json')

/** 在 CI 裡嗎：Cloudflare Pages 設 CF_PAGES=1，Workers Builds 設 WORKERS_CI=1，大部分 CI（含 GitHub Actions）設 CI=true。 */
function inCi(env = process.env) {
  const on = (v) => /^(1|true|yes)$/i.test(String(v || '').trim())
  return on(env.CF_PAGES) || on(env.WORKERS_CI) || on(env.CI)
}

/**
 * 不是正式部署嗎（跟 Netlify 版一樣，預設只在正式部署印）：
 *   ‧ wrangler 跑 [build] 時設 WRANGLER_COMMAND＝dev、deploy、versions upload、types；deploy 以外都不是正式部署
 *   ‧ 但 Workers Builds 的預覽版用 `wrangler preview`，WRANGLER_COMMAND 一樣是 deploy（2026-12-10 實測），
 *     只能往上看是哪個 wrangler 子指令帶起來的（ancestry.js；只在 Linux 讀得到）
 *   ‧ Pages：PAGES_ENVIRONMENT=preview。2026-12-10 實測 Pages CI 在 build 指令裡沒有設它，正式、預覽都沒有，
 *     所以 Pages 的預覽版現在分不出來，照印；留著這一條，以後 Cloudflare 設了就自動生效
 * 分不出來的（Pages、GitHub Actions）一律照印：寧可預覽也印，不要正式部署漏掉。
 * subcommand：測試用，不給就真的去找
 */
function isPreview(env = process.env, { subcommand } = {}) {
  const cmd = String(env.WRANGLER_COMMAND || '').trim().toLowerCase()
  if (cmd && cmd !== 'deploy') return true
  if (cmd === 'deploy') {
    const sub = subcommand !== undefined ? subcommand : wranglerSubcommand()
    if (sub === 'preview' || sub === 'versions upload') return true
  }
  return String(env.PAGES_ENVIRONMENT || '').trim().toLowerCase() === 'preview'
}

function parseArgs(argv) {
  const args = { command: 'hook', project: null, origin: null, dryRun: false, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === 'init' || a === 'status') args.command = a
    else if (a === '--project') args.project = argv[++i] || null
    else if (a.startsWith('--project=')) args.project = a.slice('--project='.length)
    else if (a === '--origin') args.origin = argv[++i] || null
    else if (a.startsWith('--origin=')) args.origin = a.slice('--origin='.length)
    else if (a === '--dry-run') args.dryRun = true
    else if (a === '-h' || a === '--help') args.help = true
  }
  return args
}

const HELP = `21yunbox-china-optimizer ${version}

  21yunbox-china-optimizer init      Add the status step to this Cloudflare project and print its project ID
  21yunbox-china-optimizer status    Check where this project's China Optimizer request stands
  21yunbox-china-optimizer --project <ID>
                                     The status step itself (runs in CI only; never fails a build)

Environment: YB_CHINA_OPTIMIZER_OFFLINE=true skips the status check.
`

/** build 裡那一步、和手動 status：查狀態、組字、印出來。 */
async function showStatus({ projectId, origin, env, out, apiUrl }) {
  const offline = summary.isOffline(env)
  const lookup = offline ? null : await lookupStatus({ projectId, version: `cf-${version}`, apiUrl })
  out(summary.render(summary.itemFor({ offline, lookup, projectId, host: origin })))
}

function runInit(args, { cwd, out }) {
  let result
  try {
    result = project.wire(cwd, { projectId: args.project, dryRun: args.dryRun })
  } catch (error) {
    if (!(error instanceof project.CannotWire)) throw error
    out(`Couldn't add the 21YunBox China Optimizer step: ${error.message}`)
    out(`Add this to the end of the command Cloudflare runs for each deploy, then run init again:`)
    out(`  && (${project.hookCommand('<ID>')} || exit 0)   with <ID> from: node -e "console.log(crypto.randomUUID())"`)
    return 1
  }
  const kind = result.type === 'workers' ? 'Cloudflare Workers' : 'Cloudflare Pages'
  if (result.already) {
    out(`21YunBox China Optimizer is already set up in this ${kind} project.`)
  } else {
    const rel = require('node:path').relative(cwd, result.file) || result.file
    out(`${args.dryRun ? 'Would add' : 'Added'} the 21YunBox China Optimizer step to ${rel} (${kind}).`)
    out('Each deploy now shows where the China Optimizer request stands. It never fails a deploy.')
  }
  out(`Project ID: ${result.projectId}`)
  if (result.name) out(`Project name: ${result.name}`)
  if (!result.info.hasDependency) {
    out('Also run: npm install -D @21yunbox/cloudflare-china-optimizer')
  }
  return 0
}

/**
 * @returns {Promise<number>} exit code。build 裡那一步一律 0。
 */
async function main(argv = process.argv.slice(2), { env = process.env, cwd = process.cwd(), out = console.log, apiUrl, subcommand } = {}) {
  const args = parseArgs(argv)
  const api = apiUrl || env.YB_CHINA_OPTIMIZER_API_URL || undefined
  if (args.help) {
    out(HELP)
    return 0
  }
  if (args.command === 'init') return runInit(args, { cwd, out })

  if (args.command === 'status') {
    const projectId = args.project || project.inspect(cwd).projectId
    if (!projectId) {
      out('No project ID found here. Run: npx 21yunbox-china-optimizer init')
      return 1
    }
    await showStatus({ projectId, origin: args.origin, env, out, apiUrl: api })
    return 0
  }

  // build 裡那一步：只在 CI 裡出聲；任何錯都吞掉
  try {
    if (!inCi(env) || isPreview(env, { subcommand })) return 0
    await showStatus({ projectId: args.project, origin: args.origin, env, out, apiUrl: api })
  } catch {
    try {
      out(summary.render(summary.itemFor({ lookup: null })))
    } catch {
      // 連印都印不出來就算了：build 照常
    }
  }
  return 0
}

module.exports = { main, parseArgs, inCi, isPreview, HELP }

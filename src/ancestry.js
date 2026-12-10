// 這一步是被哪個 wrangler 子指令帶起來的（deploy、preview、versions upload…）。只在 Linux 的 CI 裡讀得到。
//
// 為什麼要這樣找：Workers Builds 的預覽版預設跑 `npx wrangler preview`（新的 Worker Previews）。
// 2026-12-10 在真的 Workers Builds 實測：wrangler 跑 [build] 時 WRANGLER_COMMAND 也是 deploy，
// 而且正式版和預覽版的環境變數名稱、值（除了分支名）完全一樣，Cloudflare 也不告訴你哪個分支是正式的。
// 分得出來的只剩 wrangler 那個行程自己的指令列，所以往上找父行程，看到 wrangler 就讀它後面的子指令。
//
// 讀不到（macOS、Windows 沒有 /proc、權限不夠、任何錯）就回 null：當作分不出來，照原本的判斷，不會讓 build 失敗。
'use strict'

const fs = require('node:fs')

// wrangler 的路徑或名字後面接子指令（中間可能有 --旗標）：
//   npm exec wrangler preview
//   node /…/node_modules/.bin/wrangler deploy
//   node --no-warnings /…/node_modules/wrangler/wrangler-dist/cli.js versions upload
//   node /…/wrangler.js --config wrangler.toml preview（前面的旗標可以帶值）
const SUBCOMMAND_RE = /wrangler\S*\s+(?:-\S+(?:\s+[^-\s]\S*)?\s+)*(preview|versions\s+upload|deploy|dev|types)(?=\s|$)/

function procInfo(pid, readFile) {
  const cmdline = String(readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0').filter(Boolean).join(' ')
  const stat = String(readFile(`/proc/${pid}/stat`, 'utf8'))
  // stat 的第 2 欄是 (程式名)，可能含空白，所以從最後一個 ) 後面開始數：state ppid …
  const ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1])
  return { cmdline, ppid }
}

/**
 * 回 'preview'、'versions upload'、'deploy'、'dev'、'types'；找不到回 null。
 * @param {object} [o]
 * @param {number} [o.startPid]   從哪個行程開始往上找（預設父行程：wrangler 用 sh 跑 [build]）
 * @param {Function} [o.readFile] 測試用
 * @param {number} [o.maxDepth]
 */
function wranglerSubcommand({ startPid = process.ppid, readFile = fs.readFileSync, maxDepth = 10 } = {}) {
  try {
    let pid = startPid
    for (let i = 0; i < maxDepth && Number.isInteger(pid) && pid > 1; i += 1) {
      const { cmdline, ppid } = procInfo(pid, readFile)
      const m = SUBCOMMAND_RE.exec(cmdline)
      if (m) return m[1].replace(/\s+/g, ' ')
      pid = ppid
    }
  } catch {
    // 沒有 /proc 或讀不到：不知道
  }
  return null
}

module.exports = { SUBCOMMAND_RE, wranglerSubcommand }

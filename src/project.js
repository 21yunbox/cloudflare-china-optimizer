// 找出、接上 Cloudflare 專案的那一步（init 用）。
//
// 每個專案一個隨機的專案 ID（UUID）。它寫在接上去的那行指令裡（--project <ID>），
// agent 送申請時當 platform_project_id 送出，21app 就把這個專案綁到那筆申請；
// 之後每次部署，build 裡那一步用同一個 ID 查狀態。不需要 Cloudflare 的金鑰或帳號 ID。
//
// 接在哪裡（Cloudflare 沒有讓第三方掛進 build 的外掛機制，只能放在 repo 裡、build 一定會跑到的地方）：
//   ‧ Workers（wrangler 設定裡沒有 pages_build_output_dir）：wrangler 的 [build] command。
//     wrangler deploy／versions upload 每次都會先跑它，Workers Builds 預設的部署指令就是 npx wrangler deploy。
//   ‧ Pages（wrangler 設定有 pages_build_output_dir，或根本沒有 wrangler 設定）：package.json 的 build script，
//     Pages 的 build command 多半是 npm run build。
//   ‧ 用 Cloudflare Vite plugin（@cloudflare/vite-plugin）的 Workers：也掛 package.json 的 build script。
//     Cloudflare 文件說 custom build 對 Vite plugin 的專案不適用（部署用的是 vite build 產生的設定），
//     而這種專案的 Workers Builds build command 就是 npm run build。
//
// 接上去的指令一律包成「原本的指令 && (我們的指令 || exit 0)」：
//   原本的 build 失敗照樣失敗；我們這一步不管怎樣（連套件不見了）都不會讓 build 失敗。
//   sh 和 Windows 的 cmd 都看得懂這個寫法。
'use strict'

const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const { parseJsonc } = require('./jsonc')

const BIN = '21yunbox-china-optimizer'
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/
// 已經接上的那一行：…21yunbox-china-optimizer --project <ID>…
const HOOK_RE = /21yunbox-china-optimizer\s+--project[=\s]+([A-Za-z0-9][A-Za-z0-9_-]{0,99})/
const WRANGLER_FILES = ['wrangler.jsonc', 'wrangler.json', 'wrangler.toml']

function newProjectId() {
  return crypto.randomUUID()
}

function hookCommand(projectId) {
  return `${BIN} --project ${projectId}`
}

/** 接在原本指令後面：原本的失敗照樣失敗，我們這一步永遠不讓它失敗。 */
function chain(existing, projectId) {
  const guarded = `${hookCommand(projectId)} || exit 0`
  const before = String(existing || '').trim()
  return before ? `${before} && (${guarded})` : guarded
}

function readIfExists(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

/** 這個資料夾的 wrangler 設定：{ file, text, kind: 'jsonc'|'toml' }，沒有就 null。 */
function findWranglerConfig(dir) {
  for (const name of WRANGLER_FILES) {
    const file = path.join(dir, name)
    const text = readIfExists(file)
    if (text !== null) return { file, name, text, kind: name.endsWith('.toml') ? 'toml' : 'jsonc' }
  }
  return null
}

/** TOML 最上層（第一個 [table] 之前）的 key = "value"。只認單行的字串。 */
function tomlTopLevelString(text, key) {
  const top = text.split(/^[ \t]*\[/m)[0]
  const m = new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*(?:"((?:[^"\\\\]|\\\\.)*)"|'([^']*)')`, 'm').exec(top)
  if (!m) return null
  if (m[2] !== undefined) return m[2]
  try {
    return JSON.parse(`"${m[1]}"`)
  } catch {
    return m[1]
  }
}

/** 專案資訊：類型（workers／pages）、名稱、設定檔、已經接上的專案 ID。 */
function inspect(dir) {
  const wrangler = findWranglerConfig(dir)
  const pkgText = readIfExists(path.join(dir, 'package.json'))
  let pkg = null
  try {
    pkg = pkgText ? JSON.parse(pkgText) : null
  } catch {
    pkg = null
  }

  let name = null
  let isPages = false
  if (wrangler) {
    if (wrangler.kind === 'toml') {
      name = tomlTopLevelString(wrangler.text, 'name')
      isPages = tomlTopLevelString(wrangler.text, 'pages_build_output_dir') !== null
    } else {
      const parsed = parseJsonc(wrangler.text) || {}
      name = typeof parsed.name === 'string' ? parsed.name : null
      isPages = typeof parsed.pages_build_output_dir === 'string'
    }
  }
  const type = wrangler && !isPages ? 'workers' : 'pages'
  const deps = { ...((pkg && pkg.dependencies) || {}), ...((pkg && pkg.devDependencies) || {}) }
  const usesVitePlugin = Boolean(deps['@cloudflare/vite-plugin'])

  // 已經接上的專案 ID：看 package.json 的 scripts 和 wrangler 設定
  let projectId = null
  const haystacks = []
  if (pkg && pkg.scripts && typeof pkg.scripts === 'object') haystacks.push(...Object.values(pkg.scripts).map(String))
  if (wrangler) haystacks.push(wrangler.text)
  for (const text of haystacks) {
    const m = HOOK_RE.exec(text)
    if (m) {
      projectId = m[1]
      break
    }
  }

  return {
    type,
    // 接在哪裡：wrangler 的 [build]（一般 Workers）或 package.json 的 build script（Pages、Vite plugin 的 Workers）
    hookIn: type === 'workers' && !usesVitePlugin ? 'wrangler' : 'package.json',
    name: name || (pkg && typeof pkg.name === 'string' ? pkg.name : null),
    wrangler,
    pkg,
    pkgText,
    projectId,
    hasDependency: Boolean(
      pkg && ((pkg.devDependencies && pkg.devDependencies['@21yunbox/cloudflare-china-optimizer']) ||
        (pkg.dependencies && pkg.dependencies['@21yunbox/cloudflare-china-optimizer'])),
    ),
  }
}

class CannotWire extends Error {}

/** package.json 的 build script 後面接上我們這一步。回新的檔案內容。 */
function wirePackageJson(pkgText, projectId) {
  let pkg
  try {
    pkg = JSON.parse(pkgText)
  } catch {
    throw new CannotWire('package.json is not valid JSON.')
  }
  const build = pkg.scripts && pkg.scripts.build
  if (typeof build !== 'string' || !build.trim()) {
    throw new CannotWire('package.json has no "build" script to add the step to.')
  }
  pkg.scripts.build = chain(build, projectId)
  const indent = (/^[ \t]+(?=")/m.exec(pkgText) || ['  '])[0]
  return JSON.stringify(pkg, null, indent) + (pkgText.endsWith('\n') ? '\n' : '')
}

/** wrangler.toml 的 [build] command。回新的檔案內容。 */
function wireToml(text, projectId) {
  if (/^[ \t]*build[ \t]*=/m.test(text.split(/^[ \t]*\[/m)[0])) {
    throw new CannotWire('wrangler.toml sets build inline (build = { … }); add the step to its command by hand.')
  }
  const header = /^[ \t]*\[build\][ \t]*(#.*)?$/m.exec(text)
  if (!header) {
    const sep = text.endsWith('\n') ? '' : '\n'
    return `${text}${sep}\n[build]\ncommand = ${JSON.stringify(chain('', projectId))}\n`
  }
  const sectionStart = header.index + header[0].length
  const rest = text.slice(sectionStart)
  const nextTable = /^[ \t]*\[/m.exec(rest)
  const section = nextTable ? rest.slice(0, nextTable.index) : rest
  const cmd = /^([ \t]*)command[ \t]*=[ \t]*(.*)$/m.exec(section)
  if (!cmd) {
    const insertAt = sectionStart
    return `${text.slice(0, insertAt)}\ncommand = ${JSON.stringify(chain('', projectId))}${text.slice(insertAt)}`
  }
  const raw = cmd[2]
  let existing
  let after
  let m
  if ((m = /^"((?:[^"\\]|\\.)*)"(.*)$/.exec(raw)) && !raw.startsWith('"""')) {
    try {
      existing = JSON.parse(`"${m[1]}"`)
    } catch {
      throw new CannotWire('Could not read the [build] command in wrangler.toml.')
    }
    after = m[2]
  } else if ((m = /^'([^']*)'(.*)$/.exec(raw)) && !raw.startsWith("'''")) {
    existing = m[1]
    after = m[2]
  } else {
    throw new CannotWire('The [build] command in wrangler.toml spans several lines; add the step by hand.')
  }
  const line = `${cmd[1]}command = ${JSON.stringify(chain(existing, projectId))}${after}`
  const lineStart = sectionStart + cmd.index
  return text.slice(0, lineStart) + line + text.slice(lineStart + cmd[0].length)
}

/** wrangler.jsonc／wrangler.json 最上層加 "build": { "command": … }。回新的檔案內容。 */
function wireJsonc(text, projectId, fileName = 'wrangler.jsonc') {
  const parsed = parseJsonc(text)
  if (!parsed) throw new CannotWire(`Could not read ${fileName}.`)
  if (parsed.build !== undefined) {
    throw new CannotWire(`${fileName} already has "build"; add the step to its command by hand.`)
  }
  // 最上層物件的 {：跳過開頭的空白和註解
  let i = 0
  while (i < text.length) {
    if (/\s/.test(text[i])) i += 1
    else if (text.startsWith('//', i)) i = text.indexOf('\n', i) === -1 ? text.length : text.indexOf('\n', i)
    else if (text.startsWith('/*', i)) i = text.indexOf('*/', i) === -1 ? text.length : text.indexOf('*/', i) + 2
    else break
  }
  if (text[i] !== '{') throw new CannotWire(`Could not read ${fileName}.`)
  const indent = (/\n([ \t]+)\S/.exec(text) || [null, '  '])[1]
  const entry = `"build": { "command": ${JSON.stringify(chain('', projectId))} }`
  const empty = Object.keys(parsed).length === 0
  // 第一個欄位是 "$schema": "…", 的話，排在它後面（慣例上 $schema 放最上面）
  const schema = /^\s*"\$schema"\s*:\s*"(?:[^"\\]|\\.)*"\s*,[ \t]*/.exec(text.slice(i + 1))
  const at = schema ? i + 1 + schema[0].length : i + 1
  return `${text.slice(0, at)}\n${indent}${entry}${empty ? '\n' : ','}${text.slice(at)}`
}

/**
 * 接上去。回 { projectId, already, type, name, file, changed }。接不上丟 CannotWire（訊息給人看）。
 * dryRun：只算不寫。
 */
function wire(dir, { projectId = null, dryRun = false } = {}) {
  const info = inspect(dir)
  if (info.projectId) {
    return { projectId: info.projectId, already: true, type: info.type, name: info.name, file: null, info }
  }
  const id = projectId || newProjectId()
  if (!ID_RE.test(id)) throw new CannotWire(`Not a valid project ID: ${id}`)

  let file
  let content
  if (info.hookIn === 'wrangler') {
    file = info.wrangler.file
    content = info.wrangler.kind === 'toml'
      ? wireToml(info.wrangler.text, id)
      : wireJsonc(info.wrangler.text, id, info.wrangler.name)
  } else {
    if (info.pkgText === null) {
      throw new CannotWire('No package.json here. Run this in the folder Cloudflare builds (its root directory).')
    }
    file = path.join(dir, 'package.json')
    content = wirePackageJson(info.pkgText, id)
  }
  if (!dryRun) fs.writeFileSync(file, content)
  return { projectId: id, already: false, type: info.type, name: info.name, file, content, info }
}

module.exports = {
  BIN,
  ID_RE,
  HOOK_RE,
  CannotWire,
  newProjectId,
  hookCommand,
  chain,
  inspect,
  wire,
  wirePackageJson,
  wireToml,
  wireJsonc,
  tomlTopLevelString,
}

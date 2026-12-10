#!/usr/bin/env node
// 21YunBox China Optimizer for Cloudflare。說明見 README.md；接在 build 裡那一步永遠 exit 0。
'use strict'

let hookMode = true
try {
  hookMode = !process.argv.slice(2).some((a) => a === 'init' || a === 'status' || a === '-h' || a === '--help')
  require('../src/cli')
    .main()
    .then(
      (code) => {
        process.exitCode = hookMode ? 0 : code
      },
      () => {
        process.exitCode = hookMode ? 0 : 1
      },
    )
} catch {
  process.exitCode = hookMode ? 0 : 1
}

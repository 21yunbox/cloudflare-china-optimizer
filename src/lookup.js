// 查狀態：GET https://app.21cloudbox.com/api/connect/v1/cloudflare/status?project=<專案 ID>&v=<版本>
//
// 只送專案 ID 和套件版本。回來的只有狀態和日期：
//   { "status": "received", "since": "2026-12-07", "requested": "2026-12-07" } 或 { "status": "none" }
// 3 秒逾時，永遠不丟例外：查不到就顯示「Couldn't check the status this time.」，build 照常繼續。
// （照 netlify-plugin-china-optimizer 的 src/lookup.js，只換了網址。）
'use strict'

const http = require('node:http')
const https = require('node:https')

const STATUS_API = 'https://app.21cloudbox.com/api/connect/v1/cloudflare/status'
const TIMEOUT_MS = 3000

/**
 * @param {object} o
 * @param {string|null} o.projectId
 * @param {string} o.version
 * @param {string} [o.apiUrl]     只給測試或打本機、staging 的 21app 用（YB_CHINA_OPTIMIZER_API_URL）
 * @param {number} [o.timeoutMs]
 * @returns {Promise<{ok: true, data: object} | {ok: false, error: string}>}
 */
function lookupStatus({ projectId, version, apiUrl = STATUS_API, timeoutMs = TIMEOUT_MS }) {
  return new Promise((resolve) => {
    if (!projectId) {
      resolve({ ok: false, error: 'no project ID' })
      return
    }
    let url
    try {
      url = new URL(apiUrl)
      url.searchParams.set('project', projectId)
      url.searchParams.set('v', version || '')
    } catch (error) {
      resolve({ ok: false, error: `bad API URL: ${error.message}` })
      return
    }
    const client = url.protocol === 'http:' ? http : https
    let settled = false
    let timer = null
    const done = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }
    let req
    try {
      req = client.get(
        url,
        // agent: false：不留 keep-alive 連線，查完 build 就能馬上往下走
        { agent: false, headers: { accept: 'application/json', 'user-agent': `21yunbox-cloudflare-china-optimizer/${version || '0'}` } },
        (res) => {
          let body = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            body += chunk
            if (body.length > 16384) req.destroy(new Error('response too large'))
          })
          res.on('end', () => {
            if (res.statusCode !== 200) {
              done({ ok: false, error: `HTTP ${res.statusCode}` })
              return
            }
            try {
              done({ ok: true, data: JSON.parse(body) })
            } catch {
              done({ ok: false, error: 'invalid JSON' })
            }
          })
          res.on('error', (error) => done({ ok: false, error: error.message }))
        },
      )
    } catch (error) {
      done({ ok: false, error: error.message })
      return
    }
    timer = setTimeout(() => {
      req.destroy(new Error('timeout'))
      done({ ok: false, error: 'timeout' })
    }, timeoutMs)
    req.on('error', (error) => done({ ok: false, error: error.message }))
  })
}

module.exports = { STATUS_API, TIMEOUT_MS, lookupStatus }

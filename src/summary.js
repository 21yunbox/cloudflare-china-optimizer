// 依查到的狀態組出要印在 build 輸出裡的那一段（copy-en.md A6 的 Cloudflare 版）。
// 純函式：不連網、不讀環境變數（lookup.js 查、cli.js 印）。
//
// 永遠不顯示聯絡 email 或其他個資：看得到 build 輸出的人不一定是送申請的人，所以只放狀態。
'use strict'

const m = require('./messages')

const KNOWN_STATUSES = ['received', 'in_review', 'contacted', 'setup', 'live', 'closed']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** '2026-12-07' → 'Dec 7, 2026'。其他格式 → null。 */
function shortDate(ymd) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''))
  if (!match) return null
  const month = MONTHS[Number(match[2]) - 1]
  if (!month) return null
  return `${month} ${Number(match[3])}, ${match[1]}`
}

/** A6 的摘要句。withDate：received 那句前面帶日期（明細裡那行不帶）。 */
function statusSummary(status, requested, { withDate = true } = {}) {
  if (status === 'received') {
    const date = withDate ? shortDate(requested) : null
    return date ? `Request received ${date}. ${m.SUMMARY.received}` : `Request received. ${m.SUMMARY.received}`
  }
  return m.SUMMARY[status] || m.SUMMARY.unknown
}

/** 還沒開始時的網頁表單連結：帶專案 ID（送出就綁上這個專案）和已知的網域。 */
function webFormUrl({ projectId, host }) {
  const params = new URLSearchParams()
  if (projectId) params.set('project', projectId)
  if (host) params.set('origin', host)
  const qs = params.toString()
  return qs ? `${m.WEB_FORM_URL}?${qs}` : m.WEB_FORM_URL
}

function notStartedText({ projectId, host }) {
  return [m.OVERLAY, `${m.TO_GET_STARTED}\n${webFormUrl({ projectId, host })}`, m.GOOD_TO_KNOW].join('\n\n')
}

function startedText({ status, requested, host }) {
  const date = shortDate(requested)
  const site = host || 'this site'
  const first = date ? `Request for ${site}, received ${date}.` : `Request for ${site}.`
  const lines = KNOWN_STATUSES.includes(status)
    ? `${first}\nStatus: ${statusSummary(status, requested, { withDate: false })}`
    : first
  return [
    lines,
    `Updates go to the contact email on file. Follow progress:\n${m.FOLLOW_URL} (sign in with that email)`,
    `Not you, or need to change something? ${m.CONTACT_URL}`,
  ].join('\n\n')
}

/**
 * @param {object} o
 * @param {boolean} [o.offline]   YB_CHINA_OPTIMIZER_OFFLINE
 * @param {{ok: boolean, data?: any, error?: string}|null} [o.lookup]  lookup.js 的結果
 * @param {string|null} [o.projectId]
 * @param {string|null} [o.host]  已知的網域（YB_CHINA_OPTIMIZER_ORIGIN），沒有就寫 this site
 * @returns {{title: string, summary: string, text?: string}}
 */
function itemFor({ offline = false, lookup = null, projectId = null, host = null }) {
  const title = m.TITLE
  if (offline) {
    return { title, summary: m.SUMMARY.offline, text: notStartedText({ projectId, host }) }
  }
  if (!lookup || !lookup.ok || !lookup.data || typeof lookup.data.status !== 'string') {
    return { title, summary: m.SUMMARY.lookupFailed }
  }
  const { status, requested } = lookup.data
  if (status === 'none') {
    return { title, summary: m.SUMMARY.notStarted, text: notStartedText({ projectId, host }) }
  }
  return {
    title,
    summary: KNOWN_STATUSES.includes(status) ? statusSummary(status, requested) : m.SUMMARY.unknown,
    text: startedText({ status, requested, host }),
  }
}

/** 印出來的樣子：標題一行、摘要一行，明細縮排兩格。前後各空一行，在 build 輸出裡好找。 */
function render(item) {
  const body = [`${item.title}: ${item.summary}`]
  if (item.text) {
    body.push('')
    for (const line of item.text.split('\n')) body.push(line ? `  ${line}` : '')
  }
  return `\n${body.join('\n')}\n`
}

/** YB_CHINA_OPTIMIZER_OFFLINE=true：不查狀態。 */
function isOffline(env = process.env) {
  return /^(1|true|yes)$/i.test(String(env.YB_CHINA_OPTIMIZER_OFFLINE || '').trim())
}

module.exports = { KNOWN_STATUSES, shortDate, statusSummary, webFormUrl, itemFor, render, isOffline }

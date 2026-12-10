// 21YunBox China Optimizer 在 Cloudflare build 輸出裡顯示的字。
//
// 文案來源：21cloudbox-astro research/drafts/netlify-plugin-relaunch/copy-en.md（A6 是 Netlify 的 deploy summary）。
// 要改字先回 copy-en.md 改，再搬過來。
//
//   ‧ 標 APPROVED 的：照 A6 原句（跟平台無關的那些），Toby 已核准。
//   ‧ 標 DRAFT 的：Cloudflare 才有的新字（2026-12-09 草稿），等 Toby 核准；核准前不能發佈。
//
// 規則（copy-en.md Ground rules／Part E）：不寫 proxy；不寫價格；不點名其他廠商；
// 「deploy」只指客戶自己的部署；不用「log」形容狀態。Cloudflare 的 build 輸出不渲染 Markdown，
// 所以這裡是純文字、網址單獨一行（Netlify 那版的 <…> 和兩個空白的換行在這裡不需要）。
'use strict'

// APPROVED（A6 Title）
const TITLE = '21YunBox China Optimizer'

// APPROVED（A6 的連結）
const FOLLOW_URL = 'https://app.21cloudbox.com/connect/'
const CONTACT_URL = 'https://www.21cloudbox.com/contact.html'
// C1 的 Cloudflare 版（21app 註冊 cloudflare 之後才有這一頁）
const WEB_FORM_URL = 'https://app.21cloudbox.com/connect/cloudflare/'

// DRAFT：A6 那段 overlay 說明，「without leaving Netlify」換成 Cloudflare，其餘一字不差
const OVERLAY =
  '21YunBox China Optimizer helps you run this site in mainland China without leaving Cloudflare. ' +
  'Whatever makes a site fast in mainland China happens inside the country, and serving from inside ' +
  'the country is what needs the ICP filing. We handle the filing, and the 21YunBox Optimizer, an ' +
  'overlay on your existing site, keeps what already loads well on its direct path and delivers only ' +
  'the slow, unstable or blocked resources over our compliant network.'

// APPROVED（A6 Good to know）
const GOOD_TO_KNOW =
  'Good to know: a person from our team replies within 24–48 hours. The ICP filing needs a legal entity ' +
  "in mainland China and takes weeks, not days. If this site qualifies, you'll get a plan and a quote " +
  'before anything starts.'

// 一行摘要，依狀態（A6 Summary）
const SUMMARY = {
  // DRAFT：Cloudflare 沒有 dashboard extension，還沒開始的專案改指向網頁表單
  notStarted: 'Run this site in mainland China: get started with 21YunBox China Optimizer on the web.',
  // APPROVED（A6）
  received: 'Our compliance team will review this site and contact you.',
  in_review: 'Our compliance team is reviewing this site.',
  contacted: "We've contacted you about the ICP filing and the Optimizer setup. Check your inbox.",
  setup: 'ICP filing and Optimizer setup in progress with your team.',
  live: 'The 21YunBox Optimizer delivers this site in mainland China.',
  closed: 'Closed. To start again, contact us.',
  lookupFailed: "Couldn't check the status this time. Your deploy isn't affected.",
  offline: 'Status check turned off (YB_CHINA_OPTIMIZER_OFFLINE).',
  // A6 明細裡的現成句（Netlify 版也這樣用）：這個版本還不認得的狀態
  unknown: 'Updates go to the contact email on file.',
}

// DRAFT：還沒開始時怎麼開始（A6「To get started (origin domain and email, about a minute)」的前半句照用）
const TO_GET_STARTED = 'To get started (origin domain and email, about a minute):'

module.exports = {
  TITLE,
  FOLLOW_URL,
  CONTACT_URL,
  WEB_FORM_URL,
  OVERLAY,
  GOOD_TO_KNOW,
  SUMMARY,
  TO_GET_STARTED,
}

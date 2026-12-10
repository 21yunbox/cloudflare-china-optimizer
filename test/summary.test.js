'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

const m = require('../src/messages')
const summary = require('../src/summary')

const PID = '3c9e5a10-2b4d-4f6e-8a1c-cf0000000001'

test('received: summary carries the date, details say where to follow progress', () => {
  const item = summary.itemFor({ lookup: { ok: true, data: { status: 'received', since: '2026-12-07', requested: '2026-12-07' } }, projectId: PID })
  assert.equal(item.title, '21YunBox China Optimizer')
  assert.equal(item.summary, 'Request received Dec 7, 2026. Our compliance team will review this site and contact you.')
  assert.match(item.text, /^Request for this site, received Dec 7, 2026\.\nStatus: Request received\. Our compliance team/)
  assert.match(item.text, /https:\/\/app\.21cloudbox\.com\/connect\/ \(sign in with that email\)/)
  assert.match(item.text, /Not you, or need to change something\? https:\/\/www\.21cloudbox\.com\/contact\.html/)
})

test('later statuses use the approved A6 lines', () => {
  for (const status of ['in_review', 'contacted', 'setup', 'live', 'closed']) {
    const item = summary.itemFor({ lookup: { ok: true, data: { status, requested: '2026-12-07' } } })
    assert.equal(item.summary, m.SUMMARY[status])
  }
})

test('not started: how to get started on the web, bound to this project', () => {
  const item = summary.itemFor({ lookup: { ok: true, data: { status: 'none' } }, projectId: PID, host: 'www.example.com' })
  assert.equal(item.summary, m.SUMMARY.notStarted)
  assert.ok(item.text.startsWith(m.OVERLAY))
  assert.ok(item.text.includes(`https://app.21cloudbox.com/connect/cloudflare/?project=${PID}&origin=www.example.com`))
  assert.ok(item.text.endsWith(m.GOOD_TO_KNOW))
})

test('lookup failed or our own error: one line, the deploy is not affected', () => {
  for (const lookup of [null, { ok: false, error: 'timeout' }, { ok: true, data: {} }, { ok: true, data: 'nope' }]) {
    const item = summary.itemFor({ lookup })
    assert.deepEqual(item, { title: m.TITLE, summary: "Couldn't check the status this time. Your deploy isn't affected." })
  }
})

test('offline and unknown statuses', () => {
  assert.equal(summary.itemFor({ offline: true }).summary, m.SUMMARY.offline)
  const unknown = summary.itemFor({ lookup: { ok: true, data: { status: 'something_new', requested: '2026-12-07' } } })
  assert.equal(unknown.summary, 'Updates go to the contact email on file.')
  assert.doesNotMatch(unknown.text, /Status:/)
})

test('render: title and summary on one line, details indented', () => {
  const out = summary.render({ title: 'T', summary: 'S', text: 'a\n\nb' })
  assert.equal(out, '\nT: S\n\n  a\n\n  b\n')
  assert.equal(summary.render({ title: 'T', summary: 'S' }), '\nT: S\n')
})

test('copy rules: no proxy, no prices, no other vendors, no "log"', () => {
  const all = JSON.stringify(m)
  assert.doesNotMatch(all, /prox/i)
  assert.doesNotMatch(all, /[$¥€]|\bprice|\bUSD\b|\bRMB\b/i)
  assert.doesNotMatch(all, /china network|\bnetlify\b|\bvercel\b|\baws\b|akamai|alibaba|tencent/i)
  assert.doesNotMatch(all, /\blog\b/i)
})

// 讀 wrangler.jsonc：去掉註解和結尾逗號再 JSON.parse。只用來「看」（有沒有 build、name 是什麼），
// 寫回去一律做最小的文字插入（見 project.js），不重新序列化，保留使用者的註解和排版。
'use strict'

/** 字串的結尾（text[start] 是開頭的引號），回結尾引號後面的位置。 */
function skipString(text, start) {
  let j = start + 1
  while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1
  return j + 1
}

/** 去掉 // 和 /* *\/ 註解（字串裡的不動）。 */
function stripComments(text) {
  let out = ''
  let i = 0
  while (i < text.length) {
    const c = text[i]
    const next = text[i + 1]
    if (c === '"') {
      const end = skipString(text, i)
      out += text.slice(i, end)
      i = end
    } else if (c === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i += 1
    } else if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2)
      i = end === -1 ? text.length : end + 2
    } else {
      out += c
      i += 1
    }
  }
  return out
}

/** 去掉 } 或 ] 前面的結尾逗號（字串裡的不動）。輸入要先去掉註解。 */
function stripTrailingCommas(text) {
  let out = ''
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if (c === '"') {
      const end = skipString(text, i)
      out += text.slice(i, end)
      i = end
      continue
    }
    if (c === ',') {
      let j = i + 1
      while (j < text.length && /\s/.test(text[j])) j += 1
      if (text[j] === '}' || text[j] === ']') {
        i += 1
        continue
      }
    }
    out += c
    i += 1
  }
  return out
}

function stripJsonc(text) {
  return stripTrailingCommas(stripComments(String(text)))
}

/** 解析失敗回 null，不丟例外。 */
function parseJsonc(text) {
  try {
    const value = JSON.parse(stripJsonc(text))
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

module.exports = { stripJsonc, parseJsonc }

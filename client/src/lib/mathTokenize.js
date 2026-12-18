// Tokens retain the original source so failed renders can show exactly what was entered.
export function tokenizeMath(input) {
  const text = String(input ?? '')
  const tokens = []
  let plain = ''
  let count = 0
  const flush = () => {
    if (plain) tokens.push({ type: 'text', value: plain })
    plain = ''
  }

  for (let i = 0; i < text.length;) {
    if (text[i] === '\\' && text[i + 1] === '$') {
      plain += '$'
      i += 2
      continue
    }
    // Preserve escaped backslashes as a pair.
    if (text[i] === '\\' && text[i + 1] === '\\') {
      plain += '\\\\'
      i += 2
      continue
    }
    let open, close, display = false
    if (text.startsWith('$$', i)) {
      open = close = '$$'
      display = true
    } else if (text[i] === '$' && /\S/.test(text[i + 1] || '')) {
      open = close = '$'
    } else if (text.startsWith('\\(', i)) {
      open = '\\('
      close = '\\)'
    } else if (text.startsWith('\\[', i)) {
      open = '\\['
      close = '\\]'
      display = true
    }
    if (!open) {
      plain += text[i++]
      continue
    }
    let end = i + open.length
    for (; end < text.length; end++) {
      if (text.startsWith(close, end)) {
        if (close !== '$' || (end > i + 1 && /\S/.test(text[end - 1]) && !/[0-9]/.test(text[end + 1] || ''))) break
      }
      if (text[end] === '\\') { end++; continue }
    }
    if (end >= text.length) {
      plain += text.slice(i)
      break
    }
    const source = text.slice(i, end + close.length)
    const value = text.slice(i + open.length, end)
    if (count >= 50 || (!display && value.length > 500)) {
      plain += source
    } else {
      flush()
      tokens.push({ type: 'math', value, display, source, start: i, end: end + close.length, openLength: open.length, closeLength: close.length })
      count++
    }
    i = end + close.length
  }
  flush()
  return tokens
}

export function containsMath(text) {
  return tokenizeMath(text).some(token => token.type === 'math')
}

/** Đọc CSV theo RFC 4180, tự nhận dấu phẩy, chấm phẩy hoặc tab. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const head = text.split(/\r?\n/, 1)[0]!
  const sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0]!
  const out: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  const endRow = () => {
    row.push(cell); cell = ''
    if (row.some(v => v.trim())) out.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (ch === '"' && !cell.trim()) { quoted = true; cell = '' }
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n') endRow()
    else if (ch !== '\r') cell += ch
  }
  if (cell || row.length) endRow()
  return out
}

/** Ô bắt đầu bằng = + - @ được chặn để Excel không chạy như công thức. */
const cellOut = (v: unknown) => {
  if (v === null || v === undefined) return ''
  let s = v instanceof Date ? v.toISOString() : String(v)
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export const toCsv = (header: string[], data: unknown[][]) =>
  '\uFEFF' + [header, ...data].map(r => r.map(cellOut).join(',')).join('\r\n') + '\r\n'

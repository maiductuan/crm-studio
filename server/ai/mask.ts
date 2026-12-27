import { normPhone } from '../lib/text.ts'

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu
const PHONE = /(?<![\d.,])\(?(?:\+84|0084|84(?=\d{9}(?!\d))|0)(?:[ .\-]?\(?\d\)?){8,10}(?!\d)/g
const TAX_BRANCH = /(?<![\d.,])\d{10}-\d{3}(?!\d)/g
/** Bỏ qua dãy 10 số là số tiền: tận cùng nhiều số 0 hoặc có đơn vị tiền theo sau. */
const TAX = /(?<![\d.,])(?!\d*0{5}(?!\d))\d{10}(?![.,]?\d)(?!\s*(?:đ|vnd|đồng))/gi
const DATE = /^\d{1,2}[ .\-]\d{1,2}[ .\-](?:19|20)\d{2}/
const isPhone = (s: string) => { const n = normPhone(s) ?? ''; return !DATE.test(s) && /^0(?:(?:3[2-9]|5[25689]|7[06-9]|8\d|9\d)\d{7}|2\d{9})$/.test(n) }
/** Đoạn dài nhất tính từ đầu là số điện thoại, để "0903123456 2 cái" vẫn được che. */
const phoneIn = (s: string) => { for (let i = s.length; i > 8; i--) if (/[\d)]/.test(s[i - 1]!) && !/\d/.test(s[i] ?? '') && isPhone(s.slice(0, i))) return s.slice(0, i); return null }

/** Thay số điện thoại, email, mã số thuế bằng ký hiệu trước khi gửi ra ngoài. Bảng thay thế chỉ nằm trong bộ nhớ. */
export class Masker {
  private byValue = new Map<string, string>()
  private byToken = new Map<string, string>()
  private known: [string, string][] = []
  private count: Record<string, number> = {}
  private token(kind: 'SDT' | 'EMAIL' | 'MST', value: string) {
    const id = `${kind}:${kind === 'SDT' ? normPhone(value) : value.toLowerCase()}`
    let t = this.byValue.get(id)
    if (!t) {
      this.count[kind] = (this.count[kind] ?? 0) + 1
      t = `[${kind}_${this.count[kind]}]`
      this.byValue.set(id, t); this.byToken.set(t, value)
    }
    return t
  }
  /** Khai báo giá trị đã biết từ hồ sơ, kể cả khi viết không theo mẫu thường gặp. */
  learn(kind: 'SDT' | 'EMAIL' | 'MST', value?: string | null) {
    const v = value?.trim()
    if (v && v.length >= 5) { this.known.push([v, this.token(kind, v)]); this.known.sort((a, b) => b[0].length - a[0].length) }
  }
  mask(text: string) {
    let s = text
    for (const [v, t] of this.known) s = s.replaceAll(v, t)
    return s.replace(EMAIL, m => this.token('EMAIL', m)).replace(TAX_BRANCH, m => this.token('MST', m)).replace(PHONE, m => { const p = phoneIn(m); return p ? this.token('SDT', p) + m.slice(p.length) : m }).replace(TAX, m => this.token('MST', m))
  }
  unmask(text: string) { return text.replace(/\[(?:SDT|EMAIL|MST)_\d+\]/g, t => this.byToken.get(t) ?? '[không rõ]') }
  /** Giá trị gốc của một ký hiệu; null nếu AI tự nghĩ ra. */
  resolve(text: string) { const t = /\[(?:SDT|EMAIL|MST)_\d+\]/.exec(text)?.[0]; return (t && this.byToken.get(t)) || null }
}

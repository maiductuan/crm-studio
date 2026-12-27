/** Bỏ dấu tiếng Việt và viết thường để tìm kiếm. */
export const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim()

export const searchText = (...parts: (string | null | undefined)[]) => fold(parts.filter(Boolean).join(' '))

export const likePattern = (q: string) => `%${fold(q).replace(/[\\%_]/g, '\\$&')}%`

/** Chuẩn hóa số Việt Nam về dạng 0xxxxxxxxx; giữ nguyên chữ số với số nước ngoài. */
export function normPhone(phone?: string | null): string | null {
  let d = (phone ?? '').replace(/\D/g, '')
  if (d.startsWith('0084')) d = d.slice(2)
  if (d.startsWith('84') && d.length >= 11) d = '0' + d.slice(2)
  return d || null
}

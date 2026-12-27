import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, toCsv } from '../server/lib/csv.ts'
import { fold, normPhone } from '../server/lib/text.ts'
import { addWorkdays, atLocalHour, nextWorkday } from '../server/lib/time.ts'

const TZ = 'Asia/Ho_Chi_Minh'
test('CSV: dấu ngoặc, xuống dòng trong ô, BOM và dấu chấm phẩy', () => {
  assert.deepEqual(parseCsv('\uFEFFa;b\r\n"x;1";"nói ""ok""\nhai"\r\n;\r\n'), [['a', 'b'], ['x;1', 'nói "ok"\nhai']])
})
test('CSV xuất ra không chạy thành công thức trong Excel', () => {
  assert.ok(toCsv(['a'], [['=1+1'], ['+84903'], [-5]]).includes(`'=1+1\r\n'+84903\r\n-5`))
})
test('chuẩn hóa số điện thoại và bỏ dấu', () => {
  for (const s of ['0903 111 001', '+84 903-111-001', '0084903111001', '84903111001']) assert.equal(normPhone(s), '0903111001')
  assert.equal(normPhone(''), null)
  assert.equal(fold('Đặng Thị Ước'), 'dang thi uoc')
})
test('ngày làm việc bỏ qua cuối tuần theo múi giờ doanh nghiệp', () => {
  const fri = new Date('2026-12-25T03:00:00Z') // thứ Sáu 10h tại Việt Nam
  const d = atLocalHour(addWorkdays(fri, 2, [1, 2, 3, 4, 5], TZ), 9, TZ)
  assert.equal(d.toISOString(), '2026-12-29T02:00:00.000Z')
  // 18h UTC thứ Sáu đã là thứ Bảy tại Việt Nam
  assert.equal(nextWorkday(new Date('2026-12-25T18:00:00Z'), [1, 2, 3, 4, 5], TZ).toISOString(), '2026-12-27T18:00:00.000Z')
})

test('Che thông tin liên hệ: số điện thoại, email, mã số thuế; giữ số tiền và ngày', async () => {
  const { Masker } = await import('../server/ai/mask.ts'), m = new Masker()
  const s = m.mask('a@b.vn, 0903 123 456, +84.903.123.456, (028) 38221234, MST 0312345678-001, 0903123456; giá 1.250.000.000 hoặc 950000000, ngày 01-12-2026, 20/12/2026')
  assert.equal(s, '[EMAIL_1], [SDT_1], [SDT_1], [SDT_2], MST [MST_1], [SDT_1]; giá 1.250.000.000 hoặc 950000000, ngày 01-12-2026, 20/12/2026')
  assert.equal(new Masker().mask('0903123456 2 cái, mst 0101234567, 1250000000, 1234567890đ'), '[SDT_1] 2 cái, mst [MST_1], 1250000000, 1234567890đ')
  assert.equal(m.unmask('gọi [SDT_1], [SDT_9]'), 'gọi 0903 123 456, [không rõ]'); assert.equal(m.resolve('[EMAIL_7]'), null)
})
test('Đọc số tiền kiểu Việt Nam và quy đổi giờ địa phương', async () => {
  const { amounts } = await import('../server/ai/prompts.ts'), { localToDate } = await import('../server/lib/time.ts')
  for (const [s, v] of [['95.000.000đ', 95e6], ['150 triệu', 150e6], ['2tr5', 2.5e6], ['1,2 tỷ', 1.2e9], ['300k', 3e5], ['95tr', 95e6], ['2 tỷ rưỡi', 2.5e9], ['1.5 triệu', 1.5e6], ['1.250 triệu', 1.25e9]] as const) assert.ok(amounts(s).includes(v), `${s}: ${amounts(s)}`)
  assert.equal(localToDate('2026-12-31T09:00', TZ)!.toISOString(), '2026-12-31T02:00:00.000Z'); assert.equal(localToDate('2026-02-30T09:00', TZ), null)
})

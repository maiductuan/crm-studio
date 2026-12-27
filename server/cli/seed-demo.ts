/** Dữ liệu giả lập để dùng thử. Không chạy khi vận hành thật hoặc khi đã có người dùng. */
import { mkdir, writeFile } from 'node:fs/promises'
import { buildApp } from '../app.ts'
import { env } from '../config.ts'
import { one, pool } from '../db.ts'
import { hashPassword, randomToken } from '../lib/password.ts'

if (env.production) { console.error('Không tạo dữ liệu demo trong môi trường vận hành'); process.exit(1) }
if (await one(pool, 'select 1 from users')) { console.log('Đã có người dùng, bỏ qua dữ liệu demo'); await pool.end(); process.exit(0) }

const pw = randomToken(9), hash = await hashPassword(pw)
const mk = async (name: string, email: string, role: string, extra = false) =>
  ({ email, id: (await one(pool, `insert into users(name,email,role,password_hash,must_change_password,can_export,can_view_business) values ($1,$2,$3,$4,false,$5,$5) returning id`, [name, email, role, hash, extra])).id as string })
const admin = await mk('Quản trị Demo', 'admin@demo.example', 'admin', true)
const gd = await mk('Hoàng Giám Đốc', 'giamdoc@demo.example', 'director', true)
const minh = await mk('Phạm Minh', 'minh@demo.example', 'lead'), lan = await mk('Nguyễn Lan', 'lan@demo.example', 'sales'), huy = await mk('Trần Huy', 'huy@demo.example', 'sales')
const team = await one(pool, `insert into teams(name) values ('Kinh doanh 1') returning id`)
for (const u of [minh, lan, huy]) await pool.query('insert into memberships values ($1,$2,$3)', [team.id, u.id, u === minh])
const ha = await mk('Vũ Thu Hà', 'ha@demo.example', 'lead'), quan = await mk('Đỗ Quân', 'quan@demo.example', 'sales'), my = await mk('Lê Trà My', 'my@demo.example', 'sales')
const team2 = await one(pool, `insert into teams(name) values ('Kinh doanh 2') returning id`)
for (const u of [ha, quan, my]) await pool.query('insert into memberships values ($1,$2,$3)', [team2.id, u.id, u === ha])

for (const [name, color] of [['Nóng', '#b3341a'], ['Khách cũ', '#1d4ed8'], ['Đại lý', '#4d7c0f']]) await pool.query('insert into tags(name,name_norm,color,created_by) values ($1,$2,$3,$4)', [name, name!.toLocaleLowerCase('vi'), color, admin.id])

for (const [u, amount] of [[lan, 180e6], [huy, 90e6], [minh, 60e6], [quan, 180e6], [my, 110e6], [ha, 60e6]] as const)
  // Mục tiêu tăng dần tới tháng này.
  await pool.query(`insert into sales_targets(user_id,month,amount,set_by) select $1, (date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh') - make_interval(months=>m))::date, $2::numeric - m * 10000000, $3 from generate_series(0,5) m`, [u.id, amount, gd.id])

// Đi qua API thật để dữ liệu demo luôn đúng quy tắc nghiệp vụ.
const app = await buildApp()
const client = async (email: string) => {
  const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email, password: pw }, headers: { 'x-crm-client': '1' } })
  const cookie = `${r.cookies[0]!.name}=${r.cookies[0]!.value}`
  return async (url: string, payload?: any) => {
    const x = await app.inject({ method: payload ? 'POST' : 'GET', url: `/api${url}`, payload, headers: { cookie, 'x-crm-client': '1' } })
    if (x.statusCode !== 200) throw new Error(`${url}: ${x.body}`)
    return x.json()
  }
}
const [asMinh, asLan, asHuy, asHa, asQuan, asMy] = [await client(minh.email), await client(lan.email), await client(huy.email), await client(ha.email), await client(quan.email), await client(my.email)]
const H = 3_600_000, at = (h: number) => new Date(Date.now() + h * H).toISOString(), date = (d: number) => at(d * 24).slice(0, 10)
const back = (table: string, col: string, id: string, days: number) => pool.query(`update ${table} set ${col}=now()-make_interval(days=>$2) where id=$1`, [id, days])

for (const [name, company_name, phone, source, need] of [
  ['Chị Thảo', 'Nha khoa Nụ Cười', '0908200301', 'website', 'Website đặt lịch khám, muốn xem mẫu trước'],
  ['Anh Tuấn', 'Vận tải Bắc Nam', '0908200302', 'referral', 'Ứng dụng theo dõi đơn cho tài xế'],
  ['Chị Hương', 'Mỹ phẩm Hương Sắc', '0908200303', 'social', 'Làm lại trang bán hàng'],
]) await asMinh('/leads', { name, company_name, phone, source, need })

for (const [who, me, name, company_name, phone, need] of [
  [asLan, lan, 'Anh Kiên', 'Gốm Bát Tràng Kiên', '0908200304', 'Website giới thiệu và catalogue song ngữ'],
  [asHuy, huy, 'Chị Vân', 'Mầm non Hoa Mai', '0908200305', 'Cổng thông tin phụ huynh'],
  [asQuan, quan, 'Anh Thắng', 'Điện lạnh Thắng Lợi', '0908200306', 'Ứng dụng đặt lịch bảo trì cho khách'],
  [asMy, my, 'Chị Hòa', 'Yến sào Hòa Phát Lộc', '0908200307', 'Trang bán hàng có thanh toán trực tuyến'],
  [asMy, my, 'Anh Đức', 'Gỗ Đức Thịnh', '0908200308', 'Catalogue 3D cho sản phẩm nội thất'],
] as const) await who('/leads', { name, company_name, phone, source: 'event', need, owner_id: me.id })

type D = { by: typeof asLan; co: string; contact: string; phone: string; title: string; value: number; stage?: string; quoteDays?: number; task?: [string, string, number]; end?: ['won' | 'lost', string?]; age: number }
const deals: D[] = [
  { by: asLan, co: 'Công ty An Phú', contact: 'Anh Phú', phone: '0908200310', title: 'Website An Phú', value: 85e6, quoteDays: 6, task: ['Hỏi phản hồi báo giá', 'quote_followup', -20], age: 18 },
  { by: asLan, co: 'Khách sạn Biển Xanh', contact: 'Chị Ngân', phone: '0908200311', title: 'Hệ thống đặt phòng trực tuyến', value: 240e6, stage: 'proposal', task: ['Họp chốt phạm vi', 'meeting', 2], age: 9 },
  { by: asLan, co: 'Thực phẩm Sạch Đà Lạt', contact: 'Anh Dũng', phone: '0908200312', title: 'Ứng dụng đặt hàng đại lý', value: 160e6, stage: 'discovery', age: 5 },
  { by: asLan, co: 'Giáo dục Ánh Dương', contact: 'Cô Hạnh', phone: '0908200313', title: 'Cổng học trực tuyến', value: 320e6, quoteDays: 12, stage: 'negotiation', task: ['Gọi chốt điều khoản thanh toán', 'call', 27], age: 30 },
  { by: asHuy, co: 'Nội thất Mộc Việt', contact: 'Anh Mộc', phone: '0908200314', title: 'Trang bán hàng Mộc Việt', value: 95e6, quoteDays: 9, task: ['Hỏi phản hồi báo giá', 'quote_followup', -70], age: 21 },
  { by: asHuy, co: 'Phòng khám Tâm An', contact: 'Bác sĩ Tâm', phone: '0908200315', title: 'Phần mềm lịch hẹn', value: 130e6, stage: 'discovery', task: ['Gửi bản đề xuất', 'email', 50], age: 4 },
  { by: asQuan, co: 'Logistics Đông Hải', contact: 'Anh Hải', phone: '0908200320', title: 'Cổng tra cứu vận đơn', value: 280e6, stage: 'proposal', task: ['Trình bày bản mẫu', 'meeting', 5], age: 12 },
  { by: asQuan, co: 'Thời trang Mây', contact: 'Chị Mây', phone: '0908200321', title: 'Nâng cấp trang bán hàng', value: 145e6, quoteDays: 3, task: ['Hỏi phản hồi báo giá', 'quote_followup', 22], age: 14 },
  { by: asMy, co: 'Nông sản Cao Nguyên', contact: 'Anh Tây', phone: '0908200322', title: 'Truy xuất nguồn gốc nông sản', value: 210e6, stage: 'discovery', task: ['Gọi hỏi quy trình đóng gói', 'call', 3], age: 6 },
  { by: asMy, co: 'Trung tâm Anh ngữ Sao Việt', contact: 'Cô Trinh', phone: '0908200323', title: 'Hệ thống quản lý lớp học', value: 190e6, quoteDays: 5, stage: 'negotiation', task: ['Gửi hợp đồng dự thảo', 'email', 28], age: 26 },
  { by: asHa, co: 'Bất động sản Phúc Khang', contact: 'Anh Khang', phone: '0908200324', title: 'Trang dự án Phúc Khang', value: 175e6, stage: 'proposal', task: ['Hẹn xem dự án', 'meeting', 74], age: 10 },
  { by: asQuan, co: 'Nhà thuốc Minh Châu', contact: 'Chị Châu', phone: '0908200325', title: 'Ứng dụng nhắc uống thuốc', value: 165e6, quoteDays: 18, end: ['won'], age: 31 },
  { by: asMy, co: 'Bánh kẹo Hương Quê', contact: 'Chị Quế', phone: '0908200326', title: 'Website và nhận diện Hương Quê', value: 95e6, quoteDays: 14, end: ['won'], age: 25 },
  { by: asMy, co: 'Vật liệu Tín Nghĩa', contact: 'Anh Nghĩa', phone: '0908200327', title: 'Phần mềm quản lý kho', value: 230e6, quoteDays: 22, end: ['lost', 'Chọn nhà cung cấp khác'], age: 45 },
  { by: asLan, co: 'Du lịch Sao Mai', contact: 'Chị Mai', phone: '0908200316', title: 'Website tour Sao Mai', value: 110e6, quoteDays: 20, end: ['won'], age: 34 },
  { by: asHuy, co: 'Cơ khí Tân Tiến', contact: 'Anh Tiến', phone: '0908200317', title: 'Quản lý sản xuất', value: 450e6, quoteDays: 25, end: ['lost', 'Giá cao'], age: 40 },
  { by: asHuy, co: 'Cà phê Nhà Gỗ', contact: 'Anh Long', phone: '0908200318', title: 'Ứng dụng tích điểm', value: 70e6, quoteDays: 15, end: ['won'], age: 28 },
]
const now = new Date(), monthEnd = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 0)).toISOString().slice(0, 10)
for (const [i, d] of deals.entries()) {
  const co = await d.by('/companies', { name: d.co, phone: d.phone, source: ['website', 'referral', 'event'][i % 3], contact: { name: d.contact, title: 'Người quyết định', phone: d.phone } })
  const contact_id = (await d.by(`/companies/${co.id}`)).contacts[0].id
  const { id } = await d.by('/deals', { title: d.title, value: d.value, company_id: co.id, contact_id, expected_close: d.stage === 'negotiation' ? monthEnd : date(20 + i) })
  await d.by('/activities', { type: 'call', body: `Trao đổi với ${d.contact}: đã rõ nhu cầu, ngân sách dự kiến phù hợp.`, deal_id: id })
  const ver = async () => (await d.by(`/deals/${id}`)).version
  if (d.quoteDays) await d.by(`/deals/${id}/quotes`, { number: `BG-${String(i + 1).padStart(3, '0')}`, amount: d.value, sent_on: date(-d.quoteDays), followup_at: at(d.task?.[1] === 'quote_followup' ? d.task[2] : 48), version: await ver() })
  if (d.stage && d.stage !== 'discovery') await d.by(`/deals/${id}/move`, { stage: d.stage, version: await ver() })
  if (d.task && d.task[1] !== 'quote_followup') {
    await pool.query(`update tasks set status='cancelled', closed_at=now(), cancel_reason='Đã có phản hồi' where deal_id=$1 and status='open'`, [id])
    await d.by('/tasks', { title: d.task[0], type: d.task[1], due_at: at(d.task[2]), deal_id: id })
  }
  if (d.end) await d.by(`/deals/${id}/move`, d.end[0] === 'won' ? { stage: 'won', version: await ver(), won_ref: `HD-2026-${i}` } : { stage: 'lost', lost_reason: d.end[1], version: await ver() })
  await back('deals', 'created_at', id, d.age)
  await pool.query("update activities set at=now()-make_interval(days=>$2, hours=>$3) where deal_id=$1 and type='call'", [id, i % 5, i % 7])
  // Các lần liên hệ đã hoàn thành đúng hẹn.
  if (!d.end) await pool.query(`insert into tasks(title,type,assignee_id,due_at,original_due_at,status,deal_id,company_id,created_by,created_at,closed_at,closed_by)
    select 'Gọi trao đổi nhu cầu', 'call', d.owner_id, x.at, x.at, 'done', d.id, d.company_id, d.owner_id, x.at - interval '2 days', x.at - interval '20 minutes', d.owner_id from deals d, (select now()-make_interval(days=>$2) as at) x where d.id=$1`, [id, 2 + (i % 4)])
  await back('deals', 'stage_entered_at', id, d.quoteDays ?? Math.ceil(d.age / 2))
}
// Vài cơ hội đã chốt ở các tháng trước để biểu đồ Tổng quan có dữ liệu.
for (const [i, [by, co, value, months]] of ([[asLan, 'Dược phẩm An Khang', 180e6, 1], [asHuy, 'Nhà sách Trí Việt', 65e6, 1], [asLan, 'Xây dựng Hòa Bình Minh', 210e6, 2], [asHuy, 'Spa Lá Xanh', 90e6, 3], [asLan, 'Điện máy Phú Gia', 140e6, 4],
  [asQuan, 'May mặc Tân Phong', 190e6, 1], [asMy, 'Thú y Hoàng Yến', 120e6, 1], [asQuan, 'Bảo hộ Lao Động Việt', 130e6, 2], [asHuy, 'Phòng tập Khỏe', 110e6, 2], [asMy, 'Trà sữa Lá Phong', 95e6, 2], [asMy, 'Gốm sứ Lam Sơn', 170e6, 3], [asLan, 'Vận tải Thành Đạt', 155e6, 3], [asQuan, 'In ấn Sắc Màu', 105e6, 4], [asMy, 'Đồ gỗ An Nhiên', 135e6, 4], [asHa, 'Nước uống Suối Trong', 220e6, 5]] as [typeof asLan, string, number, number][]).entries()) {
  const c = await by('/companies', { name: co, phone: `09082004${String(i).padStart(2, '0')}`, source: 'referral' })
  const d = await by('/deals', { title: `Website ${co}`, value, company_id: c.id, expected_close: date(-30 * months) })
  await by(`/deals/${d.id}/move`, { stage: 'won', version: (await by(`/deals/${d.id}`)).version, won_ref: `HD-CU-${i + 1}` })
  await pool.query('update deals set created_at=now()-make_interval(months=>$2, days=>20), closed_at=now()-make_interval(months=>$2), stage_entered_at=now()-make_interval(months=>$2) where id=$1', [d.id, months])
}
await pool.query("update tasks set status='done', closed_at=due_at-interval '1 hour', closed_by=assignee_id where type='handover' and deal_id in (select id from deals where won_ref like 'HD-CU-%')")
for (const [i, name] of ['Chị Loan', 'Anh Sơn', 'Chị Diệp', 'Anh Vinh', 'Chị Nhung'].entries()) {
  const l = await asMinh('/leads', { name, phone: `09082005${String(i).padStart(2, '0')}`, source: ['website', 'social', 'referral'][i % 3] })
  await asMinh(`/leads/${l.id}/disqualify`, { reason: 'Sai nhu cầu', version: l.version })
  await back('leads', 'created_at', l.id, 32 + i)
}
// Gắn nhãn, chia sẻ và lead của các tháng trước.
await pool.query("insert into record_tags(company_id,tag_id) select c.id, t.id from companies c join tags t on (t.name='Khách cũ' and c.name in ('Khách sạn Biển Xanh','Giáo dục Ánh Dương','Thời trang Mây')) or (t.name='Đại lý' and c.name in ('Thực phẩm Sạch Đà Lạt','Nông sản Cao Nguyên'))")
await pool.query("insert into record_tags(deal_id,tag_id) select d.id, t.id from deals d join tags t on t.name='Nóng' where d.title in ('Cổng học trực tuyến','Hệ thống quản lý lớp học','Hệ thống đặt phòng trực tuyến')")
const file = '.data/demo-accounts.txt'
await mkdir('.data', { recursive: true })
await writeFile(file, `Tài khoản demo (chỉ dùng trên máy này)\nMật khẩu chung: ${pw}\n\n${[admin, gd, minh, lan, huy, ha, quan, my].map(u => u.email).join('\n')}\n`)
console.log(`Đã tạo dữ liệu demo. Tài khoản và mật khẩu nằm trong ${file}`)
await app.close()
await pool.end()

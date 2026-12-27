import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './helper.ts'

const t = await setup()
after(() => t.close())
const { findRisks, scanDay, scanRisks } = await import('../server/risks.ts')
const { schedulerTick } = await import('../server/jobs.ts')
const an = await t.user('an', 'sales'), binh = await t.user('binh', 'sales'), lead = await t.user('truong', 'lead'), gd = await t.user('gd', 'director'), other = await t.user('khac', 'sales'), ht = await t.user('ht', 'support', { access_expires_at: new Date(Date.now() + 9e6).toISOString() })
await t.team('N1', lead.id, [an.id, binh.id])
const co = await an.ok('POST', '/companies', { name: 'Công ty' })

/** Thứ Tư 05/08/2026, 07:45 giờ Việt Nam, tức 00:45 UTC. Ngày theo UTC và theo giờ doanh nghiệp trùng nhau, nhưng tối hôm trước thì không. */
const NOW = new Date('2026-08-05T00:45:00Z'), EVERY = { scope: null, id: '', role: 'director' } as const
/** `d` ngày trước, lúc 01:00 giờ Việt Nam: theo UTC vẫn là ngày hôm trước nữa, nên lộ lỗi nếu tính bằng UTC. */
const ago = (d: number) => new Date(Date.parse('2026-08-05T01:00:00+07:00') - d * 86_400_000)
const day = (d: number) => new Date(Date.parse('2026-08-05T00:00:00Z') - d * 86_400_000).toISOString().slice(0, 10)
type Opt = { talk?: number; stage?: number; quote?: number; close?: number; task?: number | null; moves?: number; value?: number; owner?: string; created?: number }
let n = 0
async function deal(o: Opt = {}) {
  const owner = o.owner ?? an.id
  const { id } = await t.one(t.pool, `insert into deals(title,value,currency,company_id,owner_id,stage_key,created_by,search,created_at,stage_entered_at,expected_close) values ($1,$2,'VND',$3,$4,$5,$4,'x',$6,$7,$8) returning id`,
    [`D${++n}`, o.value ?? 1, co.id, owner, o.quote === undefined ? 'discovery' : 'quoted', ago(o.created ?? 0), ago(o.stage ?? 0), o.close === undefined ? null : day(o.close)])
  if (o.talk !== undefined) await t.pool.query(`insert into activities(type,body,user_id,deal_id,company_id,at) values ('call','x',$1,$2,$3,$4),('note','ghi chú không tính là liên hệ',$1,$2,$3,$5)`, [owner, id, co.id, ago(o.talk), NOW])
  if (o.quote !== undefined) await t.pool.query(`insert into quote_versions(deal_id,number,version,amount,sent_on) values ($1,'BG',1,1,$2),($1,'BG',2,1,$3)`, [id, day(90), day(o.quote)])
  if (o.task !== null) {
    const k = await t.one(t.pool, `insert into tasks(title,type,assignee_id,due_at,original_due_at,deal_id,created_by) values ('v','call',$1,$2,$2,$3,$1) returning id`, [owner, ago(o.task ?? -3), id])
    for (let i = 0; i < (o.moves ?? 0); i++) await t.pool.query(`insert into task_reschedules(task_id,from_due,to_due,reason,user_id) values ($1,now(),now(),'x',$2)`, [k.id, owner])
  }
  return id as string
}
const codes = async (id: string) => { const r = (await findRisks(t.pool, EVERY, { at: NOW, deal: id, snoozed: true })).items[0]; return r ? [r.level, ...r.signals.map(s => s.code)] : null }

test('T35: từng dấu hiệu ở đúng ngưỡng và kém một ngày, máy chủ chạy giờ UTC', async () => {
  assert.equal((await t.one(t.pool, 'show timezone')).TimeZone, 'UTC')
  // Dấu hiệu 2 điểm tự nó đủ mức Vừa.
  assert.deepEqual(await codes(await deal({ talk: 14 })), ['medium', 'quiet'])
  assert.equal(await codes(await deal({ talk: 13 })), null)
  assert.deepEqual(await codes(await deal({ created: 14 })), ['medium', 'quiet'], 'chưa trao đổi thì tính từ ngày tạo')
  assert.deepEqual(await codes(await deal({ talk: 1, quote: 7 })), ['medium', 'quote'], 'tính theo báo giá mới nhất')
  assert.equal(await codes(await deal({ talk: 1, quote: 6 })), null)
  // Dấu hiệu 1 điểm ghép với "chưa có lịch" để lên mức Vừa.
  assert.equal(await codes(await deal({ task: null })), null, 'một điểm thì không báo')
  assert.deepEqual(await codes(await deal({ task: null, close: 1 })), ['medium', 'no_task', 'past_close'])
  assert.equal(await codes(await deal({ task: null, close: 0 })), null, 'đúng ngày dự kiến chốt thì chưa quá')
  assert.deepEqual(await codes(await deal({ task: null, stage: 30 })), ['medium', 'no_task', 'stuck'])
  assert.equal(await codes(await deal({ task: null, stage: 29 })), null)
  assert.deepEqual(await codes(await deal({ close: 1, moves: 3 })), ['medium', 'past_close', 'moved'])
  assert.equal(await codes(await deal({ close: 1, moves: 2 })), null)
  assert.deepEqual(await codes(await deal({ close: 1, task: 0 })), ['medium', 'late_task', 'past_close'], 'hẹn 01:00 đã qua')
  // Ngưỡng mức Cao: 4 điểm, 3 điểm vẫn là Vừa.
  assert.deepEqual(await codes(await deal({ talk: 14, quote: 7 })), ['high', 'quiet', 'quote'])
  assert.deepEqual(await codes(await deal({ talk: 14, close: 2 })), ['medium', 'quiet', 'past_close'])
  const won = await deal({ talk: 40, stage: 40 }); await t.pool.query(`update deals set stage_key='won', closed_at=now() where id=$1`, [won])
  assert.equal(await codes(won), null)
})

test('T35: quản trị viên chỉnh mốc; cấu hình bản cũ không có mốc vẫn đọc, sửa và hoàn tác được', async () => {
  const id = await deal({ talk: 10 })
  assert.equal(await codes(id), null)
  const { riskQuietDays, riskStageDays, riskMoves, ...old } = t.defaultConfig
  await t.pool.query('update config_versions set data=$1 where version=1', [old])
  const qt = await t.user('qt', 'admin'), me = await qt.ok('GET', '/me')
  assert.deepEqual([me.config.riskQuietDays, me.config.riskStageDays, me.config.riskMoves], [14, 30, 3])
  await qt.ok('PUT', '/config', { data: { ...me.config, riskQuietDays: 10 }, baseVersion: me.configVersion })
  assert.deepEqual(await codes(id), ['medium', 'quiet'])
  assert.equal((await qt.api('PUT', '/config', { data: { ...me.config, riskQuietDays: 0 }, baseVersion: me.configVersion + 1 })).status, 422)
  await qt.ok('POST', '/config/rollback', { version: 1 })
  assert.equal(await codes(id), null)
})

test('T36: ngày nghỉ và trước 07:30 không quét, quét nhiều lần hoặc trễ chỉ báo một lần', async () => {
  const at = (s: string) => scanDay(t.pool, new Date(s))
  assert.equal(await at('2026-08-05T00:29:00Z'), null); assert.equal(await at('2026-08-05T00:30:00Z'), '2026-08-05')
  assert.equal(await at('2026-08-05T16:59:00Z'), '2026-08-05', 'khởi động trễ vẫn quét bù')
  assert.equal(await at('2026-08-05T17:01:00Z'), null, 'đã sang ngày mới theo giờ Việt Nam')
  assert.equal(await at('2026-08-08T03:00:00Z'), null, 'thứ Bảy'); assert.equal(await at('2026-08-09T03:00:00Z'), null, 'Chủ nhật')

  await t.pool.query('update deals set closed_at=now() where closed_at is null')
  await deal({ talk: 20, value: 5 }); await deal({ talk: 20, value: 9 }); await deal({ talk: 20, owner: binh.id }); await deal({ talk: 20, owner: lead.id }); await deal({ talk: 1, owner: other.id })
  for (const s of ['2026-08-08T03:00:00Z', '2026-08-05T00:45:00Z', '2026-08-05T00:45:15Z', '2026-08-05T09:00:00Z']) await schedulerTick(new Date(s))
  assert.deepEqual((await t.rows(t.pool, `select payload from jobs where kind='risk_scan' and dedupe_key like 'risk:2026-08%'`)).map(r => r.payload), [{ day: '2026-08-05' }])
  for (let i = 0; i < 3; i++) await t.tx(c => scanRisks(c, '2026-08-05', NOW))
  await t.tx(c => scanRisks(c, '2026-08-04', NOW))
  const said = await t.rows(t.pool, `select u.name, x.title from notifications x join users u on u.id=x.user_id where x.dedupe_key like 'risk%:2026-08%' order by 1,2`)
  assert.deepEqual(said.map(x => [x.name, x.title]), [['an', 'Sáng nay có 2 cơ hội cần chú ý'], ['binh', 'Sáng nay có 1 cơ hội cần chú ý'], ['truong', 'Sáng nay có 1 cơ hội cần chú ý'], ['truong', 'Sáng nay nhóm bạn có 3 cơ hội cần chú ý']])
  assert.deepEqual(await t.rows(t.pool, 'select day, count(*) n from deal_risks group by 1'), [{ day: '2026-08-05', n: 4 }])
  assert.deepEqual((await t.one(t.pool, `select signals from deal_risks limit 1`)).signals, [{ code: 'quiet', n: 20 }], 'chỉ lưu mã và số đếm')
})

test('T37: để sau, dấu hiệu mới, đổi người phụ trách, quyền xem và xử lý', async () => {
  await t.pool.query('update deals set closed_at=now() where closed_at is null')
  // API tính theo giờ thật, nên dữ liệu ở đây lùi theo giờ hiện tại.
  const id = await deal(), back = (sql: string, ...v: unknown[]) => t.pool.query(sql, [id, ...v])
  await back(`update deals set created_at=now()-interval '20 days', stage_entered_at=now() where id=$1`); await back(`update tasks set due_at=now()+interval '2 days' where deal_id=$1`)
  const ids = async (u: typeof an, q = '') => (await u.ok('GET', `/risks${q}`)).items.map((x: any) => x.id)
  for (const u of [an, lead, gd, ht]) assert.deepEqual(await ids(u), [id])
  for (const u of [binh, other]) assert.deepEqual(await ids(u), [])
  assert.deepEqual(await ids(binh, `?owner=${an.id}`), []); assert.deepEqual(await ids(gd, `?owner=${binh.id}`), [])

  await an.ok('POST', `/companies/${co.id}/shares`, { user_id: other.id, shared: true })
  assert.deepEqual(await ids(other), [], 'được chia sẻ không tính là phụ trách')
  assert.equal((await other.api('POST', `/risks/${id}/snooze`)).status, 403); assert.equal((await binh.api('POST', `/risks/${id}/snooze`)).status, 404); assert.equal((await ht.api('POST', `/risks/${id}/snooze`)).status, 403)

  await an.ok('POST', `/risks/${id}/snooze`)
  assert.deepEqual(await ids(an), [])
  assert.equal((await t.one(t.pool, `select until - (now() at time zone 'Asia/Ho_Chi_Minh')::date d from deal_risk_snoozes`)).d, 7)
  await back(`update deal_risk_snoozes set until=(now() at time zone 'Asia/Ho_Chi_Minh')::date where deal_id=$1`); assert.deepEqual(await ids(an), [id], 'hết hạn thì hiện lại')
  await an.ok('POST', `/risks/${id}/snooze`)
  await back(`update deals set expected_close=current_date - 3 where id=$1`); assert.deepEqual(await ids(an), [id], 'có dấu hiệu mới thì hiện lại')
  await an.ok('POST', `/risks/${id}/snooze`)
  await back(`update deals set expected_close=null where id=$1`); assert.deepEqual(await ids(an), [], 'bớt dấu hiệu thì vẫn ẩn')

  const v = (await gd.ok('GET', `/deals/${id}`)).version
  await gd.ok('POST', `/deals/${id}/assign`, { owner_id: binh.id, version: v })
  assert.deepEqual(await ids(an), []); assert.deepEqual(await ids(binh), [id], 'người mới không bị ẩn theo người cũ')

  await binh.ok('POST', `/risks/${id}/feedback`)
  assert.deepEqual(await ids(binh), [])
  assert.equal((await t.one(t.pool, 'select wrong_by from deal_risks where deal_id=$1', [id])).wrong_by, binh.id)
  assert.deepEqual((await t.rows(t.pool, `select action from audit_logs where entity='deal' and action like 'risk%' group by 1 order by 1`)).map(r => r.action), ['risk_snooze', 'risk_wrong'])

  await binh.ok('POST', '/activities', { type: 'call', body: 'Đã gọi', deal_id: id })
  assert.equal((await binh.api('POST', `/risks/${id}/snooze`)).status, 422, 'xử lý xong thì hết cảnh báo ngay')
})

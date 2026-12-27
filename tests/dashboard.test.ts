import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { inHours, setup } from './helper.ts'

const t = await setup()
after(() => t.close())
const lead = await t.user('truong', 'lead'), a = await t.user('an', 'sales'), b = await t.user('binh', 'sales'), c = await t.user('chi', 'sales'), boss = await t.user('gd', 'director'), admin = await t.user('qt', 'admin')
await t.team('Nhóm 1', lead.id, [a.id, b.id])
await t.team('Nhóm 2', c.id, [])
let n = 0
const deal = async (u: typeof a, value: number, x: { won?: string; close?: string; task?: number } = {}) => {
  const co = await u.ok('POST', '/companies', { name: `Khách ${++n}`, phone: `09031${String(n).padStart(5, '0')}`, source: 'website' })
  const d = await u.ok('POST', '/deals', { title: `Cơ hội ${n}`, value, company_id: co.id, expected_close: x.close })
  await t.pool.query('delete from reminders'); await t.pool.query('delete from tasks where deal_id=$1', [d.id])
  if (x.task !== undefined) { const k = await u.ok('POST', '/tasks', { title: 'Gọi', type: 'call', due_at: inHours(50), deal_id: d.id }); await t.pool.query('update tasks set due_at=$2 where id=$1', [k.id, inHours(x.task)]) }
  if (x.won) await t.pool.query(`update deals set stage_key='won', closed_at=${x.won} where id=$1`, [d.id])
  return d.id as string
}
// Lùi tháng theo giờ doanh nghiệp rồi mới đổi về mốc tuyệt đối, để không phụ thuộc múi giờ của máy chủ dữ liệu.
const month = (back: number) => `((date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh') - interval '${back} months') at time zone 'Asia/Ho_Chi_Minh')`
await deal(a, 100, { won: 'now()' })
await deal(a, 40, { won: month(1) })
await deal(a, 900, { won: `${month(0)} - interval '1 second'` })
await deal(b, 70, { won: 'now()' })
await deal(c, 5000, { won: 'now()' })
const late = await deal(a, 10, { task: -5, close: '2020-01-01' }), none = await deal(a, 20)
await deal(b, 30, { task: 48 })
await lead.ok('POST', '/leads', { name: 'Chờ giao', phone: '0911000111', source: 'website' })

test('Tổng quan: mỗi người chỉ thấy số trong phạm vi của mình', async () => {
  const mine = await a.ok('GET', '/dashboard'), team = await lead.ok('GET', '/dashboard'), all = await boss.ok('GET', '/dashboard')
  assert.equal(mine.won.value, 100); assert.equal(mine.open.value, 30); assert.deepEqual(mine.people.map((p: any) => p.name), ['an'])
  assert.equal(mine.alerts.unassigned, 0); assert.deepEqual(mine.teams, [])
  assert.equal(team.won.value, 170); assert.equal(team.won.n, 2); assert.equal(team.open.value, 60); assert.ok(!JSON.stringify(team).includes(c.id)); assert.equal(team.alerts.unassigned, 1)
  assert.equal(all.won.value, 5170); assert.equal(all.teams.length, 2)
  // Chọn người hoặc nhóm ngoài phạm vi không làm lộ số liệu.
  const other = await a.ok('GET', `/dashboard?owner=${c.id}`)
  assert.equal(other.won.value, 0); assert.deepEqual(other.people, [])
  assert.equal((await lead.ok('GET', `/dashboard?team=${all.teams.find((x: any) => x.name === 'Nhóm 2').id}`)).won.value, 0)
  assert.equal((await boss.ok('GET', `/dashboard?team=${all.teams.find((x: any) => x.name === 'Nhóm 1').id}`)).won.value, 170)
  assert.equal((await boss.ok('GET', `/dashboard?owner=${b.id}`)).won.value, 70)
  assert.equal((await admin.api('GET', '/dashboard')).status, 403)
})

test('Tổng quan: so cùng kỳ, theo tháng và cảnh báo đúng', async () => {
  const d = await a.ok('GET', '/dashboard')
  // Cơ hội chốt giây cuối tháng trước nằm ngoài "cùng kỳ", trừ khi hôm nay là cuối một tháng dài hơn.
  const { whole } = await t.one(t.pool, `select now() - ${month(0)} >= ${month(0)} - ${month(1)} whole`)
  assert.equal(d.won.prev_value, whole ? 940 : 40)
  assert.equal(d.months.length, 6); assert.equal(d.months.at(-1).value, 100); assert.equal(d.months.at(-2).value, 940)
  assert.deepEqual(d.alerts, { tasks: 1, unassigned: 0, no_schedule: 1, past_close: 1, quotes: 0 })
  assert.deepEqual((await a.ok('GET', '/risks')).items.map((x: any) => x.id), [late], 'chưa có lịch một mình thì chưa tới mức cảnh báo')
  assert.equal(d.open.due_value, 10, 'quá ngày dự kiến chốt vẫn tính là cần chốt trong tháng')
  assert.equal(d.pipeline.reduce((s: number, x: any) => s + x.n, 0), 2)
  await t.pool.query(`update deals set stage_key='quoted' where id=$1`, [none])
  await t.pool.query(`insert into quote_versions(deal_id,number,version,amount,sent_on) values ($1,'BG',1,20,current_date - 9)`, [none])
  assert.equal((await a.ok('GET', '/dashboard')).alerts.quotes, 1)
})

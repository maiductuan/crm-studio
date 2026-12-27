import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createHmac } from 'node:crypto'
import { inHours, setup } from './helper.ts'

const t = await setup()
after(t.close)
const lan = await t.user('lan', 'sales'), boss = await t.user('boss', 'lead')
await t.team('A', boss.id, [lan.id])
const mkLead = (extra = {}) => lan.ok('POST', '/leads', { name: 'Anh Phú', company_name: 'An Phú', phone: '0903111222', source: 'website', need: 'Website', owner_id: lan.id, ...extra })
const mkDeal = async (title: string, value = 0) => {
  const co = await lan.ok('POST', '/companies', { name: `KH ${title}` })
  return lan.ok('POST', '/deals', { title, value, company_id: co.id })
}

test('ca An Phú: tiếp nhận, giao, xác minh, báo giá, hẹn lại, thắng, mua tiếp', async () => {
  const lead = await boss.ok('POST', '/leads', { name: 'Anh Phú', company_name: 'An Phú', phone: '0903000111', source: 'website' })
  assert.equal((await boss.ok('GET', '/today?view=team')).unassigned.length, 1)
  await boss.ok('POST', `/leads/${lead.id}/assign`, { owner_id: lan.id, version: 1 })
  let day = await lan.ok('GET', '/today')
  const call = [...day.today, ...day.upcoming].find((x: any) => x.lead_id === lead.id)
  assert.equal(call.type, 'call')
  await lan.ok('POST', `/tasks/${call.id}/complete`, { note: 'Cần website, chốt trong quý', version: call.version, next: { title: 'Gửi đề xuất', type: 'email', due_at: inHours(30) } })
  assert.equal((await lan.ok('GET', `/leads/${lead.id}`)).status, 'contacting')

  const conv = await lan.ok('POST', `/leads/${lead.id}/convert`, { deal: { title: 'Website An Phú', value: 50_000_000 } })
  assert.deepEqual(await lan.ok('POST', `/leads/${lead.id}/convert`, { deal: { title: 'Bấm lần hai' } }), conv)
  let deal = await lan.ok('GET', `/deals/${conv.deal_id}`)
  assert.equal(deal.source, 'website')
  assert.ok(deal.activities.some((a: any) => a.body.includes('Cần website')), 'giữ lịch sử trước chuyển đổi')
  assert.equal(deal.tasks.filter((x: any) => x.status === 'open').length, 1)

  const early = await lan.api('POST', `/deals/${deal.id}/move`, { stage: 'quoted', version: deal.version })
  assert.equal(early.status, 422)
  const quote = (amount: number, v: number) => lan.ok('POST', `/deals/${deal.id}/quotes`, { number: 'BG-01', amount, sent_on: '2026-12-20', followup_at: inHours(48), version: v })
  await quote(60_000_000, deal.version)
  deal = await lan.ok('GET', `/deals/${deal.id}`)
  assert.equal(deal.stage_key, 'quoted')
  await quote(55_000_000, deal.version)
  deal = await lan.ok('GET', `/deals/${deal.id}`)
  assert.deepEqual(deal.quotes.map((q: any) => q.version), [2, 1])
  const follow = deal.tasks.filter((x: any) => x.type === 'quote_followup' && x.status === 'open')
  assert.equal(follow.length, 1)
  await lan.ok('POST', `/tasks/${follow[0].id}/reschedule`, { due_at: inHours(24 * 7), reason: 'Khách xin lùi một tuần', version: follow[0].version })
  assert.equal((await boss.ok('GET', '/today?view=team')).quotes[0].sent_on, '2026-12-20')

  await lan.ok('POST', `/deals/${deal.id}/move`, { stage: 'won', version: deal.version, value: 54_000_000, won_ref: 'HD-01', handover_to: boss.id })
  deal = await lan.ok('GET', `/deals/${deal.id}`)
  assert.equal(deal.value, 54_000_000)
  assert.equal(deal.tasks.filter((x: any) => x.type === 'handover' && x.assignee_id === boss.id).length, 1)

  const again = await lan.ok('POST', '/deals', { title: 'Bảo trì', company_id: conv.company_id })
  const co = await lan.ok('GET', `/companies/${conv.company_id}`)
  assert.equal(co.deals.length, 2)
  assert.equal((await lan.ok('GET', `/deals/${conv.deal_id}`)).stage_key, 'won')
  assert.equal(again.stage_key, 'discovery')
})

test('T03: gửi lại cùng yêu cầu chỉ ghi một lần, kể cả khi đồng thời', async () => {
  const h = { 'idempotency-key': 'k-1' }, body = { name: 'Lặp', phone: '0903555666', source: 'website', owner_id: lan.id }
  const rs = await Promise.all(Array.from({ length: 5 }, () => lan.ok('POST', '/leads', body, h)))
  assert.equal(new Set(rs.map(r => r.id)).size, 1)
  assert.equal((await lan.ok('GET', `/leads/${rs[0].id}`)).tasks.length, 1)
  assert.equal((await lan.api('POST', '/leads', { ...body, name: 'Khác' }, h)).status, 422)
})

test('chuyển đổi lead đồng thời chỉ tạo một cơ hội', async () => {
  const lead = await mkLead({ phone: '0903777888' })
  const rs = await Promise.all([1, 2, 3].map(i => lan.ok('POST', `/leads/${lead.id}/convert`, { deal: { title: `Lần ${i}` } })))
  assert.equal(new Set(rs.map(r => r.deal_id)).size, 1)
  assert.equal((await t.one(t.pool, 'select count(*) n from deals where lead_id=$1', [lead.id])).n, 1)
})

test('T04: dời hẹn thì nhắc cũ không gửi, hoàn thành thì hết cảnh báo', async () => {
  const unread = async () => (await lan.ok('GET', '/notifications')).items.filter((n: any) => n.title.includes('Hẹn T04')).length
  const task = await lan.ok('POST', '/tasks', { title: 'Hẹn T04', type: 'call', due_at: inHours(0.01) })
  // Bộ lập lịch đã xếp việc nhắc nhưng người dùng kịp dời hẹn trước khi worker chạy.
  const { schedulerTick, drainJobs } = await import('../server/jobs.ts')
  await schedulerTick()
  const moved = await lan.ok('POST', `/tasks/${task.id}/reschedule`, { due_at: inHours(6), reason: 'Khách bận', version: task.version })
  await drainJobs()
  assert.equal(await unread(), 0)
  assert.equal(new Date(moved.original_due_at).getTime(), new Date(task.due_at).getTime())
  await t.pool.query(`update reminders set remind_at=now() where task_id=$1 and status='pending'`, [task.id])
  await t.tick(); await t.tick()
  assert.equal(await unread(), 1, 'nhắc theo lịch mới đúng một lần')
  await lan.ok('POST', `/tasks/${task.id}/complete`, { note: 'Xong', version: moved.version })
  const day = await lan.ok('GET', '/today')
  assert.ok(![...day.overdue, ...day.today, ...day.upcoming].some((x: any) => x.id === task.id))
  const other = await lan.ok('POST', '/tasks', { title: 'Hẹn T04 đóng sớm', type: 'call', due_at: inHours(0.01) })
  await lan.ok('POST', `/tasks/${other.id}/complete`, { note: 'Xong sớm', version: other.version })
  await t.tick()
  assert.equal(await unread(), 1)
})

test('T05: sửa trên bản cũ bị báo xung đột', async () => {
  const d = await mkDeal('Xung đột', 10)
  const put = (value: number) => lan.api('PUT', `/deals/${d.id}`, { title: d.title, value, version: d.version })
  assert.equal((await put(20)).status, 200)
  const second = await put(30)
  assert.equal(second.status, 409)
  assert.equal(second.body.code, 'conflict')
  assert.equal((await lan.ok('GET', `/deals/${d.id}`)).value, 20)
})

test('thua thì đóng việc còn mở, mở lại cần quản lý và lý do', async () => {
  const d = await mkDeal('Thua', 10)
  await lan.ok('POST', '/activities', { type: 'call', body: 'Trao đổi', deal_id: d.id, next: { title: 'Gọi lại', type: 'call', due_at: inHours(5) } })
  assert.equal((await lan.api('POST', `/deals/${d.id}/move`, { stage: 'lost', version: d.version })).status, 422)
  const lost = await lan.ok('POST', `/deals/${d.id}/move`, { stage: 'lost', lost_reason: 'Giá cao', version: d.version })
  assert.ok((await lan.ok('GET', `/deals/${d.id}`)).tasks.every((x: any) => x.status === 'cancelled'))
  assert.equal((await lan.api('POST', `/deals/${d.id}/reopen`, { reason: 'x', version: lost.version })).status, 403)
  assert.equal((await boss.api('POST', `/deals/${d.id}/reopen`, { version: lost.version })).status, 422)
  const open = await boss.ok('POST', `/deals/${d.id}/reopen`, { reason: 'Khách quay lại', version: lost.version })
  assert.equal(open.stage_key, 'discovery')
  assert.ok((await lan.ok('GET', '/today')).no_schedule.some((x: any) => x.id === d.id), 'cơ hội thiếu lịch hiện trong Chưa có lịch')
})

test('T10: tỷ lệ thắng 50%, giá trị thắng chỉ tính một lần', async () => {
  const mai = await t.user('mai', 'sales')
  const mk = async (title: string, value: number) => {
    const co = await mai.ok('POST', '/companies', { name: title })
    return mai.ok('POST', '/deals', { title, value, company_id: co.id })
  }
  let a = await mk('Thắng', 100)
  const b = await mk('Thua', 200)
  await mk('Mở', 300)
  for (const amount of [110, 120]) {
    await mai.ok('POST', `/deals/${a.id}/quotes`, { number: 'Q', amount, sent_on: '2026-12-01', followup_at: inHours(9), version: a.version })
    a = await mai.ok('GET', `/deals/${a.id}`)
  }
  await mai.ok('POST', `/deals/${a.id}/move`, { stage: 'won', version: a.version })
  await mai.ok('POST', `/deals/${b.id}/move`, { stage: 'lost', lost_reason: 'Giá cao', version: b.version })
  const r = await mai.ok('GET', '/reports?from=2020-01-01&to=2099-01-01')
  assert.equal(r.closed.win_rate, 0.5)
  assert.equal(r.closed.won_value, 120)
  assert.equal(r.pipeline.reduce((s: number, x: any) => s + x.value, 0), 300)
  assert.equal(r.coverage.open, 1)
  assert.equal((await mai.ok('GET', '/reports?from=2020-01-01&to=2020-02-01')).closed.win_rate, null)
})

test('sự kiện deal.won: gửi lại khi bên nhận lỗi, có chữ ký, tắt bộ kết nối vẫn chốt được', async () => {
  const got: { id: string; body: string; sig: string }[] = []
  let failFirst = true
  const srv = createServer((req, res) => {
    let body = ''
    req.on('data', d => (body += d)).on('end', () => {
      if (failFirst) { failFirst = false; res.statusCode = 500; return res.end() }
      got.push({ id: String(req.headers['x-crm-event-id']), body, sig: String(req.headers['x-crm-signature']) })
      res.end('ok')
    })
  })
  await new Promise<void>(ok => srv.listen(0, '127.0.0.1', ok))
  after(() => srv.close())
  await t.tick()
  assert.ok((await t.rows(t.pool, 'select status from outbox_events')).every(e => e.status === 'skipped'))
  process.env.WEBHOOK_URL = `http://127.0.0.1:${(srv.address() as any).port}/`
  process.env.WEBHOOK_SECRET = 'test-secret'
  const d = await mkDeal('Webhook', 5)
  await lan.ok('POST', `/deals/${d.id}/move`, { stage: 'won', version: d.version })
  await t.tick()
  assert.equal(got.length, 0)
  await t.pool.query(`update jobs set run_at=now() where status='queued'`)
  await t.tick(); await t.tick()
  assert.equal(got.length, 1)
  assert.equal(got[0]!.sig, `sha256=${createHmac('sha256', 'test-secret').update(got[0]!.body).digest('hex')}`)
  assert.equal(JSON.parse(got[0]!.body).data.deal_id, d.id)
  delete process.env.WEBHOOK_URL
})

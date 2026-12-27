import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './helper.ts'

const t = await setup()
after(() => t.close())
const owner = await t.user('chu', 'sales'), guest = await t.user('khach', 'sales'), boss1 = await t.user('truong1', 'lead'), boss2 = await t.user('truong2', 'lead')
await t.team('Nhóm 1', boss1.id, [owner.id])
await t.team('Nhóm 2', boss2.id, [guest.id])

test('người được chia sẻ không chiếm được khách hàng, không mở lại cơ hội của nhóm khác', async () => {
  const co = await owner.ok('POST', '/companies', { name: 'Khách của Chủ', phone: '0933000111' })
  const d = await owner.ok('POST', '/deals', { title: 'Đã chốt', value: 500, company_id: co.id })
  for (const u of [guest, boss2]) await owner.ok('POST', `/companies/${co.id}/shares`, { user_id: u.id, shared: true })
  for (const u of [guest, boss2, owner]) assert.equal((await u.api('POST', `/companies/${co.id}/transfer`, { to: u.id })).status, 403)
  assert.equal((await boss2.api('POST', `/companies/${co.id}/transfer`, { to: guest.id })).status, 403)
  assert.equal((await t.one(t.pool, 'select owner_id from companies where id=$1', [co.id])).owner_id, owner.id)
  const won = await owner.ok('POST', `/deals/${d.id}/move`, { stage: 'won', version: d.version })
  assert.equal((await boss2.api('POST', `/deals/${d.id}/reopen`, { reason: 'Thử', version: won.version })).status, 403)
  await boss1.ok('POST', `/deals/${d.id}/reopen`, { reason: 'Nhập nhầm', version: won.version })
  await boss1.ok('POST', `/companies/${co.id}/transfer`, { to: boss1.id })
})

const VIEW = { sales: ['any', 'business', 'tools'], lead: ['any', 'business', 'manager', 'handover', 'tags', 'tools'], director: ['any', 'business', 'manager', 'handover', 'tags', 'tools'], admin: ['any', 'admin', 'handover', 'tags'], support: ['any', 'business', 'manager'] } as const
test('mọi API với mọi vai trò: ngoài quyền thì bị từ chối trước khi đọc nội dung', async () => {
  const { POLICY } = await import('../server/policy.ts')
  const who = { sales: guest, lead: boss2, director: await t.user('gd', 'director'), admin: await t.user('qt', 'admin'), support: await t.user('ht', 'support', { access_expires_at: new Date(Date.now() + 3_600_000).toISOString() }) }
  const FLOW = ['POST /logout', 'POST /me/password', 'POST /notifications/read']
  let denied = 0
  for (const [route, level] of POLICY) {
    if (route === 'POST /logout') continue
    const [method, path] = route.split(' ') as [string, string], url = path.replaceAll(/:entity/g, 'deals').replaceAll(/:\w+/g, '00000000-0000-4000-8000-000000000000')
    for (const [role, u] of Object.entries(who)) {
      const allowed = (VIEW[role as keyof typeof VIEW] as readonly string[]).includes(level) && !(role === 'support' && method !== 'GET' && !FLOW.includes(route))
      // Vai trò có quyền không được nhận 403; dữ liệu trống nên có thể nhận 404 hoặc 422.
      const { status } = await u.api(method, url, method === 'GET' ? undefined : {})
      if (level === 'business' && path.startsWith('/ai/') && role === 'support') { assert.equal(status, 403, `${role} ${route}`); continue }
      assert.equal(status === 403, !allowed, `${role} ${route} → ${status}`)
      assert.ok(status < 500, `${role} ${route} → ${status}`)
      if (!allowed) denied++
    }
  }
  assert.ok(denied > 100)
})

test('API chưa khai báo quyền thì máy chủ không khởi động', async () => {
  const { requirePolicy } = await import('../server/policy.ts')
  requirePolicy('GET', '/api/deals'); requirePolicy('HEAD', '/api/deals')
  assert.throws(() => requirePolicy('DELETE', '/api/deals/:id'), /Chưa khai báo quyền/)
  assert.equal((await owner.api('GET', '/khong-co')).status, 404)
})

test('mục tiêu tháng: trưởng nhóm đặt cho nhóm mình, nhân viên chỉ xem, tháng cũ bị khóa', async () => {
  const gd = await t.user('gd2', 'director'), kd = await t.user('qt2', 'admin', { can_view_business: true })
  const { current } = await boss1.ok('GET', '/targets'), set = (u: typeof gd, id: string, amount: number, month = current) => u.api('PUT', '/targets', { month, items: [{ user_id: id, amount }] })
  assert.deepEqual((await boss1.ok('GET', '/targets')).people.map((p: any) => [p.name, p.can_set]), [['chu', true], ['truong1', false]])
  assert.equal((await set(owner, owner.id, 1)).status, 403)
  assert.equal((await set(boss1, boss1.id, 1)).status, 403, 'không tự đặt cho mình')
  assert.equal((await set(boss1, guest.id, 1)).status, 403, 'người nhóm khác')
  assert.equal((await set(boss1, owner.id, 1, '2020-01')).status, 422)
  assert.equal((await set(boss1, owner.id, -5)).status, 422)
  assert.equal((await set(gd, kd.id, 5)).status, 422, 'người không bán hàng')
  // Một dòng sai thì cả lần lưu bị hủy.
  assert.equal((await boss1.api('PUT', '/targets', { month: current, items: [{ user_id: owner.id, amount: 9 }, { user_id: guest.id, amount: 9 }] })).status, 403)
  assert.equal((await owner.ok('GET', '/dashboard')).target.amount, 0)

  assert.equal((await set(boss1, owner.id, 1000)).status, 200)
  assert.equal((await set(gd, boss1.id, 300)).status, 200)
  assert.equal((await set(gd, guest.id, 7000)).status, 200)
  const mine = await owner.ok('GET', '/dashboard'), team = await boss1.ok('GET', '/dashboard'), all = await gd.ok('GET', '/dashboard')
  assert.equal(mine.target.amount, 1000); assert.equal(mine.target.month, current); assert.equal(mine.months.at(-1).target, 1000); assert.equal(mine.months.at(-2).target, 0)
  assert.ok(mine.target.elapsed >= 0 && mine.target.elapsed <= 1)
  assert.equal(team.target.amount, 1300); assert.equal(team.target.missing, 0); assert.equal(all.target.amount, 8300); assert.equal(all.target.missing, 1)
  assert.equal(team.people.find((p: any) => p.name === 'chu').target, 1000)
  assert.equal((await owner.ok('GET', `/dashboard?owner=${guest.id}`)).target.amount, 0, 'không lộ mục tiêu người khác')
  assert.equal((await gd.ok('GET', `/dashboard?owner=${guest.id}`)).target.amount, 7000)
  await set(boss1, owner.id, 0)
  assert.equal((await owner.ok('GET', '/dashboard')).target.amount, 0)
  const log = (await kd.ok('GET', '/audit')).filter((x: any) => x.entity === 'target' && x.entity_id === owner.id)
  assert.deepEqual(log.map((x: any) => [x.data.from, x.data.to]), [[1000, 0], [0, 1000]])
})

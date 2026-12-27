import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { inHours, setup } from './helper.ts'

const t = await setup()
after(t.close)
const a = await t.user('an', 'sales', { can_export: true }), b = await t.user('binh', 'sales', { can_export: true })
const lead = await t.user('truong', 'lead', { can_export: true }), director = await t.user('gd', 'director', { can_export: true })
const admin = await t.user('admin', 'admin')
await t.team('Nhóm A', lead.id, [a.id])
const co = await b.ok('POST', '/companies', { name: 'Bí mật Corp', phone: '0911222333', email: 'x@bimat.example', contact: { name: 'Chị Kín', phone: '0911000999' } })
const deal = await b.ok('POST', '/deals', { title: 'Dự án Bí mật', value: 999, company_id: co.id })
const ld = await b.ok('POST', '/leads', { name: 'Lead Bí mật', phone: '0911333444', source: 'website', owner_id: b.id })
const task = await b.ok('POST', '/tasks', { title: 'Việc Bí mật', type: 'call', due_at: inHours(-1), deal_id: deal.id })

test('T07: hồ sơ ngoài phạm vi không lộ qua đường dẫn, tìm kiếm, báo cáo, trùng, xuất tệp', async () => {
  for (const who of [a, lead]) {
    for (const url of [`/companies/${co.id}`, `/deals/${deal.id}`, `/leads/${ld.id}`]) assert.equal((await who.api('GET', url)).status, 404, url)
    for (const url of ['/companies', '/deals', '/leads?status=all', '/search?q=bi mat', '/today?view=team', '/duplicates?phone=0911222333&name=Bí mật Corp&email=x@bimat.example',
      '/reports?from=2020-01-01&to=2099-01-01', `/reports?from=2020-01-01&to=2099-01-01&owner=${b.id}`, '/exports/companies', '/exports/contacts', '/exports/deals', '/exports/leads']) {
      const r = await who.api('GET', url)
      assert.equal(r.status, 200, url)
      assert.ok(!/bí mật|chị kín|0911|999/i.test(r.text.replaceAll(/[0-9a-f-]{36}/g, '')), `lộ dữ liệu tại ${url}: ${r.text.slice(0, 300)}`)
    }
    assert.equal((await who.ok('GET', '/companies')).total, 0)
    const w = [['PUT', `/deals/${deal.id}`, { title: 'x', value: 1, version: 1 }], ['POST', `/deals/${deal.id}/move`, { stage: 'proposal', version: 1 }],
      ['POST', `/tasks/${task.id}/complete`, { note: 'x', version: 1 }], ['POST', '/activities', { type: 'note', body: 'x', deal_id: deal.id }],
      ['POST', '/deals', { title: 'x', company_id: co.id }], ['POST', `/leads/${ld.id}/convert`, { deal: { title: 'x' } }]] as const
    for (const [m, url, body] of w) assert.equal((await who.api(m, url, body)).status, 404, url)
    assert.equal((await who.api('POST', `/companies/${co.id}/transfer`, { to: who.id })).status, who === a ? 403 : 404)
  }
  assert.equal((await director.ok('GET', '/companies')).total, 1)
})

test('chia sẻ mở quyền đúng người và thu hồi được', async () => {
  assert.equal((await a.api('POST', `/companies/${co.id}/shares`, { user_id: a.id, shared: true })).status, 404)
  await b.ok('POST', `/companies/${co.id}/shares`, { user_id: a.id, shared: true })
  await a.ok('GET', `/deals/${deal.id}`)
  assert.equal((await a.api('POST', `/companies/${co.id}/shares`, { user_id: lead.id, shared: true })).status, 422, 'người được chia sẻ không chia sẻ tiếp')
  assert.equal((await a.ok('GET', '/reports?from=2020-01-01&to=2099-01-01')).coverage.open, 0, 'hồ sơ chia sẻ không cộng vào báo cáo')
  await b.ok('POST', `/companies/${co.id}/shares`, { user_id: a.id, shared: false })
  assert.equal((await a.api('GET', `/deals/${deal.id}`)).status, 404)
})

test('chỉ giao hồ sơ trong nhóm mình phụ trách', async () => {
  const body = { name: 'Giao', phone: '0922000111', source: 'website' }
  assert.equal((await a.api('POST', '/leads', { ...body, owner_id: b.id })).status, 403)
  assert.equal((await lead.api('POST', '/leads', { ...body, owner_id: b.id })).status, 403)
  await lead.ok('POST', '/leads', { ...body, owner_id: a.id })
})

test('quản trị không có quyền kinh doanh thì không đọc được hồ sơ, kể cả qua nhật ký', async () => {
  for (const url of ['/companies', `/deals/${deal.id}`, '/today', '/reports?from=2020-01-01&to=2099-01-01', '/exports/deals', '/search?q=bi mat']) assert.equal((await admin.api('GET', url)).status, 403, url)
  await b.ok('PUT', `/deals/${deal.id}`, { title: 'Dự án Bí mật 2', value: 1000, version: 1 })
  assert.ok(!/bí mật/i.test((await admin.api('GET', '/audit')).text))
  assert.equal((await a.api('GET', '/audit')).status, 403)
  assert.equal((await a.api('GET', '/users')).status, 403)
})

test('tài khoản hỗ trợ: chỉ xem, có hạn, ghi nhật ký', async () => {
  const s = await t.user('hotro', 'support', { access_expires_at: inHours(1), can_export: true })
  await s.ok('GET', `/deals/${deal.id}`)
  assert.equal((await s.api('POST', '/companies', { name: 'x' })).status, 403)
  assert.equal((await s.api('GET', '/exports/deals')).status, 403)
  assert.ok((await admin.ok('GET', '/audit')).some((x: any) => x.action === 'support_access' && x.actor === 'hotro'))
  await t.pool.query(`update users set access_expires_at=now() - interval '1 second' where id=$1`, [s.id])
  assert.equal((await s.api('GET', `/deals/${deal.id}`)).status, 401)
})

test('T06: bàn giao rồi khóa tài khoản', async () => {
  const old = await t.user('nghiviec', 'sales'), next = await t.user('thaythe', 'sales')
  await t.team('Nhóm C', lead.id, [old.id, next.id])
  const c = await old.ok('POST', '/companies', { name: 'Khách bàn giao' })
  const d = await old.ok('POST', '/deals', { title: 'Đang mở', company_id: c.id })
  const { next: hen } = await old.ok('POST', '/activities', { type: 'call', body: 'Đã trao đổi', deal_id: d.id, next: { title: 'Hẹn cũ', type: 'call', due_at: inHours(3) } })
  const locked = await admin.api('POST', `/users/${old.id}/active`, { active: false })
  assert.equal(locked.body.code, 'has_records')
  await lead.ok('POST', `/users/${old.id}/handover`, { to: next.id })
  await admin.ok('POST', `/users/${old.id}/active`, { active: false })
  const seen = await next.ok('GET', `/deals/${d.id}`)
  assert.equal(seen.tasks.find((x: any) => x.id === hen.id).assignee_id, next.id)
  assert.equal(new Date(seen.tasks[0].due_at).getTime(), new Date(hen.due_at).getTime())
  assert.equal(seen.activities.find((x: any) => x.body === 'Đã trao đổi').user_name, 'nghiviec')
  assert.equal((await old.api('GET', '/me')).status, 401)
  await assert.rejects(t.login('nghiviec@test.example'))
})

test('đăng nhập: bắt đổi mật khẩu tạm, chặn dò mật khẩu, chặn yêu cầu thiếu header', async () => {
  const made = await admin.ok('POST', '/users', { name: 'Mới', email: 'moi@test.example', role: 'sales' })
  const cookie = await t.login('moi@test.example', made.password)
  const go = (url: string, method: 'GET' | 'POST' = 'GET', payload?: any) => t.app.inject({ method, url: `/api${url}`, payload, headers: { cookie, 'x-crm-client': '1' } })
  assert.equal((await go('/companies')).json().code, 'must_change_password')
  assert.equal((await go('/me/password', 'POST', { current: made.password, next: 'mat-khau-moi-123' })).statusCode, 200)
  assert.equal((await go('/companies')).statusCode, 200)
  assert.equal((await t.app.inject({ method: 'POST', url: '/api/logout', headers: { cookie } })).statusCode, 403)
  let last = 0
  for (let i = 0; i < 9; i++) last = (await t.app.inject({ method: 'POST', url: '/api/login', headers: { 'x-crm-client': '1' }, payload: { email: 'gd@test.example', password: 'sai' } })).statusCode
  assert.equal(last, 429)
})

test('tệp đính kèm theo quyền của hồ sơ', async () => {
  const bd = 'xx', payload = `--${bd}\r\nContent-Disposition: form-data; name="file"; filename="../báo giá.html"\r\nContent-Type: text/html\r\n\r\n<b>hi</b>\r\n--${bd}--\r\n`
  const up = (u: typeof a) => t.app.inject({ method: 'POST', url: `/api/files?kind=deal&id=${deal.id}`, payload, headers: { cookie: u.cookie, 'x-crm-client': '1', 'content-type': `multipart/form-data; boundary=${bd}` } })
  assert.equal((await up(a)).statusCode, 404)
  const { id } = (await up(b)).json()
  const got = await b.api('GET', `/files/${id}`)
  assert.equal(got.text, '<b>hi</b>')
  assert.match(String(got.headers['content-disposition']), /^attachment/)
  assert.equal((await a.api('GET', `/files/${id}`)).status, 404)
})

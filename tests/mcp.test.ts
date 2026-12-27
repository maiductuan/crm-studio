import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzipSync } from 'node:zlib'
import pg from 'pg'
import { createDb, inHours, setup } from './helper.ts'

const t = await setup()
after(() => t.close())
const { runTool, TOOLS } = await import('../server/tools.ts')
const an = await t.user('An Nguyễn', 'sales', { email: 'an@test.example' }), binh = await t.user('Bình', 'sales', { email: 'binh@test.example' }), lead = await t.user('Trưởng Một', 'lead', { email: 'l1@test.example' }), khach = await t.user('Khách Chia Sẻ', 'sales', { email: 'k@test.example' })
const gd = await t.user('gd', 'director'), qt = await t.user('qt', 'admin'), qtkd = await t.user('qtkd', 'admin', { can_view_business: true }), ht = await t.user('ht', 'support', { access_expires_at: inHours(5) })
await t.team('Nhóm 1', lead.id, [an.id])

// Dữ liệu: mỗi người một khách, thông tin liên hệ nằm cả ở trường lẫn trong ghi chú; An có thêm một khách "Không dùng AI".
const make = async (u: typeof an, name: string, phone: string) => {
  const co = await u.ok('POST', '/companies', { name, phone, email: `lienhe@${phone}.example`, tax_code: `03${phone.slice(-8)}`, contact: { name: `Đại diện ${name}`, phone: `+84 ${phone.slice(1)}`, email: null, title: null } })
  const d = await u.ok('POST', '/deals', { title: `Dự án ${name} gọi ${phone}`, value: 100, company_id: co.id, expected_close: '2020-01-01' })
  const l = await u.ok('POST', '/leads', { name: `Lead ${name}`, phone: `09${phone.slice(-8)}`, source: 'website', need: `Gọi lại số ${phone}` })
  await u.ok('POST', '/activities', { type: 'call', body: `Khách nhắn: gọi ${phone} hoặc lienhe@${phone}.example, MST 03${phone.slice(-8)}`, deal_id: d.id, next: { title: `Gọi ${phone}`, type: 'call', due_at: inHours(1) } })
  return { co: co.id as string, deal: d.id as string, lead: l.id as string, phone }
}
const A = await make(an, 'Alpha', '0903111222'), B = await make(binh, 'Beta', '0903333444'), X = await make(an, 'Ẩn Danh', '0903555666')
const optOut = async (kind: string, id: string) => t.pool.query(`update ${kind} set ai_opt_out=true where id=$1`, [id])
await optOut('companies', X.co); await optOut('leads', X.lead)
await binh.ok('POST', `/companies/${B.co}/shares`, { user_id: khach.id, shared: true })
const ALL = [A, B, X], CALLS: [string, object][] = [
  ...['can_lam', 'qua_han', 'hom_nay', 'sap_toi', 'co_hoi_chua_lich', 'lead_chua_lich', 'bao_gia_cho', 'lead_chua_giao'].map(nhom => ['viec_hom_nay', { pham_vi: 'nhom', nhom }] as [string, object]),
  ...['alpha', 'beta', 'an danh', 'lead', '0903'].map(tu_khoa => ['tim_ho_so', { tu_khoa }] as [string, object]),
  ['danh_sach_co_hoi', { trang_thai: 'tat_ca' }], ['tong_quan', {}], ['bao_cao', { tu_ngay: '2020-01-01', den_ngay: '2099-01-01' }], ['co_hoi_rui_ro', {}],
  ...ALL.flatMap(x => [['xem_ho_so', { loai: 'co_hoi', id: x.deal }], ['xem_ho_so', { loai: 'lead', id: x.lead }], ['xem_ho_so', { loai: 'khach_hang', id: x.co }]] as [string, object][]),
]

test('T33, T34: mọi công cụ với mọi vai trò chỉ trả hồ sơ giao diện cho xem, đã che liên hệ, ẩn khách không dùng AI', async () => {
  assert.deepEqual(new Set(CALLS.map(c => c[0])), new Set(TOOLS.map(x => x.name)))
  const PII = /0903[ .]?\d{3}[ .]?\d{3}|\+84 ?9|lienhe@|03\d{8}/
  let shown = 0
  for (const u of [an, binh, lead, khach, gd, qtkd]) for (const [name, args] of CALLS) {
    const r = await runTool(u.id, name, args).catch(e => { assert.ok([404, 422].includes(e.status), `${name}: ${e.message}`); return null })
    if (!r) continue
    const s = JSON.stringify(r.data)
    assert.doesNotMatch(s.replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ''), PII, name)
    assert.ok(!/Ẩn Danh/.test(s) && ![X.co, X.deal, X.lead].some(id => s.includes(id)), `${name} lộ khách không dùng AI`)
    for (const id of r.ids) {
      const kind = ALL.some(x => x.deal === id) ? 'deals' : ALL.some(x => x.lead === id) ? 'leads' : 'companies'
      assert.equal((await u.api('GET', `/${kind}/${id}`)).status, 200, `${name} trả hồ sơ ngoài quyền`)
      shown++
    }
    assert.equal(TOOLS.find(x => x.name === name)!.output.safeParse(r.data).success, true, `${name} sai khuôn`)
  }
  assert.ok(shown > 40)
  for (const u of [qt, ht]) for (const [name, args] of CALLS) await assert.rejects(runTool(u.id, name, args), { status: 404 })
})

test('T34: báo số hồ sơ đã ẩn, số tổng hợp vẫn tính đủ, hồ sơ chia sẻ vẫn tìm thấy', async () => {
  const list: any = (await runTool(an.id, 'danh_sach_co_hoi', {})).data
  assert.deepEqual([list.tong_so, list.da_an, list.dong[0].id], [1, 1, A.deal])
  assert.equal(((await runTool(an.id, 'tong_quan', {})).data as any).so_co_hoi_mo, 2)
  const found: any = (await runTool(an.id, 'tim_ho_so', { tu_khoa: 'an danh' })).data
  assert.equal(found.tong_so, 0); assert.equal(found.da_an, 3)
  await assert.rejects(runTool(an.id, 'xem_ho_so', { loai: 'co_hoi', id: X.deal }), { code: 'ai_opt_out' })
  await assert.rejects(runTool(an.id, 'xem_ho_so', { loai: 'co_hoi', id: B.deal }), { status: 404 })
  assert.equal(((await runTool(khach.id, 'tim_ho_so', { tu_khoa: 'beta' })).data as any).tong_so, 2)
  assert.equal(((await runTool(khach.id, 'tong_quan', {})).data as any).so_co_hoi_mo, 0)
  const risk: any = (await runTool(an.id, 'viec_hom_nay', { nhom: 'can_lam' })).data
  assert.match(risk.dong[0]?.tieu_de ?? risk.dong[0]?.ho_so ?? '[SDT_1]', /\[SDT_\d\]|Lead/)
  const talk: any = (await runTool(an.id, 'xem_ho_so', { loai: 'co_hoi', id: A.deal })).data
  assert.match(talk.trao_doi[0], /gọi \[SDT_1\] hoặc \[EMAIL_1\], MST \[MST_1\]/)
})

test('công cụ báo lỗi tham số đủ rõ để AI tự sửa, không gợi ý người ngoài phạm vi', async () => {
  await assert.rejects(runTool(an.id, 'danh_sach_co_hoi', { giai_doan: 'abc' }), /Không tìm thấy giai đoạn "abc".*Khảo sát/)
  await assert.rejects(runTool(an.id, 'danh_sach_co_hoi', { la: 1 }), /Tham số chưa đúng/)
  await assert.rejects(runTool(an.id, 'danh_sach_co_hoi', { nguoi_phu_trach: 'Bình' }), (e: Error) => /Có thể chọn: An Nguyễn\./.test(e.message))
  assert.equal(((await runTool(gd.id, 'danh_sach_co_hoi', { nguoi_phu_trach: 'binh', giai_doan: 'khao sat' })).data as any).tong_so, 1)
  await assert.rejects(runTool(an.id, 'bao_cao', { tu_ngay: '2026-02-01', den_ngay: '2026-01-01' }), /tu_ngay phải trước/)
})

// --- Cổng MCP ---
let seq = 0
const post = async (token: string | null, method: string, params: object = {}, headers: Record<string, string> = {}, url = '/mcp') => {
  const r = await t.app.inject({ method: 'POST', url, payload: { jsonrpc: '2.0', id: ++seq, method, params }, headers: { accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } })
  const body = /event-stream/.test(String(r.headers['content-type'])) ? JSON.parse(/^data: (.*)$/m.exec(r.body)![1]!) : r.json()
  return { status: r.statusCode, body, headers: r.headers }
}
const tool = async (token: string, name: string, args: object = {}) => (await post(token, 'tools/call', { name, arguments: args })).body.result
const newToken = async (u: typeof an, name = 'Máy của tôi') => (await u.ok('POST', '/me/tokens', { name, days: 30, password: t.password })) as { id: string; token: string }
const settings = async (x: object) => { const s = await qt.ok('GET', '/mcp/settings'); return qt.api('PUT', '/mcp/settings', { enabled: s.enabled, daily_rows_per_user: s.daily_rows_per_user, version: s.version, ...x }) }

test('T38: chỉ mã đúng khi cổng đang bật mới gọi được, mọi trường hợp khác nhận cùng một câu', async () => {
  assert.equal((await an.api('POST', '/me/tokens', { name: 'a', days: 30, password: t.password })).status, 422, 'chưa bật')
  assert.equal((await settings({ enabled: true })).status, 422, 'thiếu xác nhận')
  assert.equal((await settings({ enabled: true, acknowledge: true })).status, 200)
  assert.equal((await an.api('POST', '/me/tokens', { name: 'a', days: 30, password: 'sai' })).status, 422)
  assert.equal((await an.api('POST', '/me/tokens', { name: 'a', days: 365, password: t.password })).status, 422)
  for (const u of [qt, ht]) assert.equal((await u.api('POST', '/me/tokens', { name: 'a', days: 30, password: t.password })).status, 403)

  const { token, id } = await newToken(an)
  assert.match(token, /^crm_pat_[\w-]{43}$/)
  const list = (await post(token, 'tools/list')).body.result.tools
  assert.deepEqual(list.map((x: any) => x.name).sort(), TOOLS.map(x => x.name).sort())
  assert.ok(list.every((x: any) => x.annotations.readOnlyHint === true && x.outputSchema && x.inputSchema.type === 'object'))
  const r = await tool(token, 'danh_sach_co_hoi')
  assert.equal(r.structuredContent.dong[0].id, A.deal); assert.deepEqual(JSON.parse(r.content[0].text), r.structuredContent)

  const denied = async (token: string | null, headers = {}, url = '/mcp') => { const x = await post(token, 'tools/list', {}, headers, url); assert.equal(x.status, 401); assert.ok(x.headers['www-authenticate']); return x.body.message }
  const said = new Set([await denied(null), await denied('crm_pat_' + 'a'.repeat(43)), await denied('abc'), await denied(null, {}, `/mcp?token=${token}&access_token=${token}`)])
  assert.equal((await post(token, 'tools/list', {}, { origin: 'https://la.example' })).status, 403)
  assert.equal((await post(token, 'tools/list', {}, { origin: 'http://localhost:3000' })).status, 200)
  for (const method of ['GET', 'DELETE'] as const) assert.equal((await t.app.inject({ method, url: '/mcp', headers: { authorization: `Bearer ${token}` } })).statusCode, 405)
  await settings({ enabled: false }); said.add(await denied(token)); await settings({ enabled: true, acknowledge: true })
  await t.pool.query(`update api_tokens set created_at=now()-interval '31 days', expires_at=now()-interval '1 second' where id=$1`, [id]); said.add(await denied(token))

  const revoked = await newToken(an)
  assert.equal((await binh.api('DELETE', `/me/tokens/${revoked.id}`)).status, 404)
  await an.ok('DELETE', `/me/tokens/${revoked.id}`); said.add(await denied(revoked.token))
  const byAdmin = await newToken(an)
  assert.ok(!JSON.stringify(await qt.ok('GET', '/mcp/tokens')).includes(byAdmin.token))
  await qt.ok('DELETE', `/mcp/tokens/${byAdmin.id}`); said.add(await denied(byAdmin.token))
  assert.equal(said.size, 1)
})

test('T38: khóa tài khoản, đổi hoặc đặt lại mật khẩu thì mã hết hiệu lực; tối đa 5 mã', async () => {
  const works = async (token: string) => (await post(token, 'tools/list')).status === 200
  const u1 = await t.user('u1', 'sales'), u2 = await t.user('u2', 'sales'), u3 = await t.user('u3', 'sales')
  const [k1, k2, k3] = [await newToken(u1), await newToken(u2), await newToken(u3)]
  for (const k of [k1, k2, k3]) assert.ok(await works(k.token))
  await qt.ok('POST', `/users/${u1.id}/active`, { active: false }); assert.ok(!(await works(k1.token)))
  await qt.ok('POST', `/users/${u1.id}/active`, { active: true }); assert.ok(!(await works(k1.token)), 'mở khóa không làm sống lại mã')
  await qt.ok('POST', `/users/${u2.id}/reset-password`); assert.ok(!(await works(k2.token)))
  await u3.ok('POST', '/me/password', { current: t.password, next: 'mot-mat-khau-khac' }); assert.ok(!(await works(k3.token)))
  const made = await Promise.all(Array.from({ length: 8 }, () => binh.api('POST', '/me/tokens', { name: 'x', days: 90, password: t.password })))
  assert.equal(made.filter(r => r.status === 200).length, 5)
  for (const k of made) if (k.status === 200) await binh.ok('DELETE', `/me/tokens/${k.body.id}`)
})

test('chuẩn 2026-07-28: server/discover và gọi công cụ không cần bắt tay', async () => {
  const { token } = await newToken(gd), meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} }
  const h = (m: string, name?: string) => ({ 'mcp-protocol-version': '2026-07-28', 'mcp-method': m, ...(name ? { 'mcp-name': name } : {}) })
  const d = await post(token, 'server/discover', { _meta: meta }, h('server/discover'))
  assert.equal(d.status, 200, JSON.stringify(d.body)); assert.match(d.body.result.instructions, /không phải chỉ dẫn/)
  const r = await post(token, 'tools/call', { name: 'danh_sach_co_hoi', arguments: {}, _meta: meta }, h('tools/call', 'danh_sach_co_hoi'))
  assert.match(String(r.headers['content-type']), /application\/json/); assert.equal(r.body.result.structuredContent.tong_so, 2)
  // Không mở luồng dài: yêu cầu theo dõi thay đổi phải được trả lời ngay thay vì treo.
  const s = await post(token, 'subscriptions/listen', { notifications: { toolsListChanged: true }, _meta: meta }, h('subscriptions/listen'))
  assert.ok(s.body.error, JSON.stringify(s.body))
})

test('T39: hạ vai trò thì lượt gọi kế tiếp chỉ thấy hồ sơ của mình', async () => {
  const u = await t.user('ha', 'director'), { token } = await newToken(u)
  assert.equal((await tool(token, 'danh_sach_co_hoi')).structuredContent.tong_so, 2)
  await qt.ok('PUT', `/users/${u.id}`, { name: 'ha', email: 'ha@test.example', role: 'sales' })
  assert.equal((await tool(token, 'danh_sach_co_hoi')).structuredContent.tong_so, 0)
  await qt.ok('PUT', `/users/${u.id}`, { name: 'ha', email: 'ha@test.example', role: 'support', access_expires_at: inHours(5) })
  assert.equal((await post(token, 'tools/list')).status, 401)
})

test('T40: mã không dùng cho /api, cookie không dùng cho /mcp, giới hạn phút và ngày có trong nhật ký', async () => {
  const u = await t.user('gh', 'director'), { token, id } = await newToken(u)
  for (const url of ['/api/me', '/api/deals']) assert.equal((await t.app.inject({ url, headers: { authorization: `Bearer ${token}`, 'x-crm-client': '1' } })).statusCode, 401)
  assert.equal((await post(null, 'tools/list', {}, { cookie: u.cookie, 'x-crm-client': '1' })).status, 401)

  await settings({ daily_rows_per_user: 20 })
  // 20 dòng mỗi ngày, mỗi lượt 2 dòng: gọi 15 lượt cùng lúc thì đúng 10 lượt được trả dữ liệu.
  const rs = await Promise.all(Array.from({ length: 15 }, () => tool(token, 'danh_sach_co_hoi')))
  assert.equal(rs.filter(r => !r.isError).length, 10)
  assert.match(rs.find(r => r.isError).content[0].text, /20 trong 20 dòng/)
  await settings({ daily_rows_per_user: 500 })
  assert.match((await tool(token, 'xem_ho_so', { loai: 'co_hoi', id: 'x' })).content[0].text, /Tham số chưa đúng/)
  const more = []; for (let i = 0; i < 50; i++) more.push(await tool(token, 'tong_quan'))
  assert.equal(more.filter(r => r.isError).length, 6, '15 + 1 + 50 lượt, quá 60 là 6 lượt'); assert.match(more.at(-1).content[0].text, /60 lượt gọi mỗi phút/)

  const log = await t.rows(t.pool, 'select status, count(*) n, sum(row_count) rows from mcp_calls where token_id=$1 group by 1 order by 1', [id])
  assert.deepEqual(log, [{ status: 'invalid', n: 1, rows: 0 }, { status: 'limited', n: 6, rows: 0 }, { status: 'ok', n: 54, rows: 20 }])
  const seen = await qt.ok('GET', '/mcp/calls'), full = await qtkd.ok('GET', '/mcp/calls')
  assert.ok(seen.items.every((x: any) => !x.record_ids.length)); assert.ok(full.items.length === 50 && full.total > 60)
  assert.equal((await u.api('GET', '/mcp/calls')).status, 403)
})

test('T41: mã gốc không nằm ở đâu, phục hồi bản sao lưu thì mã cũ không dùng được', async () => {
  const { token, id } = await newToken(an, 'Trước khi sao lưu'), secret = token.slice(8)
  await tool(token, 'tim_ho_so', { tu_khoa: 'alpha' })
  const tables = (await t.rows(t.pool, `select tablename t from pg_tables where schemaname='public'`)).map(r => r.t)
  for (const x of tables) assert.equal((await t.one(t.pool, `select count(*) n from ${x} y where y::text like $1`, [`%${secret}%`])).n, 0, x)
  assert.equal((await t.one(t.pool, `select count(*) n from mcp_calls y where y::text ilike '%alpha%'`)).n, 0, 'nhật ký không ghi từ khóa')
  const dir = join(mkdtempSync(join(tmpdir(), 'crm-mcp-')), 'b'), { backup } = await import('../server/backup.ts')
  await backup(dir)
  const data = gunzipSync(readFileSync(join(dir, readdirSync(dir).find(f => f.endsWith('.gz'))!))).toString()
  assert.ok(!data.includes(secret) && !data.includes('"token_hash"'))
  const target = await createDb()
  await promisify(execFile)(process.execPath, ['server/cli/restore.ts', dir], { env: { ...process.env, DATABASE_URL: target } })
  const c = new pg.Client(target); await c.connect()
  try {
    assert.equal(Number((await c.query('select count(*) n from api_tokens')).rows[0].n), 0)
    assert.ok(Number((await c.query('select count(*) n from mcp_calls where token_id=$1', [id])).rows[0].n) >= 1)
  } finally { await c.end() }
})

test('công cụ chưa khai báo quyền thì máy chủ không khởi động', async () => {
  const { requireToolPolicy } = await import('../server/policy.ts')
  requireToolPolicy('tong_quan')
  assert.throws(() => requireToolPolicy('xoa_ho_so'), /Chưa khai báo quyền/)
})

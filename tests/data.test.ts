import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import pg from 'pg'
import { createDb, inHours, setup } from './helper.ts'

const run = promisify(execFile)
const t = await setup()
after(t.close)
const boss = await t.user('gd', 'director', { can_export: true }), admin = await t.user('admin', 'admin')
const csv = readFileSync('tests/fixtures/leads-7-2-1.csv', 'utf8')
const upload = () => boss.ok('POST', '/imports', { entity: 'leads', filename: 'leads.csv', content: csv })

test('T01: xem trước 7/2/1, nhập 7, nhập lại không tạo thêm', async () => {
  const count = async () => (await boss.ok('GET', '/leads?status=all')).total
  const { id } = await upload()
  let s = await boss.ok('GET', `/imports/${id}`)
  assert.deepEqual([s.counts.valid, s.counts.duplicate, s.counts.error], [7, 2, 1])
  assert.equal(await count(), 0)
  await boss.ok('POST', `/imports/${id}/commit`)
  await boss.ok('POST', `/imports/${id}/commit`)
  await t.tick()
  s = await boss.ok('GET', `/imports/${id}`)
  assert.equal(s.status, 'done')
  assert.equal(s.counts.imported, 7)
  assert.equal(await count(), 7)
  const again = await upload()
  s = await boss.ok('GET', `/imports/${again.id}`)
  assert.deepEqual([s.counts.valid, s.counts.duplicate, s.counts.error], [0, 9, 1])
  await boss.ok('POST', `/imports/${again.id}/commit`)
  await t.tick()
  assert.equal(await count(), 7)
})

test('hai tệp xem trước cùng lúc rồi cùng xác nhận vẫn không tạo trùng', async () => {
  const content = 'ten;dien_thoai\nSong Song;0988000111\n'
  const ids = await Promise.all([1, 2].map(() => boss.ok('POST', '/imports', { entity: 'companies', filename: 'c.csv', content })))
  for (const x of ids) await boss.ok('POST', `/imports/${x.id}/commit`)
  await t.tick()
  assert.equal((await boss.ok('GET', '/companies?q=song song')).total, 1)
})

test('T02: trùng tên khác số và email không tự gộp', async () => {
  const one = await boss.ok('POST', '/companies', { name: 'Hòa Bình', phone: '0901000001' })
  const two = await boss.ok('POST', '/companies', { name: 'Hòa Bình', phone: '0901000002' })
  assert.notEqual(one.id, two.id)
  const d = await boss.ok('GET', '/duplicates?name=hoa binh&phone=0901000003')
  assert.equal(d.length, 2)
  assert.ok(d.every((x: any) => !x.strong))
})

test('cấu hình có phiên bản: xem trước, 7 giai đoạn, chặn thay đổi nguy hiểm, hoàn tác', async () => {
  const me = await admin.ok('GET', '/me'), stages = me.config.stages
  const co = await boss.ok('POST', '/companies', { name: 'Cấu hình' })
  const deal = await boss.ok('POST', '/deals', { title: 'Đang ở khảo sát', company_id: co.id })
  const bad = { ...me.config, stages: stages.slice(1) }
  assert.equal((await admin.ok('POST', '/config/preview', { data: bad })).issues.length, 1)
  assert.equal((await admin.api('PUT', '/config', { data: bad, baseVersion: me.configVersion })).status, 422)
  const next = {
    ...me.config, quoteFollowupDays: 3,
    stages: [stages[0], { key: 'demo', name: 'Demo', kind: 'open' }, ...stages.slice(1)],
    customFields: [{ entity: 'deal', key: 'nen_tang', label: 'Nền tảng', type: 'select', options: ['Web', 'App'], required: true }],
  }
  const pv = await admin.ok('POST', '/config/preview', { data: next })
  assert.deepEqual(pv.changes.map((c: any) => c.key).sort(), ['customFields', 'quoteFollowupDays', 'stages'])
  await admin.ok('PUT', '/config', { data: next, baseVersion: me.configVersion })
  assert.equal((await admin.api('PUT', '/config', { data: next, baseVersion: me.configVersion })).status, 422, 'hai người cùng sửa cấu hình')
  assert.equal((await boss.api('POST', '/deals', { title: 'x', company_id: co.id })).status, 422)
  assert.equal((await boss.api('POST', '/deals', { title: 'x', company_id: co.id, custom: { nen_tang: 'Khác' } })).status, 422)
  await boss.ok('POST', '/deals', { title: 'x', company_id: co.id, custom: { nen_tang: 'Web' } })
  await admin.ok('POST', '/config/rollback', { version: me.configVersion })
  assert.deepEqual((await admin.ok('GET', '/me')).config, me.config)
  assert.equal((await boss.ok('GET', `/deals/${deal.id}`)).stage_key, 'discovery')
  assert.equal((await boss.api('PUT', '/config', { data: next, baseVersion: 1 })).status, 403)
})

test('không cho bỏ qua giai đoạn khi cấu hình tắt', async () => {
  const me = await admin.ok('GET', '/me')
  await admin.ok('PUT', '/config', { data: { ...me.config, allowSkipStages: false }, baseVersion: me.configVersion })
  const co = await boss.ok('POST', '/companies', { name: 'Tuần tự' }), d = await boss.ok('POST', '/deals', { title: 'Tuần tự', company_id: co.id })
  assert.equal((await boss.api('POST', `/deals/${d.id}/move`, { stage: 'negotiation', version: d.version })).status, 422)
  await boss.ok('POST', `/deals/${d.id}/move`, { stage: 'proposal', version: d.version })
})

test('T08, T14: sao lưu rồi phục hồi sang cơ sở dữ liệu khác', async () => {
  const co = await boss.ok('POST', '/companies', { name: 'Phục hồi' }), d = await boss.ok('POST', '/deals', { title: 'Phục hồi', value: 12.5, company_id: co.id })
  await boss.ok('POST', '/activities', { type: 'call', body: 'Lịch sử có\nxuống dòng và "ngoặc"', deal_id: d.id, next: { title: 'Hẹn', type: 'call', due_at: inHours(2) } })
  const bd = 'xx'
  await t.app.inject({ method: 'POST', url: `/api/files?kind=deal&id=${d.id}`, payload: `--${bd}\r\nContent-Disposition: form-data; name="file"; filename="a.txt"\r\n\r\nnội dung\r\n--${bd}--\r\n`, headers: { cookie: boss.cookie, 'x-crm-client': '1', 'content-type': `multipart/form-data; boundary=${bd}` } })
  const dir = join(mkdtempSync(join(tmpdir(), 'crm-bk-')), 'b1'), target = await createDb(), files = mkdtempSync(join(tmpdir(), 'crm-files2-'))
  await run(process.execPath, ['server/cli/backup.ts', dir], { env: process.env })
  const env = { ...process.env, DATABASE_URL: target, FILES_DIR: files }
  await run(process.execPath, ['server/cli/restore.ts', dir], { env })
  const c = new pg.Client(target)
  await c.connect()
  for (const table of ['users', 'companies', 'deals', 'deal_stage_history', 'activities', 'tasks', 'reminders', 'attachments', 'config_versions', 'audit_logs', 'import_rows']) {
    const sql = `select count(*)::int n, md5(coalesce(string_agg(x::text, '|' order by x::text),'')) h from ${table} x`
    assert.deepEqual((await c.query(sql)).rows, (await t.pool.query(sql)).rows, table)
  }
  const f = (await c.query('select id from attachments')).rows[0]
  await c.end()
  assert.equal(readFileSync(join(files, f.id), 'utf8'), 'nội dung')
  await assert.rejects(run(process.execPath, ['server/cli/restore.ts', dir], { env }), /đã có người dùng/)
  writeFileSync(join(dir, 'files', f.id), 'bị sửa')
  await assert.rejects(run(process.execPath, ['server/cli/restore.ts', dir], { env: { ...env, DATABASE_URL: await createDb() } }), /bị hỏng/)
})

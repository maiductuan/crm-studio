import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './helper.ts'

const t = await setup()
after(t.close)
const a = await t.user('an', 'sales', { can_export: true }), b = await t.user('binh', 'sales'), boss = await t.user('gd', 'director')
const tag = (name: string) => boss.ok('POST', '/tags', { name, color: '#b3341a' })
const nong = await tag('Nóng')
const lead = (who: typeof a, name: string, phone: string) => who.ok('POST', '/leads', { name, phone, source: 'website', owner_id: who.id })

test('T16: nhãn không trùng khi khác hoa thường, tối đa 8, ngừng dùng vẫn giữ trên hồ sơ cũ', async () => {
  for (const name of ['NÓNG', ' nóng ', 'No\u0301ng']) assert.equal((await boss.api('POST', '/tags', { name, color: '#000000' })).status, 422, name)
  assert.equal((await a.api('POST', '/tags', { name: 'Tự tạo', color: '#000000' })).status, 403)
  const l = await lead(a, 'Khách nhãn', '0911000001'), more = []
  for (let i = 1; i <= 8; i++) more.push(await tag(`Nhãn ${i}`))
  const eight = [nong, ...more.slice(0, 7)].map(x => x.id)
  assert.equal((await a.ok('PUT', `/leads/${l.id}/tags`, { tag_ids: eight })).length, 8)
  assert.equal((await a.api('PUT', `/leads/${l.id}/tags`, { tag_ids: [...eight, more[7].id] })).status, 422)
  await boss.ok('PUT', `/tags/${nong.id}`, { name: 'Nóng', color: '#b3341a', active: false })
  await a.ok('PUT', `/leads/${l.id}/tags`, { tag_ids: [nong.id] })
  assert.deepEqual((await a.ok('GET', `/leads/${l.id}`)).tags.map((x: any) => x.name), ['Nóng'])
  const other = await lead(a, 'Khách khác', '0911000002')
  assert.equal((await a.api('PUT', `/leads/${other.id}/tags`, { tag_ids: [nong.id] })).status, 422)
  await boss.ok('PUT', `/tags/${nong.id}`, { name: 'Nóng', color: '#b3341a', active: true })
})

test('T17: lọc theo nhãn đúng phạm vi, nhãn theo lead sang cơ hội và có trong tệp xuất', async () => {
  const vip = await tag('VIP'), mine = await lead(a, 'Của An', '0911000003'), other = await lead(b, 'Của Bình', '0911000004')
  await a.ok('PUT', `/leads/${mine.id}/tags`, { tag_ids: [vip.id, nong.id] })
  await b.ok('PUT', `/leads/${other.id}/tags`, { tag_ids: [vip.id] })
  assert.equal((await a.api('PUT', `/leads/${other.id}/tags`, { tag_ids: [] })).status, 404)
  const list = await a.ok('GET', `/leads?tag=${vip.id}`)
  assert.equal(list.total, 1); assert.deepEqual(list.items[0].tags.map((x: any) => x.name).sort(), ['Nóng', 'VIP'])
  assert.equal((await boss.ok('GET', `/leads?tag=${vip.id}`)).total, 2)
  const r = await a.ok('POST', `/leads/${mine.id}/convert`, { company: { name: 'Cty An' }, contact: { name: 'An' }, deal: { title: 'Dự án' } })
  assert.deepEqual((await a.ok('GET', `/deals/${r.deal_id}`)).tags.map((x: any) => x.name).sort(), ['Nóng', 'VIP'])
  assert.equal((await a.ok('GET', `/deals?tag=${vip.id}`)).total, 1)
  const csv = (await a.api('GET', '/exports/deals')).text
  assert.ok(csv.includes('nhan') && csv.includes('Nóng, VIP'))
})

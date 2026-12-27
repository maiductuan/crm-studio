import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConnector } from '../extensions/examples/handover-webhook/server.ts'

test('bộ kết nối mẫu: kiểm chữ ký và chỉ tạo một yêu cầu cho mỗi sự kiện', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'crm-ext-')), 'out.ndjson'), srv = createConnector('s', file)
  await new Promise<void>(ok => srv.listen(0, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${(srv.address() as any).port}`, body = JSON.stringify({ id: 'e1', type: 'deal.won', version: 1, data: { deal_id: 'd1', closed_at: 'x' } })
  const post = async (sig: string) => (await fetch(url, { method: 'POST', body, headers: { 'x-crm-signature': sig } })).status
  const good = `sha256=${createHmac('sha256', 's').update(body).digest('hex')}`
  assert.deepEqual([await post('sha256=00'), await post(good), await post(good)], [401, 201, 200])
  assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, 1)
  srv.close(); srv.closeAllConnections()
})

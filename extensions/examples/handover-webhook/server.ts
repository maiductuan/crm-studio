/**
 * Bộ kết nối mẫu: nhận deal.won và tạo yêu cầu bàn giao trong một tệp NDJSON.
 * Chạy: WEBHOOK_SECRET=... node extensions/examples/handover-webhook/server.ts
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'

export function createConnector(secret: string, file: string) {
  if (!secret) throw new Error('Thiếu WEBHOOK_SECRET')
  // CRM gửi ít nhất một lần, nên phải nhớ mã sự kiện đã xử lý qua các lần khởi động.
  const seen = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).event_id) : [])
  return createServer((req, res) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', d => { size += d.length; if (size > 100_000) req.destroy(); else chunks.push(d) }).on('end', () => {
      const end = (code: number, msg: string) => { res.statusCode = code; res.end(msg) }
      const body = Buffer.concat(chunks)
      const want = Buffer.from(`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`), got = Buffer.from(String(req.headers['x-crm-signature'] ?? ''))
      if (got.length !== want.length || !timingSafeEqual(got, want)) return end(401, 'Sai chữ ký')
      const e = JSON.parse(body.toString())
      if (e.type !== 'deal.won' || e.version !== 1) return end(202, 'Bỏ qua')
      if (seen.has(e.id)) return end(200, 'Đã xử lý')
      appendFileSync(file, JSON.stringify({ event_id: e.id, deal_id: e.data.deal_id, closed_at: e.data.closed_at }) + '\n')
      seen.add(e.id)
      end(201, 'Đã tạo yêu cầu bàn giao')
    })
  })
}
if (import.meta.main) createConnector(process.env.WEBHOOK_SECRET ?? '', process.env.OUTPUT ?? 'handover-requests.ndjson').listen(Number(process.env.PORT ?? 4000), '127.0.0.1', () => console.log('Bộ kết nối mẫu đang chạy'))

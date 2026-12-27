/** Máy chủ AI giả nói đúng định dạng của Anthropic và Chat Completions. Dùng cho test và chạy thử giao diện. */
import { createServer } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'

export type Call = { path: string; headers: Record<string, any>; body: any; text: string }
type Reply = { json?: unknown; status?: number; finish?: 'length' | 'refusal'; raw?: string; delay?: number; usage?: [number, number] | null }
export async function startFakeAi(reply: (c: Call) => Reply | Promise<Reply>, port = 0) {
  const calls: Call[] = []
  const s = createServer(async (req, res) => {
    let raw = ''
    for await (const x of req) raw += x
    const body = raw ? JSON.parse(raw) : null, call = { path: req.url!, headers: req.headers, body, text: raw }
    const send = (code: number, o: unknown) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(o))
    if (req.method === 'GET') return send(200, { data: [{ id: 'model-b', type: 'model' }, { id: 'model-a', type: 'model' }], has_more: false })
    calls.push(call)
    const r = await reply(call), u = r.usage === undefined ? [1000, 200] : r.usage
    if (r.delay) await new Promise(ok => setTimeout(ok, r.delay))
    if (res.destroyed) return
    if (r.status) return send(r.status, { error: { type: 'x', message: 'chi tiết nội bộ của nhà cung cấp' } })
    const text = r.raw ?? JSON.stringify(r.json ?? {})
    if (req.url!.includes('/messages')) return send(200, { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text }], stop_reason: r.finish === 'length' ? 'max_tokens' : r.finish ?? 'end_turn', stop_sequence: null, usage: { input_tokens: u?.[0] ?? 0, output_tokens: u?.[1] ?? 0 } })
    send(200, { id: 'c1', object: 'chat.completion', model: body.model, choices: [{ index: 0, finish_reason: r.finish === 'length' ? 'length' : 'stop', message: { role: 'assistant', content: r.finish === 'refusal' ? null : text, ...(r.finish === 'refusal' ? { refusal: 'không' } : {}) } }], ...(u ? { usage: { prompt_tokens: u[0], completion_tokens: u[1], total_tokens: u[0]! + u[1]! } } : {}) })
  })
  s.listen(port, '127.0.0.1')
  await once(s, 'listening')
  return { url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, calls, close: () => { s.closeAllConnections(); s.close() } }
}

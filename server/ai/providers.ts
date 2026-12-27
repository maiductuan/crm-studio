import Anthropic from '@anthropic-ai/sdk'
import { isIP } from 'node:net'

export type ProviderConfig = { kind: 'anthropic' | 'openai'; base_url: string | null; model: string; json_mode: 'schema' | 'object'; key: string | null }
export type AiRequest = { system: string; prompt: string; schema: Record<string, unknown>; maxTokens: number }
export type AiReply = { json: unknown; model: string; input: number | null; output: number | null }

export const AI_ERRORS = {
  timeout: 'AI phản hồi quá lâu. Hãy thử lại.',
  auth: 'Nhà cung cấp AI từ chối khóa API. Hãy báo quản trị viên.',
  rate: 'Nhà cung cấp AI đang quá tải hoặc tài khoản hết hạn mức. Hãy thử lại sau.',
  model: 'Nhà cung cấp AI không cho dùng model này: model đã ngừng, sai tên hoặc tài khoản chưa được mở. Quản trị viên hãy chọn model khác trong cài đặt AI.',
  request: 'Nhà cung cấp AI không chấp nhận yêu cầu. Quản trị viên hãy bấm Kiểm tra trong cài đặt AI để xem lý do.',
  upstream: 'Không gọi được nhà cung cấp AI. Hãy thử lại sau.',
  refusal: 'AI từ chối xử lý nội dung này.',
  truncated: 'Kết quả của AI bị cắt giữa chừng nên không dùng được. Hãy thử lại với nội dung ngắn hơn.',
  schema: 'AI trả về kết quả sai định dạng. Hãy thử lại.',
  stale: 'Lượt chạy bị gián đoạn. Hãy thử lại.',
} as const
export type AiErrorCode = keyof typeof AI_ERRORS

export class AiError extends Error {
  code: AiErrorCode
  /** Số token đã tính tiền. null nghĩa là không rõ, khi đó tính theo mức đã giữ. */
  usage: { input: number; output: number } | null
  /** Lời giải thích của nhà cung cấp. Có thể nhắc lại nội dung đã gửi, nên chỉ hiện ở nút Kiểm tra. */
  detail = ''
  constructor(code: AiErrorCode, usage: AiError['usage'] = { input: 0, output: 0 }) {
    super(AI_ERRORS[code])
    this.code = code
    this.usage = usage
  }
}
const fromStatus = (s: number, text = '', key: string | null = null) => {
  const wrongModel = s === 404 || (s === 400 && /model/i.test(text) && /not.?found|does not exist|not.?exist|no longer available|invalid model/i.test(text))
  const e = wrongModel ? new AiError('model') : byStatus(s)
  let m = text
  try { const j = JSON.parse(text), x = Array.isArray(j) ? j[0] : j; m = x?.error?.message ?? x?.message ?? text } catch {}
  e.detail = String(m).replaceAll(key || '\0', '[khóa]').replace(/\s+/g, ' ').trim().slice(0, 300)
  return e
}
const byStatus = (s: number) => new AiError(s === 401 || s === 403 ? 'auth' : s === 429 || s === 529 || s === 402 ? 'rate' : s >= 500 ? 'upstream' : 'request', s >= 500 && s !== 529 ? null : undefined)

const privateHost = (h: string) => h === 'localhost' || h.endsWith('.localhost') || h === 'host.docker.internal' || !h.includes('.') && !isIP(h) ||
  /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h === '[::1]'
/** Địa chỉ máy chủ AI: HTTPS, hoặc HTTP trong mạng nội bộ. Chặn dải địa chỉ siêu dữ liệu của máy chủ đám mây. */
export function badBaseUrl(raw: string): string | null {
  let u: URL
  try { u = new URL(raw) } catch { return 'Địa chỉ máy chủ AI không hợp lệ' }
  if (u.username || u.password || u.search || u.hash) return 'Địa chỉ máy chủ AI không được chứa tài khoản hoặc tham số'
  if (/^169\.254\.|^0\.|^\[f[ed]|^\[::ffff:|^metadata\./i.test(u.hostname)) return 'Địa chỉ này không được phép'
  if (u.protocol === 'https:' || (u.protocol === 'http:' && privateHost(u.hostname))) return null
  return 'Địa chỉ máy chủ AI phải dùng https://, trừ máy trong mạng nội bộ'
}
const join = (base: string, path: string) => `${base.replace(/\/+$/, '')}${path}`

export async function readLimited(res: Response, max = 2_000_000) {
  let size = 0
  const parts: Uint8Array[] = []
  for await (const b of (res.body ?? []) as any as AsyncIterable<Uint8Array>) { size += b.length; if (size > max) throw new AiError('schema', null); parts.push(b) }
  return Buffer.concat(parts).toString('utf8')
}
const parseJson = (s: string, usage: AiError['usage']) => {
  try { return JSON.parse(s.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')) } catch { throw new AiError('schema', usage) }
}
const isAbort = (e: any) => ['TimeoutError', 'AbortError'].includes(e?.name) || e instanceof Anthropic.APIUserAbortError || e instanceof Anthropic.APIConnectionTimeoutError

const claude = (p: ProviderConfig) => new Anthropic({ apiKey: p.key ?? '', authToken: null, maxRetries: 0, ...(p.base_url ? { baseURL: p.base_url } : { baseURL: 'https://api.anthropic.com' }) })

async function callClaude(p: ProviderConfig, r: AiRequest, signal: AbortSignal): Promise<AiReply> {
  let m: Anthropic.Message
  try {
    m = await claude(p).messages.create({
      model: p.model, max_tokens: r.maxTokens, system: r.system, messages: [{ role: 'user', content: r.prompt }],
      output_config: { format: { type: 'json_schema', schema: r.schema } },
    }, { signal })
  } catch (e) {
    if (isAbort(e)) throw new AiError('timeout', null)
    if (e instanceof Anthropic.APIError && typeof e.status === 'number') throw fromStatus(e.status, JSON.stringify(e.error ?? ''), p.key)
    throw new AiError('upstream', null)
  }
  const u = m.usage, usage = { input: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), output: u.output_tokens }
  if (m.stop_reason === 'refusal') throw new AiError('refusal', usage)
  if (m.stop_reason === 'max_tokens') throw new AiError('truncated', usage)
  const text = m.content.filter(b => b.type === 'text').at(-1)?.text
  if (m.stop_reason !== 'end_turn' || !text) throw new AiError('schema', usage)
  return { json: parseJson(text, usage), model: m.model, ...usage }
}

/** Định dạng Chat Completions, dùng chung cho OpenAI, Gemini, DeepSeek, OpenRouter, Ollama và máy chủ tương thích. */
async function callOpenAi(p: ProviderConfig, r: AiRequest, signal: AbortSignal): Promise<AiReply> {
  const object = p.json_mode === 'object'
  const system = object ? `${r.system}\n\nChỉ trả về một đối tượng JSON hợp lệ, đúng JSON Schema sau, không thêm chữ nào khác:\n${JSON.stringify(r.schema)}` : r.system
  const official = new URL(p.base_url!).hostname === 'api.openai.com'
  let body: any
  try {
    const res = await fetch(join(p.base_url!, '/chat/completions'), {
      method: 'POST', redirect: 'error', signal,
      headers: { 'content-type': 'application/json', ...(p.key ? { authorization: `Bearer ${p.key}` } : {}) },
      body: JSON.stringify({
        model: p.model, messages: [{ role: 'system', content: system }, { role: 'user', content: r.prompt }],
        [official ? 'max_completion_tokens' : 'max_tokens']: r.maxTokens,
        response_format: object ? { type: 'json_object' } : { type: 'json_schema', json_schema: { name: 'ket_qua', strict: true, schema: r.schema } },
      }),
    })
    if (!res.ok) throw fromStatus(res.status, await readLimited(res, 100_000).catch(() => ''), p.key)
    body = parseJson(await readLimited(res), null)
  } catch (e) {
    if (e instanceof AiError) throw e
    throw new AiError(isAbort(e) ? 'timeout' : 'upstream', null)
  }
  const n = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null)
  const input = n(body?.usage?.prompt_tokens), out = n(body?.usage?.completion_tokens), total = n(body?.usage?.total_tokens)
  // Một số máy chủ chỉ tính phần suy luận vào tổng, nên lấy số lớn hơn.
  const output = out === null ? null : Math.max(out, total !== null && input !== null ? total - input : 0)
  const usage = input === null || output === null ? null : { input, output }, choice = body?.choices?.[0]
  if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') throw new AiError('refusal', usage)
  if (choice?.finish_reason === 'length') throw new AiError('truncated', usage)
  if (typeof choice?.message?.content !== 'string' || !choice.message.content.trim()) throw new AiError('schema', usage)
  return { json: parseJson(choice.message.content, usage), model: typeof body.model === 'string' ? body.model : p.model, input, output }
}

export const callAi = (p: ProviderConfig, r: AiRequest, timeoutMs = 60_000) =>
  (p.kind === 'anthropic' ? callClaude : callOpenAi)(p, r, AbortSignal.timeout(timeoutMs))

export async function listModels(p: Omit<ProviderConfig, 'model' | 'json_mode'>): Promise<string[]> {
  const signal = AbortSignal.timeout(15_000), out: string[] = []
  try {
    if (p.kind === 'anthropic') {
      for await (const m of claude({ ...p, model: '', json_mode: 'schema' }).models.list({ limit: 100 }, { signal })) { out.push(m.id); if (out.length >= 300) break }
    } else {
      const res = await fetch(join(p.base_url!, '/models'), { redirect: 'error', signal, headers: p.key ? { authorization: `Bearer ${p.key}` } : {} })
      if (!res.ok) { await res.body?.cancel(); throw fromStatus(res.status) }
      for (const m of (parseJson(await readLimited(res, 5_000_000), null)?.data ?? []) as any[]) if (typeof m?.id === 'string') out.push(m.id.replace(/^models\//, '').slice(0, 200)) // Gemini liệt kê kèm tiền tố, khi gọi dùng tên trần.
    }
  } catch (e) {
    if (e instanceof AiError) throw e
    if (e instanceof Anthropic.APIError && typeof e.status === 'number') throw fromStatus(e.status)
    throw new AiError(isAbort(e) ? 'timeout' : 'upstream', null)
  }
  return out.sort().slice(0, 1000)
}

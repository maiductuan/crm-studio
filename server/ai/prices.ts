import { AiError, readLimited, type ProviderConfig } from './providers.ts'

/** Các hãng không trả giá qua API, nên tra ở bảng giá công khai. Chỉ tải tệp, không gửi khóa, tên model hay dữ liệu nào. */
const SOURCES = {
  litellm: 'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json',
  openrouter: 'https://openrouter.ai/api/v1/models',
}
type Source = keyof typeof SOURCES
type Prices = Map<string, [number, number]>
const TTL = 6 * 3600_000, cache = new Map<Source, { at: number; list: Promise<Prices> }>()
let urls: Record<Source, string> = SOURCES
export const setPriceSourcesForTest = (u: Record<Source, string>) => { urls = u; cache.clear() }

/** USD mỗi token sang USD mỗi triệu token, bỏ sai số dấu phẩy động. Giá âm nghĩa là giá thay đổi theo từng lượt. */
const perMillion = (x: unknown) => { const n = x === null || x === '' ? NaN : Number(x); return n >= 0 && n < 0.01 ? Number((n * 1e6).toPrecision(8)) : NaN }

async function download(s: Source): Promise<Prices> {
  let data: any
  try {
    const res = await fetch(urls[s], { redirect: 'error', signal: AbortSignal.timeout(20_000) })
    if (!res.ok) { await res.body?.cancel(); throw new Error(String(res.status)) }
    data = JSON.parse(await readLimited(res, 25_000_000))
  } catch { throw new AiError('upstream') }
  const out: Prices = new Map()
  const add = (id: string, a: unknown, b: unknown) => { const i = perMillion(a), o = perMillion(b); if (!Number.isNaN(i) && !Number.isNaN(o)) out.set(id, [i, o]) }
  if (s === 'openrouter') for (const m of Array.isArray(data?.data) ? data.data : []) { if (typeof m?.id === 'string') add(m.id, m.pricing?.prompt, m.pricing?.completion) }
  // Khóa gồm cả tên hãng: cùng một model, nơi bán lại có giá khác. Giá 0 ở đây là chưa có số liệu.
  else for (const [id, m] of Object.entries<any>(data ?? {})) if (m?.input_cost_per_token > 0 && m.output_cost_per_token > 0) add(`${m.litellm_provider}/${id.replace(`${m.litellm_provider}/`, '')}`, m.input_cost_per_token, m.output_cost_per_token)
  if (!out.size) throw new AiError('upstream')
  return out
}
function prices(s: Source) {
  const old = cache.get(s)
  if (old && Date.now() - old.at < TTL) return old.list
  const list = download(s)
  cache.set(s, { at: Date.now(), list })
  list.catch(() => { if (cache.get(s)?.list === list) cache.delete(s) })
  return list
}

const HOSTS: Record<string, string> = { 'api.anthropic.com': 'anthropic', 'api.openai.com': 'openai', 'generativelanguage.googleapis.com': 'gemini', 'api.deepseek.com': 'deepseek', 'openrouter.ai': 'openrouter' }
/** Trả null khi không biết chắc giá, để quản trị viên tự nhập thay vì đoán. */
export async function findPrice(p: Pick<ProviderConfig, 'kind' | 'base_url' | 'model'>): Promise<{ price_in: number; price_out: number; source: string } | null> {
  const vendor = HOSTS[p.base_url ? new URL(p.base_url).hostname : p.kind === 'anthropic' ? 'api.anthropic.com' : '']
  if (!vendor) return null
  const id = p.model.replace(/^models\//, '')
  const hit = vendor === 'openrouter' ? (await prices('openrouter')).get(id) : (await prices('litellm')).get(`${vendor}/${id}`)
  return hit ? { price_in: hit[0], price_out: hit[1], source: vendor === 'openrouter' ? 'OpenRouter' : 'LiteLLM' } : null
}

/** Đo chất lượng với AI thật (T31). Tốn tiền, nên chỉ chạy khi có --yes. Khóa đọc từ biến môi trường, không ghi ra tệp. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { INTAKE, NOW, RECORDS, TAGS } from '../eval/samples.ts'
import { Masker } from '../server/ai/mask.ts'
import { intake, PROMPT_VERSION, script, summary, type Context, type IntakeInput } from '../server/ai/prompts.ts'
import { callAi, type AiRequest, type ProviderConfig } from '../server/ai/providers.ts'
import { fold, normPhone } from '../server/lib/text.ts'
import { localToDate } from '../server/lib/time.ts'

const v = process.env, need = (k: string) => { if (!v[k]) { console.error(`Thiếu ${k}. Xem docs/VAN-HANH.md, mục Đo chất lượng AI.`); process.exit(1) } return v[k]! }
const cfg: ProviderConfig = { kind: v.EVAL_KIND === 'anthropic' ? 'anthropic' : 'openai', base_url: v.EVAL_BASE_URL || null, model: need('EVAL_MODEL'), json_mode: v.EVAL_JSON === 'object' ? 'object' : 'schema', key: v.EVAL_KEY || null }
if (cfg.kind === 'openai') need('EVAL_BASE_URL')
const pin = Number(need('EVAL_PRICE_IN')), pout = Number(need('EVAL_PRICE_OUT')), cap = Number(v.EVAL_MAX_USD ?? 5)
if (!(pin >= 0 && pout >= 0 && cap > 0)) { console.error('Giá hoặc mức trần không hợp lệ'); process.exit(1) }
const e = { now: new Date(NOW), tz: 'Asia/Ho_Chi_Minh', business: 'Công ty Mẫu', currency: 'VND' }
if (!process.argv.includes('--yes')) { console.log(`Sẽ gửi ${INTAKE.length + RECORDS.length * 2} yêu cầu tới ${cfg.model}, dừng ở mức ${cap} USD. Thêm --yes để chạy.`); process.exit(0) }

let usd = 0, held = 0
const times: number[] = [], out: string[] = [], lost: string[] = []
/** Giữ chỗ mức tối đa trước khi gọi để không vượt trần. */
async function ask<T>(name: string, req: AiRequest, finish: (raw: unknown) => T): Promise<T | null> {
  const max = ((JSON.stringify(req).length + 500) * pin + req.maxTokens * pout) / 1e6
  if (usd + held + max > cap) { lost.push(`${name}: bỏ qua vì chạm trần chi phí`); return null }
  held += max
  const t = Date.now()
  try {
    const r = await callAi(cfg, req)
    usd += r.input === null || r.output === null ? max : (r.input * pin + r.output * pout) / 1e6
    return finish(r.json)
  } catch (x: any) { usd += x.usage ? (x.usage.input * pin + x.usage.output * pout) / 1e6 : x.usage === null ? max : 0; lost.push(`${name}: ${x.message}`); return null } finally { held -= max; times.push(Date.now() - t) }
}
async function pool(jobs: (() => Promise<void>)[], n = 4) { const q = [...jobs]; await Promise.all(Array.from({ length: n }, async () => { for (let j; (j = q.shift());) await j() })) }

let fields = 0, right = 0, dates = 0, onTime = 0, invented = 0
const tags = TAGS.map(name => ({ id: name, name })), wrong: string[] = []
const same = (k: string, a: unknown, b: string | number) => k === 'value' ? a === b : k === 'phone' ? normPhone(String(a)) === b : k === 'email' ? String(a).toLowerCase() === b : k === 'expected_close' ? a === b : fold(String(a ?? '')).includes(fold(String(b)))
const jobs = INTAKE.map((s, i) => async () => {
  const m = new Masker(), input: IntakeInput = { text: s.text, target: s.target, current: s.current ?? {}, tags }
  const p = await ask(`nhập ${i + 1}`, { ...intake.prompt(input, m, e), schema: intake.schema, maxTokens: intake.maxTokens }, raw => intake.finish(raw, input, m, e))
  const got: Record<string, any> = {}, sure = new Set<string>()
  for (const x of p ?? []) if (x.action === 'create_lead') Object.assign(got, x.payload); else if (x.action === 'update_field') { got[x.payload.field] = x.payload.value; if (x.grounded) sure.add(x.payload.field) }
  for (const [k, b] of Object.entries(s.fields ?? {})) { fields++; if (same(k, got[k], b)) right++; else wrong.push(`nhập ${i + 1} · ${k}: cần "${b}", nhận "${got[k] ?? ''}"`) }
  const due = (p ?? []).filter(x => x.action === 'create_task').map(x => x.payload.due_at)
  for (const d of s.due ?? []) { dates++; if (due.includes(localToDate(d, e.tz)!.toISOString())) onTime++; else wrong.push(`nhập ${i + 1} · hẹn: cần ${d}, nhận ${due.join(', ') || 'không có'}`) }
  for (const k of ['value', 'expected_close']) if (sure.has(k) && !same(k, got[k], s.fields?.[k] ?? '')) { invented++; wrong.push(`nhập ${i + 1} · ${k} sai mà vẫn được chọn sẵn: ${got[k]}`) }
  if (s.due?.length === 0 && due.some(Boolean)) { invented++; wrong.push(`nhập ${i + 1} · tự đặt ngày hẹn`) }
})
RECORDS.forEach((s, i) => {
  const ctx = (): Context => ({ title: 'Thông tin hồ sơ', facts: s.facts, sources: s.items.map((text, n) => ({ alias: `A${n + 1}`, id: null, text })), total: s.items.length, masker: new Masker() })
  jobs.push(async () => { const c = ctx(), r = await ask(`tóm tắt ${i + 1}`, { ...summary.prompt(c, e), schema: summary.schema, maxTokens: summary.maxTokens }, raw => summary.finish(raw, c)); out.push(`### Tóm tắt ${i + 1}\n\n${[...s.facts, ...s.items].join('\n')}\n\n${r?.points.map(p => `- (${p.group}) ${p.text}`).join('\n') ?? 'LỖI'}\n\nĐạt: [ ]\n`) })
  jobs.push(async () => { const c = ctx(), r = await ask(`kịch bản ${i + 1}`, { ...script.prompt(c, e, { purpose: s.purpose, channel: s.channel, note: null, sender: 'Lan' }), schema: script.schema, maxTokens: script.maxTokens }, raw => script.finish(raw, c)); out.push(`### Kịch bản ${i + 1} (${s.purpose}, ${s.channel})\n\n${[...s.facts, ...s.items].join('\n')}\n\n${r ? [r.subject, r.body].filter(Boolean).join('\n\n') : 'LỖI'}\n\nĐạt: [ ]\n`) })
})
await pool(jobs)
const pc = (a: number, b: number) => `${a}/${b} (${b ? Math.round((a / b) * 100) : 0}%)`, p90 = times.sort((a, b) => a - b)[Math.ceil(times.length * 0.9) - 1] ?? 0
const report = `# Đo chất lượng AI

Model ${cfg.model}, phiên bản chỉ dẫn ${PROMPT_VERSION}, chạy lúc ${new Date().toISOString()}, chi phí khoảng ${usd.toFixed(3)} USD.

| Chỉ số | Kết quả | Ngưỡng |
|---|---|---|
| Trường trích đúng | ${pc(right, fields)} | Từ 90% |
| Ngày giờ hẹn đúng | ${pc(onTime, dates)} | Từ 90% |
| Tiền hoặc ngày bịa mà được chọn sẵn | ${invented} | 0 |
| Thời gian chờ ở phân vị 90 | ${(p90 / 1000).toFixed(1)} giây | Tối đa 20 giây |
| Lượt lỗi hoặc bị bỏ qua | ${lost.length}/${jobs.length} | |

## Mẫu sai

${[...lost, ...wrong].map(x => `- ${x}`).join('\n') || 'Không có'}

## Phần người chấm

${out.sort().join('\n')}`
mkdirSync('.data', { recursive: true })
const file = `.data/eval-${cfg.model.replace(/[^\w.-]+/g, '_')}-${Date.now()}.md`
writeFileSync(file, report)
console.log(report.split('## Phần người chấm')[0], `Chi tiết: ${file}`)
process.exit(lost.length || right < fields * 0.9 || onTime < dates * 0.9 || invented || p90 > 20_000 ? 1 : 0)

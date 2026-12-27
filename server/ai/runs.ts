import type pg from 'pg'
import { one, Params, pool, rows, tx, type Db } from '../db.ts'
import { AppError, forbidden, invalid, notFound } from '../errors.ts'
import { companySql, dealSql, leadSql, load, requireBusiness, type ParentKind, type User } from '../access.ts'
import { matchSql, notify } from '../domain.ts'
import { getConfig } from '../settings.ts'
import { normPhone } from '../lib/text.ts'
import { sha256 } from '../lib/password.ts'
import { timeline } from '../modules/customers.ts'
import { AI_ERRORS, AiError, callAi, type AiReply, type AiRequest, type ProviderConfig } from './providers.ts'
import { Masker } from './mask.ts'
import { intake, nextSteps, PROMPT_VERSION, script, summary, type Context, type Env, type IntakeInput, type Kind, type Proposal, type ScriptInput, type Source } from './prompts.ts'
import { open } from './secret.ts'

const MAX_ACTIVE = 4, MAX_ITEMS = 30, MAX_CHARS = 60_000
export const STALE_MINUTES = 3
let active = 0

export const loadSettings = (c: Db) => one(c, 'select * from ai_settings')
export async function activeProvider(c: Db): Promise<{ row: any; config: ProviderConfig } | null> {
  const row = await one(c, 'select p.* from ai_settings s join ai_providers p on p.id=s.provider_id where s.enabled')
  if (!row) return null
  const config = providerConfig(row)
  return config ? { row, config } : null
}
/** null khi có khóa đã lưu mà máy chủ này không giải mã được. */
export function providerConfig(row: any): ProviderConfig | null {
  const key = row.key_cipher ? open(row.key_cipher, row.id) : null
  if (row.key_cipher && key === null) return null
  return { kind: row.kind, base_url: row.base_url, model: row.model, json_mode: row.json_mode, key }
}
export function requireAi(u: User) {
  requireBusiness(u)
  if (u.role === 'support') throw forbidden('Tài khoản hỗ trợ không dùng được trợ lý AI')
}

const monthStart = (p: string) => `(date_trunc('month', now() at time zone ${p}::text) at time zone ${p}::text)`
export const spent = async (c: Db, tz: string): Promise<number> =>
  (await one(c, `select coalesce(sum(coalesce(cost_micros, reserved_micros)),0)::bigint n from ai_runs where created_at >= ${monthStart('$1')}`, [tz])).n
export const usedToday = async (c: Db, userId: string, tz: string): Promise<number> =>
  (await one(c, `select count(*) n from ai_runs where user_id=$1 and created_at >= (date_trunc('day', now() at time zone $2::text) at time zone $2::text)`, [userId, tz])).n

const OPT_OUT = 'Khách này được đánh dấu không dùng AI'
async function assertAllowed(c: Db, kind: ParentKind, r: any) {
  if (kind === 'deal' ? (await one(c, 'select ai_opt_out from companies where id=$1', [r.company_id])).ai_opt_out : r.ai_opt_out) throw new AppError(422, 'ai_opt_out', OPT_OUT)
}

/** Dựng dữ liệu từ đúng những gì người dùng xem được trên trang hồ sơ. */
export async function buildContext(c: Db, u: User, kind: ParentKind, id: string): Promise<{ ctx: Context; record: any }> {
  const record = await load(c, u, kind, id), { data: cfg } = await getConfig(c), m = new Masker()
  await assertAllowed(c, kind, record)
  const t = await timeline(c, u, `${kind}_id`, id)
  const at = (d: any) => new Date(d).toLocaleString('vi-VN', { timeZone: cfg.timezone, dateStyle: 'short', timeStyle: 'short' })
  const stage = (k: string) => cfg.stages.find(s => s.key === k)?.name ?? k, src = (k: string) => cfg.sources.find(s => s.key === k)?.name ?? k
  const money = (v: number) => `${v.toLocaleString('vi-VN')} ${cfg.currency}`, facts: string[] = [], add = (l: string, v: unknown) => { if (v !== null && v !== undefined && v !== '') facts.push(`${l}: ${v}`) }
  const learn = (x: any) => { m.learn('SDT', x.phone); m.learn('EMAIL', x.email); m.learn('MST', x.tax_code) }
  learn(record)
  const extra: Omit<Source, 'alias'>[] = []
  if (kind === 'lead') {
    add('Khách tiềm năng', record.name); add('Công ty', record.company_name); add('Nhu cầu', record.need); add('Thời gian dự kiến', record.expected_timing); add('Nguồn', src(record.source))
    add('Trạng thái', { new: 'mới', contacting: 'đang liên hệ', qualified: 'đã chuyển thành cơ hội', disqualified: `đã loại, lý do ${record.disqualify_reason}` }[record.status as string]); add('Ngày tạo', at(record.created_at))
  } else {
    const co = kind === 'company' ? record : await one(c, 'select name, phone, email, tax_code from companies where id=$1', [record.company_id])
    learn(co); add('Khách hàng', co.name)
    const people = kind === 'company'
      ? await rows(c, 'select k.* from contacts k join company_contacts cc on cc.contact_id=k.id where cc.company_id=$1 order by k.name limit 20', [id])
      : await rows(c, 'select k.* from deal_contacts dc join contacts k on k.id=dc.contact_id where dc.deal_id=$1 order by k.name limit 20', [id])
    people.forEach(learn)
    add('Người liên hệ', people.map(k => [k.name, k.title].filter(Boolean).join(', ')).join('; '))
    if (kind === 'company') {
      add('Nguồn', record.source && src(record.source)); add('Ghi chú', record.note)
      const p = new Params()
      for (const d of await rows(c, `select d.* from deals d where d.company_id=${p.add(id)} and ${dealSql(p, u)} order by d.closed_at desc nulls first, d.created_at desc limit 20`, p.values))
        extra.push({ id: d.id, text: `Cơ hội "${d.title}", ${money(d.value)}, giai đoạn ${stage(d.stage_key)}${d.lost_reason ? `, lý do mất: ${d.lost_reason}` : ''}` })
    } else {
      add('Cơ hội', record.title); add('Giá trị', money(record.value)); add('Giai đoạn', `${stage(record.stage_key)} từ ${at(record.stage_entered_at)}`); add('Dự kiến chốt', record.expected_close); add('Lý do mất', record.lost_reason)
      for (const q of await rows(c, 'select * from quote_versions where deal_id=$1 order by version desc limit 5', [id])) extra.push({ id: q.id, text: `Báo giá ${q.number} phiên bản ${q.version}, ${money(q.amount)}, gửi ngày ${q.sent_on}${q.note ? `. ${q.note}` : ''}` })
    }
  }
  for (const f of cfg.customFields.filter(f => f.entity === kind)) add(f.label, record.custom[f.key])
  const talks = t.activities.filter(a => a.type !== 'system'), type: Record<string, string> = { call: 'Cuộc gọi', meeting: 'Cuộc gặp', email: 'Email', note: 'Ghi chú' }
  const sources: Source[] = []
  t.tasks.filter(x => x.status === 'open').slice(0, 10).forEach((x, i) => sources.push({ alias: `V${i + 1}`, id: x.id, text: `Việc đang mở: ${x.title}, hẹn ${at(x.due_at)}, người làm ${x.assignee_name}` }))
  extra.forEach((x, i) => sources.push({ alias: `B${i + 1}`, ...x }))
  // Không cắt nội dung một tương tác. Khi quá dài thì bỏ hẳn các tương tác cũ và báo số lượng cho người dùng.
  let size = [...facts, ...sources.map(s => s.text)].join('').length, used = 0
  for (const a of talks.slice(0, MAX_ITEMS)) {
    const text = `${type[a.type]} ${at(a.at)}, ${a.user_name ?? 'không rõ'} ghi: ${a.body}`
    if (used && size + text.length > MAX_CHARS) break
    size += text.length; used++
    sources.push({ alias: `A${used}`, id: a.id, text })
  }
  return { record, ctx: { title: 'Thông tin hồ sơ', facts, sources, total: talks.length, masker: m } }
}

export type RunInput = { kind: Kind; lead_id: string | null; company_id: string | null; deal_id: string | null; text: string | null; purpose?: ScriptInput['purpose']; channel?: ScriptInput['channel']; note: string | null }
const parentOfRun = (r: any): [ParentKind, string] | null => (r.deal_id ? ['deal', r.deal_id] : r.lead_id ? ['lead', r.lead_id] : r.company_id ? ['company', r.company_id] : null)

export async function startRun(u: User, i: RunInput, key: string) {
  requireAi(u)
  const hash = sha256(JSON.stringify(i)), again = (r: any) => { if (r.request_hash !== hash) throw invalid('Mã chống gửi lặp đã được dùng cho một yêu cầu khác'); return { id: r.id as string } }
  const old = await one(pool, 'select id, request_hash from ai_runs where user_id=$1 and request_key=$2', [u.id, key])
  if (old) return again(old)
  const provider = await activeProvider(pool)
  if (!provider) throw new AppError(422, 'ai_disabled', 'Trợ lý AI đang tắt hoặc chưa được cài đặt xong')
  const { data: cfg } = await getConfig(pool), e: Env = { now: new Date(), tz: cfg.timezone, business: cfg.businessName, currency: cfg.currency }

  const parent = parentOfRun(i)
  let req: AiRequest, finish: (raw: unknown) => { output: unknown; proposals?: Proposal[] }, sources: Record<string, unknown> = {}, version: number | null = null
  if (i.kind === 'intake') {
    if (!i.text) throw invalid('Hãy dán nội dung cần nhập')
    const m = new Masker(), current: IntakeInput['current'] = {}
    let target: IntakeInput['target'] = 'new'
    if (parent) {
      if (parent[0] === 'company') throw invalid('Hãy mở lead hoặc cơ hội để nhập nội dung')
      const r = await load(pool, u, parent[0], parent[1], { write: true })
      await assertAllowed(pool, parent[0], r)
      target = parent[0]; version = r.version
      m.learn('SDT', r.phone); m.learn('EMAIL', r.email)
      for (const f of target === 'lead' ? ['name', 'company_name', 'phone', 'email', 'need', 'expected_timing'] : ['value', 'expected_close']) current[f] = r[f] === null ? null : String(r[f])
    } else await assertTextAllowed(pool, u, i.text)
    const tags = await rows(pool, 'select id,name from tags where active order by name limit 100'), input: IntakeInput = { text: i.text, target, current, tags }
    req = { ...intake.prompt(input, m, e), schema: intake.schema, maxTokens: intake.maxTokens }
    finish = raw => { const proposals = intake.finish(raw, input, m, e); return { output: { count: proposals.length }, proposals } }
  } else {
    if (!parent) throw invalid('Cần chọn hồ sơ')
    if (parent[0] === 'company' && i.kind !== 'summary') throw invalid('Tính năng này dùng trên lead hoặc cơ hội')
    const { ctx, record } = await buildContext(pool, u, ...parent)
    version = record.version
    sources = { used: ctx.sources.filter(s => s.alias.startsWith('A')).length, total: ctx.total, items: Object.fromEntries(ctx.sources.map(s => [s.alias, s.id])) }
    if (i.kind === 'script') {
      const s: ScriptInput = { purpose: i.purpose ?? 'follow_up', channel: i.channel ?? 'call', note: i.note, sender: u.name }
      req = { ...script.prompt(ctx, e, s), schema: script.schema, maxTokens: script.maxTokens }
      finish = raw => ({ output: { ...script.finish(raw, ctx), channel: s.channel } })
    } else {
      const def = i.kind === 'summary' ? summary : nextSteps
      req = { ...def.prompt(ctx, e), schema: def.schema, maxTokens: def.maxTokens }
      finish = raw => ({ output: def.finish(raw, ctx, e) })
    }
  }

  // Một ký tự tính là một token để mức giữ chỗ luôn cao hơn thực tế.
  const p = provider.row, price = (input: number, output: number) => Math.ceil(input * p.price_in + output * p.price_out)
  const reserved = price(req.system.length + req.prompt.length + JSON.stringify(req.schema).length + 500, req.maxTokens)
  const run = await tx(async c => {
    await c.query('select pg_advisory_xact_lock(727003)')
    const dup = await one(c, 'select id, request_hash from ai_runs where user_id=$1 and request_key=$2', [u.id, key])
    if (dup) return { ...again(dup), dup: true }
    const s = await loadSettings(c)
    if (!s.enabled || s.provider_id !== p.id) throw new AppError(422, 'ai_disabled', 'Cài đặt AI vừa thay đổi. Hãy thử lại.')
    if (await one(c, `select 1 from ai_runs where user_id=$1 and status='running'`, [u.id])) throw new AppError(409, 'ai_busy', 'AI đang xử lý một yêu cầu khác của bạn. Hãy đợi xong rồi thử lại.')
    if (active >= MAX_ACTIVE) throw new AppError(503, 'ai_busy', 'AI đang bận. Hãy thử lại sau ít phút.')
    if ((await usedToday(c, u.id, cfg.timezone)) >= s.daily_runs_per_user) throw new AppError(429, 'ai_daily_limit', `Bạn đã dùng hết ${s.daily_runs_per_user} lượt AI hôm nay`)
    if ((await spent(c, cfg.timezone)) + reserved > s.monthly_budget_micros) throw new AppError(429, 'ai_budget', 'Ngân sách AI tháng này không còn đủ. Hãy báo quản trị viên.')
    return one(c, `insert into ai_runs(user_id,kind,lead_id,company_id,deal_id,record_version,request_key,request_hash,provider_id,provider,model,prompt_version,sources,reserved_micros)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [u.id, i.kind, parent?.[0] === 'lead' ? parent[1] : null, parent?.[0] === 'company' ? parent[1] : null, parent?.[0] === 'deal' ? parent[1] : null, version, key, hash, p.id, p.name, p.model, PROMPT_VERSION, sources, reserved])
  })
  if (!run.dup) { active++; void execute(run.id, provider.config, req, finish, price, reserved, cfg.timezone).catch(x => console.error('AI:', (x as Error).message)).finally(() => { active-- }) }
  return { id: run.id as string }
}

async function assertTextAllowed(c: Db, u: User, text: string) {
  const m = new Masker(), masked = m.mask(text), tokens = [...new Set(masked.match(/\[(?:SDT|EMAIL)_\d+\]/g) ?? [])].slice(0, 20)
  for (const t of tokens) {
    const v = m.resolve(t)!, phone = t.startsWith('[SDT') ? normPhone(v) : null, email = phone ? null : v
    const p = new Params()
    if (await one(c, `select 1 from leads l where l.ai_opt_out and ${matchSql(phone, email, p.add, 'l')} and ${leadSql(p, u)}
      union all select 1 from companies c where c.ai_opt_out and (${matchSql(phone, email, p.add, 'c')} or exists (select 1 from company_contacts cc join contacts k on k.id=cc.contact_id where cc.company_id=c.id and ${matchSql(phone, email, p.add, 'k')})) and ${companySql(p, u)} limit 1`, p.values))
      throw new AppError(422, 'ai_opt_out', OPT_OUT)
  }
}

/** Gọi nhà cung cấp ngoài giao dịch rồi mới ghi kết quả. */
async function execute(id: string, cfg: ProviderConfig, req: AiRequest, finish: (raw: unknown) => { output: unknown; proposals?: Proposal[] }, price: (i: number, o: number) => number, reserved: number, tz: string) {
  let reply: AiReply | null = null, result: ReturnType<typeof finish> | null = null, error: AiError | null = null
  try {
    reply = await callAi(cfg, req, testTimeout ?? 60_000)
    try { result = finish(reply.json) } catch { error = new AiError('schema') }
  } catch (e) { error = e instanceof AiError ? e : new AiError('upstream', null) }
  const usage = reply ? (reply.input === null || reply.output === null ? null : { input: reply.input, output: reply.output }) : error!.usage
  await tx(async c => {
    const r = await c.query(`update ai_runs set status=$2, error_code=$3, model=coalesce($4,model), output=$5, input_tokens=$6, output_tokens=$7, cost_micros=$8, finished_at=now() where id=$1 and status='running'`,
      [id, error ? 'failed' : 'succeeded', error?.code ?? null, reply?.model ?? null, result ? JSON.stringify(result.output) : null, usage?.input ?? null, usage?.output ?? null, usage ? price(usage.input, usage.output) : reserved])
    if (r.rowCount) for (const [n, p] of (result?.proposals ?? []).entries())
      await c.query('insert into ai_proposals(run_id,position,action,payload,evidence,grounded) values ($1,$2,$3,$4,$5,$6)', [id, n, p.action, p.payload, p.evidence, p.grounded])
    await warnBudget(c, tz)
  })
}
let testTimeout: number | null = null
export const setTimeoutForTest = (ms: number | null) => { testTimeout = ms }

async function warnBudget(c: Db, tz: string) {
  const s = await loadSettings(c), n = await spent(c, tz)
  if (!s.monthly_budget_micros || n < s.monthly_budget_micros * 0.8) return
  const month = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit' }).format(new Date())
  for (const a of await rows(c, `select id from users where role='admin' and active`)) await notify(c, a.id, 'Chi phí AI đã tới 80% ngân sách tháng', '/admin/ai', `ai-budget:${month}:${a.id}`)
}

/** Kết quả chỉ người tạo xem được, và chỉ khi họ còn quyền xem hồ sơ. */
export async function getRun(c: Db, u: User, id: string, opt: { lock?: boolean; write?: boolean } = {}) {
  requireAi(u)
  const r = await one(c, `select * from ai_runs where id=$1 and user_id=$2${opt.lock ? ' for update' : ''}`, [id, u.id])
  if (!r) throw notFound()
  const parent = parentOfRun(r), record = parent ? await load(c, u, ...parent, { write: opt.write }) : null
  return { run: r, parent, record }
}
export async function viewRun(u: User, id: string) {
  const { run: r, parent, record } = await getRun(pool, u, id)
  const changed = parent && r.status === 'succeeded' && (record.version !== r.record_version || !!(await one(pool, `select 1 from activities where ${parent[0]}_id=$1 and at > $2 and type<>'system' limit 1`, [parent[1], r.created_at])))
  return {
    id: r.id, kind: r.kind, status: r.status, output: r.output, sources: r.sources, feedback: r.feedback, created_at: r.created_at, model: r.model, provider: r.provider,
    lead_id: r.lead_id, company_id: r.company_id, deal_id: r.deal_id, record_version: r.record_version, changed: !!changed,
    error: r.error_code ? AI_ERRORS[r.error_code as keyof typeof AI_ERRORS] ?? AI_ERRORS.upstream : null,
    proposals: r.kind === 'intake' ? await rows(pool, 'select id,action,payload,evidence,grounded,status from ai_proposals where run_id=$1 order by position', [r.id]) : [],
  }
}

/** Dọn dẹp định kỳ: lượt chạy bị gián đoạn, đề xuất quá hạn, nội dung hết thời gian lưu. */
export async function aiHousekeeping(c: pg.PoolClient) {
  await c.query(`update ai_runs set status='failed', error_code='stale', cost_micros=reserved_micros, finished_at=now() where status='running' and created_at < now() - make_interval(mins => $1)`, [STALE_MINUTES])
  await c.query(`update ai_proposals set status='expired', payload=null, evidence=null where status='pending' and created_at < now() - interval '7 days'`)
  await c.query(`update ai_proposals p set payload=null, evidence=null, applied_payload=null from ai_runs r, ai_settings s where r.id=p.run_id and r.created_at < now() - make_interval(days => s.retention_days) and num_nonnulls(p.payload, p.evidence, p.applied_payload) > 0`)
  await c.query(`update ai_runs r set output=null from ai_settings s where r.output is not null and r.created_at < now() - make_interval(days => s.retention_days)`)
}

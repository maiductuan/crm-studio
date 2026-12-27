import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { one, pool, rows } from '../db.ts'
import { AppError, conflict, invalid, notFound } from '../errors.ts'
import { hasBusiness, load, requireAdmin, type ParentKind } from '../access.ts'
import { audit } from '../domain.ts'
import { getConfig } from '../settings.ts'
import { custom, dayOpt, email, idOf, mutate, optional, parse, phone, required, uuidOpt, version, when } from '../http.ts'
import { activeProvider, getRun, loadSettings, providerConfig, requireAi, spent, startRun, usedToday, viewRun } from '../ai/runs.ts'
import { AiError, badBaseUrl, callAi, listModels, type ProviderConfig } from '../ai/providers.ts'
import { findPrice } from '../ai/prices.ts'
import { CHANNEL, KINDS, PURPOSE } from '../ai/prompts.ts'
import { seal, secretReady } from '../ai/secret.ts'
import { insertLead, updateLead } from './leads.ts'
import { updateDeal } from './deals.ts'
import { addTask, logActivity } from './tasks.ts'
import { recordTags, setTags } from './tags.ts'

const parents = { lead_id: uuidOpt, company_id: uuidOpt, deal_id: uuidOpt }
const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]
const runBody = z.object({
  kind: z.enum(KINDS), ...parents, note: optional(500), purpose: z.enum(keys(PURPOSE)).optional(), channel: z.enum(keys(CHANNEL)).optional(),
  text: z.string().trim().max(20_000, 'Nội dung dài quá 20.000 ký tự. Hãy chia thành nhiều lần.').nullish().transform(v => v || null),
}).refine(b => [b.lead_id, b.company_id, b.deal_id].filter(Boolean).length <= 1, 'Chỉ chọn một hồ sơ')

const future = when.refine(v => new Date(v) > new Date(), 'Thời điểm hẹn đã qua. Hãy chọn lại.')
const PAYLOAD = {
  create_lead: z.object({ name: required('tên khách'), company_name: optional(), phone, email, source: required('nguồn khách', 40), need: optional(4000), expected_timing: optional(), custom })
    .refine(b => b.phone || b.email, 'Cần số điện thoại hoặc email để liên hệ'),
  update_field: z.object({ field: z.enum(['name', 'company_name', 'phone', 'email', 'need', 'expected_timing', 'value', 'expected_close']), value: z.union([z.string(), z.number()]) }),
  add_activity: z.object({ type: z.enum(['call', 'meeting', 'email', 'note']), body: required('nội dung trao đổi', 8000) }),
  create_task: z.object({ title: required('nội dung việc'), type: z.enum(['call', 'meeting', 'email', 'quote_followup', 'other']), due_at: future }),
  add_tag: z.object({ tag_id: z.uuid() }),
}
const FIELD = {
  lead: { name: required('tên khách'), company_name: optional(), phone, email, need: optional(4000), expected_timing: optional() },
  deal: { value: z.number({ error: 'Giá trị phải là số' }).min(0, 'Giá trị không được âm').max(1e15), expected_close: dayOpt },
} as Record<string, Record<string, z.ZodType>>

const providerBody = z.object({
  name: required('tên hiển thị', 80), kind: z.enum(['anthropic', 'openai']), base_url: z.string().trim().max(300).nullish().transform(v => v || null),
  model: required('tên model', 200), json_mode: z.enum(['schema', 'object']).default('schema'), api_key: z.string().trim().max(1000).nullish().transform(v => v || null),
  price_in: z.number({ error: 'Vui lòng nhập giá token vào' }).min(0).max(10_000), price_out: z.number({ error: 'Vui lòng nhập giá token ra' }).min(0).max(10_000),
})
const COLS = 'id,name,kind,base_url,model,json_mode,key_hint,price_in,price_out,version'
const checkUrl = (b: { kind: string; base_url: string | null }) => {
  if (b.kind === 'openai' && !b.base_url) throw invalid('Vui lòng nhập địa chỉ máy chủ AI')
  const bad = b.base_url && badBaseUrl(b.base_url)
  if (bad) throw invalid(bad)
}
const friendly = async <T>(f: () => Promise<T>, explain = false) => {
  try { return await f() } catch (e) {
    if (!(e instanceof AiError)) throw e
    const why = explain && e.detail && ['model', 'request'].includes(e.code)
    throw new AppError(422, `ai_${e.code}`, why ? `${e.code === 'model' ? 'Không dùng được model này. Hãy chọn model khác.' : 'Nhà cung cấp AI không chấp nhận yêu cầu. Thử đổi kiểu JSON hoặc model.'} Nhà cung cấp trả lời: “${e.detail}”` : e.message)
  }
}

export function aiRoutes(app: FastifyInstance) {
  app.get('/ai/status', async req => {
    if (!hasBusiness(req.user) || req.user.role === 'support') return { on: false, used: 0, limit: 0 }
    const s = await loadSettings(pool), { data: cfg } = await getConfig(pool)
    return { on: !!(await activeProvider(pool)), used: await usedToday(pool, req.user.id, cfg.timezone), limit: s.daily_runs_per_user }
  })

  app.post('/ai/runs', async req => {
    const key = req.headers['idempotency-key'], b = parse(runBody, req.body)
    if (typeof key !== 'string' || !key || key.length > 100) throw invalid('Thiếu Idempotency-Key')
    return startRun(req.user, { ...b, text: b.kind === 'intake' ? b.text : null }, key)
  })
  app.get('/ai/runs', async req => {
    requireAi(req.user)
    const q = parse(z.object({ kind: z.enum(KINDS), ...parents }), req.query)
    const x = q.deal_id ? ['deal', q.deal_id] : q.lead_id ? ['lead', q.lead_id] : q.company_id ? ['company', q.company_id] : null
    if (!x) throw invalid('Cần chọn hồ sơ')
    await load(pool, req.user, x[0] as ParentKind, x[1]!)
    const r = await one(pool, `select id from ai_runs where user_id=$1 and kind=$2 and ${x[0]}_id=$3 and (status='running' or output is not null or created_at > now() - interval '1 hour') order by created_at desc limit 1`, [req.user.id, q.kind, x[1]])
    return { run: r ? await viewRun(req.user, r.id) : null }
  })
  app.get('/ai/runs/:id', async req => viewRun(req.user, idOf(req)))
  app.post('/ai/runs/:id/feedback', async req => {
    const id = idOf(req), b = parse(z.object({ value: z.union([z.literal(1), z.literal(-1)]) }), req.body)
    await getRun(pool, req.user, id)
    return mutate(req, async c => { await c.query('update ai_runs set feedback=$2 where id=$1', [id, b.value]) })
  })

  /** Ghi các đề xuất đã chọn trong một giao dịch, qua đúng hàm nghiệp vụ của thao tác bằng tay. */
  app.post('/ai/runs/:id/apply', async req => {
    const id = idOf(req), b = parse(z.object({ items: z.array(z.object({ id: z.uuid(), payload: z.unknown() })).min(1, 'Hãy chọn ít nhất một mục').max(30) }), req.body), u = req.user
    return mutate(req, async c => {
      const { run, parent } = await getRun(c, u, id, { lock: true, write: true })
      const all = await rows(c, 'select * from ai_proposals where run_id=$1 order by position for update', [id])
      if (run.kind !== 'intake' || run.status !== 'succeeded' || !all.length) throw invalid('Lượt chạy này không có đề xuất để áp dụng')
      if (all.some(p => p.status !== 'pending')) throw new AppError(409, 'conflict', 'Các đề xuất này đã được xử lý hoặc hết hạn')
      if (parent) {
        const r = await load(c, u, ...parent, { write: true, lock: true })
        const out = parent[0] === 'deal' ? (await one(c, 'select ai_opt_out from companies where id=$1', [r.company_id])).ai_opt_out : r.ai_opt_out
        if (out) throw new AppError(422, 'ai_opt_out', 'Khách này được đánh dấu không dùng AI')
      }
      const picked = all.flatMap(p => { const i = b.items.find(x => x.id === p.id); return i ? [{ row: p, data: parse(PAYLOAD[p.action as keyof typeof PAYLOAD], i.payload) as any, result: null as string | null }] : [] })
      if (picked.length !== b.items.length) throw invalid('Có đề xuất không thuộc lượt chạy này')
      const of = (a: string) => picked.filter(p => p.row.action === a)

      let target = parent
      const [lead] = of('create_lead')
      if (!parent) {
        if (!lead) throw invalid('Cần tạo lead thì mới lưu được các mục còn lại')
        const r = await insertLead(c, u, lead.data, u.id, { firstTask: !of('create_task').length })
        await audit(c, u.id, 'create', 'lead', r.id, { ai_run: id })
        target = ['lead', r.id]; lead.result = r.id
      }
      const [kind, rid] = target!, ref = { [`${kind}_id`]: rid }
      const edits = of('update_field')
      if (edits.length) {
        const patch: Record<string, unknown> = {}
        for (const e of edits) {
          const rule = FIELD[kind]?.[e.data.field]
          if (!rule || e.row.payload.field !== e.data.field) throw invalid('Trường này không sửa được từ đề xuất')
          patch[e.data.field] = parse(rule, e.data.value === '' ? null : e.data.value); e.result = rid
        }
        await (kind === 'lead' ? updateLead : updateDeal)(c, u, rid, patch, run.record_version)
      }
      for (const a of of('add_activity')) a.result = (await logActivity(c, u, { ...a.data, ...ref })).activity.id
      for (const t of of('create_task')) t.result = (await addTask(c, u, { ...t.data, ...ref })).id
      const tags = of('add_tag')
      if (tags.length) { await setTags(c, u, kind, rid, [...(await recordTags(c, kind, rid)).map(t => t.id), ...tags.map(t => t.data.tag_id)]); tags.forEach(t => { t.result = t.data.tag_id }) }

      for (const p of all) {
        const x = picked.find(k => k.row.id === p.id)
        await c.query('update ai_proposals set status=$2, applied_payload=$3, result_id=$4, decided_by=$5, decided_at=now() where id=$1', [p.id, x ? 'applied' : 'rejected', x ? x.data : null, x?.result ?? null, u.id])
      }
      await audit(c, u.id, 'ai_apply', kind, rid, { ai_run: id, applied: picked.map(p => p.row.action), rejected: all.length - picked.length })
      return { kind, id: rid }
    })
  })

  for (const [path, kind] of [['leads', 'lead'], ['companies', 'company']] as const)
    app.put(`/${path}/:id/ai-opt-out`, async req => {
      const id = idOf(req), b = parse(z.object({ value: z.boolean() }), req.body)
      return mutate(req, async c => {
        await load(c, req.user, kind, id, { write: true, lock: true })
        await c.query(`update ${path} set ai_opt_out=$2 where id=$1`, [id, b.value])
        await audit(c, req.user.id, 'ai_opt_out', kind, id, { value: b.value })
      })
    })

  // --- Cài đặt, chỉ quản trị viên ---
  app.get('/ai/settings', async req => {
    requireAdmin(req.user)
    const s = await loadSettings(pool), { data: cfg } = await getConfig(pool)
    const list = await rows(pool, 'select * from ai_providers order by created_at')
    return {
      secret_ready: secretReady(), enabled: s.enabled, provider_id: s.provider_id, monthly_budget_usd: s.monthly_budget_micros / 1e6, daily_runs_per_user: s.daily_runs_per_user, retention_days: s.retention_days,
      acknowledged_at: s.acknowledged_at, version: s.version, spent_usd: (await spent(pool, cfg.timezone)) / 1e6,
      providers: list.map(({ key_cipher, created_at, ...p }) => ({ ...p, has_key: !!key_cipher, key_ok: !!providerConfig({ ...p, key_cipher }) })),
    }
  })
  app.put('/ai/settings', async req => {
    requireAdmin(req.user)
    const b = parse(z.object({ enabled: z.boolean(), provider_id: uuidOpt, monthly_budget_usd: z.number().min(0).max(100_000), daily_runs_per_user: z.int().min(1).max(500), retention_days: z.int().min(7).max(365), acknowledge: z.boolean().default(false), version }), req.body)
    return mutate(req, async c => {
      const s = await one(c, 'select * from ai_settings for update')
      if (s.version !== b.version) throw conflict('Cài đặt AI vừa được người khác thay đổi. Hãy tải lại trang.')
      // Xác nhận gắn với từng nhà cung cấp vì mỗi lần đổi là dữ liệu tới một nơi nhận mới.
      const acked = !!s.acknowledged_at && s.provider_id === b.provider_id
      if (b.enabled) {
        const p = b.provider_id && (await one(c, 'select * from ai_providers where id=$1', [b.provider_id]))
        if (!p) throw invalid('Hãy chọn nhà cung cấp AI trước khi bật')
        if (!providerConfig(p)) throw invalid('Máy chủ không đọc được khóa API đã lưu. Hãy nhập lại khóa.')
        if (!acked && !b.acknowledge) throw invalid('Hãy xác nhận đã rà soát việc gửi dữ liệu khách hàng tới nhà cung cấp AI')
      }
      await c.query(`update ai_settings set enabled=$1, provider_id=$2, monthly_budget_micros=$3, daily_runs_per_user=$4, retention_days=$5, version=version+1, updated_at=now(),
        acknowledged_by=case when $6 then $7 when $8 then acknowledged_by end, acknowledged_at=case when $6 then now() when $8 then acknowledged_at end`,
        [b.enabled, b.provider_id, Math.round(b.monthly_budget_usd * 1e6), b.daily_runs_per_user, b.retention_days, b.acknowledge && !acked, req.user.id, acked])
      const { version: _, ...log } = b
      await audit(c, req.user.id, 'update', 'ai_settings', null, log)
    })
  })

  const saveProvider = (req: any, id?: string) => {
    requireAdmin(req.user)
    const b = parse(id ? providerBody.extend({ version }) : providerBody, req.body) as z.output<typeof providerBody> & { version?: number }
    checkUrl(b)
    if (b.api_key && !secretReady()) throw invalid('Máy chủ chưa đặt AI_SECRET nên chưa lưu được khóa API. Xem docs/VAN-HANH.md.')
    return mutate(req, async c => {
      const old = id ? await one(c, 'select * from ai_providers where id=$1 for update', [id]) : null
      if (id && !old) throw notFound()
      if (old && old.version !== b.version) throw conflict('Nhà cung cấp vừa được người khác thay đổi. Hãy tải lại trang.')
      // Không gửi khóa cũ tới địa chỉ mới.
      const moved = old && (old.kind !== b.kind || old.base_url !== b.base_url)
      if (moved && old.key_cipher && !b.api_key) throw invalid('Đổi loại hoặc địa chỉ máy chủ thì phải nhập lại khóa API')
      if (moved) {
        const s = await one(c, 'select enabled from ai_settings where provider_id=$1 for update', [id])
        if (s?.enabled) throw invalid('Nhà cung cấp này đang được dùng. Hãy tắt AI trước khi đổi loại hoặc địa chỉ máy chủ.')
        if (s) await c.query('update ai_settings set acknowledged_by=null, acknowledged_at=null, version=version+1')
      }
      const pid = id ?? randomUUID(), cipher = b.api_key ? seal(b.api_key, pid) : old?.key_cipher ?? null
      if (b.kind === 'anthropic' && !cipher) throw invalid('Vui lòng nhập khóa API')
      const v = [pid, b.name, b.kind, b.base_url, b.model, b.json_mode, cipher, b.api_key ? b.api_key.slice(-4) : old?.key_hint ?? null, b.price_in, b.price_out]
      const r = old
        ? await one(c, `update ai_providers set name=$2,kind=$3,base_url=$4,model=$5,json_mode=$6,key_cipher=$7,key_hint=$8,price_in=$9,price_out=$10,version=version+1 where id=$1 returning ${COLS}`, v)
        : await one(c, `insert into ai_providers(id,name,kind,base_url,model,json_mode,key_cipher,key_hint,price_in,price_out) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning ${COLS}`, v)
      const { api_key, version: _, ...log } = b
      await audit(c, req.user.id, id ? 'update' : 'create', 'ai_provider', pid, { ...log, key_changed: !!api_key })
      return r
    })
  }
  app.post('/ai/providers', async req => saveProvider(req))
  app.put('/ai/providers/:id', async req => saveProvider(req, idOf(req)))
  app.delete('/ai/providers/:id', async req => {
    requireAdmin(req.user)
    const id = idOf(req)
    return mutate(req, async c => {
      if (await one(c, 'select 1 from ai_settings where provider_id=$1 and enabled', [id])) throw invalid('Nhà cung cấp này đang được dùng. Hãy chọn nhà cung cấp khác hoặc tắt AI trước.')
      await c.query('update ai_settings set provider_id=null where provider_id=$1', [id])
      if (!(await c.query('delete from ai_providers where id=$1', [id])).rowCount) throw notFound()
      await audit(c, req.user.id, 'delete', 'ai_provider', id)
    })
  })
  const stored = async (id: string): Promise<ProviderConfig> => {
    const p = await one(pool, 'select * from ai_providers where id=$1', [id])
    if (!p) throw notFound()
    const cfg = providerConfig(p)
    if (!cfg) throw invalid('Máy chủ không đọc được khóa API đã lưu. Hãy nhập lại khóa.')
    return cfg
  }
  /** Gọi thử bằng một câu ngắn không chứa dữ liệu khách hàng. */
  app.post('/ai/providers/:id/test', async req => {
    requireAdmin(req.user)
    const p = await stored(idOf(req)), t = Date.now()
    const r = await friendly(() => callAi(p, { system: 'Trả lời đúng định dạng JSON được yêu cầu.', prompt: 'Trả về trường ok bằng true.', maxTokens: 2000, schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false } }, 30_000), true)
    if (typeof (r.json as any)?.ok !== 'boolean') throw new AppError(422, 'ai_schema', 'Model trả lời được nhưng không theo đúng khuôn JSON. Hãy đổi kiểu JSON hoặc chọn model khác.')
    return { ok: true, model: r.model, ms: Date.now() - t }
  })
  app.post('/ai/models', async req => {
    requireAdmin(req.user)
    const b = parse(z.object({ id: uuidOpt, kind: z.enum(['anthropic', 'openai']), base_url: z.string().trim().max(300).nullish().transform(v => v || null), api_key: z.string().trim().max(1000).nullish().transform(v => v || null) }), req.body)
    checkUrl(b)
    let key = b.api_key
    if (!key && b.id) { const old = await stored(b.id); if (old.kind === b.kind && old.base_url === b.base_url) key = old.key }
    return { models: await friendly(() => listModels({ kind: b.kind, base_url: b.base_url, key })) }
  })
  app.post('/ai/price', async req => {
    requireAdmin(req.user)
    const b = parse(z.object({ kind: z.enum(['anthropic', 'openai']), base_url: z.string().trim().max(300).nullish().transform(v => v || null), model: required('tên model', 200) }), req.body)
    checkUrl(b)
    try { return { price: await findPrice(b) } } catch (e) { if (e instanceof AiError) throw new AppError(422, 'price_unavailable', 'Không tải được bảng giá. Hãy nhập giá theo trang của nhà cung cấp.'); throw e }
  })
  app.get('/ai/usage', async req => {
    requireAdmin(req.user)
    const { data: cfg } = await getConfig(pool), month = `to_char(r.created_at at time zone $1::text, 'YYYY-MM')`
    const sum = `count(*) runs, count(*) filter (where r.status='failed') failed, coalesce(sum(coalesce(r.cost_micros, r.reserved_micros)),0)::float / 1e6 usd`
    const by = (col: string, join = '') => rows(pool, `select ${month} as month, ${col} as name, ${sum} from ai_runs r ${join} where r.created_at > now() - interval '6 months' group by 1,2 order by 1 desc, usd desc`, [cfg.timezone])
    return { kinds: await by('r.kind'), users: await by('u.name', 'join users u on u.id=r.user_id'), models: await by(`r.provider || ' · ' || r.model`) }
  })
}

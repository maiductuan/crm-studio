import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type pg from 'pg'
import { one, Params, pool, rows, type Db } from '../db.ts'
import { conflict, forbidden, invalid } from '../errors.ts'
import { assignable, dealSql, hasBusiness, inScope, isManager, load, loadUser, requireBusiness, type User } from '../access.ts'
import { addActivity, audit, cancelTasks, createTask, emitEvent, notify, suggestFollowup, updateVersioned } from '../domain.ts'
import { cleanCustom, getConfig, type Stage } from '../settings.ts'
import { likePattern, searchText } from '../lib/text.ts'
import { addWorkdays, atLocalHour } from '../lib/time.ts'
import { custom, day, dayOpt, idOf, link, mutate, optional, page, parse, required, uuidOpt, version, when } from '../http.ts'
import { timeline } from './customers.ts'
import { recordTags, tagFilter, tagsSql } from './tags.ts'

const money = z.number({ error: 'Giá trị phải là số' }).min(0, 'Giá trị không được âm').max(1e15)

type NewDeal = { title: string; value: number; expected_close: string | null; custom: Record<string, unknown>; company_id: string; contact_id: string | null; owner_id: string; lead_id?: string; source: string | null }
export async function insertDeal(c: Db, u: User, d: NewDeal) {
  const { data: cfg } = await getConfig(c)
  const stage = cfg.stages[0]!.key
  const r = await one(c, `insert into deals(title,value,currency,expected_close,custom,company_id,owner_id,lead_id,source,stage_key,created_by,search)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning *`,
    [d.title, d.value, cfg.currency, d.expected_close, cleanCustom(cfg, 'deal', d.custom), d.company_id, d.owner_id, d.lead_id ?? null, d.source, stage, u.id, searchText(d.title)])
  if (d.contact_id) await c.query('insert into deal_contacts(deal_id,contact_id) values ($1,$2)', [r.id, d.contact_id])
  await c.query('insert into deal_stage_history(deal_id,to_stage,user_id) values ($1,$2,$3)', [r.id, stage, u.id])
  return r
}

type DealEdit = { title: string; value: number; expected_close: string | null; custom: Record<string, unknown> }
/** Sửa cơ hội đang mở. Trường không truyền vào giữ nguyên giá trị cũ. */
export async function updateDeal(c: Db, u: User, id: string, b: Partial<DealEdit>, ver: number) {
  const old = await load(c, u, 'deal', id, { write: true })
  if (old.closed_at) throw invalid('Cơ hội đã đóng. Quản lý cần mở lại trước khi sửa.')
  const { data: cfg } = await getConfig(c), next = { ...old, ...b }
  const r = await updateVersioned(c, 'deals', id, ver, { title: next.title, value: next.value, expected_close: next.expected_close, search: searchText(next.title), custom: cleanCustom(cfg, 'deal', b.custom ?? {}, old.custom) })
  await audit(c, u.id, 'update', 'deal', id, { from: old, to: r })
  return r
}

async function changeStage(c: pg.PoolClient, u: User, deal: any, to: Stage, note: string | null, ver: number, extra: Record<string, unknown> = {}) {
  const r = await updateVersioned(c, 'deals', deal.id, ver, { stage_key: to.key, stage_entered_at: new Date(), ...extra })
  await c.query('insert into deal_stage_history(deal_id,from_stage,to_stage,user_id,note) values ($1,$2,$3,$4,$5)', [deal.id, deal.stage_key, to.key, u.id, note])
  await audit(c, u.id, 'stage', 'deal', deal.id, { from: deal.stage_key, to: to.key, note })
  return r
}

const dealQuery = page.extend({ status: z.enum(['open', 'won', 'lost', 'all']).default('open'), owner: uuidOpt, stage: optional(40), no_task: z.string().optional(), tag: uuidOpt })
/** `close_from`, `close_to` và `no_ai` chỉ dành cho công cụ AI. */
export async function listDeals(u: User, q: z.output<typeof dealQuery> & { close_from?: string | null; close_to?: string | null; no_ai?: boolean }) {
  const p = new Params()
  const like = q.q ? p.add(likePattern(q.q)) : ''
  const where = [dealSql(p, u),
    q.status === 'open' ? 'd.closed_at is null' : q.status !== 'all' && `s.kind=${p.add(q.status)}`,
    q.owner && `d.owner_id=${p.add(q.owner)}`, q.stage && `d.stage_key=${p.add(q.stage)}`, q.tag && tagFilter(p, q.tag, 'd', 'deal_id'),
    q.no_task && `not exists (select 1 from tasks t where t.deal_id=d.id and t.status='open')`,
    q.close_from && `d.expected_close >= ${p.add(q.close_from)}::date`, q.close_to && `d.expected_close <= ${p.add(q.close_to)}::date`, q.no_ai && 'not c.ai_opt_out',
    q.q && `(d.search like ${like} or c.search like ${like})`].filter(Boolean).join(' and ')
  const from = `from deals d join companies c on c.id=d.company_id join stages s on s.key=d.stage_key join users u on u.id=d.owner_id where ${where}`
  const total = await one(pool, `select count(*) n, coalesce(sum(d.value),0) value ${from}`, p.values)
  const items = await rows(pool, `select d.id,d.title,d.value,d.currency,d.stage_key,d.stage_entered_at,d.expected_close,d.closed_at,d.lost_reason,d.version,d.owner_id,u.name owner_name,c.name company_name, ${tagsSql('d', 'deal_id')} tags,
    (select min(t.due_at) from tasks t where t.deal_id=d.id and t.status='open') next_due,
    (select max(a.at) from activities a where a.deal_id=d.id and a.type in ('call','meeting','email')) last_contact, k.name contact_name, coalesce(k.phone, c.phone) phone
    ${from.replace('where', 'left join lateral (select k.name, k.phone from deal_contacts dc join contacts k on k.id=dc.contact_id where dc.deal_id=d.id order by k.name limit 1) k on true where')}
    order by d.closed_at desc nulls first, d.stage_entered_at limit ${p.add(q.limit)} offset ${p.add(q.offset)}`, p.values)
  return { total: total.n, value: total.value, items }
}

export function dealRoutes(app: FastifyInstance) {
  app.get('/deals', async req => {
    requireBusiness(req.user)
    return listDeals(req.user, parse(dealQuery, req.query))
  })

  app.post('/deals', async req => {
    const b = parse(z.object({ title: required('tên cơ hội'), value: money.default(0), expected_close: dayOpt, custom, company_id: z.uuid('Vui lòng chọn khách hàng'), contact_id: uuidOpt, owner_id: uuidOpt, source: optional(40) }), req.body)
    return mutate(req, async c => {
      const company = await load(c, req.user, 'company', b.company_id, { write: true })
      if (b.owner_id) await assignable(c, req.user, b.owner_id)
      if (b.contact_id && !(await one(c, 'select 1 from company_contacts where company_id=$1 and contact_id=$2', [b.company_id, b.contact_id]))) throw invalid('Người liên hệ không thuộc công ty đã chọn')
      const d = await insertDeal(c, req.user, { ...b, owner_id: b.owner_id ?? req.user.id, source: b.source ?? company.source })
      await audit(c, req.user.id, 'create', 'deal', d.id)
      return d
    })
  })

  app.get('/deals/:id', async req => {
    const id = idOf(req), u = req.user, deal = await load(pool, u, 'deal', id)
    const names = await one(pool, `select o.name owner_name, c.name company_name, h.name handover_name from deals d join users o on o.id=d.owner_id join companies c on c.id=d.company_id left join users h on h.id=d.handover_to where d.id=$1`, [id])
    return {
      ...deal, ...names, tags: await recordTags(pool, 'deal', id), ai_opt_out: (await one(pool, 'select ai_opt_out from companies where id=$1', [deal.company_id])).ai_opt_out, suggested_followup: await suggestFollowup(pool),
      contacts: await rows(pool, 'select k.* from deal_contacts dc join contacts k on k.id=dc.contact_id where dc.deal_id=$1 order by k.name', [id]),
      history: await rows(pool, 'select h.*, u.name user_name, f.name from_name, t.name to_name from deal_stage_history h left join users u on u.id=h.user_id left join stages f on f.key=h.from_stage join stages t on t.key=h.to_stage where deal_id=$1 order by at desc', [id]),
      quotes: await rows(pool, 'select q.*, u.name user_name from quote_versions q left join users u on u.id=q.created_by where deal_id=$1 order by version desc', [id]),
      ...(await timeline(pool, u, 'deal_id', id)),
    }
  })

  app.put('/deals/:id', async req => {
    const id = idOf(req), b = parse(z.object({ title: required('tên cơ hội'), value: money, expected_close: dayOpt, custom, version }), req.body)
    return mutate(req, async c => updateDeal(c, req.user, id, b, b.version))
  })

  app.post('/deals/:id/assign', async req => {
    const id = idOf(req), b = parse(z.object({ owner_id: z.uuid(), version }), req.body)
    return mutate(req, async c => {
      if (!isManager(req.user)) throw forbidden('Chỉ quản lý được đổi người phụ trách')
      const old = await load(c, req.user, 'deal', id, { write: true, lock: true })
      if (!inScope(req.user, old.owner_id)) throw forbidden('Cơ hội này thuộc nhóm khác')
      if (old.closed_at) throw invalid('Cơ hội đã đóng, không thể đổi người phụ trách')
      const who = await assignable(c, req.user, b.owner_id)
      const r = await updateVersioned(c, 'deals', id, b.version, { owner_id: b.owner_id })
      await c.query(`update tasks set assignee_id=$2, version=version+1 where deal_id=$1 and status='open' and assignee_id=$3`, [id, b.owner_id, old.owner_id])
      await addActivity(c, { type: 'system', body: `Giao cho ${who.name}`, user_id: req.user.id, deal_id: id, company_id: old.company_id })
      if (b.owner_id !== req.user.id) await notify(c, b.owner_id, `${req.user.name} giao cho bạn cơ hội: ${old.title}`, `/deals/${id}`)
      await audit(c, req.user.id, 'assign', 'deal', id, { from: old.owner_id, to: b.owner_id })
      return r
    })
  })

  app.post('/deals/:id/move', async req => {
    const id = idOf(req)
    const b = parse(z.object({
      stage: required('giai đoạn', 40), version, note: optional(2000),
      lost_reason: optional(), value: money.nullish(), won_ref: optional(300), handover_to: uuidOpt, handover_ref: optional(300),
    }), req.body)
    return mutate(req, async c => {
      const deal = await load(c, req.user, 'deal', id, { write: true, lock: true })
      if (deal.closed_at) throw invalid('Cơ hội đã đóng. Quản lý cần mở lại trước khi chuyển giai đoạn.')
      const { data: cfg } = await getConfig(c)
      const to = cfg.stages.find(s => s.key === b.stage)
      if (!to) throw invalid('Giai đoạn không có trong quy trình hiện hành')
      if (to.key === deal.stage_key) return deal
      const open = cfg.stages.filter(s => s.kind === 'open' || s.kind === 'quoted')
      const at = open.findIndex(s => s.key === deal.stage_key), dest = open.findIndex(s => s.key === to.key)
      if (!cfg.allowSkipStages && to.kind !== 'lost' && (to.kind === 'won' ? at !== open.length - 1 : dest > at + 1))
        throw invalid('Quy trình hiện hành không cho phép bỏ qua giai đoạn')
      if (to.kind === 'quoted' && !(await one(c, 'select 1 from quote_versions where deal_id=$1', [id])))
        throw invalid('Hãy ghi nhận báo giá trước khi chuyển sang giai đoạn này')

      if (to.kind === 'lost') {
        if (!b.lost_reason || !cfg.lossReasons.includes(b.lost_reason)) throw invalid('Vui lòng chọn lý do mất')
        const r = await changeStage(c, req.user, deal, to, b.note, b.version, { closed_at: new Date(), lost_reason: b.lost_reason })
        await cancelTasks(c, 'deal_id=$1', [id], req.user.id, 'Cơ hội đã thua')
        await addActivity(c, { type: 'system', body: `Thua: ${b.lost_reason}${b.note ? `. ${b.note}` : ''}`, user_id: req.user.id, deal_id: id, company_id: deal.company_id })
        return r
      }
      if (to.kind === 'won') {
        const heir = b.handover_to ?? deal.owner_id
        const who = await loadUser(c, heir)
        if (!who || who.role === 'support' || !hasBusiness(who)) throw invalid('Người nhận bàn giao không hoạt động hoặc không có quyền xem dữ liệu kinh doanh')
        const r = await changeStage(c, req.user, deal, to, b.note, b.version,
          { closed_at: new Date(), value: b.value ?? deal.value, won_ref: b.won_ref, handover_to: heir, handover_ref: b.handover_ref })
        await cancelTasks(c, `deal_id=$1 and type='quote_followup'`, [id], req.user.id, 'Cơ hội đã thắng')

        await createTask(c, req.user, { title: `Bàn giao dự án: ${deal.title}`, type: 'handover', assignee_id: heir, deal_id: id, company_id: deal.company_id,
          due_at: atLocalHour(addWorkdays(new Date(), 1, cfg.workdays, cfg.timezone), 9, cfg.timezone) }, { trusted: true })
        await addActivity(c, { type: 'system', body: `Thắng. Bàn giao cho ${who.name}${b.won_ref ? `. Hợp đồng: ${b.won_ref}` : ''}`, user_id: req.user.id, deal_id: id, company_id: deal.company_id })
        await emitEvent(c, 'deal.won', { deal_id: id, closed_at: r.closed_at })
        return r
      }
      return changeStage(c, req.user, deal, to, b.note, b.version)
    })
  })

  app.post('/deals/:id/reopen', async req => {
    const id = idOf(req), b = parse(z.object({ reason: required('lý do mở lại', 1000), version }), req.body)
    return mutate(req, async c => {
      if (!isManager(req.user)) throw forbidden('Chỉ quản lý được mở lại cơ hội')
      const deal = await load(c, req.user, 'deal', id, { write: true, lock: true })
      if (!inScope(req.user, deal.owner_id)) throw forbidden('Cơ hội này thuộc nhóm khác')
      if (!deal.closed_at) throw invalid('Cơ hội đang mở')
      const { data: cfg } = await getConfig(c)
      const last = await one(c, 'select from_stage from deal_stage_history where deal_id=$1 and to_stage=$2 order by at desc limit 1', [id, deal.stage_key])
      const to = cfg.stages.find(s => s.key === last?.from_stage && s.kind !== 'won' && s.kind !== 'lost') ?? cfg.stages[0]!
      const r = await changeStage(c, req.user, deal, to, `Mở lại: ${b.reason}`, b.version, { closed_at: null, lost_reason: null, won_ref: null, handover_to: null, handover_ref: null })
      await cancelTasks(c, `deal_id=$1 and type='handover'`, [id], req.user.id, 'Cơ hội được mở lại')
      await addActivity(c, { type: 'system', body: `Mở lại cơ hội: ${b.reason}`, user_id: req.user.id, deal_id: id, company_id: deal.company_id })
      return r
    })
  })

  /** Ghi nhận báo giá đã gửi, chuyển giai đoạn và đặt lịch hỏi lại trong cùng giao dịch. */
  app.post('/deals/:id/quotes', async req => {
    const id = idOf(req), b = parse(z.object({ number: required('số báo giá', 60), amount: money, sent_on: day, link, note: optional(2000), followup_at: when, version }), req.body)
    return mutate(req, async c => {
      const deal = await load(c, req.user, 'deal', id, { write: true, lock: true })
      if (deal.closed_at) throw invalid('Cơ hội đã đóng, không thể thêm báo giá')
      const { data: cfg } = await getConfig(c)
      const n = (await one(c, 'select coalesce(max(version),0)+1 n from quote_versions where deal_id=$1', [id])).n
      const q = await one(c, 'insert into quote_versions(deal_id,number,version,amount,sent_on,link,note,created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning *',
        [id, b.number, n, b.amount, b.sent_on, b.link, b.note, req.user.id])
      const quoted = cfg.stages.findIndex(s => s.kind === 'quoted'), at = cfg.stages.findIndex(s => s.key === deal.stage_key)
      if (at < quoted) await changeStage(c, req.user, deal, cfg.stages[quoted]!, `Gửi báo giá ${b.number} phiên bản ${n}`, b.version, { value: b.amount })
      else await updateVersioned(c, 'deals', id, b.version, { value: b.amount })
      await cancelTasks(c, `deal_id=$1 and type='quote_followup'`, [id], req.user.id, 'Đã gửi phiên bản báo giá mới')
      await createTask(c, req.user, { title: `Hỏi phản hồi báo giá ${b.number}`, type: 'quote_followup', due_at: b.followup_at, assignee_id: deal.owner_id, deal_id: id, company_id: deal.company_id }, { trusted: true })
      await addActivity(c, { type: 'system', body: `Gửi báo giá ${b.number}, phiên bản ${n}`, user_id: req.user.id, deal_id: id, company_id: deal.company_id })
      await audit(c, req.user.id, 'quote', 'deal', id, { number: b.number, version: n, amount: b.amount })
      return q
    })
  })
}

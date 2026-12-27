import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { one, Params, pool, rows, type Db } from '../db.ts'
import { invalid } from '../errors.ts'
import { assignable, isManager, leadSql, load, requireBusiness, type User } from '../access.ts'
import { addActivity, audit, cancelTasks, firstContactTask, updateVersioned } from '../domain.ts'
import { cleanCustom, getConfig, type Config } from '../settings.ts'
import { likePattern, normPhone, searchText } from '../lib/text.ts'
import { custom, dayOpt, email, idOf, mutate, optional, page, parse, phone, required, uuidOpt, version } from '../http.ts'
import { companyBody, contactBody, findDuplicates, insertCompany, insertContact, timeline } from './customers.ts'
import { insertDeal } from './deals.ts'
import { copyTags, recordTags, tagFilter, tagsSql } from './tags.ts'

const base = z.object({
  name: required('tên khách'), company_name: optional(), phone, email, source: required('nguồn khách', 40),
  need: optional(4000), expected_timing: optional(), custom,
})
const reachable = <T extends { phone: string | null; email: string | null }>(b: T) => !!(b.phone || b.email)
const REACH = 'Cần số điện thoại hoặc email để liên hệ'
export const leadBody = base.refine(reachable, REACH)
type LeadIn = z.output<typeof base>

const fieldsOf = (b: LeadIn) => ({
  name: b.name, company_name: b.company_name, phone: b.phone, phone_norm: normPhone(b.phone), email: b.email, source: b.source,
  need: b.need, expected_timing: b.expected_timing, search: searchText(b.name, b.company_name, b.email, normPhone(b.phone)),
})
const checkSource = (cfg: Config, s: string) => { if (!cfg.sources.some(x => x.key === s)) throw invalid('Nguồn khách không có trong cấu hình') }

export async function insertLead(c: Db, u: User, b: LeadIn, ownerId: string | null, opt: { external_ref?: string | null; enforceCustom?: boolean; firstTask?: boolean } = {}) {
  const { data: cfg } = await getConfig(c)
  checkSource(cfg, b.source)
  const f = { ...fieldsOf(b), custom: cleanCustom(cfg, 'lead', b.custom, {}, opt.enforceCustom ?? true), owner_id: ownerId, created_by: u.id, external_ref: opt.external_ref ?? null }
  const k = Object.keys(f)
  const lead = await one(c, `insert into leads(${k.join(',')}) values (${k.map((_, i) => `$${i + 1}`).join(',')}) returning *`, Object.values(f))
  if (ownerId && opt.firstTask !== false) await firstContactTask(c, u, lead)
  return lead
}

/** Sửa thông tin lead. Trường không truyền vào giữ nguyên giá trị cũ. */
export async function updateLead(c: Db, u: User, id: string, b: Partial<LeadIn>, ver: number) {
  const old = await load(c, u, 'lead', id)
  if (!['new', 'contacting'].includes(old.status)) throw invalid('Lead đã kết thúc, không thể sửa')
  const next = { ...old, ...b, custom: b.custom ?? {} } as LeadIn
  if (!reachable(next)) throw invalid(REACH)
  const { data: cfg } = await getConfig(c)
  if (next.source !== old.source) checkSource(cfg, next.source)
  const r = await updateVersioned(c, 'leads', id, ver, { ...fieldsOf(next), custom: cleanCustom(cfg, 'lead', next.custom, old.custom) })
  await audit(c, u.id, 'update', 'lead', id, { from: old, to: r })
  return r
}

export function leadRoutes(app: FastifyInstance) {
  app.get('/leads', async req => {
    requireBusiness(req.user)
    const q = parse(page.extend({ status: z.enum(['open', 'new', 'contacting', 'qualified', 'disqualified', 'all']).default('open'), owner: z.union([z.uuid(), z.literal('none'), z.literal('')]).default(''), source: optional(40), tag: uuidOpt }), req.query)
    const p = new Params()
    const where = [leadSql(p, req.user),
      q.status === 'open' ? `l.status in ('new','contacting')` : q.status !== 'all' && `l.status=${p.add(q.status)}`,
      q.owner === 'none' ? 'l.owner_id is null' : q.owner && `l.owner_id=${p.add(q.owner)}`,
      q.source && `l.source=${p.add(q.source)}`, q.tag && tagFilter(p, q.tag, 'l', 'lead_id'), q.q && `l.search like ${p.add(likePattern(q.q))}`].filter(Boolean).join(' and ')
    const total = (await one(pool, `select count(*) n from leads l where ${where}`, p.values)).n
    const items = await rows(pool, `select l.id,l.name,l.company_name,l.phone,l.email,l.source,l.status,l.need,l.owner_id,l.version,l.created_at,l.converted_deal_id,u.name owner_name, ${tagsSql('l', 'lead_id')} tags,
      (select min(t.due_at) from tasks t where t.lead_id=l.id and t.status='open') next_due
      from leads l left join users u on u.id=l.owner_id where ${where} order by (l.owner_id is null) desc, l.created_at desc limit ${p.add(q.limit)} offset ${p.add(q.offset)}`, p.values)
    return { total, items }
  })

  app.post('/leads', async req => {
    requireBusiness(req.user)
    const b = parse(base.extend({ owner_id: uuidOpt }).refine(reachable, REACH), req.body)
    return mutate(req, async c => {
      if (b.owner_id) await assignable(c, req.user, b.owner_id)
      const lead = await insertLead(c, req.user, b, b.owner_id)
      await audit(c, req.user.id, 'create', 'lead', lead.id)
      return lead
    })
  })

  app.get('/leads/:id', async req => {
    const id = idOf(req), lead = await load(pool, req.user, 'lead', id)
    return {
      ...lead, tags: await recordTags(pool, 'lead', id),
      owner_name: lead.owner_id ? (await one(pool, 'select name from users where id=$1', [lead.owner_id])).name : null,
      duplicates: ['new', 'contacting'].includes(lead.status) ? await findDuplicates(pool, req.user, { phone: lead.phone, email: lead.email }, id) : [],
      ...(await timeline(pool, req.user, 'lead_id', id)),
    }
  })

  app.put('/leads/:id', async req => {
    const id = idOf(req), b = parse(base.extend({ version }).refine(reachable, REACH), req.body)
    return mutate(req, async c => updateLead(c, req.user, id, b, b.version))
  })

  app.post('/leads/:id/assign', async req => {
    const id = idOf(req), b = parse(z.object({ owner_id: z.uuid(), version }), req.body)
    return mutate(req, async c => {
      const old = await load(c, req.user, 'lead', id, { lock: true })
      if (!['new', 'contacting'].includes(old.status)) throw invalid('Lead đã kết thúc, không thể giao')
      if (old.owner_id && !isManager(req.user)) throw invalid('Chỉ quản lý được đổi người phụ trách')
      const who = await assignable(c, req.user, b.owner_id)
      const r = await updateVersioned(c, 'leads', id, b.version, { owner_id: b.owner_id })
      if (old.owner_id !== b.owner_id) {
        const moved = await c.query(`update tasks set assignee_id=$2, version=version+1 where lead_id=$1 and status='open' and assignee_id is not distinct from $3`, [id, b.owner_id, old.owner_id])
        if (!moved.rowCount && old.status === 'new') await firstContactTask(c, req.user, r)
        await addActivity(c, { type: 'system', body: `Giao cho ${who.name}`, user_id: req.user.id, lead_id: id })
        await audit(c, req.user.id, 'assign', 'lead', id, { from: old.owner_id, to: b.owner_id })
      }
      return r
    })
  })

  app.post('/leads/:id/disqualify', async req => {
    const id = idOf(req), b = parse(z.object({ reason: required('lý do loại'), note: optional(2000), version }), req.body)
    return mutate(req, async c => {
      const old = await load(c, req.user, 'lead', id, { lock: true })
      if (!['new', 'contacting'].includes(old.status)) throw invalid('Lead này đã kết thúc')
      const { data: cfg } = await getConfig(c)
      if (!cfg.disqualifyReasons.includes(b.reason)) throw invalid('Lý do loại không có trong cấu hình')
      const r = await updateVersioned(c, 'leads', id, b.version, { status: 'disqualified', disqualify_reason: b.reason })
      await cancelTasks(c, 'lead_id=$1', [id], req.user.id, 'Lead bị loại')
      await addActivity(c, { type: 'system', body: `Loại lead: ${b.reason}${b.note ? `. ${b.note}` : ''}`, user_id: req.user.id, lead_id: id })
      await audit(c, req.user.id, 'disqualify', 'lead', id, { reason: b.reason })
      return r
    })
  })

  /** Chuyển đổi đúng một lần. Gọi lại trả về cơ hội đã tạo. */
  app.post('/leads/:id/convert', async req => {
    const id = idOf(req)
    const b = parse(z.object({
      company_id: uuidOpt, company: companyBody.omit({ owner_id: true }).nullish(),
      contact_id: uuidOpt, contact: contactBody.nullish(),
      deal: z.object({ title: required('tên cơ hội'), value: z.number().min(0).max(1e15).default(0), expected_close: dayOpt, custom }),
    }), req.body)
    return mutate(req, async c => {
      const lead = await load(c, req.user, 'lead', id, { lock: true })
      const result = (x: any) => ({ company_id: x.converted_company_id, contact_id: x.converted_contact_id, deal_id: x.converted_deal_id })
      if (lead.status === 'qualified') return result(lead)
      if (lead.status === 'disqualified') throw invalid('Lead đã bị loại, không thể chuyển đổi')
      const owner = lead.owner_id ?? req.user.id
      let companyId = b.company_id
      if (companyId) await load(c, req.user, 'company', companyId, { write: true })
      else {
        const src = b.company ?? { name: lead.company_name || lead.name, phone: lead.phone, email: lead.email, website: null, address: null, tax_code: null, note: null, custom: {}, source: null }
        companyId = (await insertCompany(c, req.user, { ...src, source: src.source ?? lead.source, owner_id: owner })).id as string
      }
      let contactId = b.contact_id
      if (contactId) {
        if (!(await one(c, 'select 1 from company_contacts where company_id=$1 and contact_id=$2', [companyId, contactId]))) throw invalid('Người liên hệ không thuộc công ty đã chọn')
      } else contactId = (await insertContact(c, companyId, b.contact ?? { name: lead.name, title: null, phone: lead.phone, email: lead.email })).id as string
      const deal = await insertDeal(c, req.user, { ...b.deal, company_id: companyId, contact_id: contactId, owner_id: owner, lead_id: id, source: lead.source })
      if (lead.ai_opt_out) await c.query('update companies set ai_opt_out=true where id=$1', [companyId])
      await copyTags(c, id, deal.id, req.user.id)
      await c.query('update activities set company_id=$2, deal_id=$3 where lead_id=$1', [id, companyId, deal.id])
      await c.query('update attachments set company_id=$2, deal_id=$3 where lead_id=$1', [id, companyId, deal.id])
      await c.query(`update tasks set company_id=$2, deal_id=$3, version=version+1 where lead_id=$1`, [id, companyId, deal.id])
      const r = await one(c, `update leads set status='qualified', owner_id=$2, converted_at=now(), converted_company_id=$3, converted_contact_id=$4, converted_deal_id=$5, version=version+1, updated_at=now() where id=$1 returning *`,
        [id, owner, companyId, contactId, deal.id])
      await addActivity(c, { type: 'system', body: 'Chuyển lead thành cơ hội', user_id: req.user.id, lead_id: id, company_id: companyId, deal_id: deal.id })
      await audit(c, req.user.id, 'convert', 'lead', id, result(r))
      return result(r)
    })
  })
}

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type pg from 'pg'
import { one, Params, pool, rows, type Db } from '../db.ts'
import { conflict, forbidden, invalid } from '../errors.ts'
import { assignable, companySql, dealSql, hasBusiness, inScope, leadSql, load, loadUser, ownerSql, requireBusiness, requireManager, type User } from '../access.ts'
import { addActivity, audit, matchSql, notify, updateVersioned } from '../domain.ts'
import { cleanCustom, getConfig } from '../settings.ts'
import { likePattern, normPhone, searchText } from '../lib/text.ts'
import { recordTags, tagFilter, tagsSql } from './tags.ts'
import { custom, email, idOf, link, mutate, optional, page, parse, phone, required, uuidOpt, version } from '../http.ts'

export const companyBody = z.object({
  name: required('tên công ty'), phone, email, website: link, address: optional(300), tax_code: optional(40),
  source: optional(40), note: optional(4000), custom, owner_id: uuidOpt,
})
export const contactBody = z.object({ name: required('tên người liên hệ'), title: optional(), phone, email })
type CompanyIn = z.output<typeof companyBody>
type ContactIn = z.output<typeof contactBody>

const companyFields = (b: Omit<CompanyIn, 'owner_id' | 'custom'>) => ({
  name: b.name, phone: b.phone, phone_norm: normPhone(b.phone), email: b.email, website: b.website, address: b.address,
  tax_code: b.tax_code, source: b.source, note: b.note, search: searchText(b.name, b.email, normPhone(b.phone), b.tax_code),
})

export async function insertCompany(c: Db, u: User, b: CompanyIn, opt: { external_ref?: string | null; enforceCustom?: boolean } = {}) {
  const { data: cfg } = await getConfig(c)
  const f = { ...companyFields(b), custom: cleanCustom(cfg, 'company', b.custom, {}, opt.enforceCustom ?? true), owner_id: b.owner_id ?? u.id, created_by: u.id, external_ref: opt.external_ref ?? null }
  const k = Object.keys(f)
  return one(c, `insert into companies(${k.join(',')}) values (${k.map((_, i) => `$${i + 1}`).join(',')}) returning *`, Object.values(f))
}
export async function insertContact(c: Db, companyId: string, b: ContactIn) {
  const r = await one(c, 'insert into contacts(name,title,phone,phone_norm,email,search) values ($1,$2,$3,$4,$5,$6) returning *',
    [b.name, b.title, b.phone, normPhone(b.phone), b.email, searchText(b.name, b.email, normPhone(b.phone))])
  await c.query('insert into company_contacts(company_id,contact_id) values ($1,$2)', [companyId, r.id])
  return r
}

/** Hoạt động, công việc và tệp của một hồ sơ, lọc bỏ cơ hội ngoài quyền. */
export async function timeline(c: Db, u: User, col: 'lead_id' | 'company_id' | 'deal_id', id: string) {
  const build = (a: string) => {
    const p = new Params()
    const cond = `${a}.${col} = ${p.add(id)} and (${a}.deal_id is null or exists (select 1 from deals d where d.id=${a}.deal_id and ${dealSql(p, u)}))`
    return { p, cond }
  }
  const A = build('a'), T = build('t'), F = build('f')
  return {
    activities: await rows(c, `select a.*, u.name user_name from activities a left join users u on u.id=a.user_id where ${A.cond} order by a.at desc limit 200`, A.p.values),
    tasks: await rows(c, `select t.*, u.name assignee_name, (select count(*) from task_reschedules r where r.task_id=t.id) moves
      from tasks t join users u on u.id=t.assignee_id where ${T.cond} order by (t.status='open') desc, t.due_at limit 200`, T.p.values),
    attachments: await rows(c, `select f.id,f.filename,f.size,f.created_at,u.name user_name from attachments f left join users u on u.id=f.uploaded_by where ${F.cond} order by f.created_at desc`, F.p.values),
  }
}

export async function findDuplicates(c: Db, u: User, q: { phone?: string | null; email?: string | null; name?: string | null }, exclude?: string) {
  if (!normPhone(q.phone) && !q.email && !(q.name && q.name.trim().length >= 3)) return []
  const p = new Params(), ex = p.add(exclude ?? '00000000-0000-0000-0000-000000000000')
  const strong = (a: string) => matchSql(q.phone, q.email, p.add, a)
  const nm = q.name ? p.add(searchText(q.name)) : null
  const weak = (a: string) => (nm ? `or left(${a}.search, length(${nm}::text)) = ${nm}` : '')
  return rows(c, `
    select 'company' kind, c.id, c.name, c.phone, c.email, ${strong('c')} strong from companies c where c.id<>${ex} and (${strong('c')} ${weak('c')}) and ${companySql(p, u)}
    union all
    select 'contact', c.id, k.name || ' · ' || c.name, k.phone, k.email, true from contacts k join company_contacts cc on cc.contact_id=k.id join companies c on c.id=cc.company_id
      where ${strong('k')} and ${companySql(p, u)}
    union all
    select 'lead', l.id, l.name, l.phone, l.email, ${strong('l')} from leads l where l.id<>${ex} and l.status in ('new','contacting') and (${strong('l')} ${weak('l')}) and ${leadSql(p, u)}
    order by strong desc nulls last limit 10`, p.values)
}

export async function transferCompany(c: pg.PoolClient, u: User, company: any, to: string) {
  const who = await assignable(c, u, to), from = company.owner_id
  if (from === to) return
  await c.query('update companies set owner_id=$2, version=version+1, updated_at=now() where id=$1', [company.id, to])
  await c.query('update deals set owner_id=$2, version=version+1, updated_at=now() where company_id=$1 and owner_id=$3 and closed_at is null', [company.id, to, from])
  await c.query(`update tasks set assignee_id=$2, version=version+1 where status='open' and assignee_id=$3 and (company_id=$1 or deal_id in (select id from deals where company_id=$1 and owner_id=$2))`, [company.id, to, from])
  const old = await one(c, 'select name from users where id=$1', [from])
  await addActivity(c, { type: 'system', body: `Bàn giao từ ${old.name} sang ${who.name}`, user_id: u.id, company_id: company.id })
  await audit(c, u.id, 'transfer', 'company', company.id, { from, to })
  if (to !== u.id) await notify(c, to, `${u.name} bàn giao cho bạn: ${company.name}`, `/companies/${company.id}`)
}

/** Mỗi loại hồ sơ trả tối đa `limit` dòng khớp từ khóa. */
export async function searchRecords(u: User, q: string, limit = 6) {
  const p = new Params(), like = p.add(likePattern(q)), n = p.add(limit)
  return rows(pool, `
    (select 'company' kind, c.id, c.name title, coalesce(c.phone,c.email) sub from companies c where (c.search like ${like} or exists (select 1 from company_contacts cc join contacts k on k.id=cc.contact_id where cc.company_id=c.id and k.search like ${like})) and ${companySql(p, u)} limit ${n})
    union all (select 'deal', d.id, d.title, dc.name from deals d join companies dc on dc.id=d.company_id where d.search like ${like} and ${dealSql(p, u)} limit ${n})
    union all (select 'lead', l.id, l.name, coalesce(l.company_name,l.phone,l.email) from leads l where l.search like ${like} and l.status in ('new','contacting') and ${leadSql(p, u)} limit ${n})`, p.values)
}

export function customerRoutes(app: FastifyInstance) {
  app.get('/companies', async req => {
    requireBusiness(req.user)
    const q = parse(page.extend({ owner: uuidOpt, source: optional(40), tag: uuidOpt }), req.query)
    const p = new Params()
    const like = q.q ? p.add(likePattern(q.q)) : ''
    const where = [companySql(p, req.user),
      q.q && `(c.search like ${like} or exists (select 1 from company_contacts cc join contacts k on k.id=cc.contact_id where cc.company_id=c.id and k.search like ${like}))`,
      q.owner && `c.owner_id=${p.add(q.owner)}`, q.source && `c.source=${p.add(q.source)}`, q.tag && tagFilter(p, q.tag, 'c', 'company_id')].filter(Boolean).join(' and ')
    const total = (await one(pool, `select count(*) n from companies c where ${where}`, p.values)).n
    const items = await rows(pool, `select c.id,c.name,c.phone,c.email,c.source,c.created_at,u.name owner_name, ${tagsSql('c', 'company_id')} tags,
        (select max(a.at) from activities a where a.company_id=c.id and a.type<>'system' and (a.deal_id is null or exists (select 1 from deals d where d.id=a.deal_id and ${dealSql(p, req.user)}))) last_contact,
        (select count(*) from deals d where d.company_id=c.id and d.closed_at is null and ${dealSql(p, req.user)}) open_deals
      from companies c join users u on u.id=c.owner_id where ${where} order by c.updated_at desc limit ${p.add(q.limit)} offset ${p.add(q.offset)}`, p.values)
    return { total, items }
  })

  app.post('/companies', async req => {
    requireBusiness(req.user)
    const b = parse(companyBody.extend({ contact: contactBody.nullish() }), req.body)
    return mutate(req, async c => {
      if (b.owner_id) await assignable(c, req.user, b.owner_id)
      const r = await insertCompany(c, req.user, b)
      if (b.contact) await insertContact(c, r.id, b.contact)
      await audit(c, req.user.id, 'create', 'company', r.id)
      return r
    })
  })

  app.get('/companies/:id', async req => {
    const id = idOf(req), u = req.user
    const company = await load(pool, u, 'company', id)
    const p = new Params(), cid = p.add(id)
    return {
      ...company, tags: await recordTags(pool, 'company', id),
      owner_name: (await one(pool, 'select name from users where id=$1', [company.owner_id])).name,
      contacts: await rows(pool, 'select k.* from contacts k join company_contacts cc on cc.contact_id=k.id where cc.company_id=$1 order by k.name', [id]),
      deals: await rows(pool, `select d.id,d.title,d.value,d.currency,d.stage_key,d.closed_at,u.name owner_name from deals d join users u on u.id=d.owner_id where d.company_id=${cid} and ${dealSql(p, u)} order by d.closed_at desc nulls first, d.created_at desc`, p.values),
      shares: await rows(pool, 'select u.id,u.name from company_shares s join users u on u.id=s.user_id where s.company_id=$1 order by u.name', [id]),
      ...(await timeline(pool, u, 'company_id', id)),
    }
  })

  app.put('/companies/:id', async req => {
    const id = idOf(req), b = parse(companyBody.omit({ owner_id: true }).extend({ version }), req.body)
    return mutate(req, async c => {
      const old = await load(c, req.user, 'company', id, { write: true })
      const { data: cfg } = await getConfig(c)
      const r = await updateVersioned(c, 'companies', id, b.version, { ...companyFields(b), custom: cleanCustom(cfg, 'company', b.custom, old.custom) })
      await audit(c, req.user.id, 'update', 'company', id, { from: old, to: r })
      return r
    })
  })

  app.post('/companies/:id/transfer', async req => {
    const id = idOf(req), b = parse(z.object({ to: z.uuid() }), req.body)
    return mutate(req, async c => {
      requireManager(req.user)
      const company = await load(c, req.user, 'company', id, { write: true, lock: true })
      // Được chia sẻ thì xem và làm cùng, không được chuyển khách sang người khác.
      if (!inScope(req.user, company.owner_id)) throw forbidden('Khách hàng này thuộc nhóm khác')
      return transferCompany(c, req.user, company, b.to)
    })
  })

  app.post('/companies/:id/shares', async req => {
    const id = idOf(req), b = parse(z.object({ user_id: z.uuid(), shared: z.boolean() }), req.body)
    return mutate(req, async c => {
      const p = new Params()
      await load(c, req.user, 'company', id)
      // Chỉ người phụ trách hoặc quản lý của họ được chia sẻ tiếp.
      if (!(await one(c, `select 1 from companies c where c.id=${p.add(id)} and ${ownerSql(p, req.user, 'c.owner_id')}`, p.values))) throw invalid('Chỉ người phụ trách khách hàng hoặc quản lý mới được chia sẻ')
      const t = await loadUser(c, b.user_id)
      if (b.shared) {
        if (!t || t.role === 'support' || !hasBusiness(t)) throw invalid('Người nhận không hoạt động hoặc không có quyền xem dữ liệu kinh doanh')
        await c.query('insert into company_shares(company_id,user_id) values ($1,$2) on conflict do nothing', [id, b.user_id])
        await notify(c, b.user_id, `${req.user.name} chia sẻ một khách hàng với bạn`, `/companies/${id}`)
      } else await c.query('delete from company_shares where company_id=$1 and user_id=$2', [id, b.user_id])
      await audit(c, req.user.id, b.shared ? 'share' : 'unshare', 'company', id, { user_id: b.user_id })
    })
  })

  app.post('/companies/:id/contacts', async req => {
    const id = idOf(req), b = parse(contactBody, req.body)
    return mutate(req, async c => {
      await load(c, req.user, 'company', id, { write: true })
      const r = await insertContact(c, id, b)
      await audit(c, req.user.id, 'create', 'contact', r.id, { company_id: id })
      return r
    })
  })
  app.put('/companies/:id/contacts/:contactId', async req => {
    const id = idOf(req), { contactId } = parse(z.object({ contactId: z.uuid() }), req.params), b = parse(contactBody.extend({ version }), req.body)
    return mutate(req, async c => {
      await load(c, req.user, 'company', id, { write: true })
      const r = await one(c, `update contacts k set name=$3,title=$4,phone=$5,phone_norm=$6,email=$7,search=$8,version=version+1
        where id=$1 and version=$2 and exists (select 1 from company_contacts where company_id=$9 and contact_id=k.id) returning *`,
        [contactId, b.version, b.name, b.title, b.phone, normPhone(b.phone), b.email, searchText(b.name, b.email, normPhone(b.phone)), id])
      if (!r) throw conflict()
      await audit(c, req.user.id, 'update', 'contact', contactId)
      return r
    })
  })

  app.get('/duplicates', async req => {
    requireBusiness(req.user)
    const q = parse(z.object({ phone: optional(40), email: optional(), name: optional(), exclude: uuidOpt }), req.query)
    return findDuplicates(pool, req.user, q, q.exclude ?? undefined)
  })

  app.get('/search', async req => {
    requireBusiness(req.user)
    return searchRecords(req.user, parse(z.object({ q: z.string().trim().min(2).max(100) }), req.query).q)
  })
}

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type pg from 'pg'
import { one, pool, rows, type Db } from '../db.ts'
import { invalid, notFound } from '../errors.ts'
import { assignable, loadUser, requireBusiness, requireManager, type User } from '../access.ts'
import { audit, enqueue, matchSql, notify } from '../domain.ts'
import { getConfig, type Config } from '../settings.ts'
import { parseCsv } from '../lib/csv.ts'
import { fold, normPhone } from '../lib/text.ts'
import { idOf, mutate, parse } from '../http.ts'
import { companyBody, insertCompany } from './customers.ts'
import { insertLead, leadBody } from './leads.ts'

const MAX_ROWS = 5000
/** Tên cột chấp nhận, so khớp không dấu và bỏ ký tự phân cách. */
const COLUMNS: Record<string, string[]> = {
  external_ref: ['ma', 'ma khach', 'ma nguon', 'id', 'external ref'],
  name: ['ten', 'ho ten', 'ten khach', 'ten khach hang', 'name'],
  company_name: ['cong ty', 'ten cong ty', 'company'],
  phone: ['dien thoai', 'so dien thoai', 'sdt', 'phone'],
  email: ['email', 'thu dien tu'],
  source: ['nguon', 'nguon khach', 'source'],
  need: ['nhu cau', 'need'],
  website: ['website', 'web'], address: ['dia chi', 'address'], tax_code: ['ma so thue', 'mst', 'tax code'], note: ['ghi chu', 'note'],
  owner_email: ['email phu trach', 'phu trach', 'owner email'],
}
const canon = (h: string) => fold(h).replace(/[_\-\s]+/g, ' ').trim()

type Entity = 'leads' | 'companies'
const tableOf = { leads: 'leads', companies: 'companies' } as const

function mapHeader(header: string[], entity: Entity) {
  const map = header.map(h => {
    const k = canon(h)
    const f = Object.entries(COLUMNS).find(([, names]) => names.includes(k))?.[0]
    return entity === 'companies' && f === 'company_name' ? 'name' : f
  })
  for (const f of new Set(map)) if (f && map.filter(x => x === f).length > 1) throw invalid(`Có nhiều cột cùng ánh xạ vào "${f}". Hãy giữ lại một cột.`)
  if (!map.includes('name')) throw invalid('Tệp cần có cột tên khách. Tải tệp mẫu để xem tên cột.')
  return map
}

function validate(entity: Entity, data: Record<string, string>, cfg: Config): string | null {
  const src = cfg.sources.find(s => s.key === data.source || fold(s.name) === fold(data.source ?? ''))
  if (data.source && !src) return `Nguồn "${data.source}" không có trong cấu hình`
  data.source = src?.key ?? (cfg.sources.find(s => s.key === 'other') ?? cfg.sources[0]!).key
  const r = (entity === 'leads' ? leadBody : companyBody).safeParse(data)
  if (!r.success) return r.error.issues[0]!.message
  return null
}

async function existing(c: Db, entity: Entity, d: Record<string, string>) {
  if (d.external_ref) {
    const v: unknown[] = [d.external_ref]
    if (await one(c, `select 1 from ${tableOf[entity]} where external_ref=$1`, v)) return 'Mã nguồn đã được nhập trước đó'
  }
  if (!normPhone(d.phone) && !d.email) return null
  for (const a of ['leads', 'companies', 'contacts']) {
    const v: unknown[] = []
    const m = matchSql(d.phone, d.email, x => `$${v.push(x)}`, 'x')
    if (await one(c, `select 1 from ${a} x where ${m} limit 1`, v)) return 'Số điện thoại hoặc email đã có trong hệ thống'
  }
  return null
}

/** Chạy trong worker. Kiểm tra trùng lại vì dữ liệu có thể đổi sau lúc xem trước. */
export async function commitImport(c: pg.PoolClient, id: string) {
  const b = await one(c, 'select * from import_batches where id=$1 for update', [id])
  if (!b || b.status !== 'queued') return
  const u = await loadUser(c, b.created_by)
  if (!u) throw new Error('Người nhập không còn quyền truy cập')
  await c.query('select pg_advisory_xact_lock(727003)')
  const owners = new Map<string, string>()
  let n = 0
  for (const r of await rows(c, `select * from import_rows where batch_id=$1 and status='valid' order by line`, [id])) {
    const dup = await existing(c, b.entity, r.data)
    if (dup) { await c.query(`update import_rows set status='duplicate', message=$2 where id=$1`, [r.id, dup]); continue }
    const mail = r.data.owner_email?.toLowerCase()
    if (mail && !owners.has(mail)) {
      const o = await one(c, 'select id from users where lower(email)=$1 and active', [mail])
      if (o) owners.set(mail, (await assignable(c, u, o.id)).id)
    }
    const owner = (mail && owners.get(mail)) || null, opt = { external_ref: r.data.external_ref || null, enforceCustom: false }
    const rec = b.entity === 'leads'
      ? await insertLead(c, u, leadBody.parse(r.data), owner, opt)
      : await insertCompany(c, u, { ...companyBody.parse(r.data), owner_id: owner }, opt)
    await c.query(`update import_rows set status='imported', record_id=$2 where id=$1`, [r.id, rec.id])
    n++
  }
  await c.query(`update import_batches set status='done', finished_at=now() where id=$1`, [id])
  await audit(c, u.id, 'import', b.entity, id, { filename: b.filename, imported: n })
  await notify(c, u.id, `Nhập xong ${b.filename}: ${n} hồ sơ mới`, `/import/${id}`, `import:${id}`)
}

async function summary(c: Db, u: User, id: string) {
  const b = await one(c, 'select id,entity,filename,status,created_at,finished_at,created_by from import_batches where id=$1 and created_by=$2', [id, u.id])
  if (!b) throw notFound()
  const lines = await rows(c, 'select line,data,status,message,record_id from import_rows where batch_id=$1 order by line', [id])
  const count = (s: string) => lines.filter(l => l.status === s).length
  return { ...b, counts: { valid: count('valid'), duplicate: count('duplicate'), error: count('error'), imported: count('imported') }, rows: lines }
}

export function importRoutes(app: FastifyInstance) {
  app.get('/imports', async req => {
    requireManager(req.user); requireBusiness(req.user)
    return rows(pool, 'select id,entity,filename,status,created_at from import_batches where created_by=$1 order by created_at desc limit 20', [req.user.id])
  })

  /** Đọc tệp và phân loại từng dòng. Chưa tạo hồ sơ nào. */
  app.post('/imports', async req => {
    const u = req.user
    requireManager(u); requireBusiness(u)
    const b = parse(z.object({ entity: z.enum(['leads', 'companies']), filename: z.string().trim().min(1).max(200), content: z.string().min(1, 'Tệp trống') }), req.body)
    const [header, ...lines] = parseCsv(b.content)
    if (!header || !lines.length) throw invalid('Tệp không có dòng dữ liệu')
    if (lines.length > MAX_ROWS) throw invalid(`Mỗi lần nhập tối đa ${MAX_ROWS} dòng. Hãy chia nhỏ tệp.`)
    const map = mapHeader(header, b.entity)
    return mutate(req, async c => {
      const { data: cfg } = await getConfig(c)
      const batch = await one(c, `insert into import_batches(entity,filename,status,created_by) values ($1,$2,'preview',$3) returning id`, [b.entity, b.filename, u.id])
      const seen = new Map<string, number>(), owners = new Map<string, string | null>()
      for (const [i, cells] of lines.entries()) {
        const line = i + 2, data: Record<string, string> = {}
        map.forEach((f, j) => { const v = cells[j]?.trim(); if (f && v) data[f] = v })
        let status = 'valid', message = validate(b.entity, data, cfg)
        const mail = data.owner_email?.toLowerCase()
        if (!message && mail) {
          if (!owners.has(mail)) {
            const o = await one(c, 'select id from users where lower(email)=$1', [mail])
            owners.set(mail, o ? await assignable(c, u, o.id).then(() => null, () => `Không thể giao cho ${mail}`) : `Không tìm thấy người phụ trách ${mail}`)
          }
          message = owners.get(mail)!
        }
        if (message) status = 'error'
        else {
          const keys = [data.external_ref && `r:${data.external_ref}`, normPhone(data.phone) && `p:${normPhone(data.phone)}`, data.email && `e:${data.email.toLowerCase()}`].filter(Boolean) as string[]
          const prior = keys.map(k => seen.get(k)).find(Boolean)
          message = prior ? `Trùng với dòng ${prior} trong tệp` : await existing(c, b.entity, data)
          if (message) status = 'duplicate'
          for (const k of keys) if (!seen.has(k)) seen.set(k, line)
        }
        await c.query('insert into import_rows(batch_id,line,data,status,message) values ($1,$2,$3,$4,$5)', [batch.id, line, data, status, message])
      }
      return { id: batch.id }
    })
  })
  app.get('/imports/:id', async req => summary(pool, req.user, idOf(req)))
  app.post('/imports/:id/commit', async req => {
    const id = idOf(req)
    requireManager(req.user); requireBusiness(req.user)
    return mutate(req, async c => {
      const r = await one(c, `update import_batches set status='queued' where id=$1 and created_by=$2 and status='preview' returning id`, [id, req.user.id])
      if (r) await enqueue(c, 'import', { id }, `import:${id}`)
      else if (!(await one(c, 'select 1 from import_batches where id=$1 and created_by=$2', [id, req.user.id]))) throw notFound()
    })
  })
}

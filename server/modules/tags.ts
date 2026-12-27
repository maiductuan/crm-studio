import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { one, pool, rows, type Db, type Params } from '../db.ts'
import { forbidden, invalid, notFound } from '../errors.ts'
import { isManager, load, type ParentKind, type User } from '../access.ts'
import { audit } from '../domain.ts'
import { idOf, mutate, parse, required } from '../http.ts'

type Col = 'lead_id' | 'company_id' | 'deal_id'
const MAX = 8

const joined = (a: string, col: Col) => `from record_tags rt join tags tg on tg.id=rt.tag_id where rt.${col}=${a}.id`
export const tagsSql = (a: string, col: Col) => `(select coalesce(json_agg(json_build_object('id',tg.id,'name',tg.name,'color',tg.color) order by tg.name),'[]') ${joined(a, col)})`
export const tagNamesSql = (a: string, col: Col) => `(select string_agg(tg.name, ', ' order by tg.name) ${joined(a, col)})`
export const tagFilter = (p: Params, tag: string, a: string, col: Col) => `exists (select 1 from record_tags rt where rt.${col}=${a}.id and rt.tag_id=${p.add(tag)})`

export const recordTags = (c: Db, kind: ParentKind, id: string) =>
  rows(c, `select t.id,t.name,t.color,t.active from record_tags r join tags t on t.id=r.tag_id where r.${kind}_id=$1 order by t.name`, [id])

export const copyTags = (c: Db, leadId: string, dealId: string, userId: string) =>
  c.query('insert into record_tags(tag_id,deal_id,created_by) select tag_id,$2,$3 from record_tags where lead_id=$1 on conflict do nothing', [leadId, dealId, userId])

/** Đặt danh sách nhãn. Nhãn đã ngừng dùng chỉ được giữ lại, không gắn mới. */
export async function setTags(c: Db, u: User, kind: ParentKind, id: string, ids: string[]) {
  await load(c, u, kind, id, { write: true, lock: true })
  const next = [...new Set(ids)], old = await recordTags(c, kind, id), has = (x: string) => old.some(t => t.id === x)
  if (next.length > MAX) throw invalid(`Mỗi hồ sơ tối đa ${MAX} nhãn`)
  const usable = await rows(c, 'select id from tags where id=any($1) and active', [next])
  if (next.some(x => !has(x) && !usable.some(t => t.id === x))) throw invalid('Có nhãn không tồn tại hoặc đã ngừng dùng')
  await c.query(`delete from record_tags where ${kind}_id=$1 and tag_id<>all($2)`, [id, next])
  for (const t of next) if (!has(t)) await c.query(`insert into record_tags(tag_id,${kind}_id,created_by) values ($1,$2,$3)`, [t, id, u.id])
  await audit(c, u.id, 'tag', kind, id, { from: old.map(t => t.id), to: next })
  return recordTags(c, kind, id)
}

const canManage = (u: User) => u.role === 'admin' || (isManager(u) && u.role !== 'support')
const body = z.object({
  name: required('tên nhãn', 40).transform(s => s.normalize('NFC').replace(/\s+/g, ' ')),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Màu phải có dạng #RRGGBB'), active: z.boolean().default(true),
})

export function tagRoutes(app: FastifyInstance) {
  app.get('/tags', async req => ({
    can_manage: canManage(req.user),
    items: await rows(pool, 'select id,name,color,active from tags order by active desc, name'),
  }))
  const save = (req: any, id?: string) => {
    if (!canManage(req.user)) throw forbidden('Chỉ quản lý được tạo và sửa nhãn')
    const b = parse(body, req.body), norm = b.name.toLocaleLowerCase('vi')
    return mutate(req, async c => {
      if (await one(c, 'select 1 from tags where name_norm=$1 and id is distinct from $2::uuid', [norm, id ?? null])) throw invalid(`Đã có nhãn "${b.name}"`)
      const t = id ? await one(c, 'update tags set name=$2,name_norm=$3,color=$4,active=$5 where id=$1 returning id,name,color,active', [id, b.name, norm, b.color, b.active])
        : await one(c, 'insert into tags(name,name_norm,color,active,created_by) values ($1,$2,$3,$4,$5) returning id,name,color,active', [b.name, norm, b.color, b.active, req.user.id])
      if (!t) throw notFound()
      await audit(c, req.user.id, id ? 'update' : 'create', 'tag', t.id, b)
      return t
    })
  }
  app.post('/tags', async req => save(req))
  app.put('/tags/:id', async req => save(req, idOf(req)))
  for (const [path, kind] of [['leads', 'lead'], ['companies', 'company'], ['deals', 'deal']] as const)
    app.put(`/${path}/:id/tags`, async req => {
      const id = idOf(req), b = parse(z.object({ tag_ids: z.array(z.uuid()).max(50) }), req.body)
      return mutate(req, c => setTags(c, req.user, kind, id, b.tag_ids))
    })
}

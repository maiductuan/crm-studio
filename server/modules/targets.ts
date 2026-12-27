import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { one, Params, pool, rows, type Db } from '../db.ts'
import { forbidden, invalid } from '../errors.ts'
import { ownerSql, requireBusiness, requireManager, type User } from '../access.ts'
import { audit } from '../domain.ts'
import { getConfig } from '../settings.ts'
import { mutate, parse } from '../http.ts'

const month = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/, 'Tháng không hợp lệ')
/** Người có thể nhận mục tiêu: nhân viên và trưởng nhóm đang làm, cộng người đã có mục tiêu hoặc đang giữ cơ hội mở. */
const eligible = (m: string) => `((o.active and o.role in ('sales','lead')) or exists (select 1 from sales_targets g where g.user_id=o.id and g.month=${m})
  or (o.active and exists (select 1 from deals d where d.owner_id=o.id and d.closed_at is null)))`
const thisMonth = async (c: Db) => (await one(c, `select to_char(now() at time zone $1::text, 'YYYY-MM') m`, [(await getConfig(c)).data.timezone])).m as string
/** Trưởng nhóm đặt cho thành viên, không tự đặt cho mình. Người xem toàn doanh nghiệp đặt cho mọi người. */
const canSet = (u: User, id: string) => u.role !== 'support' && (u.scope === null || (u.scope.includes(id) && id !== u.id))

export function targetRoutes(app: FastifyInstance) {
  app.get('/targets', async req => {
    const u = req.user
    requireManager(u); requireBusiness(u)
    const now = await thisMonth(pool), q = parse(z.object({ month: month.default(now) }), req.query), { data: cfg } = await getConfig(pool)
    const p = new Params(), m = `${p.add(`${q.month}-01`)}::date`, tz = `${p.add(cfg.timezone)}::text`
    const won = (from: string, to: string) => `(select coalesce(sum(d.value),0) from deals d join stages s on s.key=d.stage_key where s.kind='won' and d.owner_id=o.id and d.closed_at >= (${from})::timestamp at time zone ${tz} and d.closed_at < (${to})::timestamp at time zone ${tz})`
    const people = await rows(pool, `select o.id, o.name, (select g.amount from sales_targets g where g.user_id=o.id and g.month=${m}) amount,
        (select g.amount from sales_targets g where g.user_id=o.id and g.month=(${m} - interval '1 month')::date) prev_amount,
        ${won(m, `${m} + interval '1 month'`)} won, ${won(`${m} - interval '1 month'`, m)} prev_won
      from users o where ${ownerSql(p, u, 'o.id')} and ${eligible(m)} order by o.name`, p.values)
    return { month: q.month, current: now, open: q.month >= now, people: people.map(x => ({ ...x, can_set: canSet(u, x.id) })) }
  })

  app.put('/targets', async req => {
    const u = req.user
    requireManager(u); requireBusiness(u)
    const b = parse(z.object({
      month, items: z.array(z.object({ user_id: z.uuid(), amount: z.number({ error: 'Mục tiêu phải là số' }).min(0, 'Mục tiêu không được âm').max(1e15) })).min(1).max(500),
    }), req.body)
    return mutate(req, async c => {
      // Sửa mục tiêu của tháng đã qua sẽ làm sai kết quả đã báo cáo.
      if (b.month < await thisMonth(c)) throw invalid('Tháng này đã qua, không sửa được mục tiêu')
      const day = `${b.month}-01`
      for (const i of b.items) {
        if (!canSet(u, i.user_id)) throw forbidden(i.user_id === u.id ? 'Bạn không tự đặt mục tiêu cho mình được. Hãy nhờ giám đốc.' : 'Bạn chỉ đặt được mục tiêu cho người trong nhóm mình phụ trách')
        if (i.amount && !(await one(c, `select 1 from users o where o.id=$1 and ${eligible('$2::date')}`, [i.user_id, day]))) throw invalid('Có người không còn phụ trách kinh doanh')
        const old = (await one(c, 'select amount from sales_targets where user_id=$1 and month=$2', [i.user_id, day]))?.amount ?? 0
        if (old === i.amount) continue
        if (i.amount) await c.query(`insert into sales_targets(user_id,month,amount,set_by) values ($1,$2,$3,$4) on conflict (user_id,month) do update set amount=excluded.amount, set_by=excluded.set_by, updated_at=now()`, [i.user_id, day, i.amount, u.id])
        else await c.query('delete from sales_targets where user_id=$1 and month=$2', [i.user_id, day])
        await audit(c, u.id, 'update', 'target', i.user_id, { month: b.month, from: old, to: i.amount })
      }
    })
  })
}

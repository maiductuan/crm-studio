import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { one, Params, pool, rows, type Db } from '../db.ts'
import { AppError, invalid, notFound } from '../errors.ts'
import { canSee, isManager, leadSql, load, ownerSql, parentOf, requireBusiness, type Parent, type User } from '../access.ts'
import { addActivity, audit, closeTask, createTask, rescheduleTask } from '../domain.ts'
import { getConfig } from '../settings.ts'
import { idOf, mutate, nextTask, parse, required, taskType, uuidOpt, version, when } from '../http.ts'

const parentBody = { lead_id: uuidOpt, company_id: uuidOpt, deal_id: uuidOpt }

/** Bổ sung công ty của cơ hội để lịch sử hiện ở cả hai nơi. */
async function resolveParent(c: Db, u: User, p: Parent): Promise<Parent> {
  const x = parentOf(p)
  if (!x) return {}
  const r = await load(c, u, x[0], x[1], { write: true })
  return x[0] === 'deal' ? { deal_id: r.id, company_id: r.company_id } : x[0] === 'lead' ? { lead_id: r.id, company_id: r.converted_company_id, deal_id: r.converted_deal_id } : { company_id: r.id }
}

async function loadTask(c: Db, u: User, id: string) {
  requireBusiness(u)
  const t = await one(c, 'select * from tasks where id=$1 for update', [id])
  if (!t) throw notFound()
  if (u.scope === null || u.scope.includes(t.assignee_id)) return t
  if (parentOf(t) && (await canSee(c, u, t))) { await load(c, u, ...parentOf(t)!, { write: true }); return t }
  throw notFound()
}
function requireOpen(t: any, v: number) {
  if (t.status !== 'open') throw new AppError(409, 'conflict', 'Việc này đã được đóng trước đó')
  if (t.version !== v) throw new AppError(409, 'conflict', 'Lịch vừa được người khác thay đổi. Hãy tải lại để xem lịch mới.')
}
const markContacted = (c: Db, p: Parent) => c.query(`update leads set status='contacting', version=version+1, updated_at=now() where id=$1 and status='new'`, [p.lead_id ?? null])

export async function addTask(c: Db, u: User, b: { title: string; type: string; due_at: string; assignee_id?: string | null } & Parent) {
  return createTask(c, u, { title: b.title, type: b.type, due_at: b.due_at, ...(await resolveParent(c, u, b)), assignee_id: b.assignee_id ?? u.id })
}
export async function logActivity(c: Db, u: User, b: { type: string; body: string; next?: { title: string; type: string; due_at: string } | null } & Parent) {
  const parent = await resolveParent(c, u, b)
  if (!parentOf(parent)) throw invalid('Cần chọn hồ sơ để ghi nhận')
  const activity = await addActivity(c, { type: b.type, body: b.body, user_id: u.id, ...parent })
  if (b.type !== 'note') await markContacted(c, parent)
  return { activity, next: b.next ? await createTask(c, u, { ...b.next, assignee_id: u.id, ...parent }) : null }
}

/** Việc của mình hoặc của cả phạm vi quản lý, chia theo hạn. */
export async function todayData(u: User, q: { view: 'me' | 'team' }) {
  const team = q.view === 'team' && isManager(u)
  const { data: cfg } = await getConfig(pool)
  const who = (p: Params, col: string) => (team ? ownerSql(p, u, col) : `${col}=${p.add(u.id)}`)
  const tasks = (cond: (today: () => string) => string, order = 't.due_at') => {
    const p = new Params(), mine = who(p, 't.assignee_id')
    const today = () => { const tz = `${p.add(cfg.timezone)}::text`; return `(t.due_at at time zone ${tz})::date = (now() at time zone ${tz})::date` }
    return rows(pool, `select t.*, u.name assignee_name, coalesce(d.title, l.name, c.name) parent_title, c.name company_name,
        coalesce(l.phone, (select k.phone from deal_contacts dc join contacts k on k.id=dc.contact_id where dc.deal_id=d.id and k.phone is not null limit 1), c.phone) phone,
        (select count(*) from task_reschedules r where r.task_id=t.id) moves
      from tasks t join users u on u.id=t.assignee_id left join deals d on d.id=t.deal_id left join leads l on l.id=t.lead_id left join companies c on c.id=t.company_id
      where t.status='open' and ${mine} and (${cond(today)}) order by ${order} limit 200`, p.values)
  }
  const dealQ = (cond: string, order: string, extra = '') => {
    const p = new Params()
    return rows(pool, `select d.id,d.title,d.value,d.currency,d.stage_key,d.stage_entered_at,c.name company_name,u.name owner_name${extra}
      from deals d join companies c on c.id=d.company_id join users u on u.id=d.owner_id join stages s on s.key=d.stage_key
      left join lateral (select number, version, sent_on from quote_versions q where q.deal_id=d.id order by version desc limit 1) q on true
      where d.closed_at is null and ${who(p, 'd.owner_id')} and ${cond} order by ${order} limit 200`, p.values)
  }
  const lp = new Params(), lw = leadSql(lp, u)
  const np = new Params(), nw = who(np, 'l.owner_id')
  return {
    overdue: await tasks(() => `t.due_at < now()`),
    today: await tasks(today => `t.due_at >= now() and ${today()}`),
    upcoming: await tasks(today => `t.due_at >= now() and not ${today()} and t.due_at < now() + interval '8 days'`),
    no_schedule: await dealQ(`not exists (select 1 from tasks t where t.deal_id=d.id and t.status='open')`, 'd.stage_entered_at'),
    leads_no_schedule: await rows(pool, `select l.id,l.name,l.company_name,l.phone,u.name owner_name from leads l join users u on u.id=l.owner_id where l.status in ('new','contacting') and ${nw} and not exists (select 1 from tasks t where t.lead_id=l.id and t.status='open') order by l.created_at limit 200`, np.values),
    quotes: await dealQ(`s.kind='quoted'`, 'q.sent_on', `, q.number quote_number, q.version quote_version, q.sent_on, (select min(t.due_at) from tasks t where t.deal_id=d.id and t.status='open') next_due`),
    unassigned: isManager(u) ? await rows(pool, `select l.id,l.name,l.company_name,l.phone,l.source,l.created_at,l.version from leads l where l.owner_id is null and l.status in ('new','contacting') and ${lw} order by l.created_at limit 200`, lp.values) : [],
  }
}

export function taskRoutes(app: FastifyInstance) {
  app.get('/today', async req => {
    requireBusiness(req.user)
    return todayData(req.user, parse(z.object({ view: z.enum(['me', 'team']).default('me') }), req.query))
  })

  app.post('/tasks', async req => {
    requireBusiness(req.user)
    const b = parse(z.object({ title: required('nội dung việc'), type: taskType, due_at: when, assignee_id: uuidOpt, ...parentBody }), req.body)
    return mutate(req, c => addTask(c, req.user, b))
  })

  /** Ghi tương tác và đặt lịch tiếp theo trên cùng một biểu mẫu. */
  app.post('/activities', async req => {
    const b = parse(z.object({ type: z.enum(['call', 'meeting', 'email', 'note']), body: required('nội dung trao đổi', 8000), next: nextTask, ...parentBody }), req.body)
    return mutate(req, c => logActivity(c, req.user, b))
  })

  app.post('/tasks/:id/complete', async req => {
    const id = idOf(req), b = parse(z.object({ note: required('kết quả', 8000), next: nextTask, version }), req.body)
    return mutate(req, async c => {
      const t = await loadTask(c, req.user, id)
      requireOpen(t, b.version)
      const done = await closeTask(c, t, 'done', req.user.id)
      const parent: Parent = { lead_id: t.lead_id, company_id: t.company_id, deal_id: t.deal_id }
      const type = { call: 'call', meeting: 'meeting', email: 'email', quote_followup: 'call' }[t.type as string] ?? 'note'
      if (parentOf(parent)) await addActivity(c, { type, body: b.note, user_id: req.user.id, task_id: id, ...parent })
      if (type !== 'note') await markContacted(c, parent)
      const next = b.next ? await createTask(c, req.user, { ...b.next, assignee_id: t.assignee_id, ...parent }, { trusted: true }) : null
      return { task: done, next }
    })
  })

  app.post('/tasks/:id/reschedule', async req => {
    const id = idOf(req), b = parse(z.object({ due_at: when, reason: required('lý do đổi hẹn', 500), version }), req.body)
    return mutate(req, async c => {
      const t = await loadTask(c, req.user, id)
      requireOpen(t, b.version)
      if (new Date(b.due_at).getTime() === new Date(t.due_at).getTime()) throw invalid('Thời điểm mới trùng với lịch hiện tại')
      const r = await rescheduleTask(c, t, b.due_at, b.reason, req.user.id)
      const { data: cfg } = await getConfig(c)
      const f = (d: any) => new Date(d).toLocaleString('vi-VN', { timeZone: cfg.timezone, dateStyle: 'short', timeStyle: 'short' })
      if (parentOf(t)) await addActivity(c, { type: 'system', body: `Đổi hẹn "${t.title}" từ ${f(t.due_at)} sang ${f(b.due_at)}: ${b.reason}`, user_id: req.user.id, task_id: id, lead_id: t.lead_id, company_id: t.company_id, deal_id: t.deal_id })
      return r
    })
  })

  app.post('/tasks/:id/cancel', async req => {
    const id = idOf(req), b = parse(z.object({ reason: required('lý do hủy', 500), version }), req.body)
    return mutate(req, async c => {
      const t = await loadTask(c, req.user, id)
      requireOpen(t, b.version)
      const r = await closeTask(c, t, 'cancelled', req.user.id, b.reason)
      await audit(c, req.user.id, 'cancel', 'task', id, { reason: b.reason })
      return r
    })
  })

  // --- Thông báo trong ứng dụng ---
  app.get('/notifications', async req => ({
    unread: (await one(pool, 'select count(*) n from notifications where user_id=$1 and read_at is null', [req.user.id])).n,
    items: await rows(pool, 'select id,title,link,read_at,created_at from notifications where user_id=$1 order by created_at desc limit 30', [req.user.id]),
  }))
  app.post('/notifications/read', async req => { await pool.query('update notifications set read_at=now() where user_id=$1 and read_at is null', [req.user.id]); return { ok: true } })
}

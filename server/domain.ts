import type pg from 'pg'
import { one, rows, type Db } from './db.ts'
import { canSee, loadUser, type Parent, type User } from './access.ts'
import { conflict, invalid, notFound } from './errors.ts'
import { getConfig } from './settings.ts'
import { atLocalHour, addWorkdays, nextWorkday } from './lib/time.ts'
import { normPhone } from './lib/text.ts'

export const audit = (c: Db, userId: string | null, action: string, entity: string, entityId: string | null, data?: unknown) =>
  c.query('insert into audit_logs(user_id,action,entity,entity_id,data) values ($1,$2,$3,$4,$5)', [userId, action, entity, entityId, data ?? null])

export const notify = (c: Db, userId: string, title: string, link: string | null, dedupe?: string) =>
  c.query('insert into notifications(user_id,title,link,dedupe_key) values ($1,$2,$3,$4) on conflict (dedupe_key) do nothing', [userId, title, link, dedupe ?? null])

export const enqueue = (c: Db, kind: string, payload: unknown, dedupe?: string) =>
  c.query('insert into jobs(kind,payload,dedupe_key) values ($1,$2,$3) on conflict (dedupe_key) do nothing', [kind, payload, dedupe ?? null])

/** Thu hồi mọi mã truy cập của một người khi khóa tài khoản hoặc đổi mật khẩu. */
export const revokeTokens = (c: Db, userId: string, by: string) =>
  c.query('update api_tokens set revoked_at=now(), revoked_by=$2 where user_id=$1 and revoked_at is null', [userId, by])

export const linkOf = (p: Parent) =>
  p.deal_id ? `/deals/${p.deal_id}` : p.lead_id ? `/leads/${p.lead_id}` : p.company_id ? `/companies/${p.company_id}` : '/'

export const addActivity = (c: Db, a: { type: string; body: string; user_id: string | null; task_id?: string } & Parent) =>
  one(c, `insert into activities(type,body,user_id,lead_id,company_id,deal_id,task_id) values ($1,$2,$3,$4,$5,$6,$7) returning *`,
    [a.type, a.body, a.user_id, a.lead_id ?? null, a.company_id ?? null, a.deal_id ?? null, a.task_id ?? null])

// --- Công việc và nhắc hẹn ---
async function schedule(c: Db, task: any) {
  const { data } = await getConfig(c)
  await c.query(`update reminders set status='void' where task_id=$1 and status='pending'`, [task.id])
  await c.query('insert into reminders(task_id,schedule_version,remind_at) values ($1,$2,$3)',
    [task.id, task.schedule_version, new Date(new Date(task.due_at).getTime() - data.reminderMinutesBefore * 60_000)])
}

export type NewTask = { title: string; type: string; due_at: Date | string; assignee_id: string } & Parent
export async function createTask(c: Db, u: User, t: NewTask, opt: { trusted?: boolean } = {}) {
  const who = await loadUser(c, t.assignee_id)
  if (!who || who.role === 'support') throw invalid('Người nhận việc không còn hoạt động')
  if (!opt.trusted && t.assignee_id !== u.id && !(await canSee(c, who, t)))
    throw invalid(`${who.name} chưa có quyền xem hồ sơ này. Hãy chia sẻ khách hàng trước khi giao việc.`)
  const task = await one(c,
    `insert into tasks(title,type,assignee_id,due_at,original_due_at,lead_id,company_id,deal_id,created_by)
     values ($1,$2,$3,$4,$4,$5,$6,$7,$8) returning *`,
    [t.title, t.type, t.assignee_id, t.due_at, t.lead_id ?? null, t.company_id ?? null, t.deal_id ?? null, u.id])
  await schedule(c, task)
  if (t.assignee_id !== u.id) await notify(c, t.assignee_id, `${u.name} giao cho bạn: ${t.title}`, linkOf(t))
  return task
}

export async function closeTask(c: Db, task: { id: string }, status: 'done' | 'cancelled', userId: string, reason?: string) {
  await c.query(`update reminders set status='void' where task_id=$1 and status='pending'`, [task.id])
  return one(c, `update tasks set status=$2, closed_at=now(), closed_by=$3, cancel_reason=$4, version=version+1 where id=$1 returning *`,
    [task.id, status, userId, reason ?? null])
}

export async function cancelTasks(c: Db, where: string, params: unknown[], userId: string, reason: string) {
  for (const t of await rows(c, `select id from tasks where status='open' and ${where} for update`, params))
    await closeTask(c, t, 'cancelled', userId, reason)
}

export async function rescheduleTask(c: Db, task: any, dueAt: string, reason: string, userId: string) {
  const next = await one(c, `update tasks set due_at=$2, schedule_version=schedule_version+1, version=version+1 where id=$1 returning *`, [task.id, dueAt])
  await c.query('insert into task_reschedules(task_id,from_due,to_due,reason,user_id) values ($1,$2,$3,$4,$5)', [task.id, task.due_at, dueAt, reason, userId])
  await schedule(c, next)
  return next
}

export async function firstContactTask(c: Db, u: User, lead: any) {
  const { data: cfg } = await getConfig(c)
  const due = nextWorkday(new Date(Date.now() + cfg.leadFirstContactHours * 3_600_000), cfg.workdays, cfg.timezone)
  return createTask(c, u, { title: `Gọi lần đầu: ${lead.name}`, type: 'call', due_at: due, assignee_id: lead.owner_id, lead_id: lead.id }, { trusted: true })
}

export async function suggestFollowup(c: Db) {
  const { data: cfg } = await getConfig(c)
  return atLocalHour(addWorkdays(new Date(), cfg.quoteFollowupDays, cfg.workdays, cfg.timezone), 9, cfg.timezone)
}

/** Cập nhật có kiểm tra phiên bản. `fields` chỉ chứa tên cột do mã nguồn đặt. */
export async function updateVersioned(c: Db, table: 'leads' | 'companies' | 'deals', id: string, version: number, fields: Record<string, unknown>) {
  const keys = Object.keys(fields)
  const r = await one(c,
    `update ${table} set ${keys.map((k, i) => `${k}=$${i + 3},`).join(' ')} version=version+1, updated_at=now() where id=$1 and version=$2 returning *`,
    [id, version, ...keys.map(k => fields[k])])
  if (!r) {
    if (await one(c, `select 1 from ${table} where id=$1`, [id])) throw conflict()
    throw notFound()
  }
  return r
}

/** Tìm bản ghi trùng số điện thoại hoặc email trên toàn bản cài. Nơi gọi chịu trách nhiệm lọc theo quyền trước khi trả về. */
export function matchSql(phone: string | null | undefined, email: string | null | undefined, add: (v: unknown) => string, a: string) {
  const parts: string[] = []
  const n = normPhone(phone)
  if (n) parts.push(`${a}.phone_norm = ${add(n)}`)
  if (email) parts.push(`lower(${a}.email) = ${add(email.toLowerCase())}`)
  return parts.length ? `(${parts.join(' or ')})` : 'false'
}

export async function emitEvent(c: pg.PoolClient, type: string, payload: Record<string, unknown>) {
  const e = await one(c, 'insert into outbox_events(type,payload) values ($1,$2) returning id', [type, payload])
  await enqueue(c, 'outbox', { id: e.id }, `outbox:${e.id}`)
}

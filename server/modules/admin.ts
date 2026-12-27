import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { one, pool, rows, type Db } from '../db.ts'
import { VERSION } from '../config.ts'
import { AppError, invalid, notFound } from '../errors.ts'
import { hashPassword, randomToken } from '../lib/password.ts'
import { assignable, hasBusiness, requireAdmin, requireManager, type User } from '../access.ts'
import { audit, notify, revokeTokens } from '../domain.ts'
import { applyConfig, configIssues, configSchema, getConfig } from '../settings.ts'
import { idOf, mutate, parse, required, when } from '../http.ts'

const userBody = z.object({
  name: required('họ tên'), email: z.email('Email không hợp lệ').transform(s => s.toLowerCase()),
  role: z.enum(['sales', 'lead', 'director', 'admin', 'support']),
  can_export: z.boolean().default(false), can_view_business: z.boolean().default(false),
  access_expires_at: when.nullish(),
}).superRefine((u, ctx) => {
  if (u.role === 'support' && (!u.access_expires_at || new Date(u.access_expires_at) < new Date()))
    ctx.addIssue({ code: 'custom', message: 'Tài khoản hỗ trợ kỹ thuật cần thời điểm hết quyền trong tương lai', path: ['access_expires_at'] })
})

const holdings = (c: Db, id: string) => one(c, `select
  (select count(*) from companies where owner_id=$1) companies,
  (select count(*) from deals where owner_id=$1 and closed_at is null) deals,
  (select count(*) from leads where owner_id=$1 and status in ('new','contacting')) leads,
  (select count(*) from tasks where assignee_id=$1 and status='open') tasks`, [id])

/** Bàn giao toàn bộ hồ sơ đang mở. Cơ hội đã đóng giữ tên người chốt để báo cáo không đổi. */
export async function handover(c: Db, actor: User, from: string, to: string) {
  const [src, dst] = [await one(c, 'select id,name from users where id=$1', [from]), await assignable(c, actor, to)]
  if (!src) throw notFound()
  if (from === to) throw invalid('Người nhận phải khác người bàn giao')
  const counts = await holdings(c, from)
  await c.query('update companies set owner_id=$2, version=version+1, updated_at=now() where owner_id=$1', [from, to])
  const deals = await rows(c, 'update deals set owner_id=$2, version=version+1, updated_at=now() where owner_id=$1 and closed_at is null returning id, company_id', [from, to])
  const leads = await rows(c, `update leads set owner_id=$2, version=version+1, updated_at=now() where owner_id=$1 and status in ('new','contacting') returning id`, [from, to])
  await c.query(`update tasks set assignee_id=$2, version=version+1 where assignee_id=$1 and status='open'`, [from, to])
  await c.query('update deals set handover_to=$2 where handover_to=$1', [from, to])
  const body = `${actor.name} bàn giao từ ${src.name} sang ${dst.name}`
  for (const d of deals) await c.query(`insert into activities(type,body,user_id,deal_id,company_id) values ('system',$1,$2,$3,$4)`, [body, actor.id, d.id, d.company_id])
  for (const l of leads) await c.query(`insert into activities(type,body,user_id,lead_id) values ('system',$1,$2,$3)`, [body, actor.id, l.id])
  await notify(c, to, `Bạn nhận bàn giao từ ${src.name}: ${counts.companies} khách hàng, ${counts.deals} cơ hội, ${counts.leads} lead, ${counts.tasks} việc`, '/')
  await audit(c, actor.id, 'handover', 'user', from, { to, ...counts })
  return counts
}

export function adminRoutes(app: FastifyInstance) {
  // Danh bạ nội bộ tối thiểu để chọn người.
  app.get('/people', async () => rows(pool, `select id, name, role from users where active and role <> 'support' and (role <> 'admin' or can_view_business) order by name`))

  app.get('/users', async req => {
    requireAdmin(req.user)
    return rows(pool, `select u.id,u.name,u.email,u.role,u.can_export,u.can_view_business,u.active,u.access_expires_at,
      coalesce((select json_agg(json_build_object('id',t.id,'name',t.name,'is_lead',m.is_lead) order by t.name) from memberships m join teams t on t.id=m.team_id where m.user_id=u.id),'[]') teams
      from users u order by u.active desc, u.name`)
  })

  app.post('/users', async req => {
    requireAdmin(req.user)
    const b = parse(userBody, req.body)
    const password = randomToken(12)
    const hash = await hashPassword(password)
    // Không đi qua mutate: mật khẩu tạm không được lưu lại trong bảng chống gửi lặp.
    if (await one(pool, 'select 1 from users where lower(email)=$1', [b.email])) throw invalid('Email này đã có tài khoản')
    const u = await one(pool, `insert into users(name,email,role,can_export,can_view_business,access_expires_at,password_hash) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [b.name, b.email, b.role, b.can_export, b.can_view_business, b.role === 'support' ? b.access_expires_at : null, hash])
    await audit(pool, req.user.id, 'create', 'user', u.id, { ...b })
    return { id: u.id, password }
  })

  app.put('/users/:id', async req => {
    requireAdmin(req.user)
    const id = idOf(req), b = parse(userBody, req.body)
    return mutate(req, async c => {
      if (id === req.user.id && b.role !== 'admin') throw invalid('Bạn không thể tự bỏ quyền quản trị của mình')
      if (await one(c, 'select 1 from users where lower(email)=$1 and id<>$2', [b.email, id])) throw invalid('Email này đã có tài khoản')
      const r = await c.query(`update users set name=$2,email=$3,role=$4,can_export=$5,can_view_business=$6,access_expires_at=$7 where id=$1`,
        [id, b.name, b.email, b.role, b.can_export, b.can_view_business, b.role === 'support' ? b.access_expires_at : null])
      if (!r.rowCount) throw notFound()
      await audit(c, req.user.id, 'update', 'user', id, { ...b })
    })
  })

  app.post('/users/:id/reset-password', async req => {
    requireAdmin(req.user)
    const id = idOf(req), password = randomToken(12)
    const r = await pool.query('update users set password_hash=$2, must_change_password=true where id=$1', [id, await hashPassword(password)])
    if (!r.rowCount) throw notFound()
    await pool.query('delete from sessions where user_id=$1', [id])
    await revokeTokens(pool, id, req.user.id)
    await audit(pool, req.user.id, 'password_reset', 'user', id)
    return { password }
  })

  app.post('/users/:id/active', async req => {
    requireAdmin(req.user)
    const id = idOf(req), b = parse(z.object({ active: z.boolean(), force: z.boolean().default(false) }), req.body)
    return mutate(req, async c => {
      if (id === req.user.id) throw invalid('Bạn không thể tự khóa tài khoản của mình')
      if (!b.active && !b.force) {
        const h = await holdings(c, id)
        if (h.companies + h.deals + h.leads + h.tasks > 0)
          throw new AppError(409, 'has_records', `Người này còn phụ trách ${h.companies} khách hàng, ${h.deals} cơ hội mở, ${h.leads} lead và ${h.tasks} việc. Hãy bàn giao trước khi khóa.`, { holdings: h })
      }
      const r = await c.query('update users set active=$2 where id=$1', [id, b.active])
      if (!r.rowCount) throw notFound()
      if (!b.active) { await c.query('delete from sessions where user_id=$1', [id]); await revokeTokens(c, id, req.user.id) }
      await audit(c, req.user.id, b.active ? 'unlock' : 'lock', 'user', id)
    })
  })

  app.post('/users/:id/handover', async req => {
    const id = idOf(req), b = parse(z.object({ to: z.uuid() }), req.body)
    return mutate(req, async c => {
      if (req.user.role === 'admin') {
        // Quản trị điều phối bàn giao mà không cần quyền xem nội dung hồ sơ.
        return handover(c, { ...req.user, scope: null, can_view_business: true }, id, b.to)
      }
      requireManager(req.user)
      if (req.user.scope && !req.user.scope.includes(id)) throw notFound()
      return handover(c, req.user, id, b.to)
    })
  })

  app.get('/teams', async req => {
    requireAdmin(req.user)
    return rows(pool, `select t.id,t.name, coalesce((select json_agg(json_build_object('user_id',u.id,'name',u.name,'is_lead',m.is_lead) order by m.is_lead desc,u.name) from memberships m join users u on u.id=m.user_id where m.team_id=t.id),'[]') members from teams t order by t.name`)
  })
  const teamBody = z.object({ name: required('tên nhóm'), members: z.array(z.object({ user_id: z.uuid(), is_lead: z.boolean() })).max(200) })
  const saveTeam = (req: any, id?: string) => {
    requireAdmin(req.user)
    const b = parse(teamBody, req.body)
    return mutate(req, async c => {
      if (await one(c, 'select 1 from teams where name=$1 and id is distinct from $2::uuid', [b.name, id ?? null])) throw invalid('Tên nhóm đã tồn tại')
      const t = id ? await one(c, 'update teams set name=$2 where id=$1 returning id', [id, b.name]) : await one(c, 'insert into teams(name) values ($1) returning id', [b.name])
      if (!t) throw notFound()
      await c.query('delete from memberships where team_id=$1', [t.id])
      for (const m of b.members) await c.query('insert into memberships(team_id,user_id,is_lead) values ($1,$2,$3) on conflict do nothing', [t.id, m.user_id, m.is_lead])
      await audit(c, req.user.id, id ? 'update' : 'create', 'team', t.id, b)
      return t
    })
  }
  app.post('/teams', async req => saveTeam(req))
  app.put('/teams/:id', async req => saveTeam(req, idOf(req)))
  app.delete('/teams/:id', async req => {
    requireAdmin(req.user)
    const id = idOf(req)
    return mutate(req, async c => { await c.query('delete from teams where id=$1', [id]); await audit(c, req.user.id, 'delete', 'team', id) })
  })

  // --- Cấu hình có phiên bản ---
  app.post('/config/preview', async req => {
    requireAdmin(req.user)
    const next = parse(configSchema, (req.body as any)?.data), cur = await getConfig(pool)
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter(k => JSON.stringify(next[k]) !== JSON.stringify(cur.data[k]))
    return { issues: await configIssues(pool, cur.data, next), changes: changed.map(k => ({ key: k, from: cur.data[k], to: next[k] })) }
  })
  app.put('/config', async req => {
    requireAdmin(req.user)
    const b = parse(z.object({ data: configSchema, baseVersion: z.int(), note: z.string().trim().max(300).default('') }), req.body)
    return mutate(req, async c => {
      const v = await applyConfig(c, b.data, req.user.id, b.note, b.baseVersion)
      await audit(c, req.user.id, 'update', 'config', String(v), { note: b.note })
      return { version: v }
    })
  })
  app.get('/config/versions', async req => {
    requireAdmin(req.user)
    return rows(pool, 'select v.version, v.note, v.created_at, u.name author from config_versions v left join users u on u.id=v.created_by order by v.version desc limit 100')
  })
  app.post('/config/rollback', async req => {
    requireAdmin(req.user)
    const b = parse(z.object({ version: z.int() }), req.body)
    return mutate(req, async c => {
      const old = await one(c, 'select data from config_versions where version=$1', [b.version])
      if (!old) throw notFound()
      const v = await applyConfig(c, parse(configSchema, old.data), req.user.id, `Hoàn tác về phiên bản ${b.version}`)
      await audit(c, req.user.id, 'rollback', 'config', String(v), { from: b.version })
      return { version: v }
    })
  })

  app.get('/audit', async req => {
    requireAdmin(req.user)
    const b = parse(z.object({ offset: z.coerce.number().int().min(0).default(0) }), req.query)
    const log = await rows(pool, 'select a.id,a.action,a.entity,a.entity_id,a.data,a.at,u.name actor from audit_logs a left join users u on u.id=a.user_id order by a.at desc limit 100 offset $1', [b.offset])
    // Quản trị viên không có quyền kinh doanh chỉ thấy ai làm gì, không thấy nội dung hồ sơ.
    return hasBusiness(req.user) ? log : log.map(l => (['user', 'team', 'config', 'job', 'tag', 'ai_provider', 'ai_settings', 'api_token', 'mcp_settings'].includes(l.entity) ? l : { ...l, data: null }))
  })
  app.get('/system', async req => {
    requireAdmin(req.user)
    return {
      version: VERSION,
      schema: (await one(pool, 'select max(name) v from schema_migrations')).v,
      processes: await rows(pool, `select name, at, at > now() - interval '1 minute' as alive from heartbeats order by name`),
      jobs: await one(pool, `select count(*) filter (where status='queued') queued, count(*) filter (where status='failed') failed, coalesce(extract(epoch from now()-min(run_at) filter (where status='queued' and run_at<=now())),0)::float lag_seconds from jobs`),
      failures: await rows(pool, `select id, kind, last_error, created_at from jobs where status='failed' order by created_at desc limit 20`),
    }
  })
  app.post('/system/jobs/:id/retry', async req => {
    requireAdmin(req.user)
    const id = idOf(req)
    return mutate(req, async c => {
      const j = await one(c, `update jobs set status='queued', attempts=0, run_at=now() where id=$1 and status='failed' returning kind, payload`, [id])
      if (!j) throw notFound()
      if (j.kind === 'import') await c.query(`update import_batches set status='queued', finished_at=null where id=$1`, [j.payload.id])
      await audit(c, req.user.id, 'retry', 'job', id)
    })
  })
}

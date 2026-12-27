import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { one, Params, pool, rows } from '../db.ts'
import { isManager, ownerSql, requireBusiness } from '../access.ts'
import { getConfig } from '../settings.ts'
import { parse, uuidOpt } from '../http.ts'

/** Báo giá gửi quá số ngày này mà cơ hội vẫn đứng ở bước báo giá thì đưa vào danh sách cần chú ý. */
export const QUOTE_WAIT_DAYS = 7

export function dashboardRoutes(app: FastifyInstance) {
  /** Tình hình hiện tại. Chỉ tính hồ sơ do người trong phạm vi phụ trách, giống Báo cáo. */
  app.get('/dashboard', async req => {
    const u = req.user
    requireBusiness(u)
    const q = parse(z.object({ owner: uuidOpt, team: uuidOpt }), req.query)
    const { data: cfg } = await getConfig(pool)
    const scope = () => {
      const p = new Params()
      let zone = ''
      // PostgreSQL từ chối tham số không dùng tới, nên chỉ thêm múi giờ khi cần.
      const tz = () => (zone ||= `${p.add(cfg.timezone)}::text`)
      const own = (col: string) => `${ownerSql(p, u, col)}${q.owner ? ` and ${col}=${p.add(q.owner)}` : ''}${q.team ? ` and ${col} in (select tm.user_id from memberships tm where tm.team_id=${p.add(q.team)})` : ''}`
      /** Mốc đầu tháng theo giờ doanh nghiệp, lùi n tháng. */
      const month = (n: number) => `((date_trunc('month', now() at time zone ${tz()}) - interval '${n} months') at time zone ${tz()})`
      // Cùng kỳ tháng trước: từ đầu tháng trước tới đúng ngày giờ này, không lấn sang tháng này.
      const prev = (c: string) => `${c} >= ${month(1)} and ${c} < least(${month(1)} + (now() - ${month(0)}), ${month(0)})`
      return { p, own, month, prev, tz, get today() { return `(now() at time zone ${tz()})::date` } }
    }
    const run = <T>(f: (s: ReturnType<typeof scope>) => string, get: (sql: string, v: unknown[]) => Promise<T>) => { const s = scope(); return get(f(s), s.p.values) }
    const row = (f: (s: ReturnType<typeof scope>) => string) => run(f, (sql, v) => one(pool, sql, v)), list = (f: (s: ReturnType<typeof scope>) => string) => run(f, (sql, v) => rows(pool, sql, v))
    const flagged = (s: ReturnType<typeof scope>) => `select d.id, d.title, d.value, d.expected_close, d.owner_id, c.name company_name, o.name owner_name, st.name stage,
        exists (select 1 from tasks t where t.deal_id=d.id and t.status='open' and t.due_at < now()) late_task,
        not exists (select 1 from tasks t where t.deal_id=d.id and t.status='open') no_schedule,
        coalesce(d.expected_close < ${s.today}, false) past_close,
        case when st.kind='quoted' then (select ${s.today} - qv.sent_on from quote_versions qv where qv.deal_id=d.id order by qv.version desc limit 1) end quote_days
      from deals d join companies c on c.id=d.company_id join users o on o.id=d.owner_id join stages st on st.key=d.stage_key where d.closed_at is null and ${s.own('d.owner_id')}`
    const late = 'coalesce(quote_days >= ' + QUOTE_WAIT_DAYS + ', false)'

    const goalIn = (s: ReturnType<typeof scope>, m: string) => `(select coalesce(sum(g.amount),0) from sales_targets g where g.month=(${m})::date and ${s.own('g.user_id')})`
    const [target, won, open, leads, tasks, unassigned, alerts, attention, pipeline, months, people, teams] = await Promise.all([
      row(s => { const m = `date_trunc('month', now() at time zone ${s.tz()})`; return `select ${goalIn(s, m)} amount, (select to_char(${m}, 'YYYY-MM')) as month,
          extract(epoch from (now() at time zone ${s.tz()}) - ${m})::float / extract(epoch from interval '1 day' * extract(day from ${m} + interval '1 month' - interval '1 day'))::float elapsed,
          (select count(*) from users o where ${s.own('o.id')} and o.active and o.role in ('sales','lead') and not exists (select 1 from sales_targets g where g.user_id=o.id and g.month=(${m})::date)) missing` }),
      row(s => `select count(*) filter (where d.closed_at >= ${s.month(0)}) n, coalesce(sum(d.value) filter (where d.closed_at >= ${s.month(0)}),0) value,
          count(*) filter (where ${s.prev('d.closed_at')}) prev_n, coalesce(sum(d.value) filter (where ${s.prev('d.closed_at')}),0) prev_value
        from deals d join stages st on st.key=d.stage_key where st.kind='won' and d.closed_at >= ${s.month(1)} and ${s.own('d.owner_id')}`),
      row(s => `select count(*) n, coalesce(sum(d.value),0) value, count(*) filter (where d.expected_close < ((${s.month(0)} at time zone ${s.tz()}) + interval '1 month')::date) due_n,
          coalesce(sum(d.value) filter (where d.expected_close < ((${s.month(0)} at time zone ${s.tz()}) + interval '1 month')::date),0) due_value from deals d where d.closed_at is null and ${s.own('d.owner_id')}`),
      row(s => { const who = `(${s.own('l.owner_id')}${isManager(u) && !q.owner && !q.team ? ' or l.owner_id is null' : ''})`
        return `select count(*) filter (where l.created_at >= ${s.month(0)}) n, count(*) filter (where ${s.prev('l.created_at')}) prev_n from leads l where l.created_at >= ${s.month(1)} and ${who}` }),
      row(s => `select count(*) late from tasks t where t.status='open' and t.due_at < now() and ${s.own('t.assignee_id')}`),
      isManager(u) && !q.owner && !q.team ? one(pool, `select count(*) n from leads where owner_id is null and status in ('new','contacting')`) : { n: 0 },
      row(s => `select count(*) filter (where no_schedule) no_schedule, count(*) filter (where past_close) past_close, count(*) filter (where ${late}) quotes from (${flagged(s)}) x`),
      list(s => `select *, count(*) over () total from (${flagged(s)}) x where late_task or no_schedule or past_close or ${late}
        order by late_task::int + no_schedule::int + past_close::int + (${late})::int desc, value desc, id limit 8`),
      list(s => `select st.key, st.name, count(d.id) n, coalesce(sum(d.value),0) value from stages st left join deals d on d.stage_key=st.key and d.closed_at is null and ${s.own('d.owner_id')}
        where st.active and st.kind in ('open','quoted') group by st.key,st.name,st.position order by st.position`),
      list(s => `select to_char(m.m, 'YYYY-MM') as month, count(d.id) n, coalesce(sum(d.value),0) value, ${goalIn(s, 'm.m')} target
        from generate_series(date_trunc('month', now() at time zone ${s.tz()}) - interval '5 months', date_trunc('month', now() at time zone ${s.tz()}), interval '1 month') m(m)
        left join (select d.id, d.value, date_trunc('month', d.closed_at at time zone ${s.tz()}) closed from deals d join stages st on st.key=d.stage_key where st.kind='won' and ${s.own('d.owner_id')}) d on d.closed=m.m group by m.m order by m.m`),
      list(s => `select x.* from (select o.id, o.name, (select g.amount from sales_targets g where g.user_id=o.id and g.month=date_trunc('month', now() at time zone ${s.tz()})::date) target,
          (select count(*) from deals d where d.owner_id=o.id and d.closed_at is null) open_n, (select coalesce(sum(d.value),0) from deals d where d.owner_id=o.id and d.closed_at is null) open_value,
          (select count(*) from deals d join stages st on st.key=d.stage_key where d.owner_id=o.id and st.kind='won' and d.closed_at >= ${s.month(0)}) won_n,
          (select coalesce(sum(d.value),0) from deals d join stages st on st.key=d.stage_key where d.owner_id=o.id and st.kind='won' and d.closed_at >= ${s.month(0)}) won_value,
          (select count(*) from activities a where a.user_id=o.id and a.type in ('call','meeting','email') and a.at >= now() - interval '7 days') contacts,
          (select count(*) from tasks t where t.assignee_id=o.id and t.status='open' and t.due_at < now()) late,
          (select count(*) from deals d where d.owner_id=o.id and d.closed_at is null and not exists (select 1 from tasks t where t.deal_id=d.id and t.status='open')) no_schedule
        from users o where ${s.own('o.id')} and ((o.active and o.role in ('sales','lead')) or exists (select 1 from deals d where d.owner_id=o.id and d.closed_at is null))) x order by x.won_value desc, x.open_value desc, x.name`),
      u.scope === null ? rows(pool, 'select id, name from teams order by name') : [],
    ])
    return { at: new Date(), target, won, open, leads, alerts: { tasks: tasks.late, unassigned: unassigned.n, ...alerts }, attention, pipeline, months, people, teams, quote_wait_days: QUOTE_WAIT_DAYS }
  })
}

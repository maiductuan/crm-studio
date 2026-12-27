import { one, Params, rows, type Db } from './db.ts'
import { ownerSql, type User } from './access.ts'
import { notify } from './domain.ts'
import { getConfig } from './settings.ts'
import { localStamp } from './lib/time.ts'

/** Báo giá gửi quá số ngày này mà cơ hội vẫn đứng ở bước báo giá thì cần chú ý. */
export const QUOTE_WAIT_DAYS = 7
/** Giờ quét mỗi sáng, theo múi giờ doanh nghiệp. */
export const SCAN_AT = '07:30'
export const SNOOZE_DAYS = 7
const HIGH = 4, MEDIUM = 2

const TEXT = {
  quiet: (n: number) => `${n} ngày chưa liên hệ`,
  quote: (n: number) => `Báo giá chờ ${n} ngày`,
  no_task: () => 'Chưa có lịch',
  late_task: () => 'Việc quá hạn',
  past_close: (n: number) => `Quá ngày dự kiến chốt ${n} ngày`,
  stuck: (n: number) => `Đứng một giai đoạn ${n} ngày`,
  moved: (n: number) => `Một việc dời ${n} lần`,
} as const
type Code = keyof typeof TEXT
export type Risk = {
  id: string; title: string; value: number; currency: string; owner_id: string; owner_name: string; company_id: string; company_name: string; ai_opt_out: boolean
  stage: string; version: number; level: 'high' | 'medium'; signals: { code: Code; n: number; text: string }[]
}

/** Ngày giờ hiện tại theo giờ doanh nghiệp. */
export async function businessDay(c: Db, at = new Date()) {
  const { data: cfg } = await getConfig(c), [, day, time] = /(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/.exec(localStamp(at, cfg.timezone))!
  return { cfg, day: day!, time: time! }
}

type Query = { at?: Date; deal?: string; owner?: string | null; team?: string | null; snoozed?: boolean; limit?: number; offset?: number; no_ai?: boolean }
/**
 * Tính trực tiếp trên dữ liệu hiện tại nên việc vừa xử lý xong sẽ hết cảnh báo ngay.
 * Phạm vi theo người phụ trách hiện tại; hồ sơ được chia sẻ không tính vào, giống Tổng quan.
 */
export async function findRisks(c: Db, u: Pick<User, 'scope' | 'id' | 'role'>, q: Query = {}): Promise<{ total: number; high: number; items: Risk[] }> {
  const at = q.at ?? new Date(), { cfg, day } = await businessDay(c, at)
  const p = new Params(), tz = `${p.add(cfg.timezone)}::text`, today = `${p.add(day)}::date`, now = `${p.add(at)}::timestamptz`
  const since = (col: string) => `(${today} - (${col} at time zone ${tz})::date)`
  const where = ['d.closed_at is null', ownerSql(p, u as User, 'd.owner_id'), q.deal && `d.id=${p.add(q.deal)}`, q.owner && `d.owner_id=${p.add(q.owner)}`,
    q.team && `d.owner_id in (select user_id from memberships where team_id=${p.add(q.team)})`, q.no_ai && 'not co.ai_opt_out'].filter(Boolean).join(' and ')
  const flags: Record<Code, string> = {
    quiet: `quiet >= ${p.add(cfg.riskQuietDays)}::int`, quote: `quote >= ${QUOTE_WAIT_DAYS}`, no_task: 'no_task = 1', late_task: 'late_task > 0',
    past_close: 'past_close > 0', stuck: `stuck >= ${p.add(cfg.riskStageDays)}::int`, moved: `moved >= ${p.add(cfg.riskMoves)}::int`,
  }
  const list = await rows(c, `
    with base as (
      select d.id, d.title, d.value, d.currency, d.owner_id, u.name owner_name, d.company_id, co.name company_name, co.ai_opt_out, s.name stage, d.version,
        ${since(`coalesce((select max(a.at) from activities a where a.deal_id=d.id and a.type in ('call','meeting','email')), d.created_at)`)} quiet,
        case when s.kind='quoted' then ${today} - (select v.sent_on from quote_versions v where v.deal_id=d.id order by v.version desc limit 1) end quote,
        (not exists (select 1 from tasks t where t.deal_id=d.id and t.status='open'))::int no_task,
        (select count(*) from tasks t where t.deal_id=d.id and t.status='open' and t.due_at < ${now}) late_task,
        ${today} - d.expected_close past_close, ${since('d.stage_entered_at')} stuck,
        (select max((select count(*) from task_reschedules r where r.task_id=t.id)) from tasks t where t.deal_id=d.id and t.status='open') moved
      from deals d join companies co on co.id=d.company_id join users u on u.id=d.owner_id join stages s on s.key=d.stage_key where ${where}
    ), flagged as (
      select *, array_remove(array[${Object.entries(flags).map(([k, cond]) => `case when ${cond} then '${k}' end`).join(', ')}], null) codes from base
    ), scored as (
      select *, cardinality(codes) + ('quiet' = any(codes))::int + ('quote' = any(codes))::int points from flagged
    )
    select x.*, count(*) over () total, count(*) filter (where points >= ${HIGH}) over () high from scored x
    where points >= ${MEDIUM} ${q.snoozed ? '' : `and not exists (select 1 from deal_risk_snoozes z where z.deal_id=x.id and z.owner_id=x.owner_id and z.until > ${today} and x.codes <@ z.codes)`}
    order by (points >= ${HIGH}) desc, value desc, id limit ${p.add(q.limit ?? 1000)} offset ${p.add(q.offset ?? 0)}`, p.values)
  return {
    total: list[0]?.total ?? 0, high: list[0]?.high ?? 0,
    items: list.map(r => ({
      id: r.id, title: r.title, value: r.value, currency: r.currency, owner_id: r.owner_id, owner_name: r.owner_name, company_id: r.company_id, company_name: r.company_name, ai_opt_out: r.ai_opt_out,
      stage: r.stage, version: r.version, level: r.points >= HIGH ? 'high' : 'medium', signals: r.codes.map((code: Code) => ({ code, n: r[code], text: TEXT[code](r[code]) })),
    })),
  }
}

const EVERYONE = { scope: null, id: '', role: 'director' } as const
export const saveRisk = (c: Db, day: string, r: Risk) =>
  c.query(`insert into deal_risks(day,deal_id,owner_id,level,signals) values ($1,$2,$3,$4,$5) on conflict (day, deal_id) do nothing`,
    [day, r.id, r.owner_id, r.level, JSON.stringify(r.signals.map(({ code, n }) => ({ code, n })))])

/** Mã ngày cần quét, hoặc null khi chưa tới giờ hay là ngày nghỉ. */
export async function scanDay(c: Db, at = new Date()) {
  const { cfg, day, time } = await businessDay(c, at)
  return time >= SCAN_AT && cfg.workdays.includes(new Date(`${day}T00:00:00Z`).getUTCDay() || 7) ? day : null
}

/** Lưu cảnh báo của một ngày và gửi thông báo gộp. Chạy lại trong ngày không báo thêm. */
export async function scanRisks(c: Db, day: string, at = new Date()) {
  // Việc tồn từ hôm trước thì bỏ, để không báo "sáng nay" cho ngày đã qua.
  if ((await scanDay(c, at)) !== day) return
  const byOwner = new Map<string, number>()
  for (let offset = 0; ; offset += 1000) {
    const { items } = await findRisks(c, EVERYONE, { at, offset })
    for (const r of items) { await saveRisk(c, day, r); byOwner.set(r.owner_id, (byOwner.get(r.owner_id) ?? 0) + 1) }
    if (items.length < 1000) break
  }
  const active = `u.active and u.role <> 'support' and (u.role <> 'admin' or u.can_view_business)`
  for (const u of await rows(c, `select u.id from users u where u.id = any($1) and ${active}`, [[...byOwner.keys()]]))
    await notify(c, u.id, `Sáng nay có ${byOwner.get(u.id)} cơ hội cần chú ý`, '/dashboard', `risk:${day}:${u.id}`)
  // Trưởng nhóm nhận thêm một thông báo gộp cho các thành viên, không tính cơ hội của chính mình.
  for (const l of await rows(c, `select l.user_id id, array_agg(distinct m.user_id) members from memberships l join memberships m using (team_id) join users u on u.id=l.user_id
      where l.is_lead and m.user_id <> l.user_id and u.role='lead' and ${active} group by l.user_id`)) {
    const n = l.members.reduce((s: number, id: string) => s + (byOwner.get(id) ?? 0), 0)
    if (n) await notify(c, l.id, `Sáng nay nhóm bạn có ${n} cơ hội cần chú ý`, '/dashboard', `risk-team:${day}:${l.id}`)
  }
}

export const riskOf = async (c: Db, u: User, dealId: string) => (await findRisks(c, u, { deal: dealId, snoozed: true })).items[0]
export async function snoozeRisk(c: Db, u: User, r: Risk, day: string) {
  await c.query(`insert into deal_risk_snoozes(deal_id,owner_id,until,codes,created_by) values ($1,$2,$3::date + ${SNOOZE_DAYS},$4,$5)
    on conflict (deal_id) do update set owner_id=excluded.owner_id, until=excluded.until, codes=excluded.codes, created_by=excluded.created_by, created_at=now()`,
    [r.id, r.owner_id, day, r.signals.map(s => s.code), u.id])
  return (await one(c, 'select until from deal_risk_snoozes where deal_id=$1', [r.id])).until as string
}

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { one, Params, pool, rows } from '../db.ts'
import { forbidden } from '../errors.ts'
import { companySql, dealSql, leadSql, ownerSql, requireBusiness, type User } from '../access.ts'
import { audit } from '../domain.ts'
import { getConfig } from '../settings.ts'
import { toCsv } from '../lib/csv.ts'
import { day, parse, uuidOpt } from '../http.ts'
import { tagNamesSql } from './tags.ts'

export async function reportData(u: User, q: { from: string; to: string; owner: string | null }) {
  const { data: cfg } = await getConfig(pool)
  // Chỉ tính hồ sơ do người trong phạm vi phụ trách; hồ sơ được chia sẻ không cộng vào.
  const scoped = (col: string) => {
    const p = new Params()
    const w = `${ownerSql(p, u, col)}${q.owner ? ` and ${col}=${p.add(q.owner)}` : ''}`
    const period = (c: string) => { const tz = `${p.add(cfg.timezone)}::text`; return `${c} >= (${p.add(q.from)}::date::timestamp at time zone ${tz}) and ${c} < ((${p.add(q.to)}::date + 1)::timestamp at time zone ${tz})` }
    return { p, w, period }
  }
  const a = scoped('d.owner_id'), b = scoped('d.owner_id'), c = scoped('d.owner_id'), d = scoped('d.owner_id'), e = scoped('t.assignee_id'), f = scoped('d.owner_id'), g = scoped('l.owner_id')
  const closed = await one(pool, `select count(*) filter (where s.kind='won') won, count(*) filter (where s.kind='lost') lost,
      coalesce(sum(d.value) filter (where s.kind='won'),0) won_value, coalesce(sum(d.value) filter (where s.kind='lost'),0) lost_value
    from deals d join stages s on s.key=d.stage_key where ${b.w} and ${b.period('d.closed_at')}`, b.p.values)
  const decided = closed.won + closed.lost
  return {
    currency: cfg.currency,
    pipeline: await rows(pool, `select s.key, s.name, count(d.id) n, coalesce(sum(d.value),0) value from stages s left join deals d on d.stage_key=s.key and d.closed_at is null and ${a.w} where s.active and s.kind in ('open','quoted') group by s.key,s.name,s.position order by s.position`, a.p.values),
    closed: { ...closed, win_rate: decided ? closed.won / decided : null },
    loss_reasons: await rows(pool, `select d.lost_reason reason, count(*) n, sum(d.value) value from deals d join stages s on s.key=d.stage_key where s.kind='lost' and ${c.w} and ${c.period('d.closed_at')} group by 1 order by 2 desc`, c.p.values),
    by_owner: await rows(pool, `select u.id,u.name, count(*) filter (where d.closed_at is null) open, coalesce(sum(d.value) filter (where d.closed_at is null),0) open_value,
        count(*) filter (where s.kind='won' and ${d.period('d.closed_at')}) won, count(*) filter (where s.kind='lost' and ${d.period('d.closed_at')}) lost,
        coalesce(sum(d.value) filter (where s.kind='won' and ${d.period('d.closed_at')}),0) won_value
      from deals d join users u on u.id=d.owner_id join stages s on s.key=d.stage_key where ${d.w} group by u.id,u.name order by won_value desc, u.name`, d.p.values),
    // Việc liên hệ đến hạn trong kỳ; việc hủy trước hạn không tính.
    contacts: await one(pool, `select count(*) due, count(*) filter (where (t.status='open') or (t.closed_at > t.due_at)) late, count(*) filter (where exists (select 1 from task_reschedules r where r.task_id=t.id)) moved
      from tasks t where t.type in ('call','meeting','email','quote_followup') and ${e.w} and ${e.period('t.due_at')} and t.due_at <= now() and not (t.status='cancelled' and t.closed_at < t.due_at)`, e.p.values),
    coverage: await one(pool, `select count(*) open, count(*) filter (where n.due >= now()) covered from deals d left join lateral (select min(t.due_at) due from tasks t where t.deal_id=d.id and t.status='open') n on true where d.closed_at is null and ${f.w}`, f.p.values),
    sources: await rows(pool, `select l.source, count(*) n, count(*) filter (where l.status='qualified') qualified from leads l where (${g.w}${u.role === 'lead' && !q.owner ? ' or l.owner_id is null' : ''}) and ${g.period('l.created_at')} group by 1 order by 2 desc`, g.p.values),
  }
}

export function reportRoutes(app: FastifyInstance) {
  app.get('/reports', async req => {
    requireBusiness(req.user)
    return reportData(req.user, parse(z.object({ from: day, to: day, owner: uuidOpt }).refine(v => v.from <= v.to, 'Ngày bắt đầu phải trước ngày kết thúc'), req.query))
  })

  app.get('/exports/:entity', async (req, reply) => {
    const u = req.user
    requireBusiness(u)
    if (!u.can_export || u.role === 'support') throw forbidden('Bạn chưa được cấp quyền xuất dữ liệu')
    const { entity } = parse(z.object({ entity: z.enum(['companies', 'contacts', 'leads', 'deals']) }), req.params)
    const { data: cfg } = await getConfig(pool), p = new Params()
    const fields = (e: string) => cfg.customFields.filter(f => f.entity === e)
    const src = new Map(cfg.sources.map(s => [s.key, s.name]))
    const def = {
      companies: async () => ({
        head: ['ma', 'ten', 'dien_thoai', 'email', 'website', 'dia_chi', 'ma_so_thue', 'nguon', 'phu_trach', 'ngay_tao', ...fields('company').map(f => f.label), 'nhan'],
        data: (await rows(pool, `select c.*,u.name owner, ${tagNamesSql('c', 'company_id')} tag_names from companies c join users u on u.id=c.owner_id where ${companySql(p, u)} order by c.created_at`, p.values))
          .map(r => [r.id, r.name, r.phone, r.email, r.website, r.address, r.tax_code, src.get(r.source) ?? r.source, r.owner, r.created_at, ...fields('company').map(f => r.custom[f.key]), r.tag_names]),
      }),
      contacts: async () => ({
        head: ['ma', 'ten', 'chuc_vu', 'dien_thoai', 'email', 'ma_cong_ty', 'cong_ty'],
        data: (await rows(pool, `select k.*,c.id cid,c.name cname from contacts k join company_contacts cc on cc.contact_id=k.id join companies c on c.id=cc.company_id where ${companySql(p, u)} order by c.name,k.name`, p.values))
          .map(r => [r.id, r.name, r.title, r.phone, r.email, r.cid, r.cname]),
      }),
      leads: async () => ({
        head: ['ma', 'ten', 'cong_ty', 'dien_thoai', 'email', 'nguon', 'nhu_cau', 'trang_thai', 'ly_do_loai', 'phu_trach', 'ngay_tao', ...fields('lead').map(f => f.label), 'nhan'],
        data: (await rows(pool, `select l.*,u.name owner, ${tagNamesSql('l', 'lead_id')} tag_names from leads l left join users u on u.id=l.owner_id where ${leadSql(p, u)} order by l.created_at`, p.values))
          .map(r => [r.id, r.name, r.company_name, r.phone, r.email, src.get(r.source) ?? r.source, r.need, r.status, r.disqualify_reason, r.owner, r.created_at, ...fields('lead').map(f => r.custom[f.key]), r.tag_names]),
      }),
      deals: async () => ({
        head: ['ma', 'ten', 'ma_cong_ty', 'cong_ty', 'giai_doan', 'gia_tri', 'tien_te', 'du_kien_chot', 'ngay_dong', 'ly_do_mat', 'phu_trach', 'ngay_tao', ...fields('deal').map(f => f.label), 'nhan'],
        data: (await rows(pool, `select d.*,c.name cname,s.name stage,u.name owner, ${tagNamesSql('d', 'deal_id')} tag_names from deals d join companies c on c.id=d.company_id join stages s on s.key=d.stage_key join users u on u.id=d.owner_id where ${dealSql(p, u)} order by d.created_at`, p.values))
          .map(r => [r.id, r.title, r.company_id, r.cname, r.stage, r.value, r.currency, r.expected_close, r.closed_at, r.lost_reason, r.owner, r.created_at, ...fields('deal').map(f => r.custom[f.key]), r.tag_names]),
      }),
    }[entity]
    const { head, data } = await def()
    await audit(pool, u.id, 'export', entity, null, { rows: data.length })
    return reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${entity}.csv"`).send(toCsv(head, data))
  })
}

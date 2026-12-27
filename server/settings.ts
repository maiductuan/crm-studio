import { z } from 'zod'
import type pg from 'pg'
import { one, rows, type Db } from './db.ts'
import { invalid } from './errors.ts'

const slug = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'Mã chỉ gồm chữ thường, số và dấu gạch dưới')
const label = z.string().trim().min(1, 'Không được để trống').max(80)
const uniq = (a: string[]) => new Set(a).size === a.length
const reasons = z.array(label).min(1, 'Cần ít nhất một lý do').refine(uniq, 'Lý do bị lặp')
const validTz = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true } catch { return false } }

/** Mốc cảnh báo cơ hội, thêm ở 0.3.0. Cấu hình lưu từ bản cũ không có các mốc này nên phải có mặc định. */
const RISK = { riskQuietDays: 14, riskStageDays: 30, riskMoves: 3 }

export const configSchema = z.strictObject({
  businessName: label,
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Màu phải có dạng #RRGGBB'),
  timezone: z.string().refine(validTz, 'Múi giờ không hợp lệ'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Mã tiền tệ gồm 3 chữ hoa'),
  workdays: z.array(z.int().min(1).max(7)).min(1, 'Cần ít nhất một ngày làm việc'),
  leadFirstContactHours: z.int().min(1).max(720),
  quoteFollowupDays: z.int().min(1).max(60),
  reminderMinutesBefore: z.int().min(0).max(1440),
  allowSkipStages: z.boolean(),
  riskQuietDays: z.int().min(1).max(365).default(RISK.riskQuietDays),
  riskStageDays: z.int().min(1).max(365).default(RISK.riskStageDays),
  riskMoves: z.int().min(1).max(50).default(RISK.riskMoves),
  stages: z.array(z.strictObject({ key: slug, name: label, kind: z.enum(['open', 'quoted', 'won', 'lost']) })),
  sources: z.array(z.strictObject({ key: slug, name: label })).min(1).refine(a => uniq(a.map(s => s.key)), 'Mã nguồn bị lặp'),
  lossReasons: reasons,
  disqualifyReasons: reasons,
  customFields: z.array(z.strictObject({
    entity: z.enum(['lead', 'company', 'deal']), key: slug, label,
    type: z.enum(['text', 'number', 'date', 'boolean', 'select']),
    options: z.array(label).default([]), required: z.boolean().default(false),
  })),
}).superRefine((c, ctx) => {
  const bad = (message: string, path: string) => ctx.addIssue({ code: 'custom', message, path: [path] })
  const kinds = c.stages.map(s => s.kind)
  for (const [k, name] of [['won', 'Thắng'], ['lost', 'Thua'], ['quoted', 'Đã báo giá']] as const)
    if (kinds.filter(x => x === k).length !== 1) bad(`Quy trình cần đúng một giai đoạn loại "${name}"`, 'stages')
  if (!['open', 'quoted'].includes(kinds[0]!)) bad('Giai đoạn đầu tiên phải là giai đoạn đang mở', 'stages')
  if (kinds.slice(0, -2).some(k => k === 'won' || k === 'lost')) bad('Thắng và Thua phải nằm cuối quy trình', 'stages')
  if (!uniq(c.stages.map(s => s.key))) bad('Mã giai đoạn bị lặp', 'stages')
  if (!uniq(c.customFields.map(f => `${f.entity}.${f.key}`))) bad('Mã trường bổ sung bị lặp', 'customFields')
  if (c.customFields.some(f => f.type === 'select' && !f.options.length)) bad('Trường dạng chọn cần có danh sách lựa chọn', 'customFields')
})
export type Config = z.infer<typeof configSchema>
export type Stage = Config['stages'][number]

export const defaultConfig: Config = {
  businessName: 'CRM Studio', brandColor: '#0f6b5c', timezone: 'Asia/Ho_Chi_Minh', currency: 'VND',
  workdays: [1, 2, 3, 4, 5], leadFirstContactHours: 4, quoteFollowupDays: 2, reminderMinutesBefore: 15, allowSkipStages: true, ...RISK,
  stages: [
    { key: 'discovery', name: 'Khảo sát', kind: 'open' },
    { key: 'proposal', name: 'Đề xuất', kind: 'open' },
    { key: 'quoted', name: 'Đã báo giá', kind: 'quoted' },
    { key: 'negotiation', name: 'Đàm phán', kind: 'open' },
    { key: 'won', name: 'Thắng', kind: 'won' },
    { key: 'lost', name: 'Thua', kind: 'lost' },
  ],
  sources: [
    { key: 'website', name: 'Website' }, { key: 'referral', name: 'Giới thiệu' }, { key: 'social', name: 'Mạng xã hội' },
    { key: 'event', name: 'Sự kiện' }, { key: 'outbound', name: 'Chủ động tìm' }, { key: 'other', name: 'Khác' },
  ],
  lossReasons: ['Giá cao', 'Chọn nhà cung cấp khác', 'Hoãn dự án', 'Không liên lạc được', 'Khác'],
  disqualifyReasons: ['Sai nhu cầu', 'Không đủ ngân sách', 'Thông tin liên hệ sai', 'Không phản hồi', 'Khác'],
  customFields: [],
}

export async function getConfig(c: Db): Promise<{ version: number; data: Config }> {
  const r = await one(c, 'select version, data from config_versions order by version desc limit 1')
  return r ? { version: r.version, data: { ...RISK, ...r.data } } : { version: 0, data: defaultConfig }
}

/** Kiểm tra thay đổi có an toàn với dữ liệu hiện có không. Trả danh sách lý do chặn. */
export async function configIssues(c: Db, prev: Config, next: Config): Promise<string[]> {
  const issues: string[] = []
  const used = await rows(c, 'select stage_key, count(*) n from deals group by 1')
  for (const { stage_key, n } of used) {
    const to = next.stages.find(s => s.key === stage_key), from = prev.stages.find(s => s.key === stage_key)
    if (!to) issues.push(`Không thể bỏ giai đoạn "${from?.name ?? stage_key}" vì còn ${n} cơ hội`)
    else if (from && from.kind !== to.kind) issues.push(`Không thể đổi loại giai đoạn "${from.name}" vì còn ${n} cơ hội`)
  }
  if (used.length && prev.currency !== next.currency) issues.push('Không thể đổi tiền tệ khi đã có cơ hội')
  for (const f of next.customFields) {
    const old = prev.customFields.find(o => o.entity === f.entity && o.key === f.key)
    if (old && old.type !== f.type) issues.push(`Không thể đổi kiểu của trường "${old.label}". Hãy tạo trường mới`)
  }
  return issues
}

export async function applyConfig(c: pg.PoolClient, next: Config, userId: string | null, note: string, baseVersion?: number) {
  await c.query('select pg_advisory_xact_lock(727002)')
  const cur = await getConfig(c)
  if (baseVersion !== undefined && baseVersion !== cur.version)
    throw invalid('Cấu hình vừa được người khác thay đổi. Hãy tải lại trang.')
  const issues = await configIssues(c, cur.data, next)
  if (issues.length) throw invalid(issues.join('. '), { issues })
  await c.query('update stages set active = false')
  for (const [i, s] of next.stages.entries())
    await c.query(
      `insert into stages(key,name,position,kind) values ($1,$2,$3,$4)
       on conflict (key) do update set name=excluded.name, position=excluded.position, kind=excluded.kind, active=true`,
      [s.key, s.name, i, s.kind])
  await c.query('insert into config_versions(version,data,note,created_by) values ($1,$2,$3,$4)', [cur.version + 1, next, note, userId])
  return cur.version + 1
}

/** Kiểm tra và ép kiểu trường bổ sung theo định nghĩa hiện hành. Giữ lại giá trị của trường đã gỡ khỏi cấu hình. */
export function cleanCustom(cfg: Config, entity: 'lead' | 'company' | 'deal', input: Record<string, unknown> = {}, prev: Record<string, unknown> = {}, enforce = true) {
  const out: Record<string, unknown> = { ...prev }
  const fields = cfg.customFields.filter(f => f.entity === entity)
  for (const k of Object.keys(input)) if (!fields.some(f => f.key === k)) throw invalid(`Trường bổ sung "${k}" chưa được khai báo`)
  for (const f of fields) {
    let v = f.key in input ? input[f.key] : prev[f.key]
    if (v === '' || v === undefined) v = null
    if (v === null) {
      if (f.required && enforce) throw invalid(`Vui lòng nhập "${f.label}"`)
      delete out[f.key]
      continue
    }
    const ok = {
      text: () => typeof v === 'string' && v.length <= 2000,
      number: () => (v = Number(v), Number.isFinite(v)),
      date: () => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)),
      boolean: () => typeof v === 'boolean',
      select: () => f.options.includes(v as string),
    }[f.type]()
    if (!ok) throw invalid(`Giá trị của "${f.label}" không hợp lệ`)
    out[f.key] = v
  }
  return out
}

import { useCallback, useContext, createContext, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'

export class ApiError extends Error {
  status: number
  code: string
  data: any
  constructor(status: number, data: any) {
    super(data?.message ?? 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.')
    this.status = status
    this.code = data?.code ?? 'network'
    this.data = data
  }
}
export async function api<T = any>(method: string, url: string, body?: unknown, key?: string): Promise<T> {
  const form = body instanceof FormData
  let r: Response
  try {
    r = await fetch(`/api${url}`, {
      method, body: form ? body : body === undefined ? undefined : JSON.stringify(body),
      headers: { 'x-crm-client': '1', ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}), ...(key ? { 'idempotency-key': key } : {}) },
    })
  } catch { throw new ApiError(0, null) }
  const data = await r.json().catch(() => null)
  if (!r.ok) {
    if (r.status === 401 && url !== '/login') window.dispatchEvent(new Event('crm:signed-out'))
    throw new ApiError(r.status, data)
  }
  return data
}
export const get = <T = any>(url: string) => api<T>('GET', url)
export const qs = (o: Record<string, unknown>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== '' && v !== undefined && v !== null) p.set(k, String(v))
  return p.size ? `?${p}` : ''
}

// getRandomValues dùng được cả khi truy cập bằng HTTP trong mạng nội bộ.
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

/** Gửi thao tác ghi. Cùng nội dung thì giữ nguyên mã chống lặp cho đến khi thành công. */
export function useSend() {
  const client = useQueryClient(), keys = useRef(new Map<string, string>())
  return useCallback(async <T = any>(method: string, url: string, body?: unknown): Promise<T> => {
    const id = `${method} ${url} ${JSON.stringify(body)}`
    if (!keys.current.has(id)) keys.current.set(id, newKey())
    const r = await api<T>(method, url, body, keys.current.get(id))
    keys.current.delete(id)
    await client.invalidateQueries()
    return r
  }, [client])
}

export type Stage = { key: string; name: string; kind: 'open' | 'quoted' | 'won' | 'lost' }
export type CustomField = { entity: 'lead' | 'company' | 'deal'; key: string; label: string; type: 'text' | 'number' | 'date' | 'boolean' | 'select'; options: string[]; required: boolean }
export type Config = {
  businessName: string; brandColor: string; timezone: string; currency: string; workdays: number[]
  leadFirstContactHours: number; quoteFollowupDays: number; reminderMinutesBefore: number; allowSkipStages: boolean
  riskQuietDays: number; riskStageDays: number; riskMoves: number
  stages: Stage[]; sources: { key: string; name: string }[]; lossReasons: string[]; disqualifyReasons: string[]; customFields: CustomField[]
}
export type Me = {
  user: { id: string; name: string; email: string; role: string; can_export: boolean; can_view_business: boolean; must_change_password: boolean; is_manager: boolean; has_business: boolean; access_expires_at: string | null }
  config: Config; configVersion: number; version: string
}
export const MeContext = createContext<Me>(null!)
export const useMe = () => useContext(MeContext)

/** Làm đậm dần màu thương hiệu tới khi chữ trắng đọc rõ (tương phản từ 4,5), giữ nguyên tông màu. */
export function readableBrand(hex: string) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  const lum = (k: number) => c.reduce((s, v, i) => { const x = (v * k) / 255; return s + (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i]! }, 0)
  let k = 1
  while (k > 0.1 && 1.05 / (lum(k) + 0.05) < 4.5) k -= 0.02
  return `rgb(${c.map(v => Math.round(v * k)).join(' ')})`
}

// --- Định dạng theo múi giờ và tiền tệ của doanh nghiệp ---
let tz = 'Asia/Ho_Chi_Minh', currency = 'VND'
export const setLocale = (c: Config) => { tz = c.timezone; currency = c.currency }
export const money = (v: number, cur = currency) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: cur }).format(v)
export const compactMoney = (v: number) =>
  currency !== 'VND' ? money(v) : v >= 1e9 ? `${(v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ` : v >= 1e6 ? `${(v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr` : money(v)
const f = (o: Intl.DateTimeFormatOptions) => (d: string | number | Date) => new Date(d).toLocaleString('vi-VN', { timeZone: tz, ...o })
export const dateTime = f({ day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
export const time = f({ hour: '2-digit', minute: '2-digit' })
export const shortDate = f({ weekday: 'short', day: '2-digit', month: '2-digit' })
/** Ngày thuần YYYY-MM-DD, không quy đổi múi giờ. */
export const plainDate = (d: string) => d.split('-').reverse().join('/')
export const daysSince = (d: string) => Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000)

const offset = (at: number) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map(x => [x.type, +x.value]))
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!) - Math.floor(at / 60_000) * 60_000
}
/** Chuyển giữa ISO và ô datetime-local theo múi giờ doanh nghiệp, không phụ thuộc máy người dùng. */
export const toLocal = (d: string | number | Date) => { const t = new Date(d).getTime(); return new Date(t + offset(t)).toISOString().slice(0, 16) }
export const fromLocal = (s: string) => { const t = Date.parse(`${s}:00Z`); return new Date(t - offset(t - offset(t))).toISOString() }
export const todayLocal = () => toLocal(Date.now()).slice(0, 10)
/** 9 giờ sáng sau n ngày, tính theo lịch địa phương. */
export const morningAfter = (n: number) => `${new Date(Date.parse(`${todayLocal()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)}T09:00`

export const ROLE: Record<string, string> = { sales: 'Nhân viên kinh doanh', lead: 'Trưởng nhóm', director: 'Giám đốc kinh doanh', admin: 'Quản trị', support: 'Hỗ trợ kỹ thuật' }
export const TASK_TYPE: Record<string, string> = { call: 'Gọi điện', meeting: 'Gặp mặt', email: 'Gửi email', quote_followup: 'Hỏi báo giá', handover: 'Bàn giao', other: 'Việc khác' }
export const ACTIVITY: Record<string, string> = { call: 'Cuộc gọi', meeting: 'Cuộc gặp', email: 'Email', note: 'Ghi chú', system: 'Hệ thống' }
export const LEAD_STATUS: Record<string, string> = { new: 'Mới', contacting: 'Đang liên hệ', qualified: 'Đủ điều kiện', disqualified: 'Đã loại' }

import { forbidden } from './errors.ts'
import { hasBusiness, isManager, type User } from './access.ts'

/**
 * Ai được gọi API nào. Đây là lớp chặn đầu tiên, chạy trước khi đọc nội dung yêu cầu.
 * Phạm vi hồ sơ (của mình, của nhóm, toàn công ty) do các hàm trong access.ts lọc tiếp.
 * API chưa có trong bảng này thì máy chủ không khởi động.
 */
const LEVEL = {
  any: () => true,
  business: hasBusiness,
  manager: (u: User) => hasBusiness(u) && isManager(u),
  admin: (u: User) => u.role === 'admin',
  /** Quản trị viên bàn giao được mà không cần xem nội dung hồ sơ. */
  handover: (u: User) => u.role === 'admin' || isManager(u),
  tags: (u: User) => u.role === 'admin' || isManager(u),
  export: (u: User) => hasBusiness(u) && u.can_export && u.role !== 'support',
  tools: (u: User) => canUseTools(u),
}
export type Level = keyof typeof LEVEL
const DENY: Partial<Record<Level, string>> = {
  business: 'Tài khoản quản trị này chưa được cấp quyền xem dữ liệu kinh doanh',
  manager: 'Chỉ quản lý được thực hiện thao tác này', admin: 'Chỉ quản trị viên được thực hiện thao tác này',
  tags: 'Chỉ quản lý được tạo và sửa nhãn', export: 'Bạn chưa được cấp quyền xuất dữ liệu',
  tools: 'Tài khoản này không dùng được kết nối công cụ AI',
}

const list = (level: Level, routes: string) => routes.trim().split(/\s*\n\s*/).map(r => [r, level] as const)
export const POLICY: ReadonlyMap<string, Level> = new Map([
  ...list('any', `
    POST /logout
    GET /me
    POST /me/password
    GET /people
    GET /notifications
    POST /notifications/read
    GET /tags
    GET /ai/status`),
  ...list('business', `
    GET /dashboard
    GET /reports
    GET /risks
    POST /risks/:id/snooze
    POST /risks/:id/feedback
    GET /today
    GET /search
    GET /duplicates
    GET /leads
    POST /leads
    GET /leads/:id
    PUT /leads/:id
    POST /leads/:id/assign
    POST /leads/:id/disqualify
    POST /leads/:id/convert
    PUT /leads/:id/tags
    PUT /leads/:id/ai-opt-out
    GET /companies
    POST /companies
    GET /companies/:id
    PUT /companies/:id
    POST /companies/:id/shares
    POST /companies/:id/contacts
    PUT /companies/:id/contacts/:contactId
    PUT /companies/:id/tags
    PUT /companies/:id/ai-opt-out
    GET /deals
    POST /deals
    GET /deals/:id
    PUT /deals/:id
    POST /deals/:id/move
    POST /deals/:id/quotes
    PUT /deals/:id/tags
    POST /tasks
    POST /activities
    POST /tasks/:id/complete
    POST /tasks/:id/reschedule
    POST /tasks/:id/cancel
    POST /files
    GET /files/:id
    GET /ai/runs
    POST /ai/runs
    GET /ai/runs/:id
    POST /ai/runs/:id/feedback
    POST /ai/runs/:id/apply`),
  ...list('manager', `
    POST /companies/:id/transfer
    POST /deals/:id/assign
    POST /deals/:id/reopen
    GET /targets
    PUT /targets
    GET /imports
    POST /imports
    GET /imports/:id
    POST /imports/:id/commit`),
  ...list('handover', 'POST /users/:id/handover'),
  ...list('tags', `
    POST /tags
    PUT /tags/:id`),
  ...list('export', 'GET /exports/:entity'),
  ...list('tools', `
    GET /me/tokens
    POST /me/tokens
    DELETE /me/tokens/:id`),
  ...list('admin', `
    GET /mcp/settings
    PUT /mcp/settings
    GET /mcp/tokens
    DELETE /mcp/tokens/:id
    GET /mcp/calls
    GET /users
    POST /users
    PUT /users/:id
    POST /users/:id/reset-password
    POST /users/:id/active
    GET /teams
    POST /teams
    PUT /teams/:id
    DELETE /teams/:id
    POST /config/preview
    PUT /config
    GET /config/versions
    POST /config/rollback
    GET /audit
    GET /system
    POST /system/jobs/:id/retry
    GET /ai/settings
    PUT /ai/settings
    POST /ai/providers
    PUT /ai/providers/:id
    DELETE /ai/providers/:id
    POST /ai/providers/:id/test
    POST /ai/models
    POST /ai/price
    GET /ai/usage`),
])

/** Quyền gọi từng công cụ đọc dành cho AI. Tài khoản hỗ trợ không dùng được công cụ nào. */
const TOOL_POLICY: ReadonlyMap<string, Level> = new Map([
  ...list('business', `
    viec_hom_nay
    tim_ho_so
    danh_sach_co_hoi
    xem_ho_so
    tong_quan
    bao_cao
    co_hoi_rui_ro`),
])
export function requireToolPolicy(name: string) {
  if (!TOOL_POLICY.has(name)) throw new Error(`Chưa khai báo quyền cho công cụ ${name} trong server/policy.ts`)
}
export const canUseTools = (u: User) => u.role !== 'support' && hasBusiness(u)
export function enforceTool(u: User, name: string) {
  const level = TOOL_POLICY.get(name)
  if (!level || !canUseTools(u) || !LEVEL[level](u)) throw forbidden(level && DENY[level])
}

const levelOf = (method: string, url: string) => POLICY.get(`${method === 'HEAD' ? 'GET' : method} ${url.replace(/^\/api/, '')}`)
/** Gọi lúc đăng ký từng API, để quên khai báo quyền là lỗi thấy ngay khi khởi động. */
export function requirePolicy(method: string, url: string) {
  if (!levelOf(method, url)) throw new Error(`Chưa khai báo quyền cho ${method} ${url} trong server/policy.ts`)
}
export function enforce(u: User, method: string, url: string) {
  const level = levelOf(method, url)
  if (!level || !LEVEL[level](u)) throw forbidden(level && DENY[level])
}

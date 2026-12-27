import { one, rows, Params, type Db } from './db.ts'
import { forbidden, invalid, notFound } from './errors.ts'

export type User = {
  id: string; email: string; name: string; role: 'sales' | 'lead' | 'director' | 'admin' | 'support'
  can_export: boolean; can_view_business: boolean; active: boolean; must_change_password: boolean
  access_expires_at: Date | null
  /** Danh sách người mà user được xem hồ sơ. null là toàn doanh nghiệp. */
  scope: string[] | null
}

const COLS = 'id,email,name,role,can_export,can_view_business,active,must_change_password,access_expires_at'

/** Chỉ trả tài khoản còn quyền truy cập. */
export async function loadUser(c: Db, id: string): Promise<User | null> {
  const u = await one(c, `select ${COLS} from users where id=$1 and active and (access_expires_at is null or access_expires_at > now())`, [id])
  if (!u) return null
  if (u.role === 'director' || u.role === 'support' || (u.role === 'admin' && u.can_view_business)) u.scope = null
  else if (u.role === 'admin') u.scope = []
  else {
    const team = u.role === 'lead'
      ? await rows(c, `select distinct m.user_id from memberships l join memberships m using (team_id) where l.user_id=$1 and l.is_lead`, [id])
      : []
    u.scope = [...new Set([id, ...team.map(t => t.user_id)])]
  }
  return u
}

export const isManager = (u: User) => u.scope === null || u.role === 'lead'
export const hasBusiness = (u: User) => u.role !== 'admin' || u.can_view_business
/** Người phụ trách nằm trong phạm vi quản lý, không tính hồ sơ được chia sẻ. */
export const inScope = (u: User, ownerId: string) => u.scope === null || u.scope.includes(ownerId)
export function requireManager(u: User) { if (!isManager(u)) throw forbidden() }
export function requireAdmin(u: User) { if (u.role !== 'admin') throw forbidden() }
export function requireBusiness(u: User) { if (!hasBusiness(u)) throw forbidden('Tài khoản quản trị này chưa được cấp quyền xem dữ liệu kinh doanh') }

// --- Điều kiện SQL theo phạm vi. Mọi truy vấn nghiệp vụ phải đi qua các hàm này. ---
export const ownerSql = (p: Params, u: User, col: string) => (u.scope === null ? 'true' : `${col} = any(${p.add(u.scope)}::uuid[])`)

const sharedSql = (p: Params, u: User, companyId: string) =>
  `exists (select 1 from company_shares sh where sh.company_id = ${companyId} and sh.user_id = ${p.add(u.id)})`

export const companySql = (p: Params, u: User, a = 'c', write = false) =>
  u.scope === null ? 'true'
    : `(${ownerSql(p, u, `${a}.owner_id`)} or ${sharedSql(p, u, `${a}.id`)}${write ? '' :
      ` or exists (select 1 from deals vd where vd.company_id = ${a}.id and (${ownerSql(p, u, 'vd.owner_id')} or vd.handover_to = ${p.add(u.id)}))`})`

export const dealSql = (p: Params, u: User, a = 'd', write = false) =>
  u.scope === null ? 'true'
    : `(${ownerSql(p, u, `${a}.owner_id`)} or ${sharedSql(p, u, `${a}.company_id`)}
       or exists (select 1 from companies vc where vc.id = ${a}.company_id and ${ownerSql(p, u, 'vc.owner_id')})${write ? '' : ` or ${a}.handover_to = ${p.add(u.id)}`})`

export const leadSql = (p: Params, u: User, a = 'l') =>
  u.scope === null ? 'true'
    : `(${ownerSql(p, u, `${a}.owner_id`)} or (${a}.owner_id is null and ${u.role === 'lead' ? 'true' : `${a}.created_by = ${p.add(u.id)}`}))`

export type ParentKind = 'lead' | 'company' | 'deal'
const TABLE = { lead: 'leads', company: 'companies', deal: 'deals' } as const

/** Nạp hồ sơ kèm kiểm tra quyền; ngoài phạm vi trả 404 để không lộ sự tồn tại. */
export async function load(c: Db, u: User, kind: ParentKind, id: string, opt: { write?: boolean; lock?: boolean } = {}) {
  requireBusiness(u)
  const p = new Params()
  const where = `x.id = ${p.add(id)} and ` +
    (kind === 'lead' ? leadSql(p, u, 'x') : kind === 'company' ? companySql(p, u, 'x', opt.write) : dealSql(p, u, 'x', opt.write))
  const r = await one(c, `select x.* from ${TABLE[kind]} x where ${where}${opt.lock ? ' for update of x' : ''}`, p.values)
  if (!r) throw notFound()
  return r
}

export type Parent = { lead_id?: string | null; company_id?: string | null; deal_id?: string | null }
export const parentOf = (p: Parent): [ParentKind, string] | null =>
  p.deal_id ? ['deal', p.deal_id] : p.lead_id ? ['lead', p.lead_id] : p.company_id ? ['company', p.company_id] : null

export async function canSee(c: Db, u: User, parent: Parent) {
  const x = parentOf(parent)
  if (!x) return true
  try { await load(c, u, ...x); return true } catch { return false }
}

/** Người nhận hồ sơ phải đang hoạt động, làm nghiệp vụ và nằm trong phạm vi của người giao. */
export async function assignable(c: Db, u: User, targetId: string) {
  const t = await loadUser(c, targetId)
  if (!t || t.role === 'support' || !hasBusiness(t)) throw invalid('Người nhận không hoạt động hoặc không phụ trách kinh doanh')
  if (targetId !== u.id && !(isManager(u) && (u.scope === null || u.scope.includes(targetId))))
    throw forbidden('Bạn chỉ có thể giao hồ sơ cho người trong nhóm mình phụ trách')
  return t
}

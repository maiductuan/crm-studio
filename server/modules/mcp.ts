import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createMcpHandler, McpServer, type CallToolResult } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { env, VERSION } from '../config.ts'
import { one, pool, rows, tx } from '../db.ts'
import { AppError, conflict, invalid, notFound } from '../errors.ts'
import { hasBusiness, loadUser, requireAdmin } from '../access.ts'
import { audit } from '../domain.ts'
import { idOf, mutate, parse, required, version } from '../http.ts'
import { randomToken, sha256, verifyPassword } from '../lib/password.ts'
import { canUseTools, requireToolPolicy } from '../policy.ts'
import { getConfig } from '../settings.ts'
import { INSTRUCTIONS, runTool, TOOLS } from '../tools.ts'
import { limiter } from './auth.ts'

const PREFIX = 'crm_pat_', MAX_TOKENS = 5
export const CALLS_PER_MINUTE = 60
const LIVE = 't.revoked_at is null and t.expires_at > now()'

// --- Giới hạn và nhật ký ---
type Caller = { userId: string; tokenId: string }
const windows = new Map<string, { n: number; until: number }>()
/** Số lượt trong phút hiện tại, tính cả lượt này. Giữ trong bộ nhớ của tiến trình web. */
function hit(tokenId: string) {
  const now = Date.now()
  if (windows.size > 5000) for (const [k, w] of windows) if (w.until < now) windows.delete(k)
  let w = windows.get(tokenId)
  if (!w || w.until < now) windows.set(tokenId, (w = { n: 0, until: now + 60_000 }))
  return ++w.n
}
type Log = { tool: string; status: 'ok' | 'invalid' | 'limited' | 'error'; ms: number; rows?: number; ids?: string[] }
const record = (c: any, who: Caller, l: Log) =>
  c.query('insert into mcp_calls(user_id,token_id,tool,status,row_count,record_ids,ms) values ($1,$2,$3,$4,$5,$6,$7)', [who.userId, who.tokenId, l.tool, l.status, l.rows ?? 0, l.ids ?? [], l.ms])

async function rowsToday(c: any, userId: string) {
  const { data: cfg } = await getConfig(c)
  return one(c, `select s.daily_rows_per_user max, (select coalesce(sum(row_count),0) from mcp_calls where user_id=$1 and at >= (date_trunc('day', now() at time zone $2::text) at time zone $2::text)) used from mcp_settings s`, [userId, cfg.timezone])
}
const dailyLimit = (max: number, used: number) => new AppError(429, 'limited', `Đã dùng ${used} trong ${max} dòng hồ sơ được đọc hôm nay qua công cụ AI. Hãy thử lại vào ngày mai, lọc hẹp hơn hoặc nhờ quản trị viên nâng giới hạn.`)

async function call(who: Caller, name: string, args: unknown): Promise<CallToolResult> {
  const start = Date.now(), ms = () => Date.now() - start
  const n = hit(who.tokenId)
  try {
    if (n > CALLS_PER_MINUTE) throw new AppError(429, 'limited', `Đã quá ${CALLS_PER_MINUTE} lượt gọi mỗi phút. Hãy đợi một phút rồi thử lại.`)
    const quota = await rowsToday(pool, who.userId)
    if (quota.used >= quota.max) throw dailyLimit(quota.max, quota.used)
    const r = await runTool(who.userId, name, args)
    // Ghi sổ và kiểm tra trong cùng một khóa, để nhiều lượt gọi cùng lúc không vượt giới hạn ngày.
    await tx(async c => {
      await c.query('select pg_advisory_xact_lock(727003, hashtext($1))', [who.userId])
      const q = await rowsToday(c, who.userId)
      if (r.rows && q.used + r.rows > q.max) throw dailyLimit(q.max, q.used)
      await record(c, who, { tool: name, status: 'ok', rows: r.rows, ids: r.ids, ms: ms() })
    })
    return { content: [{ type: 'text', text: JSON.stringify(r.data) }], structuredContent: r.data }
  } catch (e) {
    const known = e instanceof AppError, status = !known ? 'error' : e.code === 'limited' ? 'limited' : 'invalid'
    if (!known) console.error(`MCP ${name}:`, e)
    // Vượt giới hạn phút chỉ ghi lần đầu, để vòng lặp gọi liên tục không làm đầy nhật ký.
    if (n <= CALLS_PER_MINUTE + 1) await record(pool, who, { tool: name, status, ms: ms() })
    return { isError: true, content: [{ type: 'text', text: known ? e.message : 'Máy chủ CRM gặp lỗi. Hãy thử lại sau.' }] }
  }
}

// --- Cổng MCP ---
function buildServer(who: Caller) {
  const s = new McpServer({ name: 'crm-studio', title: 'CRM Studio', version: VERSION }, { instructions: INSTRUCTIONS })
  for (const t of TOOLS) {
    const shape = t.input['~standard']
    s.registerTool(t.name, {
      title: t.title, description: t.description, outputSchema: t.output.extend({ luu_y: z.string() }),
      // Để runTool tự kiểm tra tham số: lỗi có tiếng Việt và lượt gọi sai vẫn vào nhật ký.
      inputSchema: { '~standard': { ...shape, jsonSchema: shape.jsonSchema, validate: (value: unknown) => ({ value }) } } as typeof t.input,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, (args: unknown) => call(who, t.name, args))
  }
  return s
}

const DENIED = 'Mã truy cập không dùng được hoặc cổng MCP đang tắt. Xem mục Kết nối công cụ AI trong CRM.'
/** Mọi lý do từ chối đều trả cùng một câu, để người lạ không dò được mã nào từng tồn tại. */
async function authenticate(req: FastifyRequest): Promise<Caller | null> {
  const token = /^Bearer (crm_pat_[\w-]{43})$/i.exec(req.headers.authorization ?? '')?.[1]
  if (!token) return null
  const t = await one(pool, `select t.id, t.user_id, t.last_used_at from api_tokens t, mcp_settings s where s.enabled and t.token_hash=$1 and ${LIVE}`, [sha256(token)])
  const u = t && (await loadUser(pool, t.user_id))
  if (!u || u.must_change_password || !canUseTools(u)) return null
  if (!t.last_used_at || Date.now() - t.last_used_at.getTime() > 60_000) await pool.query('update api_tokens set last_used_at=now() where id=$1', [t.id])
  return { userId: u.id, tokenId: t.id }
}

export function mcpGateway(app: FastifyInstance) {
  for (const t of TOOLS) requireToolPolicy(t.name)
  const own = new URL(env.appUrl).origin
  const handler = createMcpHandler(ctx => buildServer(ctx.authInfo!.extra as Caller), { maxSubscriptions: 0, onerror: e => { if (env.production) console.error('MCP:', e.message) } })
  app.addHook('onClose', () => handler.close())
  app.post('/mcp', { bodyLimit: 256 * 1024 }, async (req, reply) => {
    reply.header('cache-control', 'no-store')
    if (req.headers.origin && req.headers.origin !== own) return reply.code(403).send({ code: 'forbidden', message: 'Nguồn gọi không được phép' })
    const who = await authenticate(req)
    if (!who) return reply.code(401).header('www-authenticate', 'Bearer realm="CRM Studio"').send({ code: 'unauthenticated', message: DENIED })
    const headers = new Headers()
    // Không chuyển mã truy cập và cookie vào thư viện.
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string' && !['authorization', 'cookie', 'content-length', 'transfer-encoding', 'connection'].includes(k)) headers.set(k, v)
    const res = await handler.fetch(new Request(`${own}/mcp`, { method: 'POST', headers, body: JSON.stringify(req.body ?? null) }), { parsedBody: req.body, authInfo: { token: '', clientId: who.tokenId, scopes: [], extra: who } })
    reply.code(res.status)
    res.headers.forEach((v, k) => { if (k !== 'cache-control') reply.header(k, v) })
    // Semgrep lo XSS vì trả thẳng nội dung. Ở đây chỉ có JSON hoặc luồng sự kiện cho công cụ AI, không phải HTML;
    // app.ts đã gửi nosniff và CSP, và trình duyệt không tự gắn được mã truy cập vào header.
    // nosemgrep: javascript.express.security.audit.xss.direct-response-write.direct-response-write
    return reply.send(res.body ? Buffer.from(await res.arrayBuffer()) : undefined)
  })
  app.route({ method: ['GET', 'DELETE'], url: '/mcp', handler: async (_req, reply) => reply.code(405).header('allow', 'POST').send({ code: 'bad_request', message: 'Cổng MCP chỉ nhận POST' }) })
  // Công cụ AI dò các địa chỉ này để tìm OAuth; phải trả 404 thay vì trang giao diện.
  app.get('/.well-known/*', async (_req, reply) => reply.code(404).send({ code: 'not_found', message: 'Không tìm thấy' }))
}

// --- Mã truy cập và cài đặt ---
const tries = limiter()
export function mcpRoutes(app: FastifyInstance) {
  app.get('/me/tokens', async req => ({
    enabled: (await one(pool, 'select enabled from mcp_settings')).enabled, max: MAX_TOKENS,
    items: await rows(pool, `select t.id, t.name, t.hint, t.created_at, t.expires_at, t.last_used_at from api_tokens t where t.user_id=$1 and ${LIVE} order by t.created_at desc`, [req.user.id]),
  }))
  app.post('/me/tokens', async req => {
    const u = req.user, b = parse(z.object({ name: required('tên kết nối', 60), days: z.union([z.literal(30), z.literal(90)], 'Thời hạn là 30 hoặc 90 ngày'), password: required('mật khẩu') }), req.body)
    if (tries.blocked(u.id, 8)) throw new AppError(429, 'rate_limited', 'Bạn đã thử quá nhiều lần. Hãy đợi 15 phút rồi thử lại.')
    if (!(await verifyPassword(b.password, (await one(pool, 'select password_hash from users where id=$1', [u.id])).password_hash))) { tries.fail(u.id); throw invalid('Mật khẩu không đúng') }
    tries.clear(u.id)
    const token = PREFIX + randomToken()
    // Không đi qua mutate: mã truy cập không được lưu lại trong bảng chống gửi lặp.
    return tx(async c => {
      await c.query('select 1 from users where id=$1 for update', [u.id])
      if (!(await one(c, 'select enabled from mcp_settings')).enabled) throw invalid('Quản trị viên chưa bật kết nối công cụ AI')
      if ((await one(c, `select count(*) n from api_tokens t where t.user_id=$1 and ${LIVE}`, [u.id])).n >= MAX_TOKENS) throw invalid(`Mỗi người có tối đa ${MAX_TOKENS} kết nối. Hãy thu hồi một kết nối cũ trước.`)
      const t = await one(c, `insert into api_tokens(user_id,name,token_hash,hint,expires_at) values ($1,$2,$3,$4,now() + make_interval(days => $5)) returning id, expires_at`, [u.id, b.name, sha256(token), token.slice(-4), b.days])
      await audit(c, u.id, 'create', 'api_token', t.id, { name: b.name, days: b.days })
      return { ...t, token }
    })
  })
  const revoke = (mine: boolean) => (req: any) => mutate(req, async c => {
    const id = idOf(req), t = await one(c, `update api_tokens t set revoked_at=now(), revoked_by=$2 where t.id=$1 and ${LIVE}${mine ? ' and t.user_id=$2' : ''} returning t.name, t.user_id`, [id, req.user.id])
    if (!t) throw notFound()
    await audit(c, req.user.id, 'revoke', 'api_token', id, { name: t.name, user: t.user_id })
  })
  app.delete('/me/tokens/:id', revoke(true))

  app.get('/mcp/settings', async req => {
    requireAdmin(req.user)
    return one(pool, 'select enabled, daily_rows_per_user, acknowledged_at, version from mcp_settings')
  })
  app.put('/mcp/settings', async req => {
    requireAdmin(req.user)
    const b = parse(z.object({ enabled: z.boolean(), daily_rows_per_user: z.int('Giới hạn phải là số nguyên').min(20, 'Giới hạn từ 20 dòng').max(5000, 'Giới hạn tới 5.000 dòng'), acknowledge: z.boolean().default(false), version }), req.body)
    return mutate(req, async c => {
      const s = await one(c, 'select * from mcp_settings for update')
      if (s.version !== b.version) throw conflict('Cài đặt vừa được người khác thay đổi. Hãy tải lại trang.')
      // Mỗi lần bật lại phải xác nhận lại.
      if (b.enabled && !s.enabled && !b.acknowledge) throw invalid('Hãy xác nhận đã rà soát việc dữ liệu khách hàng được đọc từ công cụ AI của nhân viên')
      const fresh = b.enabled && !s.enabled
      await c.query(`update mcp_settings set enabled=$1, daily_rows_per_user=$2, acknowledged_by=case when $3 then $4::uuid else acknowledged_by end, acknowledged_at=case when $3 then now() else acknowledged_at end, version=version+1, updated_at=now()`, [b.enabled, b.daily_rows_per_user, fresh, req.user.id])
      await audit(c, req.user.id, 'update', 'mcp_settings', null, { enabled: b.enabled, daily_rows_per_user: b.daily_rows_per_user, acknowledge: fresh })
    })
  })
  app.get('/mcp/tokens', async req => {
    requireAdmin(req.user)
    return rows(pool, `select t.id, t.name, t.hint, t.created_at, t.expires_at, t.last_used_at, u.name user_name from api_tokens t join users u on u.id=t.user_id where ${LIVE} order by u.name, t.created_at`)
  })
  app.delete('/mcp/tokens/:id', async req => { requireAdmin(req.user); return revoke(false)(req) })
  app.get('/mcp/calls', async req => {
    requireAdmin(req.user)
    const q = parse(z.object({ offset: z.coerce.number().int().min(0).default(0) }), req.query)
    const list = await rows(pool, `select l.id, l.tool, l.status, l.row_count, l.record_ids, l.ms, l.at, u.name user_name, t.name token_name from mcp_calls l join users u on u.id=l.user_id left join api_tokens t on t.id=l.token_id order by l.at desc, l.id limit 50 offset $1`, [q.offset])
    const total = (await one(pool, 'select count(*) n from mcp_calls')).n
    // Quản trị viên không có quyền kinh doanh thấy ai đọc bao nhiêu, không thấy mã hồ sơ.
    return { total, items: hasBusiness(req.user) ? list : list.map(l => ({ ...l, record_ids: [] })) }
  })
}

import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { env, secureCookies } from './config.ts'
import { one, pool } from './db.ts'
import { AppError, forbidden } from './errors.ts'
import { loadUser } from './access.ts'
import { audit } from './domain.ts'
import { sha256 } from './lib/password.ts'
import { authRoutes, COOKIE } from './modules/auth.ts'
import { adminRoutes } from './modules/admin.ts'
import { customerRoutes } from './modules/customers.ts'
import { leadRoutes } from './modules/leads.ts'
import { dealRoutes } from './modules/deals.ts'
import { taskRoutes } from './modules/tasks.ts'
import { reportRoutes } from './modules/reports.ts'
import { dashboardRoutes } from './modules/dashboard.ts'
import { importRoutes } from './modules/imports.ts'
import { fileRoutes } from './modules/files.ts'
import { tagRoutes } from './modules/tags.ts'
import { aiRoutes } from './modules/ai.ts'
import { targetRoutes } from './modules/targets.ts'
import { riskRoutes } from './modules/risks.ts'
import { mcpGateway, mcpRoutes } from './modules/mcp.ts'
import { enforce, requirePolicy } from './policy.ts'

declare module 'fastify' { interface FastifyContextConfig { public?: boolean } }

const PASSWORD_FLOW = ['/api/me', '/api/me/password', '/api/logout']

export async function buildApp() {
  const app = Fastify({ logger: env.production ? { level: 'warn' } : false, trustProxy: env.trustProxy, bodyLimit: 10 * 1024 * 1024 })
  await app.register(cookie)
  await app.register(multipart, { limits: { fileSize: 20 * 1024 * 1024, files: 1 } })

  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'same-origin').header('x-frame-options', 'DENY')
      .header('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
    if (secureCookies) reply.header('strict-transport-security', 'max-age=31536000')
  })

  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof AppError) return reply.code(err.status).send({ code: err.code, message: err.message, ...err.extra })
    if (err.code === '23505') return reply.code(409).send({ code: 'duplicate', message: 'Dữ liệu này đã tồn tại' })
    if (err.code === '23503') return reply.code(422).send({ code: 'invalid', message: 'Dữ liệu liên quan không tồn tại' })
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ code: 'bad_request', message: err.statusCode === 413 ? 'Dữ liệu gửi lên quá lớn' : 'Yêu cầu không hợp lệ' })
    console.error(`${req.method} ${req.routeOptions.url}:`, err)
    return reply.code(500).send({ code: 'error', message: 'Máy chủ gặp lỗi. Hãy thử lại, nếu vẫn lỗi hãy báo quản trị viên.' })
  })

  await app.register(async api => {
    api.addHook('onRoute', r => { if (!(r.config as any)?.public) for (const m of [r.method].flat()) requirePolicy(m, r.url) })
    api.addHook('onSend', async (_req, reply) => { if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store') })
    api.addHook('preHandler', async req => {
      const read = req.method === 'GET' || req.method === 'HEAD'
      // Trang khác nguồn không gửi được header riêng khi chưa qua CORS, nên đây là lớp chặn CSRF bên cạnh cookie SameSite=Strict.
      if (!read && req.headers['x-crm-client'] !== '1') throw forbidden('Thiếu header x-crm-client')
      if (req.routeOptions.config.public) return
      const hash = sha256(req.cookies[COOKIE] ?? '')
      const s = await one(pool, 'select user_id from sessions where token_hash=$1 and expires_at > now()', [hash])
      const user = s && (await loadUser(pool, s.user_id))
      if (!user) throw new AppError(401, 'unauthenticated', 'Phiên đăng nhập đã hết hạn')
      req.user = user
      req.sessionHash = hash
      const inFlow = PASSWORD_FLOW.includes(req.routeOptions.url!)
      if (user.must_change_password && !inFlow) throw new AppError(403, 'must_change_password', 'Hãy đổi mật khẩu trước khi tiếp tục')
      // Địa chỉ không tồn tại đi tiếp để nhận lỗi 404.
      if (!req.is404) enforce(user, req.method, req.routeOptions.url!)
      if (user.role === 'support') {
        if (!read && !inFlow && req.routeOptions.url !== '/api/notifications/read') throw forbidden('Tài khoản hỗ trợ chỉ được xem')
        if (!inFlow && !req.routeOptions.url!.startsWith('/api/notifications')) await audit(pool, user.id, 'support_access', 'request', null, { path: req.url })
      }
    })
    api.get('/health', { config: { public: true } }, async () => { await pool.query('select 1'); return { ok: true } })
    for (const r of [authRoutes, adminRoutes, customerRoutes, leadRoutes, dealRoutes, taskRoutes, reportRoutes, dashboardRoutes, importRoutes, fileRoutes, tagRoutes, aiRoutes, targetRoutes, riskRoutes, mcpRoutes]) r(api as any)
    api.setNotFoundHandler(async () => { throw new AppError(404, 'not_found', 'Không có địa chỉ API này') })
  }, { prefix: '/api' })

  // Cổng cho công cụ AI nằm ngoài /api: chỉ nhận mã truy cập qua header, không nhận cookie đăng nhập.
  mcpGateway(app)

  const dist = fileURLToPath(new URL('../web/dist', import.meta.url))
  if (existsSync(dist)) {
    await app.register(fastifyStatic, { root: dist, wildcard: false, cacheControl: false, setHeaders: (res, path) => { res.header('cache-control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache') } })
    app.setNotFoundHandler((req, reply) => (req.method === 'GET' && !req.url.startsWith('/assets/') ? reply.sendFile('index.html') : reply.code(404).send({ code: 'not_found', message: 'Không tìm thấy' })))
  }
  return app
}

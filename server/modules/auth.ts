import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { one, pool, tx } from '../db.ts'
import { secureCookies, VERSION } from '../config.ts'
import { AppError, invalid } from '../errors.ts'
import { DUMMY_HASH, hashPassword, randomToken, sha256, verifyPassword } from '../lib/password.ts'
import { hasBusiness, isManager, loadUser } from '../access.ts'
import { audit, revokeTokens } from '../domain.ts'
import { getConfig } from '../settings.ts'
import { parse } from '../http.ts'

export const COOKIE = secureCookies ? '__Host-crm' : 'crm'
const DAYS = 7
const cookieOpts = { path: '/', httpOnly: true, sameSite: 'strict' as const, secure: secureCookies }

export const newPassword = z.string().min(10, 'Mật khẩu cần ít nhất 10 ký tự').max(200)

const WINDOW = 15 * 60_000
/** Đếm số lần nhập sai trong 15 phút, giữ trong bộ nhớ của tiến trình web. */
export function limiter() {
  const failures = new Map<string, { n: number; until: number }>()
  return {
    blocked(key: string, max: number) {
      const f = failures.get(key)
      if (f && f.until < Date.now()) { failures.delete(key); return false }
      return !!f && f.n >= max
    },
    fail(key: string) {
      if (failures.size > 10_000) for (const [k, f] of failures) if (f.until < Date.now()) failures.delete(k)
      failures.set(key, { n: (failures.get(key)?.n ?? 0) + 1, until: Date.now() + WINDOW })
    },
    clear(key: string) { failures.delete(key) },
  }
}
// Giới hạn đăng nhập sai theo email và theo IP.
const { blocked, fail, clear } = limiter()

export function authRoutes(app: FastifyInstance) {
  app.post('/login', { config: { public: true } }, async (req, reply) => {
    const b = parse(z.object({ email: z.string().max(200), password: z.string().max(200) }), req.body)
    const mail = b.email.trim().toLowerCase(), byMail = `m:${mail}`, byIp = `i:${req.ip}`
    if (blocked(byMail, 8) || blocked(byIp, 40)) throw new AppError(429, 'rate_limited', 'Bạn đã thử quá nhiều lần. Hãy đợi 15 phút rồi thử lại.')
    const row = await one(pool, 'select id, password_hash from users where lower(email)=$1', [mail])
    const good = await verifyPassword(b.password, row?.password_hash ?? DUMMY_HASH)
    const user = row && good ? await loadUser(pool, row.id) : null
    if (!user) {
      fail(byMail); fail(byIp)
      throw new AppError(401, 'bad_login', 'Email hoặc mật khẩu không đúng')
    }
    clear(byMail)
    const token = randomToken()
    await pool.query('insert into sessions(token_hash,user_id,expires_at) values ($1,$2, now() + make_interval(days => $3))', [sha256(token), user.id, DAYS])
    await audit(pool, user.id, 'login', 'user', user.id)
    reply.setCookie(COOKIE, token, { ...cookieOpts, maxAge: DAYS * 86_400 })
    return { ok: true }
  })

  app.post('/logout', async (req, reply) => {
    await pool.query('delete from sessions where token_hash=$1', [req.sessionHash])
    reply.clearCookie(COOKIE, cookieOpts)
    return { ok: true }
  })

  app.get('/me', async req => {
    const { scope, ...user } = req.user
    const cfg = await getConfig(pool)
    return { user: { ...user, is_manager: isManager(req.user), has_business: hasBusiness(req.user) }, config: cfg.data, configVersion: cfg.version, version: VERSION }
  })

  app.post('/me/password', async req => {
    const b = parse(z.object({ current: z.string().max(200), next: newPassword }), req.body)
    const row = await one(pool, 'select password_hash from users where id=$1', [req.user.id])
    if (!(await verifyPassword(b.current, row.password_hash))) throw invalid('Mật khẩu hiện tại không đúng')
    if (b.current === b.next) throw invalid('Mật khẩu mới phải khác mật khẩu hiện tại')
    const hash = await hashPassword(b.next)
    await tx(async c => {
      await c.query('update users set password_hash=$2, must_change_password=false where id=$1', [req.user.id, hash])
      await c.query('delete from sessions where user_id=$1 and token_hash<>$2', [req.user.id, req.sessionHash])
      await revokeTokens(c, req.user.id, req.user.id)
      await audit(c, req.user.id, 'password_change', 'user', req.user.id)
    })
    return { ok: true }
  })
}

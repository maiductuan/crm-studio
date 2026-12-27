import { randomUUID } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'

export async function createDb() {
  const base = process.env.TEST_PG_URL
  if (!base) throw new Error('Hãy chạy bằng: npm test')
  const name = `t_${randomUUID().replaceAll('-', '')}`, c = new pg.Client(`${base}postgres`)
  await c.connect()
  await c.query(`create database ${name}`)
  await c.end()
  return base + name
}

export async function setup() {
  process.env.DATABASE_URL = await createDb()
  process.env.FILES_DIR = mkdtempSync(join(tmpdir(), 'crm-files-'))
  const db = await import('../server/db.ts'), settings = await import('../server/settings.ts')
  const { buildApp } = await import('../server/app.ts'), jobs = await import('../server/jobs.ts')
  const { hashPassword } = await import('../server/lib/password.ts')
  await db.migrate()
  await db.tx(c => settings.applyConfig(c, settings.defaultConfig, null, 'test'))
  const app = await buildApp()
  const password = randomUUID(), hash = await hashPassword(password)

  const call = async (cookie: string, method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await app.inject({ method: method as any, url: `/api${url}`, payload: body as any, headers: { 'x-crm-client': '1', cookie, ...headers } })
    let json: any = null
    try { json = r.json() } catch { /* CSV hoặc tệp */ }
    return { status: r.statusCode, body: json, text: r.body, headers: r.headers }
  }
  const login = async (email: string, pw = password) => {
    const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email, password: pw }, headers: { 'x-crm-client': '1' } })
    if (r.statusCode !== 200) throw new Error(r.body)
    const c = r.cookies[0]!
    return `${c.name}=${c.value}`
  }
  const user = async (key: string, role: string, extra: Record<string, unknown> = {}) => {
    const f: Record<string, unknown> = { email: `${key}@test.example`, name: key, role, password_hash: hash, must_change_password: false, ...extra }
    const k = Object.keys(f)
    const { id } = await db.one(db.pool, `insert into users(${k}) values (${k.map((_, i) => `$${i + 1}`)}) returning id`, Object.values(f))
    const cookie = await login(f.email as string)
    const api = (method: string, url: string, body?: unknown, headers?: Record<string, string>) => call(cookie, method, url, body, headers)
    const ok = async (method: string, url: string, body?: unknown, headers?: Record<string, string>) => {
      const r = await api(method, url, body, headers)
      if (r.status !== 200) throw new Error(`${method} ${url} → ${r.status} ${r.text}`)
      return r.body
    }
    return { id, cookie, api, ok }
  }
  const team = async (name: string, lead: string, members: string[]) => {
    const t = await db.one(db.pool, 'insert into teams(name) values ($1) returning id', [name])
    for (const [id, l] of [[lead, true], ...members.map(m => [m, false])]) await db.pool.query('insert into memberships values ($1,$2,$3)', [t.id, id, l])
  }
  const tick = async () => { await jobs.schedulerTick(); await jobs.drainJobs() }
  return { app, ...db, ...settings, user, team, tick, login, password, close: async () => { await app.close(); await db.pool.end() } }
}
export const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString()

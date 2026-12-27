/** Chạy toàn bộ hệ thống trên máy cá nhân: PostgreSQL, web, worker, scheduler và Vite. */
import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import pg from 'pg'
import { startPg } from './pg.ts'

if (existsSync('.env')) process.loadEnvFile('.env')
let stopPg = async () => {}
if (!process.env.DATABASE_URL) {
  const url = 'postgres://crm:crm@127.0.0.1:54329/'
  // Lần chạy trước bị tắt đột ngột có thể để PostgreSQL còn chạy; khi đó dùng lại.
  const probe = new pg.Client(`${url}postgres`)
  const running = await probe.connect().then(() => probe.end().then(() => true), () => false)
  if (!running) {
    const { db } = await startPg(resolve('.data/pg'), 54329, { persistent: true })
    stopPg = () => db.stop()
  }
  process.env.DATABASE_URL = `${url}crm`
  const c = new pg.Client(`${url}postgres`)
  await c.connect()
  if (!(await c.query(`select 1 from pg_database where datname='crm'`)).rowCount) await c.query('create database crm')
  await c.end()
}
// Khóa mã hóa API key của AI cho máy phát triển, sinh một lần và giữ ngoài Git.
if (!process.env.AI_SECRET) {
  if (!existsSync('.data/ai-secret')) { mkdirSync('.data', { recursive: true }); writeFileSync('.data/ai-secret', randomBytes(32).toString('hex'), { mode: 0o600 }) }
  process.env.AI_SECRET = readFileSync('.data/ai-secret', 'utf8').trim()
}
// Không dùng PORT vì công cụ bên ngoài thường đặt biến này cho Vite.
const env = { ...process.env, PORT: process.env.API_PORT ?? '3000' }
const node = (...args: string[]) => spawn(process.execPath, args, { stdio: 'inherit', env })
const wait = (p: ChildProcess) => new Promise<void>((ok, bad) => p.on('exit', code => (code ? bad(new Error(`Thoát với mã ${code}`)) : ok())))
await wait(node('server/cli/migrate.ts'))
if (process.argv.includes('--seed')) await wait(node('server/cli/seed-demo.ts'))
const kids = [node('--watch-path=server', 'server/web.ts'), node('--watch-path=server', 'server/worker.ts'), node('--watch-path=server', 'server/scheduler.ts'), node('node_modules/vite/bin/vite.js', 'web')]
let closing = false
const stop = async () => {
  if (closing) return
  closing = true
  kids.forEach(k => k.kill())
  await stopPg()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

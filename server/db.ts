import pg from 'pg'
import { readdir, readFile } from 'node:fs/promises'
import { env } from './config.ts'

pg.types.setTypeParser(1700, Number) // numeric
pg.types.setTypeParser(20, Number) // bigint
pg.types.setTypeParser(1082, v => v) // date giữ dạng YYYY-MM-DD

export type Db = pg.PoolClient | pg.Pool
export const pool = new pg.Pool({ connectionString: env.databaseUrl, max: 10 })
pool.on('error', e => console.error('PostgreSQL:', e.message))

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect()
  try {
    await c.query('begin')
    const r = await fn(c)
    await c.query('commit')
    return r
  } catch (e) {
    await c.query('rollback').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

export const rows = async (c: Db, sql: string, params: unknown[] = []): Promise<any[]> => (await c.query(sql, params)).rows
export const one = async (c: Db, sql: string, params: unknown[] = []): Promise<any> => (await c.query(sql, params)).rows[0]

/** Gom tham số khi ghép câu SQL động: p.add(giá_trị) trả về $1, $2... */
export class Params {
  values: unknown[] = []
  add = (v: unknown) => `$${this.values.push(v)}`
}

const dir = new URL('./migrations/', import.meta.url)
export const migrationNames = async () => (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()

/** Chạy các migration còn thiếu, tùy chọn dừng ở một phiên bản (dùng khi phục hồi bản sao lưu cũ). */
export async function migrate(upTo?: string) {
  const c = await pool.connect()
  const applied: string[] = []
  try {
    await c.query(`select pg_advisory_lock(727001)`)
    await c.query(`create table if not exists schema_migrations (name text primary key, at timestamptz not null default now())`)
    const done = new Set((await c.query('select name from schema_migrations')).rows.map(r => r.name))
    for (const name of await migrationNames()) {
      if (upTo && name > upTo) break
      if (done.has(name)) continue
      await c.query('begin')
      try {
        await c.query(await readFile(new URL(name, dir), 'utf8'))
        await c.query('insert into schema_migrations(name) values ($1)', [name])
        await c.query('commit')
      } catch (e) {
        await c.query('rollback')
        throw new Error(`Migration ${name} lỗi: ${(e as Error).message}`)
      }
      applied.push(name)
    }
  } finally {
    await c.query('select pg_advisory_unlock(727001)').catch(() => {})
    c.release()
  }
  return applied
}

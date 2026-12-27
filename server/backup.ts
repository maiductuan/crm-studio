import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import { finished, pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'
import { once } from 'node:events'
import { join } from 'node:path'
import pg from 'pg'
import { env, VERSION } from './config.ts'
import { migrate, one, pool, rows, tx } from './db.ts'

/** Dữ liệu tạm hoặc phụ thuộc máy chủ, không mang sang bản phục hồi. Mã truy cập bị bỏ qua để phục hồi không làm sống lại mã đã thu hồi. */
const SKIP = ['schema_migrations', 'sessions', 'idempotency_keys', 'heartbeats', 'api_tokens']
const listTables = async (c: any): Promise<string[]> =>
  (await rows(c, `select tablename t from pg_tables where schemaname='public' order by 1`)).map(r => r.t).filter(t => !SKIP.includes(t))

async function sha(path: string) {
  const h = createHash('sha256')
  await pipeline(createReadStream(path), h)
  return h.digest('hex')
}

type Manifest = { app: string; schema: string; created_at: string; data_sha256: string; tables: Record<string, number>; files: { id: string; size: number; sha256: string }[] }

/** Sao lưu cơ sở dữ liệu tại một thời điểm nhất quán cùng các tệp đính kèm vào một thư mục mới. */
export async function backup(dir: string): Promise<Manifest> {
  await mkdir(dir, { recursive: true })
  if ((await readdir(dir)).length) throw new Error(`Thư mục ${dir} không trống`)
  await mkdir(join(dir, 'files'))
  const c = await pool.connect()
  const tables: Record<string, number> = {}, files: Manifest['files'] = []
  let schema: string
  try {
    await c.query('begin isolation level repeatable read read only')
    schema = (await one(c, 'select max(name) v from schema_migrations')).v
    const gz = createGzip(), out = createWriteStream(join(dir, 'data.ndjson.gz'))
    const piped = pipeline(gz, out)
    for (const t of await listTables(c)) {
      tables[t] = 0
      await c.query(`declare cur no scroll cursor for select row_to_json(x)::text j from ${pg.escapeIdentifier(t)} x`)
      for (;;) {
        const chunk = await rows(c, 'fetch 1000 from cur')
        if (!chunk.length) break
        tables[t] += chunk.length
        if (!gz.write(chunk.map(r => `${JSON.stringify(t)}\t${r.j}\n`).join(''))) await once(gz, 'drain')
      }
      await c.query('close cur')
    }
    gz.end()
    await piped
    for (const f of await rows(c, 'select id from attachments')) {
      const to = join(dir, 'files', f.id)
      await copyFile(join(env.filesDir, f.id), to)
      files.push({ id: f.id, size: (await stat(to)).size, sha256: await sha(to) })
    }
    await c.query('commit')
  } catch (e) { await c.query('rollback').catch(() => {}); throw e } finally { c.release() }
  const m: Manifest = { app: VERSION, schema, created_at: new Date().toISOString(), data_sha256: await sha(join(dir, 'data.ndjson.gz')), tables, files }
  await writeFile(join(dir, 'manifest.json'), JSON.stringify(m, null, 2))
  return m
}

/** Phục hồi vào cơ sở dữ liệu trống, đối chiếu số dòng và mã kiểm tra, sau đó nâng lược đồ lên bản hiện tại. */
export async function restore(dir: string): Promise<Manifest> {
  const m: Manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
  if ((await sha(join(dir, 'data.ndjson.gz'))) !== m.data_sha256) throw new Error('Tệp dữ liệu sao lưu bị hỏng')
  for (const f of m.files) if ((await sha(join(dir, 'files', f.id))) !== f.sha256) throw new Error(`Tệp đính kèm ${f.id} bị hỏng`)
  await migrate(m.schema)
  if ((await one(pool, 'select max(name) v from schema_migrations')).v !== m.schema) throw new Error(`Bản sao lưu dùng lược đồ ${m.schema}, khác cơ sở dữ liệu đích. Hãy dùng cơ sở dữ liệu mới và phiên bản ứng dụng bằng hoặc mới hơn ${m.app}.`)
  await tx(async c => {
    if (await one(c, 'select 1 from users limit 1')) throw new Error('Cơ sở dữ liệu đích đã có người dùng. Chỉ phục hồi vào cơ sở dữ liệu trống.')
    await c.query('set constraints all deferred')
    const known = await listTables(c)
    for (const t of known) await c.query(`delete from ${pg.escapeIdentifier(t)}`)
    let cur = '', batch: string[] = []
    const flush = async () => {
      if (!batch.length) return
      if (!known.includes(cur)) throw new Error(`Bảng lạ trong bản sao lưu: ${cur}`)
      const id = pg.escapeIdentifier(cur)
      await c.query(`insert into ${id} select * from json_populate_recordset(null::${id}, $1::json)`, [`[${batch.join(',')}]`])
      batch = []
    }
    const input = createReadStream(join(dir, 'data.ndjson.gz')).pipe(createGunzip())
    for await (const line of createInterface({ input, crlfDelay: Infinity })) {
      const i = line.indexOf('\t'), t = JSON.parse(line.slice(0, i))
      if (t !== cur || batch.length >= 500) { await flush(); cur = t }
      batch.push(line.slice(i + 1))
    }
    await flush()
    await finished(input).catch(() => {})
    for (const [t, n] of Object.entries(m.tables)) {
      const got = (await one(c, `select count(*) n from ${pg.escapeIdentifier(t)}`)).n
      if (got !== n) throw new Error(`Bảng ${t}: bản sao lưu có ${n} dòng, phục hồi được ${got}`)
    }
  })
  await mkdir(env.filesDir, { recursive: true })
  for (const f of m.files) await copyFile(join(dir, 'files', f.id), join(env.filesDir, f.id))
  await migrate()
  return m
}

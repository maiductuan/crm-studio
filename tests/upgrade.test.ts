import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import pg from 'pg'
import { createDb } from './helper.ts'

const run = promisify(execFile), V1 = readdirSync('server/migrations').sort()[0]!
const node = (url: string, ...args: string[]) => run(process.execPath, args, { env: { ...process.env, DATABASE_URL: url, FILES_DIR: mkdtempSync(join(tmpdir(), 'crm-up-')) } })
const clients: pg.Client[] = []
after(() => Promise.all(clients.map(c => c.end())))
const connect = async (url: string) => { const c = new pg.Client(url); await c.connect(); clients.push(c); return c }
const TABLES = ['users', 'memberships', 'companies', 'leads', 'deals', 'tasks', 'activities', 'config_versions']
const snapshot = async (c: pg.Client) => Object.fromEntries(await Promise.all(TABLES.map(async t => [t, (await c.query(`select (to_jsonb(x) - 'ai_opt_out')::text j from ${t} x order by 1`)).rows.map(r => r.j)])))

test('T32: nâng cấp và phục hồi bản sao lưu 0.1.0 giữ nguyên dữ liệu, AI tắt', async () => {
  const old = await createDb()
  await node(old, '--input-type=module', '-e', `
    const { migrate, pool, tx } = await import('./server/db.ts'), s = await import('./server/settings.ts')
    await migrate(${JSON.stringify(V1)})
    await tx(c => s.applyConfig(c, { ...s.defaultConfig, businessName: 'Cấu hình riêng', leadFirstContactHours: 7 }, null, 'riêng'))
    await pool.query("with u as (insert into users(name,email,role,password_hash) values ('An','an@x.example','lead','h') returning id), t as (insert into teams(name) values ('N1') returning id), m as (insert into memberships select t.id,u.id,true from t,u), c as (insert into companies(name,owner_id,created_by,search) select 'Cty '||g,u.id,u.id,'cty' from u,generate_series(1,40) g returning id,owner_id), d as (insert into deals(title,value,currency,company_id,owner_id,stage_key,created_by,search) select 'Dự án',12.5,'VND',id,owner_id,(select key from stages order by 1 limit 1),owner_id,'du an' from c returning id,company_id,owner_id) insert into tasks(title,type,due_at,original_due_at,assignee_id,created_by,deal_id,company_id) select 'Hẹn','call',now()+interval '1 day',now()+interval '1 day',owner_id,owner_id,id,company_id from d")
    await pool.end()`)
  const c = await connect(old), before = await snapshot(c)
  assert.equal(before.tasks!.length, 40)
  const dir = join(mkdtempSync(join(tmpdir(), 'crm-v1-')), 'b')
  await node(old, 'server/cli/backup.ts', dir)
  await node(old, 'server/cli/migrate.ts')
  assert.deepEqual(await snapshot(c), before)
  const target = await createDb()
  await node(target, 'server/cli/restore.ts', dir)
  const r = await connect(target)
  assert.deepEqual(await snapshot(r), before)
  for (const x of [c, r]) assert.deepEqual((await x.query('select enabled, provider_id from ai_settings')).rows, [{ enabled: false, provider_id: null }])
})

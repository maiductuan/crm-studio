/** Mở một cụm PostgreSQL tạm rồi chạy các tệp kiểm thử song song, mỗi tệp một cơ sở dữ liệu. */
import { spawn } from 'node:child_process'
import { globSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { freePort, startPg } from './pg.ts'

const files = process.argv.length > 2 ? process.argv.slice(2) : globSync('tests/*.test.ts')
let url = process.env.TEST_PG_URL, stop = async () => {}
if (!url) {
  const r = await startPg(join(mkdtempSync(join(tmpdir(), 'crm-test-')), 'pg'), await freePort(), { persistent: false, fast: true })
  url = r.url
  stop = () => r.db.stop()
}
const p = spawn(process.execPath, ['--test', '--test-concurrency=4', ...files], { stdio: 'inherit', env: { ...process.env, TEST_PG_URL: url, NODE_ENV: 'test' } })
const code = await new Promise<number>(ok => p.on('exit', c => ok(c ?? 1)))
await stop()
process.exit(code)

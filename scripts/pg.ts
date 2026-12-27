import EmbeddedPostgres from 'embedded-postgres'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createServer } from 'node:net'

export const freePort = () => new Promise<number>((ok, bad) => {
  const s = createServer().on('error', bad).listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)) })
})

/** PostgreSQL thật chạy từ gói npm, chỉ dùng khi phát triển và kiểm thử. */
export async function startPg(dir: string, port: number, opt: { persistent: boolean; fast?: boolean }) {
  const log: string[] = []
  const db = new EmbeddedPostgres({
    databaseDir: dir, user: 'crm', password: 'crm', port, persistent: opt.persistent,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1', // Kiểm thử chạy giờ UTC như bản Docker, để lỗi múi giờ lộ ra ngay trên máy phát triển.
      ...(opt.fast ? ['-c', 'timezone=UTC', '-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off'] : [])],
    onLog: m => log.push(String(m)), onError: m => log.push(String(m)),
  })
  try {
    if (!existsSync(join(dir, 'PG_VERSION'))) await db.initialise()
    await db.start()
  } catch (e) { throw new Error(`Không khởi động được PostgreSQL: ${e ?? ''}\n${log.slice(-15).join('')}`) }
  return { db, url: `postgres://crm:crm@127.0.0.1:${port}/` }
}

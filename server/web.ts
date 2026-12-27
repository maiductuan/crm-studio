import { assertRuntimeConfig, env } from './config.ts'
import { buildApp } from './app.ts'
import { pool } from './db.ts'
assertRuntimeConfig()
const app = await buildApp()
await app.listen({ port: env.port, host: env.host })
console.log(`web đang chạy tại cổng ${env.port}`)
for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, async () => { await app.close(); await pool.end(); process.exit(0) })

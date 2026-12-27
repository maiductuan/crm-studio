import { resolve } from 'node:path'
import { backup } from '../backup.ts'
import { pool } from '../db.ts'
const dir = resolve(process.argv[2] ?? `backups/${new Date().toISOString().replace(/[:.]/g, '-')}`)
const m = await backup(dir)
console.log(`Đã sao lưu vào ${dir}\n${m.tables.companies} công ty, ${m.tables.deals} cơ hội, ${m.tables.tasks} việc, ${m.files.length} tệp`)
await pool.end()

import { resolve } from 'node:path'
import { restore } from '../backup.ts'
import { pool } from '../db.ts'
if (!process.argv[2]) { console.error('Cách dùng: npm run restore -- <thư mục sao lưu>'); process.exit(1) }
const m = await restore(resolve(process.argv[2]))
console.log(`Đã phục hồi bản sao lưu ${m.created_at}: ${m.tables.companies} công ty, ${m.tables.deals} cơ hội, ${m.tables.tasks} việc, ${m.files.length} tệp. Số dòng từng bảng khớp.`)
await pool.end()

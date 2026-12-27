import { migrate, pool, tx } from '../db.ts'
import { applyConfig, defaultConfig, getConfig } from '../settings.ts'

const done = await migrate()
console.log(done.length ? `Đã chạy: ${done.join(', ')}` : 'Lược đồ đã ở bản mới nhất')
await tx(async c => { if ((await getConfig(c)).version === 0) await applyConfig(c, defaultConfig, null, 'Cấu hình mặc định') })
await pool.end()

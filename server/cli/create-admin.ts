import { parseArgs } from 'node:util'
import { one, pool } from '../db.ts'
import { hashPassword, randomToken } from '../lib/password.ts'

const { values: v } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' }, business: { type: 'boolean', default: false } } })
if (!v.email?.includes('@') || !v.name) {
  console.error('Cách dùng: npm run admin:create -- --email ban@congty.vn --name "Họ tên" [--business]\n--business: cho phép quản trị viên xem và sửa dữ liệu kinh doanh')
  process.exit(1)
}
if (await one(pool, `select 1 from users where role='admin' and active`)) {
  console.error('Đã có quản trị viên. Hãy tạo thêm tài khoản trong màn hình Quản trị.')
  process.exitCode = 1
} else {
  const pw = randomToken(12)
  await pool.query(`insert into users(email,name,role,password_hash,can_view_business,can_export) values ($1,$2,'admin',$3,$4,$4)`, [v.email.toLowerCase(), v.name, await hashPassword(pw), v.business])
  console.log(`Đã tạo quản trị viên ${v.email}\nMật khẩu tạm (chỉ hiện một lần, phải đổi khi đăng nhập): ${pw}`)
}
await pool.end()

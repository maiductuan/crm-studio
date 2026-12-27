import { resolve } from 'node:path'

export const env = {
  production: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '127.0.0.1',
  appUrl: process.env.APP_URL ?? 'http://localhost:3000',
  databaseUrl: process.env.DATABASE_URL ?? '',
  trustProxy: process.env.TRUST_PROXY === '1',
  filesDir: resolve(process.env.FILES_DIR ?? '.data/files'),
  /** Khóa mã hóa API key của nhà cung cấp AI, tối thiểu 32 ký tự. */
  get aiSecret() { return process.env.AI_SECRET ?? '' },
  // Đọc khi dùng để kiểm thử có thể bật/tắt bộ kết nối.
  get webhookUrl() { return process.env.WEBHOOK_URL ?? '' },
  get webhookSecret() { return process.env.WEBHOOK_SECRET ?? '' },
}
export const secureCookies = env.appUrl.startsWith('https://')
export const VERSION = '0.2.0'

const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(env.appUrl)
export function assertRuntimeConfig() {
  if (!env.databaseUrl) throw new Error('Thiếu DATABASE_URL')
  if (env.production && !secureCookies && !isLocal) throw new Error('APP_URL phải dùng https:// khi vận hành')
  if (env.webhookUrl && !env.webhookSecret) throw new Error('Đã đặt WEBHOOK_URL thì phải đặt WEBHOOK_SECRET')
}

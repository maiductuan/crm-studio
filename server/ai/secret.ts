import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { env } from '../config.ts'

export const secretReady = () => env.aiSecret.length >= 32
const key = () => {
  if (!secretReady()) throw new Error('AI_SECRET chưa được đặt hoặc ngắn hơn 32 ký tự')
  return Buffer.from(hkdfSync('sha256', env.aiSecret, 'crm-studio', 'ai-provider-key', 32))
}

/** Mã hóa khóa API, gắn với mã nhà cung cấp để không thể tráo bản mã giữa hai dòng. */
export function seal(text: string, id: string) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv, { authTagLength: 16 })
  c.setAAD(Buffer.from(id))
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return ['v1', iv, c.getAuthTag(), body].map(x => (typeof x === 'string' ? x : x.toString('base64url'))).join('.')
}
/** Trả null khi không giải mã được, ví dụ sau khi phục hồi sang máy chủ có AI_SECRET khác. */
export function open(sealed: string, id: string): string | null {
  try {
    const [v, iv, tag, body] = sealed.split('.')
    if (v !== 'v1') return null
    const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv!, 'base64url'), { authTagLength: 16 })
    d.setAAD(Buffer.from(id)); d.setAuthTag(Buffer.from(tag!, 'base64url'))
    return Buffer.concat([d.update(Buffer.from(body!, 'base64url')), d.final()]).toString('utf8')
  } catch { return null }
}

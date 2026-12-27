import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const derive = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((ok, bad) => scrypt(pw, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? bad(e) : ok(k))))

export async function hashPassword(pw: string) {
  const salt = randomBytes(16)
  return `${salt.toString('base64')}.${(await derive(pw, salt)).toString('base64')}`
}
export async function verifyPassword(pw: string, stored: string) {
  const [salt, key] = stored.split('.').map(p => Buffer.from(p, 'base64'))
  return timingSafeEqual(await derive(pw, salt!), key!)
}
/** Dùng khi email không tồn tại để thời gian phản hồi không tiết lộ tài khoản. */
export const DUMMY_HASH = await hashPassword(randomBytes(12).toString('hex'))
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url')
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

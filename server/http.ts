import type { FastifyRequest } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import { one, tx } from './db.ts'
import { invalid } from './errors.ts'
import { sha256 } from './lib/password.ts'
import type { User } from './access.ts'

declare module 'fastify' {
  interface FastifyRequest { user: User; sessionHash: string }
}

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value ?? {})
  if (r.success) return r.data
  const i = r.error.issues[0]!
  throw invalid(i.code === 'custom' || /[à-ỹđ]/i.test(i.message) ? i.message : `Dữ liệu không hợp lệ: ${i.path.join('.') || 'yêu cầu'}`,
    { fields: r.error.issues.map(x => ({ path: x.path.join('.'), message: x.message })) })
}

export const idOf = (req: FastifyRequest) => parse(z.object({ id: z.uuid() }), req.params).id

/**
 * Chạy thao tác ghi trong một giao dịch. Khi client gửi lại cùng Idempotency-Key,
 * kết quả lần đầu được trả về mà không ghi thêm.
 */
export function mutate<T>(req: FastifyRequest, fn: (c: pg.PoolClient) => Promise<T>): Promise<T | { ok: true }> {
  return tx(async c => {
    const key = req.headers['idempotency-key']
    if (typeof key !== 'string' || !key || key.length > 100) return (await fn(c)) ?? { ok: true as const }
    const hash = sha256(`${req.method} ${req.url} ${JSON.stringify(req.body ?? null)}`)
    const ins = await c.query('insert into idempotency_keys(user_id,key,request_hash) values ($1,$2,$3) on conflict do nothing', [req.user.id, key, hash])
    if (!ins.rowCount) {
      const old = await one(c, 'select request_hash, response from idempotency_keys where user_id=$1 and key=$2', [req.user.id, key])
      if (old?.request_hash !== hash) throw invalid('Mã chống gửi lặp đã được dùng cho một yêu cầu khác')
      return old.response
    }
    const r = (await fn(c)) ?? { ok: true as const }
    await c.query('update idempotency_keys set response=$3 where user_id=$1 and key=$2', [req.user.id, key, JSON.stringify(r)])
    return r
  })
}

// --- Kiểu dữ liệu đầu vào dùng chung ---
export const text = (max = 200) => z.string().trim().max(max)
export const required = (name: string, max = 200) => z.string({ error: `Vui lòng nhập ${name}` }).trim().min(1, `Vui lòng nhập ${name}`).max(max)
export const optional = (max = 200) => z.string().trim().max(max).nullish().transform(v => v || null)
export const email = z.union([z.literal(''), z.email('Email không hợp lệ')]).nullish().transform(v => v || null)
export const phone = optional(40).refine(v => !v || v.replace(/\D/g, '').length >= 8, 'Số điện thoại cần ít nhất 8 chữ số')
export const uuidOpt = z.uuid().nullish().transform(v => v || null)
export const when = z.iso.datetime({ offset: true, error: 'Thời điểm không hợp lệ' })
export const day = z.iso.date('Ngày không hợp lệ')
export const dayOpt = z.union([z.literal(''), day]).nullish().transform(v => v || null)
export const link = z.union([z.literal(''), z.url({ protocol: /^https?$/, error: 'Liên kết phải bắt đầu bằng http:// hoặc https://' })]).nullish().transform(v => v || null)
export const custom = z.record(z.string(), z.unknown()).default({})
export const version = z.int()
export const page = z.object({
  q: text(100).default(''), limit: z.coerce.number().int().min(1).max(500).default(50), offset: z.coerce.number().int().min(0).default(0),
})
export const taskType = z.enum(['call', 'meeting', 'email', 'quote_followup', 'handover', 'other'])
export const nextTask = z.object({ title: required('nội dung việc tiếp theo'), type: taskType.default('call'), due_at: when }).nullish()

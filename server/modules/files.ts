import type { FastifyInstance } from 'fastify'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { one, pool, tx } from '../db.ts'
import { env } from '../config.ts'
import { AppError, notFound } from '../errors.ts'
import { canSee, load, requireBusiness } from '../access.ts'
import { audit } from '../domain.ts'
import { idOf, parse } from '../http.ts'

/** Tên trên đĩa luôn là UUID do máy chủ sinh, không dùng tên người dùng gửi lên. */
export const filePath = (id: string) => join(env.filesDir, id)

export function fileRoutes(app: FastifyInstance) {
  app.post('/files', async req => {
    const q = parse(z.object({ kind: z.enum(['lead', 'company', 'deal']), id: z.uuid() }), req.query)
    const parent = await load(pool, req.user, q.kind, q.id, { write: true })
    const part = await req.file()
    if (!part) throw new AppError(422, 'invalid', 'Chưa chọn tệp')
    const id = randomUUID(), tmp = `${filePath(id)}.part`
    await mkdir(env.filesDir, { recursive: true })
    try {
      await pipeline(part.file, createWriteStream(tmp))
      if (part.file.truncated) throw new AppError(413, 'too_large', 'Tệp vượt quá 20 MB')
      const size = (await stat(tmp)).size
      return await tx(async c => {
        await c.query('insert into attachments(id,lead_id,company_id,deal_id,filename,mime,size,uploaded_by) values ($1,$2,$3,$4,$5,$6,$7,$8)',
          [id, q.kind === 'lead' ? q.id : null, q.kind === 'company' ? q.id : q.kind === 'deal' ? parent.company_id : null, q.kind === 'deal' ? q.id : null,
            (part.filename || 'tep').slice(0, 200), part.mimetype.slice(0, 100), size, req.user.id])
        await audit(c, req.user.id, 'upload', q.kind, q.id, { file: id, filename: part.filename })
        await rename(tmp, filePath(id))
        return { id }
      })
    } catch (e) {
      await rm(tmp, { force: true })
      throw e
    }
  })

  app.get('/files/:id', async (req, reply) => {
    requireBusiness(req.user)
    const f = await one(pool, 'select * from attachments where id=$1', [idOf(req)])
    if (!f || !(await canSee(pool, req.user, f))) throw notFound()
    return reply.header('content-type', 'application/octet-stream').header('content-length', f.size)
      .header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.filename).replace(/['()*]/g, x => '%' + x.charCodeAt(0).toString(16))}`)
      .send(createReadStream(filePath(f.id)))
  })
}

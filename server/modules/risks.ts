import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { pool } from '../db.ts'
import { forbidden, invalid } from '../errors.ts'
import { inScope, load, requireBusiness } from '../access.ts'
import { audit } from '../domain.ts'
import { idOf, mutate, parse, uuidOpt } from '../http.ts'
import { businessDay, findRisks, riskOf, saveRisk, snoozeRisk } from '../risks.ts'

export function riskRoutes(app: FastifyInstance) {
  app.get('/risks', async req => {
    requireBusiness(req.user)
    const q = parse(z.object({ owner: uuidOpt, team: uuidOpt, limit: z.coerce.number().int().min(1).max(200).default(8) }), req.query)
    return findRisks(pool, req.user, q)
  })

  /** Ẩn 7 ngày. "Không đúng" ẩn giống "Để sau" nhưng ghi lại để đo và chỉnh quy tắc. */
  const hide = (wrong: boolean) => (req: any) => mutate(req, async c => {
    const id = idOf(req), u = req.user, deal = await load(c, u, 'deal', id, { write: true, lock: true })
    if (!inScope(u, deal.owner_id)) throw forbidden('Chỉ người phụ trách hoặc quản lý được xử lý cảnh báo này')
    const r = await riskOf(c, u, id)
    if (!r) throw invalid('Cơ hội này không còn cảnh báo. Hãy tải lại trang.')
    const { day } = await businessDay(c), until = await snoozeRisk(c, u, r, day)
    if (wrong) {
      await saveRisk(c, day, r)
      await c.query('update deal_risks set wrong_by=$3 where day=$1 and deal_id=$2', [day, id, u.id])
    }
    await audit(c, u.id, wrong ? 'risk_wrong' : 'risk_snooze', 'deal', id, { until, signals: r.signals.map(s => s.code) })
    return { until }
  })
  app.post('/risks/:id/snooze', hide(false))
  app.post('/risks/:id/feedback', hide(true))
}

import { createHmac } from 'node:crypto'
import { one, pool, rows, tx } from './db.ts'
import { env } from './config.ts'
import { enqueue, linkOf, notify } from './domain.ts'
import { aiHousekeeping } from './ai/runs.ts'
import { commitImport } from './modules/imports.ts'
import { scanDay, scanRisks } from './risks.ts'

const MAX_ATTEMPTS = 6

const handlers: Record<string, (c: any, payload: any) => Promise<void>> = {
  /** Kiểm tra lại trạng thái và phiên bản lịch ngay trước khi nhắc. */
  async reminder(c, { id }) {
    const r = await one(c,
      `select r.id, r.status, r.schedule_version, t.title, t.status task_status, t.schedule_version current, t.assignee_id, t.lead_id, t.company_id, t.deal_id, u.active
       from reminders r join tasks t on t.id=r.task_id join users u on u.id=t.assignee_id where r.id=$1 for update of r, t`, [id])
    if (!r || r.status !== 'pending') return
    const ok = r.task_status === 'open' && r.schedule_version === r.current && r.active
    if (ok) await notify(c, r.assignee_id, `Đến hẹn: ${r.title}`, linkOf(r), `reminder:${id}`)
    await c.query('update reminders set status=$2 where id=$1', [id, ok ? 'sent' : 'void'])
  },
  async import(c, { id }) { await commitImport(c, id) },
  async risk_scan(c, { day }) { await scanRisks(c, day) },
  /** Gửi ít nhất một lần; bên nhận loại trùng theo mã sự kiện. */
  async outbox(c, { id }) {
    const e = await one(c, 'select * from outbox_events where id=$1 for update', [id])
    if (!e || e.status !== 'pending') return
    if (!env.webhookUrl) { await c.query(`update outbox_events set status='skipped' where id=$1`, [id]); return }
    const body = JSON.stringify({ id: e.id, type: e.type, version: 1, occurred_at: e.created_at, data: e.payload })
    const res = await fetch(env.webhookUrl, {
      method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json', 'x-crm-event-id': e.id, 'x-crm-signature': `sha256=${createHmac('sha256', env.webhookSecret).update(body).digest('hex')}` },
    })
    if (!res.ok) throw new Error(`Bộ kết nối trả về HTTP ${res.status}`)
    await c.query(`update outbox_events set status='delivered', delivered_at=now() where id=$1`, [id])
  },
}

/** Xử lý một việc. Khóa hàng giữ suốt giao dịch nên tiến trình chết giữa chừng sẽ tự trả việc về hàng đợi. */
export async function runOneJob(): Promise<boolean> {
  const c = await pool.connect()
  let job: any
  try {
    await c.query('begin')
    job = await one(c, `select * from jobs where status='queued' and run_at <= now() order by run_at limit 1 for update skip locked`)
    if (!job) { await c.query('commit'); return false }
    await c.query('savepoint work')
    try {
      const h = handlers[job.kind]
      if (!h) throw new Error(`Không có bộ xử lý cho ${job.kind}`)
      await h(c, job.payload)
      await c.query(`update jobs set status='done', attempts=attempts+1, last_error=null where id=$1`, [job.id])
    } catch (e) {
      await c.query('rollback to savepoint work')
      const failed = job.attempts + 1 >= MAX_ATTEMPTS
      await c.query(`update jobs set attempts=attempts+1, last_error=$2, status=$3, run_at=now() + make_interval(secs => $4) where id=$1`,
        [job.id, String((e as Error).message).slice(0, 500), failed ? 'failed' : 'queued', 15 * 4 ** job.attempts])
      if (failed && job.kind === 'import') await c.query(`update import_batches set status='failed', finished_at=now() where id=$1`, [job.payload.id])
      console.error(`Việc ${job.kind} ${job.id} lỗi lần ${job.attempts + 1}:`, (e as Error).message)
    }
    await c.query('commit')
    return true
  } catch (e) {
    await c.query('rollback').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

export async function drainJobs(max = 1000) {
  let n = 0
  while (n < max && (await runOneJob())) n++
  return n
}

export async function schedulerTick(at = new Date()) {
  await tx(async c => {
    for (const r of await rows(c, `select id from reminders where status='pending' and remind_at <= now() order by remind_at limit 500`))
      await enqueue(c, 'reminder', { id: r.id }, `reminder:${r.id}`)
    await c.query(`delete from sessions where expires_at < now()`)
    await c.query(`delete from idempotency_keys where created_at < now() - interval '2 days'`)
    await c.query(`delete from jobs where status='done' and created_at < now() - interval '14 days'`)
    await aiHousekeeping(c)
    // Mỗi ngày một việc nhờ khóa chống lặp, nên khởi động trễ trong ngày vẫn quét bù đúng một lần.
    const day = await scanDay(c, at)
    if (day) await enqueue(c, 'risk_scan', { day }, `risk:${day}`)
    await c.query(`delete from deal_risks where created_at < now() - interval '90 days'`)
    await c.query(`delete from mcp_calls where at < now() - interval '90 days'`)
  })
}

/** Vòng lặp tiến trình nền, dừng gọn khi nhận tín hiệu tắt. */
export async function runLoop(name: string, everyMs: number, work: () => Promise<unknown>) {
  let stop = false, wake = () => {}
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { stop = true; wake() })
  console.log(`${name} đang chạy`)
  while (!stop) {
    try {
      await work()
      await pool.query('insert into heartbeats(name) values ($1) on conflict (name) do update set at=now()', [name])
    } catch (e) { console.error(`${name}:`, (e as Error).message) }
    if (!stop) await new Promise<void>(ok => { const t = setTimeout(ok, everyMs); wake = () => { clearTimeout(t); ok() } })
  }
  await pool.end()
}

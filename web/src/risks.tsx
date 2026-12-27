import { AlarmClock, CalendarPlus, CircleAlert, ThumbsDown } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { compactMoney, get, plainDate, qs, useMe, useSend } from './api.ts'
import { TaskDialog } from './forms.tsx'
import { Empty, Load, Tag } from './ui.tsx'

/** Việc gợi ý theo dấu hiệu nặng nhất, người dùng vẫn sửa được trước khi lưu. */
const suggest = (r: any) => {
  const has = (c: string) => r.signals.some((s: any) => s.code === c)
  return has('quote') ? { title: `Hỏi phản hồi báo giá: ${r.title}`, type: 'quote_followup', due_at: null } : { title: `Gọi lại: ${r.title}`, type: 'call', due_at: null }
}

/** Danh sách cơ hội có dấu hiệu rủi ro. Xếp mức cao trước, cùng mức thì theo giá trị. */
export function RiskRows({ filter, first, quiet }: { filter: { owner?: string; team?: string }; first: number; quiet?: (rows: React.ReactNode, total: number) => React.ReactNode }) {
  const { user } = useMe(), send = useSend(), [limit, setLimit] = useState(first), [task, setTask] = useState<any>(null), [said, setSaid] = useState(''), [busy, setBusy] = useState('')
  const q = useQuery({ queryKey: ['risks', filter, limit], queryFn: () => get(`/risks${qs({ ...filter, limit })}`), refetchInterval: 60_000, placeholderData: x => x })
  const hide = async (r: any, wrong: boolean) => {
    setBusy(r.id); setSaid('')
    try { const { until } = await send('POST', `/risks/${r.id}/${wrong ? 'feedback' : 'snooze'}`); setSaid(`${wrong ? 'Đã ghi nhận cảnh báo không đúng.' : 'Đã để sau.'} ${r.title} ẩn tới ${plainDate(until)}, trừ khi có dấu hiệu mới.`) } catch (e) { setSaid((e as Error).message) } finally { setBusy('') }
  }
  const body = (d: any) => <>
    {d.items.length ? <ul className="rows risks">{d.items.map((r: any) => <li key={r.id}>
      <div className="grow"><strong><Link to={`/deals/${r.id}`}>{r.title}</Link></strong><p className="muted">{r.company_name} · {r.stage}{user.is_manager && !filter.owner && ` · ${r.owner_name}`}</p>
        <div className="reasons"><Tag tone={r.level === 'high' ? 'bad' : 'warn'}><CircleAlert />{r.level === 'high' ? 'Mức cao' : 'Mức vừa'}</Tag><span>{r.signals.map((s: any) => s.text).join(' · ')}</span></div></div>
      <b className="num sum">{compactMoney(r.value)}</b>
      {user.role !== 'support' && <div className="actions"><button onClick={() => setTask(r)}><CalendarPlus />Tạo việc</button>
        <button className="icon" title="Để sau 7 ngày" aria-label={`Để sau 7 ngày: ${r.title}`} disabled={busy === r.id} onClick={() => void hide(r, false)}><AlarmClock /></button>
        <button className="icon" title="Cảnh báo không đúng" aria-label={`Cảnh báo không đúng: ${r.title}`} disabled={busy === r.id} onClick={() => void hide(r, true)}><ThumbsDown /></button></div>}</li>)}</ul>
      : <Empty>Không có cơ hội nào cần chú ý.</Empty>}
    {d.total > d.items.length && <p><button onClick={() => setLimit(200)}>Xem {d.total > 200 ? '200 cơ hội đầu' : `tất cả ${d.total} cơ hội`}</button></p>}
  </>
  return <>
    {quiet ? q.data && quiet(body(q.data), q.data.total) : <Load q={q}>{body}</Load>}
    <p className="muted" role="status">{said}</p>
    {task && <TaskDialog parent={{ deal_id: task.id }} initial={suggest(task)} assignee={task.owner_id} onClose={() => setTask(null)} />}
  </>
}

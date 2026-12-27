import { CalendarCheck, CalendarClock, CalendarDays, CalendarPlus, CalendarX2, Check, CircleAlert, FileText, Phone, Plus, Sun, UserPlus, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { compactMoney, dateTime, daysSince, get, plainDate, shortDate, TASK_TYPE, time, useMe } from '../api.ts'
import { AssignDialog, ContactDialog, LeadDialog, RescheduleDialog, TypeIcon } from '../forms.tsx'
import { RiskRows } from '../risks.tsx'
import { Avatar, Due, Head, Load, Tag } from '../ui.tsx'

const parentLink = (t: any) => (t.deal_id ? `/deals/${t.deal_id}` : t.lead_id ? `/leads/${t.lead_id}` : t.company_id ? `/companies/${t.company_id}` : null)

const Section = ({ id, icon: I, title, n, tone, empty, children }: { id: string; icon: LucideIcon; title: string; n: number; tone?: string; empty?: string; children: ReactNode }) =>
  n || empty ? <section className={`ledger ${tone ?? ''}`} aria-labelledby={id}><h2 id={id}><I />{title} <span className="count num">{n}</span></h2>{n ? <ul>{children}</ul> : <p className="empty">{empty}</p>}</section> : null
const TaskRow = ({ t, stamp, view, ro, setDlg }: { t: any; stamp: ReactNode; view: string; ro: boolean; setDlg: (d: { k: string; x?: any }) => void }) => {
  const to = parentLink(t)
  return (
    <li>
      <div className="stamp num">{stamp}</div><TypeIcon type={t.type} />
      <div className="grow"><strong>{t.title}</strong>
        <p className="muted">{to && t.parent_title && <><Link to={to}>{t.parent_title}</Link>{t.company_name && t.company_name !== t.parent_title && ` · ${t.company_name}`} · </>}{TASK_TYPE[t.type]}{view === 'team' && ` · ${t.assignee_name}`}{t.moves > 0 && ` · đã dời ${t.moves} lần`}</p></div>
      <div className="actions">{t.phone && <a className="button num" href={`tel:${t.phone.replace(/[^\d+]/g, '')}`} aria-label={`Gọi ${t.phone}`}><Phone />{t.phone}</a>}
        {!ro && <><button className="primary" onClick={() => setDlg({ k: 'done', x: t })}><Check />Ghi kết quả</button><button onClick={() => setDlg({ k: 'move', x: t })}><CalendarClock />Đổi hẹn</button></>}</div>
    </li>
  )
}

export default function Today() {
  const { user, config } = useMe(), [view, setView] = useState<'me' | 'team'>(user.is_manager ? 'team' : 'me'), [dlg, setDlg] = useState<{ k: string; x?: any } | null>(null)
  const q = useQuery({ queryKey: ['today', view], queryFn: () => get(`/today?view=${view}`), refetchInterval: 60_000 })
  const close = () => setDlg(null), ro = user.role === 'support'
  const src = (k: string) => config.sources.find(s => s.key === k)?.name ?? k

  const lateBy = (d: string) => { const n = daysSince(d); return n >= 1 ? `${n} ngày` : time(d) }
  return (
    <>
      <Head icon={Sun} title="Việc hôm nay" sub={shortDate(Date.now())}>
        {user.is_manager && <div className="segmented" role="group" aria-label="Phạm vi"><button aria-pressed={view === 'me'} onClick={() => setView('me')}>Của tôi</button><button aria-pressed={view === 'team'} onClick={() => setView('team')}>{user.role === 'lead' ? 'Cả nhóm' : 'Toàn công ty'}</button></div>}
        {!ro && <button className="primary" onClick={() => setDlg({ k: 'lead' })}><Plus />Thêm lead</button>}
      </Head>
      <Load q={q}>{d => (
        <>
          {view === 'me' && <RiskRows filter={{ owner: user.id }} first={3} quiet={(list, n) => n > 0 && <section className="ledger" aria-labelledby="s-risk"><h2 id="s-risk"><CircleAlert />Cơ hội cần chú ý <span className="count num">{n}</span></h2>{list}</section>} />}
          <Section id="s-late" icon={CircleAlert} tone="is-late" title="Quá hạn" n={d.overdue.length}>{d.overdue.map((t: any) => <TaskRow key={t.id} t={t} view={view} ro={ro} setDlg={setDlg} stamp={<><b>{lateBy(t.due_at)}</b><small>{dateTime(t.due_at)}</small></>} />)}</Section>
          <Section id="s-today" icon={CalendarCheck} title="Còn lại hôm nay" n={d.today.length} empty="Không còn việc nào đến hạn hôm nay.">{d.today.map((t: any) => <TaskRow key={t.id} t={t} view={view} ro={ro} setDlg={setDlg} stamp={<b>{time(t.due_at)}</b>} />)}</Section>
          <Section id="s-new" icon={UserPlus} title="Lead chờ giao" n={d.unassigned.length}>{d.unassigned.map((l: any) => <li key={l.id}><div className="stamp num"><b>{daysSince(l.created_at) || '<1'} ngày</b><small>đang chờ</small></div><Avatar name={l.name} /><div className="grow"><strong><Link to={`/leads/${l.id}`}>{l.name}</Link></strong><p className="muted">{[l.company_name, l.phone, src(l.source)].filter(Boolean).join(' · ')}</p></div>{!ro && <div className="actions"><button onClick={() => setDlg({ k: 'assign', x: l })}><UserPlus />Giao việc</button></div>}</li>)}</Section>
          <Section id="s-quotes" icon={FileText} title="Báo giá chờ phản hồi" n={d.quotes.length}>{d.quotes.map((x: any) => <li key={x.id}><div className="stamp num"><b>{x.sent_on ? `${daysSince(x.sent_on)} ngày` : '–'}</b><small>{x.sent_on && `gửi ${plainDate(x.sent_on)}`}</small></div><div className="grow"><strong><Link to={`/deals/${x.id}`}>{x.title}</Link></strong><p className="muted">{x.company_name} · {x.quote_number} phiên bản {x.quote_version} · {compactMoney(x.value)}{view === 'team' && ` · ${x.owner_name}`}</p></div><Due at={x.next_due} /></li>)}</Section>
          <Section id="s-none" icon={CalendarX2} title="Chưa có lịch" n={d.no_schedule.length + d.leads_no_schedule.length}>
            {d.no_schedule.map((x: any) => <li key={x.id}><div className="stamp"><Tag>Cơ hội</Tag></div><div className="grow"><strong><Link to={`/deals/${x.id}`}>{x.title}</Link></strong><p className="muted">{x.company_name} · {compactMoney(x.value)}{view === 'team' && ` · ${x.owner_name}`}</p></div>{!ro && <div className="actions"><button onClick={() => setDlg({ k: 'log', x: { deal_id: x.id } })}><CalendarPlus />Ghi và đặt lịch</button></div>}</li>)}
            {d.leads_no_schedule.map((x: any) => <li key={x.id}><div className="stamp"><Tag>Lead</Tag></div><div className="grow"><strong><Link to={`/leads/${x.id}`}>{x.name}</Link></strong><p className="muted">{[x.company_name, x.phone].filter(Boolean).join(' · ')}</p></div>{!ro && <div className="actions"><button onClick={() => setDlg({ k: 'log', x: { lead_id: x.id } })}><CalendarPlus />Ghi và đặt lịch</button></div>}</li>)}
          </Section>
          <Section id="s-next" icon={CalendarDays} title="7 ngày tới" n={d.upcoming.length}>{d.upcoming.map((t: any) => <TaskRow key={t.id} t={t} view={view} ro={ro} setDlg={setDlg} stamp={<><b>{time(t.due_at)}</b><small>{shortDate(t.due_at)}</small></>} />)}</Section>
        </>)}</Load>
      {dlg?.k === 'done' && <ContactDialog task={dlg.x} onClose={close} />}
      {dlg?.k === 'move' && <RescheduleDialog task={dlg.x} onClose={close} />}
      {dlg?.k === 'log' && <ContactDialog parent={dlg.x} onClose={close} />}
      {dlg?.k === 'lead' && <LeadDialog onClose={close} />}
      {dlg?.k === 'assign' && <AssignDialog title={`Giao ${dlg.x.name}`} url={`/leads/${dlg.x.id}/assign`} version={dlg.x.version} onClose={close} />}
    </>
  )
}

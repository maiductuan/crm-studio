import { CalendarClock, Check, FileText, Handshake, History, ListTodo, Mail, MessageSquarePlus, Paperclip, Phone, Plus, Settings2, StickyNote, Upload, Users, X, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ACTIVITY, dateTime, daysSince, fromLocal, get, money, morningAfter, plainDate, qs, TASK_TYPE, todayLocal, toLocal, useMe, useSend } from './api.ts'
import { Area, CustomFields, Empty, Field, FormDialog, Input, MoneyInput, PersonSelect, readCustom, readMoney, Select, Tag, useDebounced, type Values } from './ui.tsx'

const TYPES: Record<string, LucideIcon> = { call: Phone, meeting: Users, email: Mail, quote_followup: FileText, handover: Handshake, note: StickyNote, system: Settings2, other: ListTodo }
export const TypeIcon = ({ type }: { type: string }) => { const I = TYPES[type] ?? ListTodo; return <span className={`type t-${type}`} aria-hidden="true"><I /></span> }

type Parent = { lead_id?: string | null; company_id?: string | null; deal_id?: string | null }

export function DueInput({ name = 'due_at', label = 'Thời điểm', initial = morningAfter(1) }: { name?: string; label?: string; initial?: string }) {
  const [v, set] = useState(initial)
  return (
    <div className="field full">
      <Input label={label} type="datetime-local" name={name} required value={v} onChange={e => set(e.target.value)} />
      <div className="chips">{([['Mai 9h', 1], ['3 ngày nữa', 3], ['Tuần sau', 7]] as const).map(([l, n]) => <button type="button" key={n} onClick={() => set(morningAfter(n))}>{l}</button>)}</div>
    </div>
  )
}
function NextTask({ title }: { title?: string }) {
  const [on, set] = useState(true)
  return (
    <fieldset className="next">
      <label className="check"><input type="checkbox" name="has_next" checked={on} onChange={e => set(e.target.checked)} /> Đặt việc tiếp theo</label>
      {on && <div className="fields">
        <Input label="Việc cần làm" name="next_title" required defaultValue={title ?? 'Gọi lại'} />
        <Select label="Loại" name="next_type" value="call" options={Object.entries(TASK_TYPE)} />
        <DueInput name="next_due" />
      </div>}
      {!on && <small>Hồ sơ sẽ nằm trong mục Chưa có lịch cho đến khi có việc mới.</small>}
    </fieldset>
  )
}
const readNext = (v: Values) => (v.has_next ? { title: v.next_title, type: v.next_type, due_at: fromLocal(v.next_due!) } : null)

/** Ghi kết quả và hẹn lần sau trên cùng một biểu mẫu. */
export function ContactDialog({ task, parent, onClose }: { task?: any; parent?: Parent; onClose: () => void }) {
  const send = useSend()
  return (
    <FormDialog title={task ? task.title : 'Ghi trao đổi'} submit={task ? 'Hoàn thành việc' : 'Lưu trao đổi'} onClose={onClose} onSubmit={v =>
      task ? send('POST', `/tasks/${task.id}/complete`, { note: v.note, next: readNext(v), version: task.version })
        : send('POST', '/activities', { ...parent, type: v.type, body: v.note, next: readNext(v) })}>
      {!task && <Select label="Hình thức" name="type" value="call" options={Object.entries(ACTIVITY).filter(([k]) => k !== 'system')} />}
      <Area label={task ? 'Kết quả' : 'Nội dung trao đổi'} name="note" required autoFocus placeholder="Khách nói gì, đã thống nhất điều gì" />
      <NextTask title={task && ['call', 'quote_followup'].includes(task.type) ? task.title : undefined} />
    </FormDialog>
  )
}
export function RescheduleDialog({ task, onClose }: { task: any; onClose: () => void }) {
  const send = useSend()
  return (
    <FormDialog title="Đổi hẹn" submit="Đổi hẹn" onClose={onClose} onSubmit={v => send('POST', `/tasks/${task.id}/reschedule`, { due_at: fromLocal(v.due_at!), reason: v.reason, version: task.version })}>
      <p className="full muted">{task.title}, đang hẹn {dateTime(task.due_at)}.</p>
      <DueInput label="Thời điểm mới" />
      <Input label="Lý do" name="reason" required full placeholder="Khách xin lùi, chờ duyệt ngân sách…" />
    </FormDialog>
  )
}
export function TaskDialog({ parent, initial, assignee, onClose }: { parent: Parent; initial?: { title: string; type: string; due_at: string | null }; assignee?: string; onClose: () => void }) {
  const send = useSend(), { user } = useMe()
  return (
    <FormDialog title="Thêm việc" submit="Thêm việc" onClose={onClose} onSubmit={v => send('POST', '/tasks', { ...parent, title: v.title, type: v.type, due_at: fromLocal(v.due_at!), assignee_id: v.user })}>
      <Input label="Việc cần làm" name="title" required autoFocus full defaultValue={initial?.title} />
      <Select label="Loại" name="type" value={initial?.type ?? 'call'} options={Object.entries(TASK_TYPE)} />
      <PersonSelect label="Người làm" value={assignee ?? user.id} />
      <DueInput initial={initial?.due_at ? toLocal(initial.due_at) : undefined} />
    </FormDialog>
  )
}
export function CancelTaskDialog({ task, onClose }: { task: any; onClose: () => void }) {
  const send = useSend()
  return <FormDialog title="Hủy việc" submit="Hủy việc" danger onClose={onClose} onSubmit={v => send('POST', `/tasks/${task.id}/cancel`, { reason: v.reason, version: task.version })}>
    <p className="full muted">{task.title}</p><Input label="Lý do" name="reason" required full autoFocus />
  </FormDialog>
}

export function Duplicates({ phone, email, name, exclude }: { phone?: string; email?: string; name?: string; exclude?: string }) {
  const p = useDebounced(qs({ phone, email, name, exclude }), 400)
  const { data } = useQuery({ queryKey: ['dup', p], queryFn: () => get<any[]>(`/duplicates${p}`), enabled: !!p })
  if (!data?.length) return null
  return (
    <div className="notice full" role="status">
      <strong>{data.some(d => d.strong) ? 'Có thể trùng với hồ sơ đã có' : 'Có hồ sơ tên tương tự'}</strong>
      <ul>{data.map((d, i) => <li key={i}><Link to={d.kind === 'lead' ? `/leads/${d.id}` : `/companies/${d.id}`} target="_blank">{d.name}</Link> <span className="muted">{[d.kind === 'lead' ? 'Lead' : d.kind === 'contact' ? 'Người liên hệ' : 'Khách hàng', d.phone, d.email].filter(Boolean).join(' · ')}</span></li>)}</ul>
    </div>
  )
}

export function LeadDialog({ lead, onClose, onDone }: { lead?: any; onClose: () => void; onDone?: (l: any) => void }) {
  const send = useSend(), { config, user } = useMe(), [w, set] = useState({ phone: lead?.phone ?? '', email: lead?.email ?? '', name: '' })
  const track = (k: string) => (e: any) => set(o => ({ ...o, [k]: e.target.value }))
  return (
    <FormDialog title={lead ? 'Sửa lead' : 'Thêm lead'} submit={lead ? 'Lưu thay đổi' : 'Thêm lead'} wide onClose={onClose} onSubmit={async v => {
      const body = { name: v.name, company_name: v.company_name, phone: v.phone, email: v.email, source: v.source, need: v.need, expected_timing: v.expected_timing, custom: readCustom(config.customFields, 'lead', v) }
      const r = lead ? await send('PUT', `/leads/${lead.id}`, { ...body, version: lead.version }) : await send('POST', '/leads', { ...body, owner_id: v.user || null })
      onDone?.(r)
    }}>
      <Input label="Tên khách" name="name" required autoFocus defaultValue={lead?.name} onChange={lead ? undefined : track('name')} />
      <Input label="Công ty" name="company_name" defaultValue={lead?.company_name ?? ''} />
      <Input label="Điện thoại" name="phone" type="tel" defaultValue={w.phone} onChange={track('phone')} hint="Cần điện thoại hoặc email" />
      <Input label="Email" name="email" type="email" defaultValue={w.email} onChange={track('email')} />
      <Duplicates {...w} exclude={lead?.id} />
      <Select label="Nguồn" name="source" required value={lead?.source} options={config.sources.map(s => [s.key, s.name])} />
      <Input label="Thời gian dự kiến" name="expected_timing" defaultValue={lead?.expected_timing ?? ''} placeholder="Trong quý này" />
      <Area label="Nhu cầu" name="need" defaultValue={lead?.need ?? ''} />
      <CustomFields entity="lead" values={lead?.custom} />
      {!lead && <PersonSelect value={user.is_manager ? '' : user.id} empty="Để vào danh sách chờ" required={false} />}
    </FormDialog>
  )
}

export function CompanyDialog({ company, onClose, onDone }: { company?: any; onClose: () => void; onDone?: (c: any) => void }) {
  const send = useSend(), { config } = useMe(), [w, set] = useState({ phone: company?.phone ?? '', email: company?.email ?? '', name: '' })
  const track = (k: string) => (e: any) => set(o => ({ ...o, [k]: e.target.value }))
  return (
    <FormDialog title={company ? 'Sửa khách hàng' : 'Thêm khách hàng'} submit={company ? 'Lưu thay đổi' : 'Thêm khách hàng'} wide onClose={onClose} onSubmit={async v => {
      const body = { name: v.name, phone: v.phone, email: v.email, website: v.website, address: v.address, tax_code: v.tax_code, source: v.source || null, note: v.note, custom: readCustom(config.customFields, 'company', v) }
      const r = company ? await send('PUT', `/companies/${company.id}`, { ...body, version: company.version })
        : await send('POST', '/companies', { ...body, contact: v.c_name ? { name: v.c_name, phone: v.c_phone } : null })
      onDone?.(r)
    }}>
      <Input label="Tên công ty" name="name" required autoFocus defaultValue={company?.name} onChange={company ? undefined : track('name')} />
      <Input label="Điện thoại" name="phone" type="tel" defaultValue={w.phone} onChange={track('phone')} />
      <Input label="Email" name="email" type="email" defaultValue={w.email} onChange={track('email')} />
      <Input label="Website" name="website" type="url" placeholder="https://" defaultValue={company?.website ?? ''} />
      <Duplicates {...w} exclude={company?.id} />
      <Input label="Địa chỉ" name="address" defaultValue={company?.address ?? ''} />
      <Input label="Mã số thuế" name="tax_code" defaultValue={company?.tax_code ?? ''} />
      <Select label="Nguồn" name="source" value={company?.source} empty="Chưa rõ" options={config.sources.map(s => [s.key, s.name])} />
      <CustomFields entity="company" values={company?.custom} />
      {!company && <><Input label="Người liên hệ" name="c_name" /><Input label="Điện thoại người liên hệ" name="c_phone" type="tel" /></>}
      <Area label="Ghi chú" name="note" defaultValue={company?.note ?? ''} rows={2} />
    </FormDialog>
  )
}

export function CompanyPicker({ value, onPick }: { value: any; onPick: (c: any) => void }) {
  const [q, set] = useState(''), d = useDebounced(q)
  const { data } = useQuery({ queryKey: ['pick', d], queryFn: () => get(`/companies${qs({ q: d, limit: 8 })}`), enabled: !value })
  if (value) return <div className="field full"><span>Khách hàng</span><div className="picked"><strong>{value.name}</strong><button type="button" className="ghost" onClick={() => onPick(null)}>Đổi</button></div></div>
  return (
    <div className="field full">
      <Field label="Khách hàng *"><input value={q} onChange={e => set(e.target.value)} placeholder="Tìm theo tên, điện thoại, email" /></Field>
      <ul className="pick">{data?.items.map((c: any) => <li key={c.id}><button type="button" onClick={() => onPick(c)}>{c.name} <span className="muted">{c.phone ?? c.email}</span></button></li>)}
        {data && !data.items.length && <li className="muted">Không tìm thấy khách hàng nào</li>}</ul>
    </div>
  )
}
export function DealDialog({ deal, company, onClose, onDone }: { deal?: any; company?: any; onClose: () => void; onDone?: (d: any) => void }) {
  const send = useSend(), { config } = useMe(), [co, setCo] = useState(company ?? null)
  return (
    <FormDialog title={deal ? 'Sửa cơ hội' : 'Thêm cơ hội'} submit={deal ? 'Lưu thay đổi' : 'Thêm cơ hội'} onClose={onClose} onSubmit={async v => {
      if (!deal && !co) throw new Error('Vui lòng chọn khách hàng')
      const body = { title: v.title, value: readMoney(v.value), expected_close: v.expected_close, custom: readCustom(config.customFields, 'deal', v) }
      onDone?.(deal ? await send('PUT', `/deals/${deal.id}`, { ...body, version: deal.version }) : await send('POST', '/deals', { ...body, company_id: co.id }))
    }}>
      {!deal && <CompanyPicker value={co} onPick={setCo} />}
      <Input label="Tên cơ hội" name="title" required full defaultValue={deal?.title} placeholder="Website, ứng dụng, gói bảo trì…" />
      <MoneyInput label="Giá trị" name="value" value={deal?.value} />
      <Input label="Dự kiến chốt" name="expected_close" type="date" defaultValue={deal?.expected_close ?? ''} />
      <CustomFields entity="deal" values={deal?.custom} />
    </FormDialog>
  )
}

export function ConvertDialog({ lead, onClose, onDone }: { lead: any; onClose: () => void; onDone: (r: any) => void }) {
  const send = useSend(), { config } = useMe()
  const known = lead.duplicates.filter((d: any) => d.kind !== 'lead').filter((d: any, i: number, a: any[]) => a.findIndex(x => x.id === d.id) === i)
  const [mode, setMode] = useState(known.length ? 'old' : 'new'), [co, setCo] = useState<any>(null)
  const { data: full } = useQuery({ queryKey: ['company', co?.id], queryFn: () => get(`/companies/${co.id}`), enabled: !!co })
  return (
    <FormDialog title="Chuyển thành cơ hội" submit="Chuyển đổi" wide onClose={onClose} onSubmit={async v => {
      if (mode === 'old' && !co) throw new Error('Vui lòng chọn khách hàng đã có')
      onDone(await send('POST', `/leads/${lead.id}/convert`, {
        ...(mode === 'old' ? { company_id: co.id, contact_id: v.contact || null } : { company: { name: v.company, phone: lead.phone, email: lead.email, custom: readCustom(config.customFields, 'company', v) } }),
        ...(mode === 'new' || !v.contact ? { contact: { name: v.contact_name, title: v.contact_title, phone: lead.phone, email: lead.email } } : {}),
        deal: { title: v.title, value: readMoney(v.value), expected_close: v.expected_close, custom: readCustom(config.customFields, 'deal', v) },
      }))
    }}>
      <div className="segmented full" role="group" aria-label="Khách hàng">
        <button type="button" aria-pressed={mode === 'new'} onClick={() => setMode('new')}>Tạo khách hàng mới</button>
        <button type="button" aria-pressed={mode === 'old'} onClick={() => setMode('old')}>Dùng khách hàng đã có</button>
      </div>
      {mode === 'old' && !co && known.length > 0 && <div className="notice full"><strong>Trùng số điện thoại hoặc email</strong><ul>{known.map((d: any) => <li key={d.id}><button type="button" onClick={() => setCo({ id: d.id, name: d.name.split(' · ').pop() })}>Dùng {d.name}</button></li>)}</ul></div>}
      {mode === 'old' ? <CompanyPicker value={co} onPick={setCo} /> : <><Input label="Tên công ty" name="company" required defaultValue={lead.company_name || lead.name} /><CustomFields entity="company" /></>}
      {mode === 'old' && full && <Select key={co.id} label="Người liên hệ" name="contact" empty="Thêm người mới" options={full.contacts.map((c: any) => [c.id, c.name])} />}
      <Input label={mode === 'old' ? 'Tên người liên hệ (nếu thêm mới)' : 'Người liên hệ'} name="contact_name" required defaultValue={lead.name} />
      <Input label="Chức vụ" name="contact_title" />
      <Input label="Tên cơ hội" name="title" required full defaultValue={lead.need?.length < 80 ? lead.need : ''} />
      <MoneyInput label="Giá trị dự kiến" name="value" />
      <Input label="Dự kiến chốt" name="expected_close" type="date" />
      <CustomFields entity="deal" />
    </FormDialog>
  )
}

export function QuoteDialog({ dealId, onClose }: { dealId: string; onClose: () => void }) {
  const send = useSend(), { data: d } = useQuery({ queryKey: ['deal', dealId], queryFn: () => get(`/deals/${dealId}`) })
  if (!d) return null
  return (
    <FormDialog title={`Ghi nhận báo giá, phiên bản ${(d.quotes[0]?.version ?? 0) + 1}`} submit="Lưu báo giá" onClose={onClose} onSubmit={v =>
      send('POST', `/deals/${dealId}/quotes`, { number: v.number, amount: readMoney(v.amount), sent_on: v.sent_on, link: v.link, note: v.note, followup_at: fromLocal(v.followup!), version: d.version })}>
      <Input label="Số báo giá" name="number" required autoFocus defaultValue={d.quotes[0]?.number} />
      <MoneyInput label="Giá trị" name="amount" required value={d.value || undefined} />
      <Input label="Ngày gửi" name="sent_on" type="date" required defaultValue={todayLocal()} />
      <Input label="Liên kết tài liệu" name="link" type="url" placeholder="https://" />
      <DueInput name="followup" label="Hẹn hỏi phản hồi" initial={toLocal(d.suggested_followup)} />
      <Area label="Ghi chú" name="note" rows={2} />
    </FormDialog>
  )
}
export function MoveDialog({ deal, to, onClose }: { deal: any; to: any; onClose: () => void }) {
  const send = useSend(), { config, user } = useMe(), won = to.kind === 'won'
  return (
    <FormDialog title={`${to.name}: ${deal.title}`} submit={won ? 'Ghi nhận thắng' : 'Ghi nhận thua'} danger={!won} onClose={onClose} onSubmit={v => send('POST', `/deals/${deal.id}/move`, won
      ? { stage: to.key, version: deal.version, value: readMoney(v.value), won_ref: v.won_ref, handover_to: v.user, handover_ref: v.handover_ref, note: v.note }
      : { stage: to.key, version: deal.version, lost_reason: v.lost_reason, note: v.note })}>
      {won ? <><MoneyInput label="Giá trị chốt" name="value" required value={deal.value} /><Input label="Số hợp đồng" name="won_ref" />
        <PersonSelect label="Người nhận bàn giao" value={deal.owner_id ?? user.id} /><Input label="Tham chiếu hồ sơ dự án" name="handover_ref" /></>
        : <><Select label="Lý do mất" name="lost_reason" required options={config.lossReasons.map(r => [r, r])} /><p className="full muted">Các việc còn mở của cơ hội này sẽ được hủy. Lịch sử vẫn giữ nguyên.</p></>}
      <Area label="Ghi chú" name="note" rows={2} />
    </FormDialog>
  )
}

export function AssignDialog({ title, url, version, current, field = 'owner_id', onClose, note }: { title: string; url: string; version?: number; current?: string; field?: string; onClose: () => void; note?: ReactNode }) {
  const send = useSend()
  return <FormDialog title={title} submit="Giao" onClose={onClose} onSubmit={v => send('POST', url, { [field]: v.user, ...(version ? { version } : {}) })}>{note && <p className="full muted">{note}</p>}<PersonSelect value={current} /></FormDialog>
}

/** Lịch, lịch sử trao đổi và tệp của một hồ sơ. */
export function Timeline({ data, parent, kind, readOnly }: { data: any; parent: Parent; kind: 'lead' | 'company' | 'deal'; readOnly?: boolean }) {
  const [dlg, setDlg] = useState<{ k: string; task?: any } | null>(null), qc = useQueryClient(), [err, setErr] = useState(''), close = () => setDlg(null)
  const open = data.tasks.filter((t: any) => t.status === 'open'), closed = data.tasks.filter((t: any) => t.status !== 'open')
  const upload = async (file?: File) => {
    if (!file) return
    const f = new FormData(); f.append('file', file); setErr('')
    try { await api('POST', `/files?kind=${kind}&id=${data.id}`, f); await qc.invalidateQueries() } catch (e) { setErr((e as Error).message) }
  }
  return (
    <>
      <section className="panel">
        <header><h2><ListTodo />Việc cần làm</h2>{!readOnly && <button onClick={() => setDlg({ k: 'task' })}><Plus />Thêm việc</button>}</header>
        {!open.length && <Empty>Chưa có việc nào được đặt.</Empty>}
        <ul className="rows">{open.map((t: any) => (
          <li key={t.id} id={`x-${t.id}`}><TypeIcon type={t.type} /><div className="grow"><strong>{t.title}</strong><p className="muted"><span className={new Date(t.due_at) < new Date() ? 'late' : ''}>{dateTime(t.due_at)}</span> · {t.assignee_name}{t.moves > 0 && ` · đã dời ${t.moves} lần`}</p></div>
            {!readOnly && <div className="actions"><button onClick={() => setDlg({ k: 'done', task: t })}><Check />Ghi kết quả</button><button className="ghost" onClick={() => setDlg({ k: 'move', task: t })}><CalendarClock />Đổi hẹn</button><button className="ghost" onClick={() => setDlg({ k: 'cancel', task: t })}><X />Hủy</button></div>}</li>))}</ul>
        {closed.length > 0 && <details><summary>{closed.length} việc đã đóng</summary><ul className="rows">{closed.map((t: any) => <li key={t.id}><div className="grow">{t.title}<p className="muted">{t.assignee_name} · {dateTime(t.closed_at)}{t.cancel_reason && ` · ${t.cancel_reason}`}</p></div><Tag>{t.status === 'done' ? 'Hoàn thành' : 'Đã hủy'}</Tag></li>)}</ul></details>}
      </section>
      <section className="panel">
        <header><h2><History />Lịch sử</h2>{!readOnly && <button className="primary" onClick={() => setDlg({ k: 'log' })}><MessageSquarePlus />Ghi trao đổi</button>}</header>
        {!data.activities.length && <Empty>Chưa có trao đổi nào.</Empty>}
        <ol className="history">{data.activities.map((a: any) => <li key={a.id} id={`x-${a.id}`} className={a.type}><TypeIcon type={a.type} /><div className="grow"><p className="muted">{a.type !== 'system' && <b>{ACTIVITY[a.type]}</b>} {a.user_name} · {dateTime(a.at)}</p><p className="body">{a.body}</p></div></li>)}</ol>
      </section>
      <section className="panel">
        <header><h2><Paperclip />Tệp</h2>{!readOnly && <label className="button"><Upload />Tải tệp lên<input type="file" className="sr" onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} /></label>}</header>
        {err && <p className="error" role="alert">{err}</p>}
        {!data.attachments.length && <Empty>Chưa có tệp. Mỗi tệp tối đa 20 MB.</Empty>}
        <ul className="rows">{data.attachments.map((f: any) => <li key={f.id}><span className="type" aria-hidden="true"><FileText /></span><div className="grow"><a href={`/api/files/${f.id}`}>{f.filename}</a><p className="muted">{Math.max(1, Math.round(f.size / 1024))} KB · {f.user_name} · {dateTime(f.created_at)}</p></div></li>)}</ul>
      </section>
      {dlg?.k === 'task' && <TaskDialog parent={parent} onClose={close} />}
      {dlg?.k === 'log' && <ContactDialog parent={parent} onClose={close} />}
      {dlg?.k === 'done' && <ContactDialog task={dlg.task} onClose={close} />}
      {dlg?.k === 'move' && <RescheduleDialog task={dlg.task} onClose={close} />}
      {dlg?.k === 'cancel' && <CancelTaskDialog task={dlg.task} onClose={close} />}
    </>
  )
}
export const QuoteList = ({ quotes }: { quotes: any[] }) => <ul className="rows">{quotes.map((q, i) => <li key={q.id}><div className="grow"><strong>{q.link ? <a href={q.link} target="_blank" rel="noreferrer">{q.number}</a> : q.number}</strong> phiên bản {q.version}<p className="muted">Gửi {plainDate(q.sent_on)}{i === 0 && ` · ${daysSince(q.sent_on)} ngày trước`} · {q.user_name}{q.note && ` · ${q.note}`}</p></div><span className="num">{money(q.amount)}</span></li>)}</ul>

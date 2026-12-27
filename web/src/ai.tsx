import { Check, ClipboardCopy, ClipboardPaste, ListTodo, MessageSquareText, RefreshCw, ScrollText, Sparkles, ThumbsDown, ThumbsUp, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ACTIVITY, api, dateTime, fromLocal, get, newKey, qs, TASK_TYPE, toLocal, useMe, useSend } from './api.ts'
import { Duplicates, TaskDialog } from './forms.tsx'
import { Dialog, Field, Input, MoneyInput, readMoney, Select, Tag } from './ui.tsx'

type Kind = 'summary' | 'next_steps' | 'script' | 'intake'
type Parent = { lead_id?: string; company_id?: string; deal_id?: string }
export type Run = { id: string; kind: Kind; status: 'running' | 'succeeded' | 'failed'; output: any; sources: any; feedback: number | null; created_at: string; changed: boolean; error: string | null; proposals: any[] }

export function useAi() {
  const { user } = useMe()
  const q = useQuery({ queryKey: ['ai-status'], queryFn: () => get<{ on: boolean; used: number; limit: number }>('/ai/status'), enabled: user.has_business && user.role !== 'support', staleTime: 30_000 })
  return q.data ?? { on: false, used: 0, limit: 0 }
}

/** Gửi yêu cầu rồi hỏi lại mỗi giây cho đến khi có kết quả. */
function useRun(kind: Kind, parent: Parent, opt: { latest: boolean }) {
  const qc = useQueryClient(), [id, setId] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), key = useRef('')
  const every = (r?: Run | null) => (r?.status === 'running' ? 1000 : false)
  const last = useQuery({ queryKey: ['ai-last', kind, parent], queryFn: () => get<{ run: Run | null }>(`/ai/runs${qs({ kind, ...parent })}`), enabled: opt.latest && !id, refetchInterval: q => every(q.state.data?.run) })
  const mine = useQuery({ queryKey: ['ai-run', id], queryFn: () => get<Run>(`/ai/runs/${id}`), enabled: !!id, refetchInterval: q => every(q.state.data) })
  const start = async (body: object = {}) => {
    setError(''); setBusy(true)
    // Giữ mã khi mất mạng để bấm lại không gọi AI hai lần.
    key.current ||= newKey()
    try {
      const r = await api('POST', '/ai/runs', { kind, ...parent, ...body }, key.current)
      key.current = ''; setId(r.id)
      void qc.invalidateQueries({ queryKey: ['ai-status'] })
    } catch (e: any) { if (e.status) key.current = ''; setError(e.message) } finally { setBusy(false) }
  }
  const run = id ? mine.data ?? null : last.data?.run ?? null
  return { run, start, error: error || run?.error || mine.error?.message || '', busy: busy || (!!id && mine.isPending) || run?.status === 'running', reset: () => { setId(''); setError('') } }
}

const GROUP: Record<string, string> = { need: 'Khách cần gì', status: 'Đang tới đâu', blocker: 'Vướng mắc', commitment: 'Đã hứa, đã hẹn' }

function Refs({ refs, run, data }: { refs: string[]; run: Run; data: any }) {
  return <span className="refs">{refs.map(r => {
    const id = run.sources?.items?.[r], act = data.activities.find((a: any) => a.id === id), task = data.tasks.find((t: any) => t.id === id)
    if (!act && !task) return <span key={r}>{r === 'HS' ? 'Hồ sơ' : r.startsWith('B') ? (data.deals ? 'Cơ hội' : 'Báo giá') : 'Nguồn không còn hiển thị'}</span>
    return <a key={r} href={`#x-${id}`} onClick={e => { e.preventDefault(); const el = document.getElementById(`x-${id}`); el?.scrollIntoView({ block: 'center' }); el?.classList.add('flash'); setTimeout(() => el?.classList.remove('flash'), 1600) }}>{act ? `${ACTIVITY[act.type]} ${dateTime(act.at)}` : `Việc: ${task.title}`}</a>
  })}</span>
}
const Working = ({ text }: { text: string }) => <p className="ai-working" role="status"><Sparkles />{text}</p>

function Result({ run, again, busy, children }: { run: Run; again?: () => void; busy: boolean; children: ReactNode }) {
  const [vote, setVote] = useState(run.feedback)
  const rate = async (value: 1 | -1) => { setVote(value); await api('POST', `/ai/runs/${run.id}/feedback`, { value }, newKey()).catch(() => setVote(run.feedback)) }
  return (
    <div className="ai-result">
      {run.changed && <p className="notice"><TriangleAlert />Hồ sơ đã có thay đổi sau lần chạy này.</p>}
      {children}
      <footer><small className="grow">AI viết lúc {dateTime(run.created_at)}{run.sources?.total > run.sources?.used && `, dựa trên ${run.sources.used} trong ${run.sources.total} trao đổi`}. Hãy kiểm tra trước khi dùng.</small>
        <button className="icon ghost" aria-label="Hữu ích" title="Hữu ích" aria-pressed={vote === 1} onClick={() => void rate(1)}><ThumbsUp /></button><button className="icon ghost" aria-label="Chưa đúng" title="Chưa đúng" aria-pressed={vote === -1} onClick={() => void rate(-1)}><ThumbsDown /></button>
        {again && <button className="ghost" disabled={busy} onClick={again}><RefreshCw />Làm lại</button>}</footer>
    </div>
  )
}

function Summary({ parent, data }: { parent: Parent; data: any }) {
  const { run, start, error, busy } = useRun('summary', parent, { latest: true }), o = run?.status === 'succeeded' ? run.output : null
  return <>{busy ? <Working text="AI đang đọc hồ sơ…" /> : o ? <Result key={run!.id} run={run!} again={() => void start()} busy={busy}>
    {!o.points.length && <p className="muted">Hồ sơ chưa có đủ thông tin để tóm tắt.</p>}
    <dl className="ai-points">{Object.entries(GROUP).map(([g, l]) => { const items = o.points.filter((p: any) => p.group === g); return items.length ? <div key={g}><dt>{l}</dt>{items.map((p: any, i: number) => <dd key={i}>{p.text}<Refs refs={p.refs} run={run!} data={data} /></dd>)}</div> : null })}</dl>
    {o.dropped > 0 && <small>Đã bỏ {o.dropped} ý không có nguồn.</small>}
  </Result> : <Start onClick={() => void start()} label="Tóm tắt hồ sơ" text="Nắm nhanh nhu cầu, tình trạng, vướng mắc và điều đã hứa với khách." />}
    {error && !busy && <p className="error" role="alert">{error}</p>}</>
}
const Start = ({ onClick, label, text }: { onClick: () => void; label: string; text: string }) => <div className="ai-start"><p className="muted">{text}</p><button className="primary" onClick={onClick}><Sparkles />{label}</button></div>

function Steps({ parent, data }: { parent: Parent; data: any }) {
  const { run, start, error, busy } = useRun('next_steps', parent, { latest: true }), o = run?.status === 'succeeded' ? run.output : null, [pick, setPick] = useState<any>(null)
  return <>{busy ? <Working text="AI đang tìm việc nên làm tiếp…" /> : o ? <Result key={run!.id} run={run!} again={() => void start()} busy={busy}>
    {!o.steps.length && <p className="muted">AI chưa có gợi ý nào.</p>}
    <ul className="rows">{o.steps.map((s: any, i: number) => <li key={i}><div className="grow"><strong>{s.title}</strong><p className="muted">{TASK_TYPE[s.type]}{s.due_at && ` · ${dateTime(s.due_at)}`}</p><p>{s.reason}</p><Refs refs={s.refs} run={run!} data={data} /></div><button onClick={() => setPick(s)}><ListTodo />Thêm việc</button></li>)}</ul>
  </Result> : <Start onClick={() => void start()} label="Gợi ý việc tiếp theo" text="Tối đa 3 việc kèm lý do. Bạn xem lại rồi mới thêm vào lịch." />}
    {error && !busy && <p className="error" role="alert">{error}</p>}
    {pick && <TaskDialog parent={parent} initial={pick} onClose={() => setPick(null)} />}</>
}

const PURPOSE: [string, string][] = [['first_call', 'Liên hệ lần đầu'], ['follow_up', 'Hỏi thăm, chốt bước tiếp'], ['quote', 'Hỏi phản hồi báo giá'], ['revive', 'Nối lại liên hệ'], ['thanks', 'Cảm ơn']]
const CHANNEL: [string, string][] = [['call', 'Gọi điện'], ['message', 'Tin nhắn'], ['email', 'Email']]
function Script({ parent }: { parent: Parent }) {
  const { run, start, error, busy } = useRun('script', parent, { latest: true }), o = run?.status === 'succeeded' ? run.output : null, [copied, setCopied] = useState(''), box = useRef<HTMLTextAreaElement>(null)
  const go = (f: HTMLFormElement) => { const v = new FormData(f); setCopied(''); void start({ purpose: v.get('purpose'), channel: v.get('channel'), note: v.get('note') }) }
  const copy = async () => {
    const text = [o.subject, box.current!.value].filter(Boolean).join('\n\n')
    try { await navigator.clipboard.writeText(text); setCopied('Đã sao chép') } catch { box.current!.select(); setCopied('Nhấn Ctrl+C để sao chép') }
  }
  return <>
    <form className="ai-form" onSubmit={e => { e.preventDefault(); go(e.currentTarget) }}><Select label="Mục đích" name="purpose" value="follow_up" options={PURPOSE} /><Select label="Hình thức" name="channel" value="call" options={CHANNEL} /><Input label="Lưu ý thêm" name="note" maxLength={500} full placeholder="Khách thích nói ngắn, cần nhắc ưu đãi…" /><button className={o ? '' : 'primary'} disabled={busy}><Sparkles />{o ? 'Soạn lại' : 'Soạn kịch bản'}</button></form>
    {busy ? <Working text="AI đang soạn…" /> : o && <Result key={run!.id} run={run!} busy={busy}>
      {o.subject && <p><b>Tiêu đề:</b> {o.subject}</p>}
      <textarea ref={box} aria-label="Nội dung kịch bản" rows={Math.min(16, 3 + Math.ceil(o.body.length / 75) + o.body.split('\n').length)} defaultValue={o.body} />
      {o.tips.length > 0 && <ul className="tips">{o.tips.map((t: string, i: number) => <li key={i}>{t}</li>)}</ul>}
      <div className="actions"><button onClick={() => void copy()}><ClipboardCopy />Sao chép</button><span className="muted" role="status">{copied || 'CRM không tự gửi cho khách.'}</span></div>
    </Result>}
    {error && !busy && <p className="error" role="alert">{error}</p>}</>
}

/** Khung trợ lý trên trang hồ sơ. Khách hàng chỉ có phần tóm tắt. */
export function AiPanel({ parent, data, active, optOut }: { parent: Parent; data: any; active: boolean; optOut: boolean }) {
  const { user } = useMe(), ai = useAi(), [tab, setTab] = useState<Kind>('summary'), [paste, setPaste] = useState(false)
  if (!ai.on || user.role === 'support') return null
  const tabs: [Kind, string, LucideIcon][] = [['summary', 'Tóm tắt', ScrollText], ...(parent.company_id || !active ? [] : [['next_steps', 'Việc tiếp theo', ListTodo], ['script', 'Kịch bản', MessageSquareText]] as [Kind, string, LucideIcon][])]
  return (
    <section className="panel ai">
      <header><h2><Sparkles />Trợ lý AI</h2>{!optOut && <div className="actions"><small>Còn {Math.max(0, ai.limit - ai.used)} lượt hôm nay</small>{active && !parent.company_id && <button onClick={() => setPaste(true)}><ClipboardPaste />Nhập từ văn bản</button>}</div>}</header>
      {optOut ? <p className="muted">Khách này được đánh dấu không dùng AI.</p> : <>
        {tabs.length > 1 && <div className="segmented" role="group" aria-label="Tính năng AI">{tabs.map(([k, l, I]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}><I />{l}</button>)}</div>}
        {tab === 'summary' && <Summary parent={parent} data={data} />}{tab === 'next_steps' && <Steps parent={parent} data={data} />}{tab === 'script' && <Script parent={parent} />}</>}
      {paste && <IntakeDialog parent={parent} onClose={() => setPaste(false)} />}
    </section>
  )
}

export function OptOut({ url, value }: { url: string; value: boolean }) {
  const { user } = useMe(), ai = useAi(), send = useSend(), [error, setError] = useState('')
  if (user.role === 'support' || (!ai.on && !value)) return null
  return <><label className="check opt-out"><input type="checkbox" checked={value} onChange={e => { setError(''); send('PUT', url, { value: e.target.checked }).catch(x => setError(x.message)) }} /> Không dùng AI với khách này</label>{error && <p className="error" role="alert">{error}</p>}</>
}

const FIELD: Record<string, string> = { name: 'Tên khách', company_name: 'Công ty', phone: 'Điện thoại', email: 'Email', need: 'Nhu cầu', expected_timing: 'Thời gian dự kiến', value: 'Giá trị', expected_close: 'Dự kiến chốt' }
const TITLE: Record<string, string> = { create_lead: 'Tạo lead', add_activity: 'Ghi trao đổi', create_task: 'Đặt việc', add_tag: 'Gắn nhãn' }

/** Dán nội dung, xem từng đề xuất, sửa và chọn mục cần lưu. */
export function IntakeDialog({ parent = {}, onClose }: { parent?: Parent; onClose: () => void }) {
  const { run, start, error, busy, reset } = useRun('intake', parent, { latest: false }), [text, setText] = useState('')
  const ready = run?.status === 'succeeded' && !busy
  return (
    <Dialog title="Nhập từ văn bản" wide onClose={onClose}>
      {ready ? <Review key={run.id} run={run} onBack={reset} onClose={onClose} /> : busy ? <Working text="AI đang đọc nội dung…" /> : <form onSubmit={e => { e.preventDefault(); void start({ text }) }}>
        <Field label="Nội dung" full hint={`${text.length.toLocaleString('vi-VN')}/20.000 ký tự. Nội dung gửi tới nhà cung cấp AI sau khi che số điện thoại, email và mã số thuế.`}><textarea rows={12} required maxLength={20_000} value={text} onChange={e => setText(e.target.value)} placeholder="Dán đoạn chat, email hoặc ghi chú cuộc gọi" /></Field>
        {error && <p className="error" role="alert">{error}</p>}
        <footer><button className="primary" disabled={!text.trim()}><Sparkles />Đọc nội dung</button></footer></form>}
    </Dialog>
  )
}
function Review({ run, onBack, onClose }: { run: Run; onBack: () => void; onClose: () => void }) {
  const send = useSend(), nav = useNavigate(), { config } = useMe(), [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(run.proposals.map(p => [p.id, p.grounded && (p.action !== 'create_task' || !!p.payload.due_at) || p.action === 'create_lead'])))
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), lead = run.proposals.find(p => p.action === 'create_lead'), [w, setW] = useState({ phone: lead?.payload.phone ?? '', email: lead?.payload.email ?? '', name: lead?.payload.name ?? '' })
  const picked = run.proposals.filter(p => on[p.id])
  const save = async (f: HTMLFormElement) => {
    const v = new FormData(f), g = (p: any, k: string) => String(v.get(`${p.id}.${k}`) ?? '')
    const payload = (p: any) => p.action === 'create_lead' ? Object.fromEntries(['name', 'company_name', 'phone', 'email', 'source', 'need', 'expected_timing'].map(k => [k, g(p, k)]))
      : p.action === 'update_field' ? { field: p.payload.field, value: p.payload.field === 'value' ? readMoney(g(p, 'value')) : g(p, 'value') }
        : p.action === 'add_activity' ? { type: g(p, 'type'), body: g(p, 'body') } : p.action === 'create_task' ? { title: g(p, 'title'), type: g(p, 'type'), due_at: fromLocal(g(p, 'due_at')) } : { tag_id: p.payload.tag_id }
    setBusy(true); setError('')
    try {
      const r = await send('POST', `/ai/runs/${run.id}/apply`, { items: picked.map(p => ({ id: p.id, payload: payload(p) })) })
      onClose()
      if (lead) nav(`/leads/${r.id}`)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  if (!run.proposals.length) return <><p>Không tìm thấy thông tin nào để cập nhật từ nội dung này.</p><footer className="foot"><button onClick={onBack}>Sửa nội dung</button></footer></>
  const track = (k: string) => (e: any) => setW(o => ({ ...o, [k]: e.target.value }))
  const body = (p: any) => {
    const n = (k: string) => `${p.id}.${k}`, x = p.payload
    if (p.action === 'create_lead') return <><Input label="Tên khách" name={n('name')} required defaultValue={x.name} onChange={track('name')} /><Input label="Công ty" name={n('company_name')} defaultValue={x.company_name ?? ''} /><Input label="Điện thoại" name={n('phone')} type="tel" defaultValue={x.phone ?? ''} onChange={track('phone')} hint="Cần điện thoại hoặc email" /><Input label="Email" name={n('email')} type="email" defaultValue={x.email ?? ''} onChange={track('email')} /><Duplicates {...w} /><Select label="Nguồn" name={n('source')} required options={config.sources.map(s => [s.key, s.name])} /><Input label="Thời gian dự kiến" name={n('expected_timing')} defaultValue={x.expected_timing ?? ''} /><Field label="Nhu cầu" full><textarea name={n('need')} rows={2} defaultValue={x.need ?? ''} /></Field></>
    if (p.action === 'update_field') return x.field === 'value' ? <MoneyInput label="Giá trị mới" name={n('value')} value={x.value} required /> : x.field === 'need' ? <Field label="Nội dung mới" full><textarea name={n('value')} rows={2} defaultValue={x.value} /></Field> : <Input label="Giá trị mới" name={n('value')} type={x.field === 'expected_close' ? 'date' : 'text'} defaultValue={x.value} />
    if (p.action === 'add_activity') return <><Select label="Hình thức" name={n('type')} value={x.type} options={Object.entries(ACTIVITY).filter(([k]) => k !== 'system')} /><Field label="Nội dung" full><textarea name={n('body')} rows={4} required defaultValue={x.body} /></Field></>
    if (p.action === 'create_task') return <><Input label="Việc cần làm" name={n('title')} required defaultValue={x.title} full /><Select label="Loại" name={n('type')} value={x.type} options={Object.entries(TASK_TYPE).filter(([k]) => k !== 'handover')} /><Input label="Thời điểm" name={n('due_at')} type="datetime-local" required defaultValue={x.due_at ? toLocal(x.due_at) : ''} hint={x.due_at ? undefined : 'Nội dung không nói rõ ngày. Hãy chọn.'} /></>
    return null
  }
  return (
    <form onSubmit={e => { e.preventDefault(); void save(e.currentTarget) }}>
      <p className="muted">Kiểm tra, sửa và bỏ chọn mục không cần. Chưa có gì được lưu.</p>
      <ul className="proposals">{run.proposals.map(p => <li key={p.id} data-off={!on[p.id] || undefined}>
        <label className="check"><input type="checkbox" checked={!!on[p.id]} disabled={p.action === 'create_lead'} onChange={e => setOn(o => ({ ...o, [p.id]: e.target.checked }))} /><strong>{p.action === 'update_field' ? `Sửa ${FIELD[p.payload.field]?.toLowerCase()}` : TITLE[p.action]}{p.action === 'add_tag' && `: ${p.payload.name}`}</strong></label>
        {!p.grounded && <Tag tone="warn"><TriangleAlert />Chưa khớp với nội dung gốc, hãy kiểm tra kỹ</Tag>}
        {on[p.id] && <div className="fields">{body(p)}</div>}
        {p.evidence && <blockquote>{p.evidence}</blockquote>}</li>)}</ul>
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" className="ghost" onClick={onBack}>Sửa nội dung</button><button className="primary" disabled={busy || !picked.length}><Check />{busy ? 'Đang lưu…' : `Lưu ${picked.length} mục`}</button></footer>
    </form>
  )
}

import { CalendarClock, CalendarX2, ChevronLeft, ChevronRight, CircleAlert, X, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode, useLayoutEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ApiError, dateTime, get, type CustomField, useMe } from './api.ts'

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    // showModal đưa con trỏ vào nút Đóng; chuyển sang ô nhập đầu tiên để gõ được ngay.
    d.querySelector<HTMLElement>('form :is(input:not([type=checkbox]), textarea, select)')?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} className={wide ? 'dialog wide' : 'dialog'} aria-labelledby={id} onCancel={e => { if (e.target === ref.current) { e.preventDefault(); onClose() } }}>
      <header><h2 id={id}>{title}</h2><button type="button" className="ghost icon" aria-label="Đóng" onClick={onClose}><X /></button></header>
      {children}
    </dialog>
  )
}

export type Values = Record<string, string>
/** Hộp thoại biểu mẫu. Chặn bấm lưu hai lần, giữ nội dung đã nhập khi có lỗi. */
export function FormDialog({ title, submit, onSubmit, onClose, children, wide, danger }: { title: string; submit: string; onSubmit: (v: Values) => Promise<unknown>; onClose: () => void; children: ReactNode; wide?: boolean; danger?: boolean }) {
  return <Dialog title={title} onClose={onClose} wide={wide}><Form submit={submit} danger={danger} onSubmit={async v => { await onSubmit(v); onClose() }}>{children}</Form></Dialog>
}
export function Form({ submit, onSubmit, children, danger }: { submit: string; onSubmit: (v: Values) => Promise<unknown>; children: ReactNode; danger?: boolean }) {
  const [error, setError] = useState<ApiError | Error | null>(null), [busy, setBusy] = useState(false), lock = useRef(false)
  const go = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); e.stopPropagation()
    if (lock.current) return
    const v = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, x]) => [k, String(x)]))
    lock.current = true; setBusy(true); setError(null)
    try { await onSubmit(v) } catch (x) { setError(x as Error) } finally { lock.current = false; setBusy(false) }
  }
  return (
    <form onSubmit={go}>
      <div className="fields">{children}</div>
      {error && <p className="error" role="alert">{error.message}</p>}
      <footer><button className={danger ? 'danger' : 'primary'} disabled={busy}>{busy ? 'Đang lưu…' : submit}</button></footer>
    </form>
  )
}

export const Field = ({ label, hint, children, full }: { label: string; hint?: string; children: ReactNode; full?: boolean }) =>
  <label className={full ? 'field full' : 'field'}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
export const Input = ({ label, hint, full, ...p }: { label: string; hint?: string; full?: boolean } & InputHTMLAttributes<HTMLInputElement>) =>
  <Field label={p.required ? `${label} *` : label} hint={hint} full={full}><input {...p} /></Field>
export const Area = ({ label, required, ...p }: { label: string; name: string; required?: boolean; defaultValue?: string; rows?: number; placeholder?: string; autoFocus?: boolean }) =>
  <Field label={required ? `${label} *` : label} full><textarea rows={3} required={required} {...p} /></Field>
export const Select = ({ label, name, options, value, required, empty, onChange }: { label: string; name: string; options: [string, string][]; value?: string | null; required?: boolean; empty?: string; onChange?: (v: string) => void }) =>
  <Field label={required ? `${label} *` : label}>
    <select name={name} defaultValue={value ?? ''} required={required} onChange={e => onChange?.(e.target.value)}>
      {(empty !== undefined || (required && !value)) && <option value="">{empty ?? 'Chọn…'}</option>}
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  </Field>

export const group = (s: string) => s.replace(/\D/g, '').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+$)/g, '.')
export function MoneyInput({ label, name, value, required }: { label: string; name: string; value?: number; required?: boolean }) {
  const { config } = useMe(), whole = new Intl.NumberFormat('vi', { style: 'currency', currency: config.currency }).resolvedOptions().maximumFractionDigits === 0
  const [v, set] = useState(value === undefined ? '' : whole ? group(String(Math.round(value))) : String(value))
  return <Input label={`${label} (${config.currency})`} name={name} required={required} inputMode="decimal" type={whole ? 'text' : 'number'} step="0.01" min="0" value={v} onChange={e => set(whole ? group(e.target.value) : e.target.value)} />
}
export const readMoney = (s: string | undefined) => (!s ? 0 : /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : Number(s.replace(/\./g, '')))

export function CustomFields({ entity, values = {} }: { entity: CustomField['entity']; values?: Record<string, any> }) {
  const { config } = useMe()
  return config.customFields.filter(f => f.entity === entity).map(f => {
    const name = `custom.${f.key}`, v = values[f.key]
    if (f.type === 'select') return <Select key={name} label={f.label} name={name} value={v} required={f.required} empty="Chưa chọn" options={f.options.map(o => [o, o])} />
    if (f.type === 'boolean') return <Select key={name} label={f.label} name={name} value={v === undefined ? '' : String(v)} required={f.required} empty="Chưa chọn" options={[['true', 'Có'], ['false', 'Không']]} />
    return <Input key={name} label={f.label} name={name} required={f.required} defaultValue={v ?? ''} type={f.type === 'text' ? 'text' : f.type} step="any" />
  })
}
export const readCustom = (fields: CustomField[], entity: string, v: Values) =>
  Object.fromEntries(fields.filter(f => f.entity === entity && `custom.${f.key}` in v).map(f => {
    const x = v[`custom.${f.key}`]!
    return [f.key, x === '' ? null : f.type === 'boolean' ? x === 'true' : f.type === 'number' ? Number(x) : x]
  }))
export function CustomView({ entity, values }: { entity: CustomField['entity']; values: Record<string, any> }) {
  const { config } = useMe()
  return config.customFields.filter(f => f.entity === entity && values[f.key] !== undefined)
    .map(f => <Fact key={f.key} label={f.label}>{f.type === 'boolean' ? (values[f.key] ? 'Có' : 'Không') : String(values[f.key])}</Fact>)
}
export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (children ? <div><dt>{label}</dt><dd>{children}</dd></div> : null)

export const Tag = ({ tone = '', children }: { tone?: string; children: ReactNode }) => <span className={`tag ${tone}`}>{children}</span>
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>

const HUES = [168, 215, 262, 320, 12, 38, 140, 195]
/** Ảnh đại diện từ chữ cái đầu của tên gọi; màu cố định theo tên. */
export function Avatar({ name, size }: { name: string; size?: 'sm' }) {
  const words = name.trim().split(/\s+/), hue = HUES[[...name].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7) % HUES.length]
  return <span className={`avatar ${size ?? ''}`} aria-hidden="true" style={{ background: `hsl(${hue} 55% 88%)`, color: `hsl(${hue} 65% 24%)` }}>{(words.length > 1 ? words[0]![0]! + words.at(-1)![0]! : words[0]!.slice(0, 2)).toUpperCase()}</span>
}

/** Menu thả xuống, đóng khi bấm ra ngoài, nhấn Escape hoặc chọn một mục. */
export function Menu({ label, trigger, className = '', align = 'left', onOpen, children }: { label?: string; trigger: ReactNode; className?: string; align?: 'left' | 'right'; onOpen?: () => void; children: ReactNode }) {
  const [open, set] = useState(false), ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) set(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { set(false); ref.current?.querySelector('button')?.focus() } }
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  return <div className="menu" ref={ref}><button type="button" className={className} aria-label={label} title={label} aria-expanded={open} onClick={() => { if (!open) onOpen?.(); set(!open) }}>{trigger}</button>{open && <ul className={`pop ${align}`} onClick={() => set(false)}>{children}</ul>}</div>
}
export function Due({ at }: { at: string | null }) {
  if (!at) return <Tag tone="warn"><CalendarX2 />Chưa có lịch</Tag>
  return <span className={new Date(at) < new Date() ? 'due late num' : 'due num'}>{new Date(at) < new Date() ? <><CircleAlert />Quá hạn </> : <CalendarClock />}{dateTime(at)}</span>
}

/** Hiển thị trạng thái tải, lỗi hoặc nội dung. */
const Bone = ({ w, h }: { w?: string; h?: number }) => <i className="bone" style={{ width: w, height: h }} />
const times = (n: number, f: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => f(i))
const Lines = ({ n }: { n: number }) => <ul className="rows">{times(n, i => <li key={i}><i className="bone round" /><div className="grow"><Bone w={['52%', '38%', '64%', '45%'][i % 4]} /><Bone w={['30%', '46%', '24%', '36%'][i % 4]} h={10} /></div><Bone w="64px" /></li>)}</ul>
const Block = ({ n }: { n: number }) => <div className="panel"><Bone w="38%" h={16} /><Lines n={n} /></div>
const Tiles = () => <dl className="kpis">{times(4, i => <div key={i}><Bone w="70%" /><Bone w="48%" h={26} /><Bone w="60%" h={10} /></div>)}</dl>
const Bars = () => <div className="panel"><Bone w="38%" h={16} /><div className="bone-bars">{times(6, i => <Bone key={i} h={[70, 110, 90, 150, 120, 180][i]} />)}</div></div>
const SHAPE = {
  list: () => <div className="panel"><Lines n={6} /></div>,
  dashboard: () => <><div className="panel"><Bone w="30%" h={16} /><Bone w="55%" h={24} /><Bone h={12} /></div><Tiles /><div className="wide-left"><Bars /><Block n={3} /></div><Block n={4} /></>,
  report: () => <><Tiles /><div className="two"><Block n={3} /><Block n={3} /><Block n={3} /><Block n={3} /></div></>,
  board: () => <div className="board">{times(4, c => <div key={c} className="column"><Bone w="60%" h={16} />{times([3, 2, 3, 1][c]!, i => <div key={i} className="card"><div className="person"><i className="bone round" /><div className="grow"><Bone w="80%" /><Bone w="55%" h={10} /></div></div><Bone w="45%" /><Bone w="70%" h={10} /></div>)}</div>)}</div>,
  detail: () => <><div className="bone-head"><Bone w="48px" h={48} /><div className="grow"><Bone w="min(320px, 70%)" h={24} /><Bone w="min(180px, 40%)" /></div></div><div className="split"><div className="panel">{times(6, i => <div key={i}><Bone w="34%" h={10} /><Bone w={['70%', '52%', '84%'][i % 3]} /></div>)}</div><div><Block n={2} /><Block n={4} /></div></div></>,
}
/** Khung chờ cùng bố cục với nội dung sắp hiện, để trang không nhảy khi dữ liệu về. */
export const Skeleton = ({ as = 'list' }: { as?: keyof typeof SHAPE }) => <div className="skeleton" role="status"><span className="sr">Đang tải…</span><div aria-hidden="true">{SHAPE[as]()}</div></div>
export function Load({ q, as, children }: { q: { data: any; error: Error | null; refetch: () => void }; as?: keyof typeof SHAPE; children: (d: any) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>
  if (q.error) return <div className="empty" role="alert"><p>{q.error.message}</p><button onClick={() => q.refetch()}>Tải lại</button></div>
  return <Skeleton as={as} />
}
/** Cuộn ngang để mục đang mở nằm trong tầm nhìn. Dùng làm `ref` cho thanh menu và thanh giai đoạn. */
export const center = (box: HTMLElement | null) => {
  const on = box?.querySelector('.active, [aria-current]')
  if (box && on) { const a = box.getBoundingClientRect(), b = on.getBoundingClientRect(); box.scrollLeft += b.left + b.width / 2 - a.left - a.width / 2 }
}
/** Bảng danh sách. Trên điện thoại mỗi dòng thành một thẻ, tên cột lấy từ hàng tiêu đề. */
export function Table({ className = 'table', children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLTableElement>(null)
  useLayoutEffect(() => {
    const t = ref.current!, names = [...t.querySelectorAll('thead th')].map(h => h.textContent ?? '')
    for (const row of t.tBodies[0]?.rows ?? []) [...row.cells].forEach((c, i) => { c.dataset.label = names[i] ?? '' })
  })
  return <div className={`${className} as-cards`}><table ref={ref}>{children}</table></div>
}
export function Head({ title, sub, icon: I, children }: { title: ReactNode; sub?: ReactNode; icon?: LucideIcon; children?: ReactNode }) {
  return <header className="page-head">{I && <span className="page-icon" aria-hidden="true"><I /></span>}<div className="grow"><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="actions">{children}</div></header>
}
export function Pager({ total, offset, limit, onMove }: { total: number; offset: number; limit: number; onMove: (o: number) => void }) {
  if (total <= limit) return null
  return <nav className="pager" aria-label="Phân trang"><button disabled={!offset} onClick={() => onMove(offset - limit)}><ChevronLeft />Trước</button><span className="num">{offset + 1}–{Math.min(offset + limit, total)} / {total}</span><button disabled={offset + limit >= total} onClick={() => onMove(offset + limit)}>Sau<ChevronRight /></button></nav>
}

export const usePeople = () => useQuery({ queryKey: ['people'], queryFn: () => get<{ id: string; name: string; role: string }[]>('/people') }).data ?? []
export const PersonSelect = ({ name = 'user', label = 'Người phụ trách', value, empty, required = true }: { name?: string; label?: string; value?: string; empty?: string; required?: boolean }) => {
  const people = usePeople()
  return people.length ? <Select label={label} name={name} required={required} value={value} empty={empty} options={people.map(p => [p.id, p.name])} /> : null
}
export function useDebounced<T>(v: T, ms = 250) { const [d, set] = useState(v); useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t) }, [v, ms]); return d }

import { Copy, Goal, Pencil } from 'lucide-react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { compactMoney, get, useMe, useSend } from './api.ts'
import { Empty, Field, FormDialog, group, Load } from './ui.tsx'

type Target = { amount: number; month: string; elapsed: number; missing: number }
const label = (m: string) => `tháng ${+m.slice(5)}/${m.slice(0, 4)}`
export const share = (won: number, target: number) => Math.floor((won / target) * 100)

/** Tiến độ so với mục tiêu tháng. Vạch trên thanh là phần thời gian đã qua của tháng. */
export function GoalPanel({ target: t, won, canSet, own }: { target: Target; won: number; canSet: boolean; own: boolean }) {
  const [open, setOpen] = useState(false), gap = t.amount - won, past = Math.round(t.elapsed * 100)
  if (!t.amount && !canSet) return null
  return (
    <section className="panel goal"><header><h2><Goal />Mục tiêu {label(t.month)}</h2>{canSet && <button onClick={() => setOpen(true)}><Pencil />{t.amount ? 'Sửa mục tiêu' : 'Đặt mục tiêu'}</button>}</header>
      {t.amount ? <>
        <p className="goal-line"><strong className="num">{share(won, t.amount)}%</strong><span>Chốt <b className="num">{compactMoney(won)}</b> trên <b className="num">{compactMoney(t.amount)}</b>. {gap > 0 ? <>Còn thiếu <b className="num">{compactMoney(gap)}</b>.</> : 'Đã đạt mục tiêu.'}</span></p>
        <div className="meter" role="img" aria-label={`Đạt ${share(won, t.amount)}% mục tiêu, tháng đã qua ${past}%`}><i style={{ width: `${Math.min(won / t.amount, 1) * 100}%` }} /><u style={{ left: `${past}%` }} /></div>
        <small>Vạch đứng: tháng đã qua {past}%.{!own && t.missing > 0 && ` ${t.missing} người chưa có mục tiêu, nhưng phần họ chốt vẫn được tính.`}</small>
      </> : <Empty>Chưa đặt mục tiêu cho tháng này.</Empty>}
      {open && <TargetDialog onClose={() => setOpen(false)} />}
    </section>
  )
}

function TargetDialog({ onClose }: { onClose: () => void }) {
  const send = useSend(), { config, user } = useMe(), [month, setMonth] = useState(''), [edit, setEdit] = useState<Record<string, string>>({})
  const q = useQuery({ queryKey: ['targets', month], queryFn: () => get(`/targets${month ? `?month=${month}` : ''}`) }), d = q.data
  const text = (n?: number | null) => (n ? group(String(Math.round(n))) : ''), read = (s: string) => Number(s.replace(/\D/g, ''))
  const value = (p: any) => edit[p.id] ?? text(p.amount)
  const total = (d?.people ?? []).reduce((s: number, p: any) => s + read(value(p)), 0)
  const copy = () => setEdit(e => ({ ...e, ...Object.fromEntries(d.people.filter((p: any) => p.can_set && p.prev_amount).map((p: any) => [p.id, text(p.prev_amount)])) }))
  return (
    <FormDialog title="Mục tiêu tháng" submit={d && !d.open ? 'Đóng' : 'Lưu mục tiêu'} wide onClose={onClose} onSubmit={async () => {
      const items = d?.open ? d.people.filter((p: any) => p.can_set && edit[p.id] !== undefined && read(edit[p.id]!) !== (p.amount ?? 0)).map((p: any) => ({ user_id: p.id, amount: read(edit[p.id]!) })) : []
      if (items.length) await send('PUT', '/targets', { month: d.month, items })
    }}>
      <Field label="Tháng"><input type="month" required value={month || d?.month || ''} onChange={e => { if (e.target.value) { setMonth(e.target.value); setEdit({}) } }} /></Field>
      {d?.open && d.people.some((p: any) => p.can_set && p.prev_amount) && <div className="field"><span aria-hidden="true">&nbsp;</span><button type="button" onClick={copy}><Copy />Chép từ tháng trước</button></div>}
      <div className="full"><Load q={q}>{() => <>
        {!d.open && <p className="notice">Tháng đã qua, chỉ xem lại được.</p>}
        <ul className="rows targets">{d.people.map((p: any) => <li key={p.id}><div className="grow"><strong>{p.name}</strong><p className="muted">Tháng trước chốt {compactMoney(p.prev_won)}{p.prev_amount ? ` trên ${compactMoney(p.prev_amount)}` : ''}{!d.open && `. Tháng này chốt ${compactMoney(p.won)}`}</p></div>
          {d.open && p.can_set ? <input aria-label={`Mục tiêu của ${p.name} (${config.currency})`} inputMode="numeric" className="num" placeholder="Chưa đặt" value={value(p)} onChange={e => setEdit(o => ({ ...o, [p.id]: group(e.target.value) }))} />
            : <span className="num">{p.amount ? compactMoney(p.amount) : p.id === user.id && d.open ? 'Giám đốc đặt' : 'Chưa đặt'}</span>}</li>)}</ul>
        <p className="target-sum"><span>{user.role === 'lead' ? 'Tổng cả nhóm' : 'Tổng toàn công ty'}</span><b className="num">{compactMoney(total)}</b></p>
      </>}</Load></div>
    </FormDialog>
  )
}

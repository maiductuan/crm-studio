import { CalendarCheck, ChartColumn, CircleAlert, CircleDollarSign, CircleX, Magnet, Target, Trophy, Users } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { compactMoney, get, money, qs, todayLocal, useMe } from '../api.ts'
import { Avatar, Empty, Head, Load, usePeople } from '../ui.tsx'

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : 'Chưa có dữ liệu')
const Bar = ({ v, max }: { v: number; max: number }) => <div className="bar" aria-hidden="true"><i style={{ width: `${max ? (v / max) * 100 : 0}%` }} /></div>

export default function Reports() {
  const { user, config } = useMe(), people = usePeople(), t = todayLocal()
  const [f, set] = useState({ from: `${t.slice(0, 8)}01`, to: t, owner: '' })
  const q = useQuery({ queryKey: ['reports', f], queryFn: () => get(`/reports${qs(f)}`), placeholderData: x => x, enabled: !!f.from && !!f.to })
  const back = (days: number) => set(o => ({ ...o, from: new Date(Date.parse(t) - days * 86_400_000).toISOString().slice(0, 10), to: t }))
  return (
    <>
      <Head icon={ChartColumn} title="Báo cáo" sub={`Theo múi giờ ${config.timezone}`} />
      <div className="filters">
        <label>Từ <input type="date" value={f.from} max={f.to} onChange={e => set(o => ({ ...o, from: e.target.value }))} /></label><label>đến <input type="date" value={f.to} min={f.from} onChange={e => set(o => ({ ...o, to: e.target.value }))} /></label>
        <button onClick={() => back(29)}>30 ngày</button><button onClick={() => back(89)}>90 ngày</button>
        {user.is_manager && <select aria-label="Nhân viên" value={f.owner} onChange={e => set(o => ({ ...o, owner: e.target.value }))}><option value="">Mọi người</option>{people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
      </div>
      <Load q={q} as="report">{r => {
        const max = Math.max(...r.pipeline.map((s: any) => s.value), 0), lmax = Math.max(...r.loss_reasons.map((s: any) => s.n), 0)
        return (
          <>
            <dl className="kpis">
              <div><dt><CircleDollarSign />Giá trị cơ hội thắng</dt><dd className="num">{compactMoney(r.closed.won_value)}</dd><small>{money(r.closed.won_value)}, {r.closed.won} cơ hội trong kỳ</small></div>
              <div><dt><Trophy />Tỷ lệ thắng</dt><dd className="num">{pct(r.closed.won, r.closed.won + r.closed.lost)}</dd><small>{r.closed.won} thắng, {r.closed.lost} thua</small></div>
              <div><dt><CalendarCheck />Có lịch chăm sóc</dt><dd className="num">{pct(r.coverage.covered, r.coverage.open)}</dd><small>{r.coverage.covered} trên {r.coverage.open} cơ hội đang mở, tính lúc này</small></div>
              <div><dt><CircleAlert />Trễ hẹn</dt><dd className="num">{pct(r.contacts.late, r.contacts.due)}</dd><small>{r.contacts.late} trên {r.contacts.due} việc liên hệ, {r.contacts.moved} việc đã dời</small></div>
            </dl>
            <div className="two">
              <section className="panel"><header><h2><Target />Cơ hội đang mở theo giai đoạn</h2></header>
                <table><thead><tr><th>Giai đoạn</th><th className="r">Số lượng</th><th className="r">Giá trị</th><th className="w"><span className="sr">So sánh giá trị</span></th></tr></thead><tbody>{r.pipeline.map((s: any) => <tr key={s.key}><td>{s.name}</td><td className="r num">{s.n}</td><td className="r num">{compactMoney(s.value)}</td><td><Bar v={s.value} max={max} /></td></tr>)}</tbody></table></section>
              <section className="panel"><header><h2><CircleX />Lý do mất</h2></header>{r.loss_reasons.length ? <table><thead><tr><th>Lý do</th><th className="r">Số lượng</th><th className="r">Giá trị</th><th className="w"><span className="sr">So sánh số lượng</span></th></tr></thead><tbody>{r.loss_reasons.map((s: any) => <tr key={s.reason}><td>{s.reason}</td><td className="r num">{s.n}</td><td className="r num">{compactMoney(s.value)}</td><td><Bar v={s.n} max={lmax} /></td></tr>)}</tbody></table> : <Empty>Không có cơ hội thua trong kỳ.</Empty>}</section>
              <section className="panel"><header><h2><Users />Theo nhân viên</h2></header>{r.by_owner.length ? <table><thead><tr><th>Nhân viên</th><th className="r">Đang mở</th><th className="r">Thắng</th><th className="r">Thua</th><th className="r">Giá trị thắng</th></tr></thead><tbody>{r.by_owner.map((o: any) => <tr key={o.id}><td><div className="person"><Avatar name={o.name} size="sm" />{o.name}</div></td><td className="r num">{o.open}</td><td className="r num">{o.won}</td><td className="r num">{o.lost}</td><td className="r num">{compactMoney(o.won_value)}</td></tr>)}</tbody></table> : <Empty>Chưa có cơ hội.</Empty>}</section>
              <section className="panel"><header><h2><Magnet />Lead theo nguồn</h2></header>{r.sources.length ? <table><thead><tr><th>Nguồn</th><th className="r">Lead mới</th><th className="r">Đủ điều kiện</th></tr></thead><tbody>{r.sources.map((s: any) => <tr key={s.source}><td>{config.sources.find(x => x.key === s.source)?.name ?? s.source}</td><td className="r num">{s.n}</td><td className="r num">{s.qualified}</td></tr>)}</tbody></table> : <Empty>Không có lead mới trong kỳ.</Empty>}</section>
            </div>
            <p className="muted">Giá trị cơ hội thắng là giá trị chốt, chưa phải doanh thu ghi nhận hay tiền đã thu. {user.is_manager && <>Xem các hồ sơ bị bỏ sót trong <Link to="/">Việc hôm nay</Link>, chế độ cả nhóm.</>}</p>
          </>)
      }}</Load>
    </>
  )
}

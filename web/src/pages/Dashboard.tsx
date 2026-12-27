import { CalendarX2, ChartNoAxesColumn, CircleAlert, CircleDollarSign, FileClock, Flag, Gauge, Magnet, Target, TrendingDown, TrendingUp, Trophy, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { compactMoney, get, qs, time, useMe } from '../api.ts'
import { GoalPanel, share } from '../targets.tsx'
import { Avatar, Empty, Head, Load, Tag, Table } from '../ui.tsx'

const Kpi = ({ icon: I, label, value, children }: { icon: LucideIcon; label: string; value: ReactNode; children: ReactNode }) => <div><dt><I />{label}</dt><dd>{value}</dd><small>{children}</small></div>
/** Nêu thẳng số cùng kỳ thay vì phần trăm, vì phần trăm trên số nhỏ dễ gây hiểu sai. */
const Versus = ({ now, prev, show }: { now: number; prev: number; show: (n: number) => string }) => {
  const I = now > prev ? TrendingUp : now < prev ? TrendingDown : null
  return <span className={`versus ${now > prev ? 'up' : now < prev ? 'down' : ''}`}>{I && <I className="trend" aria-label={now > prev ? 'Tăng' : 'Giảm'} />}Cùng kỳ tháng trước: {show(prev)}</span>
}
const Alert = ({ icon: I, n, to, children }: { icon: LucideIcon; n: number; to?: string; children: ReactNode }) => {
  const body = <><I /><b className="num">{n}</b><span>{children}</span></>
  return <li className={n ? 'on' : ''}>{to && n ? <Link to={to}>{body}</Link> : <div>{body}</div>}</li>
}
/** Mốc trên cùng của trục, chia hết cho 4 vạch bằng số tròn. */
const ceiling = (v: number) => { const unit = 10 ** Math.floor(Math.log10(v / 4)); return 4 * unit * [1, 2, 2.5, 5, 10].find(k => k * unit * 4 >= v)! }
function Months({ items }: { items: { month: string; n: number; value: number; target: number }[] }) {
  const most = Math.max(...items.map(m => m.value))
  if (!most) return <Empty>Chưa chốt cơ hội nào trong 6 tháng gần đây.</Empty>
  const goals = items.some(m => m.target), top = ceiling(Math.max(most, ...items.map(m => m.target)))
  return <><div className="chart"><div className="axis num" aria-hidden="true">{[4, 3, 2, 1, 0].map(k => <span key={k}>{k ? compactMoney((top * k) / 4) : 0}</span>)}</div>
    <ol className="columns">{items.map((m, i) => { const [y, mm] = m.month.split('-'), last = i === items.length - 1
      // Vạch mục tiêu nằm sát trên cột thì đẩy nhãn lên trên vạch. Vùng vẽ cao 220px.
      const gap = ((m.target - m.value) / top) * 220, lift = gap >= 0 && gap < 28 ? gap + 7 : 5
      return (
      <li key={m.month} tabIndex={0} aria-label={`Tháng ${+mm!} năm ${y}: ${compactMoney(m.value)}, ${m.n} cơ hội${m.target ? `, mục tiêu ${compactMoney(m.target)}` : ''}`}>
        <div className="plot"><i style={{ height: `${(m.value / top) * 100}%` }}>{m.value > 0 && (last || m.value === most) && <b className="num" style={{ bottom: `calc(100% + ${lift}px)` }}>{compactMoney(m.value)}</b>}</i>{m.target > 0 && <u style={{ bottom: `${(m.target / top) * 100}%` }} />}</div>
        <small>{last ? 'Nay' : `T${+mm!}`}</small><div className="tip" aria-hidden="true"><b>{compactMoney(m.value)}</b><span>{m.n} cơ hội, tháng {+mm!}/{y}</span>{m.target > 0 && <span>Mục tiêu {compactMoney(m.target)}, đạt {share(m.value, m.target)}%</span>}</div></li>) })}</ol></div>{goals && <p className="legend"><u aria-hidden="true" />Mục tiêu tháng</p>}</>
}
const count = (n: number) => n.toLocaleString('vi-VN')

export default function Dashboard() {
  const { user } = useMe(), [who, setWho] = useState(''), [kind, id] = who.split(':')
  const q = useQuery({ queryKey: ['dashboard', who], queryFn: () => get(`/dashboard${qs(kind ? { [kind]: id } : {})}`), refetchInterval: 60_000, placeholderData: x => x })
  // Danh sách chọn lấy từ lần xem toàn phạm vi, để chọn một người rồi vẫn đổi sang người khác được.
  const all = useQuery({ queryKey: ['dashboard', ''], queryFn: () => get('/dashboard'), enabled: user.is_manager, staleTime: 60_000 }).data
  const scope = !user.is_manager ? 'Số liệu của tôi' : user.role === 'lead' ? 'Cả nhóm' : 'Toàn công ty'
  const shown = who ? [...(all?.teams ?? []), ...(all?.people ?? [])].find((x: any) => x.id === id)?.name ?? scope : scope
  return (
    <>
      <Head icon={Gauge} title="Tổng quan" sub={q.data && !q.isPlaceholderData ? `${shown}, cập nhật lúc ${time(q.data.at)}` : shown}>
        {user.is_manager && <select className="fit" aria-label="Phạm vi" value={who} onChange={e => setWho(e.target.value)}><option value="">{scope}</option>
          {!!all?.teams.length && <optgroup label="Nhóm">{all.teams.map((x: any) => <option key={x.id} value={`team:${x.id}`}>{x.name}</option>)}</optgroup>}
          {!!all?.people.length && <optgroup label="Nhân viên">{all.people.map((x: any) => <option key={x.id} value={`owner:${x.id}`}>{x.name}</option>)}</optgroup>}</select>}
      </Head>
      <Load q={q} as="dashboard">{d => {
        const max = Math.max(...d.pipeline.map((s: any) => s.value), 0), more = (d.attention[0]?.total ?? 0) - d.attention.length
        return (
          <>
            <GoalPanel target={d.target} won={d.won.value} canSet={user.is_manager && user.role !== 'support' && !who} own={!user.is_manager || kind === 'owner'} />
            <dl className="kpis">
              <Kpi icon={Trophy} label="Chốt được tháng này" value={compactMoney(d.won.value)}>{d.won.n} cơ hội<Versus now={d.won.value} prev={d.won.prev_value} show={compactMoney} /></Kpi>
              <Kpi icon={CircleDollarSign} label="Đang theo đuổi" value={compactMoney(d.open.value)}>{d.open.n} cơ hội đang mở</Kpi>
              <Kpi icon={Flag} label="Dự kiến chốt tới hết tháng" value={compactMoney(d.open.due_value)}>{d.open.due_n} cơ hội, tính cả đã quá hẹn chốt</Kpi>
              <Kpi icon={Magnet} label="Lead mới tháng này" value={count(d.leads.n)}><Versus now={d.leads.n} prev={d.leads.prev_n} show={count} /></Kpi>
            </dl>
            <div className="wide-left">
              <section className="panel"><header><h2><ChartNoAxesColumn />Giá trị chốt được 6 tháng gần đây</h2></header><Months items={d.months} /></section>
              <section className="panel"><header><h2><Target />Đang mở theo giai đoạn</h2></header>
                <ul className="stages">{d.pipeline.map((s: any) => <li key={s.key}><div><span>{s.name}<small>{s.n} cơ hội</small></span><b className="num">{compactMoney(s.value)}</b></div><div className="bar" aria-hidden="true"><i style={{ width: `${max ? (s.value / max) * 100 : 0}%` }} /></div></li>)}</ul></section>
            </div>
            <section className="panel"><header><h2><CircleAlert />Cần chú ý</h2></header>
              <ul className="alerts">
                <Alert icon={CircleAlert} n={d.alerts.tasks} to={who ? undefined : '/'}>việc quá hạn</Alert>
                <Alert icon={CalendarX2} n={d.alerts.no_schedule}>cơ hội chưa có lịch</Alert>
                <Alert icon={FileClock} n={d.alerts.quotes}>báo giá chờ từ {d.quote_wait_days} ngày</Alert>
                <Alert icon={Flag} n={d.alerts.past_close}>cơ hội quá ngày dự kiến chốt</Alert>
                {user.is_manager && !who && <Alert icon={UserPlus} n={d.alerts.unassigned} to="/">lead chờ giao</Alert>}
              </ul>
              {d.attention.length ? <ul className="rows">{d.attention.map((x: any) => <li key={x.id}><div className="grow"><strong><Link to={`/deals/${x.id}`}>{x.title}</Link></strong><p className="muted">{x.company_name} · {x.stage}{user.is_manager && ` · ${x.owner_name}`}</p></div>
                <div className="why">{x.late_task && <Tag tone="bad">Việc quá hạn</Tag>}{x.no_schedule && <Tag tone="warn">Chưa có lịch</Tag>}{x.quote_days >= d.quote_wait_days && <Tag tone="warn">Báo giá chờ {x.quote_days} ngày</Tag>}{x.past_close && <Tag tone="warn">Quá ngày dự kiến chốt</Tag>}</div>
                <b className="num sum">{compactMoney(x.value)}</b></li>)}</ul> : <Empty>Mọi cơ hội đang mở đều có lịch và đúng hẹn.</Empty>}
              {more > 0 && <p className="muted">Còn {more} cơ hội khác cần chú ý.</p>}</section>
            {user.is_manager && <section className="panel"><header><h2><Users />Từng người</h2></header>{d.people.length ? <Table className="scroll"><thead><tr><th>Nhân viên</th><th className="r">Chốt tháng này</th><th className="r">Đạt mục tiêu</th><th className="r">Đang theo đuổi</th><th className="r">Liên hệ 7 ngày</th><th className="r">Việc quá hạn</th><th className="r">Chưa có lịch</th></tr></thead><tbody>{d.people.map((o: any) => <tr key={o.id}>
              <td><div className="person"><Avatar name={o.name} size="sm" />{who === `owner:${o.id}` ? o.name : <button className="link" onClick={() => { setWho(`owner:${o.id}`); window.scrollTo(0, 0) }}>{o.name}</button>}</div></td>
              <td className="r num">{compactMoney(o.won_value)}<small>{o.won_n} cơ hội</small></td><td className="r num">{o.target ? <>{share(o.won_value, o.target)}%<small>của {compactMoney(o.target)}</small></> : <span className="muted">Chưa đặt</span>}</td><td className="r num">{compactMoney(o.open_value)}<small>{o.open_n} cơ hội</small></td><td className="r num">{o.contacts}</td><td className={`r num ${o.late ? 'late' : ''}`}>{o.late}</td><td className={`r num ${o.no_schedule ? 'late' : ''}`}>{o.no_schedule}</td></tr>)}</tbody></Table> : <Empty>Chưa có nhân viên kinh doanh.</Empty>}</section>}
            <p className="muted">Giá trị chốt là giá trị cơ hội thắng, chưa phải tiền đã thu. Xem theo khoảng thời gian khác trong <Link to="/reports">Báo cáo</Link>.</p>
          </>)
      }}</Load>
    </>
  )
}

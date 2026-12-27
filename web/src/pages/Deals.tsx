import { CircleDollarSign, CircleX, Columns3, Contact, FileText, History, Hourglass, MessageSquare, Pencil, Phone, Plus, RotateCcw, Table2, Target, Trophy, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { compactMoney, dateTime, daysSince, get, money, plainDate, qs, useMe, useSend, type Config, type Stage } from '../api.ts'
import { AiPanel } from '../ai.tsx'
import { TagEditor, TagFilter, TagList } from '../tags.tsx'
import { AssignDialog, DealDialog, MoveDialog, QuoteDialog, QuoteList, Timeline } from '../forms.tsx'
import { Avatar, CustomView, Due, Empty, Fact, FormDialog, Head, Input, Load, Pager, Tag, useDebounced, usePeople, Table, center } from '../ui.tsx'

const COLORS = ['#b45309', '#1d4ed8', '#a21caf', '#be123c', '#0f766e', '#4338ca', '#4d7c0f', '#0e7490']
/** Màu theo vị trí giai đoạn trong quy trình; Thắng và Thua có màu riêng. */
const stageColor = (c: Config, key: string) => {
  const i = c.stages.findIndex(s => s.key === key), k = c.stages[i]?.kind
  return k === 'won' ? '#15803d' : k === 'lost' ? '#6b7280' : COLORS[Math.max(i, 0) % COLORS.length]
}
const ago = (d: string) => { const n = daysSince(d); return n < 1 ? 'Hôm nay' : `${n} ngày trước` }

/** Chuyển giai đoạn: tới Đã báo giá thì mở biểu mẫu báo giá, tới Thắng/Thua thì hỏi kết quả. */
function useMove() {
  const { config } = useMe(), send = useSend(), [dlg, setDlg] = useState<{ deal: any; to: Stage } | null>(null), [error, setError] = useState('')
  const move = async (deal: any, key: string) => {
    const to = config.stages.find(s => s.key === key)!, idx = (k: string) => config.stages.findIndex(s => s.key === k)
    if (key === deal.stage_key) return
    setError('')
    if (to.kind === 'won' || to.kind === 'lost' || (to.kind === 'quoted' && idx(deal.stage_key) < idx(key))) return setDlg({ deal, to })
    try { await send('POST', `/deals/${deal.id}/move`, { stage: key, version: deal.version }) } catch (e) { setError((e as Error).message) }
  }
  const ui = <>{error && <p className="error" role="alert">{error}</p>}{dlg && (dlg.to.kind === 'quoted' ? <QuoteDialog dealId={dlg.deal.id} onClose={() => setDlg(null)} /> : <MoveDialog deal={dlg.deal} to={dlg.to} onClose={() => setDlg(null)} />)}</>
  return { move, ui }
}

export function Deals() {
  const { config, user } = useMe(), nav = useNavigate(), people = usePeople(), { move, ui } = useMove()
  const [view, setView] = useState<'board' | 'list'>('board'), [add, setAdd] = useState(false), [drag, setDrag] = useState<any>(null), [over, setOver] = useState('')
  const [f, set] = useState({ q: '', status: 'open', owner: '', no_task: '', tag: '', offset: 0 }), board = view === 'board', ro = user.role === 'support'
  const p = useDebounced({ ...f, status: board ? 'open' : f.status, limit: board ? 500 : 50, offset: board ? 0 : f.offset })
  const key = JSON.stringify(p), q = useQuery({ queryKey: ['deals', key], queryFn: () => get(`/deals${qs(p)}`), placeholderData: x => x })
  const up = (k: string) => (e: any) => set(o => ({ ...o, [k]: e.target.type === 'checkbox' ? (e.target.checked ? '1' : '') : e.target.value, offset: 0 }))
  const drop = (k: string) => ({
    onDragOver: (e: React.DragEvent) => { if (drag) { e.preventDefault(); setOver(k) } }, onDragLeave: () => setOver(''),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(''); if (drag) void move(drag, k); setDrag(null) }, 'data-over': over === k || undefined,
  })
  const name = (k: string) => config.stages.find(s => s.key === k)?.name ?? k
  return (
    <>
      <Head icon={Target} title="Cơ hội" sub={q.data && `${q.data.total} cơ hội, ${money(q.data.value)}`}>
        <div className="segmented" role="group" aria-label="Kiểu xem"><button aria-pressed={board} onClick={() => setView('board')}><Columns3 />Bảng</button><button aria-pressed={!board} onClick={() => setView('list')}><Table2 />Danh sách</button></div>
        {!ro && <button className="primary" onClick={() => setAdd(true)}><Plus />Thêm cơ hội</button>}
      </Head>
      <div className="filters"><input type="search" aria-label="Tìm cơ hội" placeholder="Tên cơ hội hoặc khách hàng" value={f.q} onChange={up('q')} />
        {!board && <select aria-label="Trạng thái" value={f.status} onChange={up('status')}><option value="open">Đang mở</option><option value="won">Thắng</option><option value="lost">Thua</option><option value="all">Tất cả</option></select>}
        {user.is_manager && <select aria-label="Người phụ trách" value={f.owner} onChange={up('owner')}><option value="">Mọi người</option>{people.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
        <TagFilter value={f.tag} onChange={up('tag')} />
        <label className="check"><input type="checkbox" checked={!!f.no_task} onChange={up('no_task')} /> Chưa có lịch</label></div>
      {ui}
      <Load q={q} as={board ? 'board' : 'list'}>{d => board ? (
        <>{d.total > d.items.length && <p className="notice">Bảng hiển thị {d.items.length} trong {d.total} cơ hội. Dùng bộ lọc để thu hẹp.</p>}
          <div className="board">{config.stages.filter(s => s.kind === 'open' || s.kind === 'quoted').map(s => {
            const items = d.items.filter((x: any) => x.stage_key === s.key)
            return (
              <section key={s.key} className="column" aria-label={s.name} style={{ '--stage': stageColor(config, s.key) } as React.CSSProperties} {...drop(s.key)}>
                <h2><span className="grow">{s.name}</span><small className="num">{compactMoney(items.reduce((n: number, x: any) => n + x.value, 0))} · {items.length} cơ hội</small></h2>
                {items.map((x: any) => (
                  <article key={x.id} className="card" draggable={!ro} onDragStart={() => setDrag(x)} onDragEnd={() => { setDrag(null); setOver('') }}>
                    <div className="person"><Avatar name={x.contact_name ?? x.company_name} /><div className="grow"><Link to={`/deals/${x.id}`} draggable={false}>{x.title}</Link><small>{[x.contact_name, x.company_name].filter(Boolean).join(' · ')}</small></div></div>
                    <ul className="facts num">
                      <li className="value"><CircleDollarSign aria-label="Giá trị" />{compactMoney(x.value)}</li>
                      {x.phone && <li><Phone aria-label="Điện thoại" /><a href={`tel:${x.phone.replace(/[^\d+]/g, '')}`} draggable={false}>{x.phone}</a></li>}
                      <li><MessageSquare aria-label="Liên hệ gần nhất" />{x.last_contact ? ago(x.last_contact) : 'Chưa liên hệ'}</li>
                      <li title="Thời gian ở giai đoạn này"><Hourglass aria-label="Ở giai đoạn này" />{daysSince(x.stage_entered_at)} ngày</li>
                    </ul>
                    <TagList tags={x.tags} />
                    <Due at={x.next_due} />
                    <div className="card-foot"><Avatar name={x.owner_name} size="sm" /><span className="grow">{x.owner_name}</span>{!ro && <select aria-label={`Chuyển giai đoạn ${x.title}`} value={x.stage_key} onChange={e => void move(x, e.target.value)}>{config.stages.map(o => <option key={o.key} value={o.key}>{o.name}</option>)}</select>}</div>
                  </article>))}
                {!items.length && <p className="empty">Chưa có cơ hội ở bước này</p>}
              </section>)
          })}</div>
          {drag && <div className="outcomes">{config.stages.filter(s => s.kind === 'won' || s.kind === 'lost').map(s => <div key={s.key} className={s.kind} {...drop(s.key)}>{s.kind === 'won' ? <Trophy /> : <CircleX />}Thả vào đây: {s.name}</div>)}</div>}</>
      ) : d.items.length ? <><Table><thead><tr><th>Cơ hội</th><th>Giai đoạn</th><th className="r">Giá trị</th><th>Phụ trách</th><th>Dự kiến chốt</th><th>Việc tiếp theo</th></tr></thead>
        <tbody>{d.items.map((x: any) => <tr key={x.id}><td><Link to={`/deals/${x.id}`}>{x.title}</Link><small>{x.company_name}</small><TagList tags={x.tags} /></td><td><span className="stage-tag" style={{ background: stageColor(config, x.stage_key) }}>{name(x.stage_key)}</span><small>{x.lost_reason}</small></td><td className="r num">{money(x.value, x.currency)}</td><td>{x.owner_name}</td><td className="num">{x.expected_close ? plainDate(x.expected_close) : '–'}</td><td>{x.closed_at ? <span className="num">Đóng {dateTime(x.closed_at)}</span> : <Due at={x.next_due} />}</td></tr>)}</tbody></Table>
        <Pager total={d.total} offset={f.offset} limit={50} onMove={offset => set(o => ({ ...o, offset }))} /></> : <Empty>Không có cơ hội nào khớp bộ lọc.</Empty>}</Load>
      {add && <DealDialog onClose={() => setAdd(false)} onDone={d => nav(`/deals/${d.id}`)} />}
    </>
  )
}

export function Deal() {
  const { id } = useParams(), { config, user } = useMe(), send = useSend(), [dlg, setDlg] = useState(''), { move, ui } = useMove()
  const q = useQuery({ queryKey: ['deal', id], queryFn: () => get(`/deals/${id}`) }), close = () => setDlg('')
  return <Load q={q} as="detail">{d => {
    const stage = config.stages.find(s => s.key === d.stage_key), ro = user.role === 'support', open = !d.closed_at
    return (
      <>
        <Head icon={Target} title={d.title} sub={<><Link to={`/companies/${d.company_id}`}>{d.company_name}</Link> · {d.owner_name}</>}>
          {!ro && open && <><button onClick={() => setDlg('quote')}><FileText />Ghi nhận báo giá</button>{user.is_manager && <button onClick={() => setDlg('assign')}><UserPlus />Đổi người phụ trách</button>}<button onClick={() => setDlg('edit')}><Pencil />Sửa</button></>}
          {!ro && !open && user.is_manager && <button onClick={() => setDlg('reopen')}><RotateCcw />Mở lại</button>}
        </Head>
        <ol ref={center} className="steps" aria-label="Giai đoạn">{config.stages.map(s => <li key={s.key}><button disabled={ro || !open} aria-current={s.key === d.stage_key ? 'step' : undefined} className={s.kind} style={{ '--stage': stageColor(config, s.key) } as React.CSSProperties} onClick={() => void move(d, s.key)}>{s.kind === 'won' ? <Trophy /> : s.kind === 'lost' ? <CircleX /> : null}{s.name}</button></li>)}</ol>
        {ui}
        <div className="split">
          <aside>
            <div className="panel"><p className="big num">{money(d.value, d.currency)}</p><TagEditor tags={d.tags} url={`/deals/${d.id}/tags`} /><dl><Fact label="Giai đoạn">{stage?.name ?? d.stage_key}</Fact><Fact label="Dự kiến chốt">{open && d.expected_close && plainDate(d.expected_close)}</Fact><Fact label="Đóng lúc">{d.closed_at && dateTime(d.closed_at)}</Fact><Fact label="Lý do mất">{d.lost_reason}</Fact><Fact label="Hợp đồng">{d.won_ref}</Fact><Fact label="Bàn giao cho">{d.handover_name}</Fact><Fact label="Hồ sơ dự án">{d.handover_ref}</Fact><Fact label="Nguồn">{config.sources.find(s => s.key === d.source)?.name ?? d.source}</Fact><CustomView entity="deal" values={d.custom} /></dl></div>
            <div className="panel"><header><h2><Contact />Người liên hệ</h2></header>{!d.contacts.length && <Empty>Chưa gắn người liên hệ.</Empty>}<ul className="rows">{d.contacts.map((k: any) => <li key={k.id}><Avatar name={k.name} /><div className="grow"><strong>{k.name}</strong> <span className="muted">{k.title}</span><p className="muted">{k.phone && <a href={`tel:${k.phone.replace(/[^\d+]/g, '')}`}>{k.phone}</a>} {k.email}</p></div></li>)}</ul></div>
            <div className="panel"><header><h2><FileText />Báo giá</h2></header>{d.quotes.length ? <QuoteList quotes={d.quotes} /> : <Empty>Chưa gửi báo giá.</Empty>}</div>
            <div className="panel"><header><h2><History />Lịch sử giai đoạn</h2></header><ul className="rows">{d.history.map((h: any) => <li key={h.id}><div className="grow">{h.from_name ? `${h.from_name} → ${h.to_name}` : h.to_name}<p className="muted">{h.user_name} · {dateTime(h.at)}{h.note && ` · ${h.note}`}</p></div></li>)}</ul></div>
          </aside>
          <div>{open && !d.tasks.some((t: any) => t.status === 'open') && <p className="notice"><Tag tone="warn">Chưa có lịch</Tag> Cơ hội này chưa có việc tiếp theo.</p>}<AiPanel parent={{ deal_id: d.id }} data={d} active={open} optOut={d.ai_opt_out} /><Timeline data={d} parent={{ deal_id: d.id }} kind="deal" readOnly={ro} /></div>
        </div>
        {dlg === 'edit' && <DealDialog deal={d} onClose={close} />}
        {dlg === 'quote' && <QuoteDialog dealId={d.id} onClose={close} />}
        {dlg === 'assign' && <AssignDialog title={`Giao ${d.title}`} url={`/deals/${d.id}/assign`} version={d.version} current={d.owner_id} onClose={close} />}
        {dlg === 'reopen' && <FormDialog title="Mở lại cơ hội" submit="Mở lại" onClose={close} onSubmit={v => send('POST', `/deals/${d.id}/reopen`, { reason: v.reason, version: d.version })}><Input label="Lý do" name="reason" required full autoFocus /></FormDialog>}
      </>)
  }}</Load>
}

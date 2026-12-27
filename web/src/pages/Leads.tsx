import { ArrowRightLeft, Ban, Magnet, Pencil, Plus, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { dateTime, get, LEAD_STATUS, qs, useMe, useSend } from '../api.ts'
import { AiPanel, OptOut } from '../ai.tsx'
import { TagEditor, TagFilter, TagList } from '../tags.tsx'
import { AssignDialog, ConvertDialog, Duplicates, LeadDialog, Timeline } from '../forms.tsx'
import { Area, Avatar, CustomView, Due, Empty, Fact, FormDialog, Head, Load, Pager, Select, Tag, useDebounced, usePeople, Table } from '../ui.tsx'

export function Leads() {
  const { config, user } = useMe(), nav = useNavigate(), people = usePeople(), [add, setAdd] = useState(false)
  const [f, set] = useState({ q: '', status: 'open', owner: '', source: '', tag: '', offset: 0 }), p = useDebounced(f)
  const q = useQuery({ queryKey: ['leads', p], queryFn: () => get(`/leads${qs(p)}`), placeholderData: x => x })
  const up = (k: string) => (e: any) => set(o => ({ ...o, [k]: e.target.value, offset: 0 }))
  return (
    <>
      <Head icon={Magnet} title="Lead">{user.role !== 'support' && <button className="primary" onClick={() => setAdd(true)}><Plus />Thêm lead</button>}</Head>
      <div className="filters">
        <input type="search" aria-label="Tìm lead" placeholder="Tên, công ty, điện thoại, email" value={f.q} onChange={up('q')} />
        <select aria-label="Trạng thái" value={f.status} onChange={up('status')}><option value="open">Đang xử lý</option>{Object.entries(LEAD_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}<option value="all">Tất cả</option></select>
        <select aria-label="Nguồn" value={f.source} onChange={up('source')}><option value="">Mọi nguồn</option>{config.sources.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}</select>
        <TagFilter value={f.tag} onChange={up('tag')} />
        {user.is_manager && <select aria-label="Người phụ trách" value={f.owner} onChange={up('owner')}><option value="">Mọi người</option><option value="none">Chưa giao</option>{people.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
      </div>
      <Load q={q}>{d => d.items.length ? <><Table>
        <thead><tr><th>Khách</th><th>Liên hệ</th><th>Nguồn</th><th>Trạng thái</th><th>Phụ trách</th><th>Việc tiếp theo</th></tr></thead>
        <tbody>{d.items.map((l: any) => <tr key={l.id}><td><div className="person"><Avatar name={l.name} /><div><Link to={`/leads/${l.id}`}>{l.name}</Link><small>{l.company_name}</small><TagList tags={l.tags} /></div></div></td><td className="num">{l.phone}<small>{l.email}</small></td><td>{config.sources.find(s => s.key === l.source)?.name ?? l.source}</td><td>{LEAD_STATUS[l.status]}</td><td>{l.owner_name ?? <Tag tone="warn">Chưa giao</Tag>}</td><td>{['new', 'contacting'].includes(l.status) && l.owner_id ? <Due at={l.next_due} /> : '–'}</td></tr>)}</tbody>
      </Table><Pager total={d.total} offset={f.offset} limit={50} onMove={offset => set(o => ({ ...o, offset }))} /></> : <Empty>{f.q || f.source || f.tag || f.owner || f.status !== 'open' ? 'Không có lead nào khớp bộ lọc.' : 'Chưa có lead đang xử lý. Thêm lead hoặc nhập từ tệp CSV để bắt đầu.'}</Empty>}</Load>
      {add && <LeadDialog onClose={() => setAdd(false)} onDone={l => nav(`/leads/${l.id}`)} />}
    </>
  )
}

export function Lead() {
  const { id } = useParams(), nav = useNavigate(), send = useSend(), { config, user } = useMe(), [dlg, setDlg] = useState('')
  const q = useQuery({ queryKey: ['lead', id], queryFn: () => get(`/leads/${id}`) }), close = () => setDlg('')
  return <Load q={q} as="detail">{l => {
    const active = ['new', 'contacting'].includes(l.status), ro = user.role === 'support'
    return (
      <>
        <Head icon={Magnet} title={l.name} sub={<><Tag tone={l.status === 'disqualified' ? '' : 'brand'}>{LEAD_STATUS[l.status]}</Tag> {l.company_name}</>}>
          {active && !ro && <>
            <button className="primary" onClick={() => setDlg('convert')}><ArrowRightLeft />Chuyển thành cơ hội</button>
            {(user.is_manager || !l.owner_id) && <button onClick={() => setDlg('assign')}><UserPlus />{l.owner_id ? 'Đổi người phụ trách' : 'Giao việc'}</button>}
            <button onClick={() => setDlg('edit')}><Pencil />Sửa</button><button className="ghost" onClick={() => setDlg('drop')}><Ban />Loại</button></>}
          {l.converted_deal_id && <Link className="button" to={`/deals/${l.converted_deal_id}`}>Mở cơ hội</Link>}
        </Head>
        <div className="split">
          <aside className="panel"><TagEditor tags={l.tags} url={`/leads/${l.id}/tags`} /><dl>
            <Fact label="Điện thoại">{l.phone && <a href={`tel:${l.phone.replace(/[^\d+]/g, '')}`}>{l.phone}</a>}</Fact><Fact label="Email">{l.email && <a href={`mailto:${l.email}`}>{l.email}</a>}</Fact>
            <Fact label="Nguồn">{config.sources.find(s => s.key === l.source)?.name ?? l.source}</Fact><Fact label="Nhu cầu">{l.need}</Fact><Fact label="Thời gian dự kiến">{l.expected_timing}</Fact>
            <Fact label="Phụ trách">{l.owner_name ?? 'Chưa giao'}</Fact><Fact label="Lý do loại">{l.disqualify_reason}</Fact><CustomView entity="lead" values={l.custom} /><Fact label="Ngày tạo">{dateTime(l.created_at)}</Fact></dl>
            {active && l.duplicates.length > 0 && <Duplicates phone={l.phone ?? ''} email={l.email ?? ''} exclude={l.id} />}<OptOut url={`/leads/${l.id}/ai-opt-out`} value={l.ai_opt_out} /></aside>
          <div><AiPanel parent={{ lead_id: l.id }} data={l} active={active} optOut={l.ai_opt_out} /><Timeline data={l} parent={{ lead_id: l.id }} kind="lead" readOnly={ro} /></div>
        </div>
        {dlg === 'edit' && <LeadDialog lead={l} onClose={close} />}
        {dlg === 'assign' && <AssignDialog title={`Giao ${l.name}`} url={`/leads/${l.id}/assign`} version={l.version} current={l.owner_id} onClose={close} />}
        {dlg === 'convert' && <ConvertDialog lead={l} onClose={close} onDone={r => nav(`/deals/${r.deal_id}`)} />}
        {dlg === 'drop' && <FormDialog title="Loại lead" submit="Loại lead" danger onClose={close} onSubmit={v => send('POST', `/leads/${l.id}/disqualify`, { reason: v.reason, note: v.note, version: l.version })}><Select label="Lý do" name="reason" required options={config.disqualifyReasons.map(r => [r, r])} /><Area label="Ghi chú" name="note" /></FormDialog>}
      </>)
  }}</Load>
}

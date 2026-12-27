import { ArrowRightLeft, Building2, Contact, Pencil, Plus, Share2, Target } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { dateTime, get, money, qs, useMe, useSend } from '../api.ts'
import { AiPanel, OptOut } from '../ai.tsx'
import { TagEditor, TagFilter, TagList } from '../tags.tsx'
import { AssignDialog, CompanyDialog, DealDialog, Timeline } from '../forms.tsx'
import { Avatar, CustomView, Empty, Fact, FormDialog, Head, Input, Load, Pager, PersonSelect, useDebounced, usePeople, Table } from '../ui.tsx'

export function Companies() {
  const { config, user } = useMe(), nav = useNavigate(), people = usePeople(), [add, setAdd] = useState(false)
  const [f, set] = useState({ q: '', owner: '', source: '', tag: '', offset: 0 }), p = useDebounced(f)
  const q = useQuery({ queryKey: ['companies', p], queryFn: () => get(`/companies${qs(p)}`), placeholderData: x => x })
  const up = (k: string) => (e: any) => set(o => ({ ...o, [k]: e.target.value, offset: 0 }))
  return (
    <>
      <Head icon={Building2} title="Khách hàng">{user.role !== 'support' && <button className="primary" onClick={() => setAdd(true)}><Plus />Thêm khách hàng</button>}</Head>
      <div className="filters"><input type="search" aria-label="Tìm khách hàng" placeholder="Công ty, người liên hệ, điện thoại, email" value={f.q} onChange={up('q')} />
        <select aria-label="Nguồn" value={f.source} onChange={up('source')}><option value="">Mọi nguồn</option>{config.sources.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}</select>
        <TagFilter value={f.tag} onChange={up('tag')} />
        {user.is_manager && <select aria-label="Người phụ trách" value={f.owner} onChange={up('owner')}><option value="">Mọi người</option>{people.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</div>
      <Load q={q}>{d => d.items.length ? <><Table><thead><tr><th>Công ty</th><th>Liên hệ</th><th>Phụ trách</th><th className="r">Cơ hội mở</th><th>Trao đổi gần nhất</th></tr></thead>
        <tbody>{d.items.map((c: any) => <tr key={c.id}><td><div className="person"><Avatar name={c.name} /><div><Link to={`/companies/${c.id}`}>{c.name}</Link><TagList tags={c.tags} /></div></div></td><td className="num">{c.phone}<small>{c.email}</small></td><td>{c.owner_name}</td><td className="r num">{c.open_deals}</td><td className="num">{c.last_contact ? dateTime(c.last_contact) : 'Chưa trao đổi'}</td></tr>)}</tbody></Table>
        <Pager total={d.total} offset={f.offset} limit={50} onMove={offset => set(o => ({ ...o, offset }))} /></> : <Empty>{f.q || f.source || f.tag || f.owner ? 'Không có khách hàng nào khớp bộ lọc.' : 'Chưa có khách hàng. Chuyển đổi lead hoặc thêm trực tiếp.'}</Empty>}</Load>
      {add && <CompanyDialog onClose={() => setAdd(false)} onDone={c => nav(`/companies/${c.id}`)} />}
    </>
  )
}

function ContactForm({ companyId, contact, onClose }: { companyId: string; contact?: any; onClose: () => void }) {
  const send = useSend()
  return <FormDialog title={contact ? 'Sửa người liên hệ' : 'Thêm người liên hệ'} submit="Lưu" onClose={onClose} onSubmit={v => send(contact ? 'PUT' : 'POST', `/companies/${companyId}/contacts${contact ? `/${contact.id}` : ''}`, { name: v.name, title: v.title, phone: v.phone, email: v.email, ...(contact ? { version: contact.version } : {}) })}>
    <Input label="Họ tên" name="name" required autoFocus defaultValue={contact?.name} /><Input label="Chức vụ" name="title" defaultValue={contact?.title ?? ''} /><Input label="Điện thoại" name="phone" type="tel" defaultValue={contact?.phone ?? ''} /><Input label="Email" name="email" type="email" defaultValue={contact?.email ?? ''} /></FormDialog>
}

export function Company() {
  const { id } = useParams(), nav = useNavigate(), send = useSend(), { config, user } = useMe(), [dlg, setDlg] = useState<{ k: string; x?: any } | null>(null)
  const q = useQuery({ queryKey: ['company', id], queryFn: () => get(`/companies/${id}`) }), close = () => setDlg(null), ro = user.role === 'support'
  return <Load q={q} as="detail">{c => (
    <>
      <Head icon={Building2} title={c.name} sub={`Phụ trách: ${c.owner_name}`}>{!ro && <><button className="primary" onClick={() => setDlg({ k: 'deal' })}><Plus />Thêm cơ hội</button>{user.is_manager && <button onClick={() => setDlg({ k: 'transfer' })}><ArrowRightLeft />Bàn giao</button>}<button onClick={() => setDlg({ k: 'edit' })}><Pencil />Sửa</button></>}</Head>
      <div className="split">
        <aside>
          <div className="panel"><TagEditor tags={c.tags} url={`/companies/${c.id}/tags`} /><dl><Fact label="Điện thoại">{c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>{c.phone}</a>}</Fact><Fact label="Email">{c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}</Fact><Fact label="Website">{c.website && <a href={c.website} target="_blank" rel="noreferrer">{c.website}</a>}</Fact><Fact label="Địa chỉ">{c.address}</Fact><Fact label="Mã số thuế">{c.tax_code}</Fact><Fact label="Nguồn">{config.sources.find(s => s.key === c.source)?.name ?? c.source}</Fact><CustomView entity="company" values={c.custom} /><Fact label="Ghi chú">{c.note}</Fact></dl><OptOut url={`/companies/${c.id}/ai-opt-out`} value={c.ai_opt_out} /></div>
          <div className="panel"><header><h2><Contact />Người liên hệ</h2>{!ro && <button onClick={() => setDlg({ k: 'contact' })}><Plus />Thêm</button>}</header>
            {!c.contacts.length && <Empty>Chưa có người liên hệ.</Empty>}
            <ul className="rows">{c.contacts.map((k: any) => <li key={k.id}><Avatar name={k.name} /><div className="grow"><strong>{k.name}</strong> <span className="muted">{k.title}</span><p className="muted">{k.phone && <a href={`tel:${k.phone.replace(/[^\d+]/g, '')}`}>{k.phone}</a>} {k.email}</p></div>{!ro && <button className="ghost" aria-label={`Sửa ${k.name}`} onClick={() => setDlg({ k: 'contact', x: k })}>Sửa</button>}</li>)}</ul></div>
          <div className="panel"><header><h2><Share2 />Chia sẻ</h2>{!ro && <button onClick={() => setDlg({ k: 'share' })}><Share2 />Chia sẻ</button>}</header>
            {!c.shares.length && <Empty>Chỉ người phụ trách và quản lý xem được.</Empty>}
            <ul className="rows">{c.shares.map((s: any) => <li key={s.id}><Avatar name={s.name} size="sm" /><div className="grow">{s.name}</div>{!ro && <button className="ghost" onClick={() => setDlg({ k: 'unshare', x: s })}>Thu hồi</button>}</li>)}</ul></div>
        </aside>
        <div>
          <AiPanel parent={{ company_id: c.id }} data={c} active optOut={c.ai_opt_out} />
          <section className="panel"><header><h2><Target />Cơ hội</h2></header>{!c.deals.length && <Empty>Chưa có cơ hội.</Empty>}
            <ul className="rows">{c.deals.map((d: any) => <li key={d.id}><div className="grow"><Link to={`/deals/${d.id}`}><strong>{d.title}</strong></Link><p className="muted">{config.stages.find(s => s.key === d.stage_key)?.name ?? d.stage_key} · {d.owner_name}</p></div><span className="num">{money(d.value, d.currency)}</span></li>)}</ul></section>
          <Timeline data={c} parent={{ company_id: c.id }} kind="company" readOnly={ro} />
        </div>
      </div>
      {dlg?.k === 'edit' && <CompanyDialog company={c} onClose={close} />}
      {dlg?.k === 'deal' && <DealDialog company={c} onClose={close} onDone={d => nav(`/deals/${d.id}`)} />}
      {dlg?.k === 'contact' && <ContactForm companyId={c.id} contact={dlg.x} onClose={close} />}
      {dlg?.k === 'transfer' && <AssignDialog title={`Bàn giao ${c.name}`} url={`/companies/${c.id}/transfer`} field="to" current={c.owner_id} onClose={close} note="Cơ hội đang mở và lịch hẹn của người phụ trách hiện tại sẽ chuyển theo." />}
      {dlg?.k === 'share' && <FormDialog title="Chia sẻ khách hàng" submit="Chia sẻ" onClose={close} onSubmit={v => send('POST', `/companies/${c.id}/shares`, { user_id: v.user, shared: true })}><p className="full muted">Người được chia sẻ xem và cập nhật được khách hàng này cùng các cơ hội của họ.</p><PersonSelect label="Chia sẻ với" /></FormDialog>}
      {dlg?.k === 'unshare' && <FormDialog title="Thu hồi chia sẻ" submit="Thu hồi" danger onClose={close} onSubmit={() => send('POST', `/companies/${c.id}/shares`, { user_id: dlg.x.id, shared: false })}><p className="full">{dlg.x.name} sẽ không còn xem được khách hàng này.</p></FormDialog>}
    </>)}</Load>
}

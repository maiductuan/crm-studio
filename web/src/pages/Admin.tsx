import { Activity, ArrowDown, ArrowRightLeft, ArrowUp, BellRing, Building2, Columns3, Eye, History, KeyRound, ListChecks, Lock, LockOpen, Magnet, Pencil, PlugZap, Plus, ScrollText, Settings as Gear, SlidersHorizontal, Sparkles, Tags as TagsIcon, TextCursorInput, User, UserPlus, Users2, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { NavLink, Route, Routes } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { api, ApiError, dateTime, fromLocal, get, ROLE, toLocal, useMe, useSend, type Config } from '../api.ts'
import AdminAi from './AdminAi.tsx'
import AdminMcp from './AdminMcp.tsx'
import { TagManager } from '../tags.tsx'
import { Avatar, Dialog, Empty, Field, FormDialog, Head, Input, Load, PersonSelect, Select, Tag, Table, center } from '../ui.tsx'

export default function Admin() {
  return (
    <>
      <Head icon={Gear} title="Quản trị" />
      <nav ref={center} className="tabs" aria-label="Quản trị">{([['', 'Người dùng', User], ['teams', 'Nhóm', Users2], ['config', 'Cấu hình', SlidersHorizontal], ['tags', 'Nhãn', TagsIcon], ['ai', 'Trợ lý AI', Sparkles], ['mcp', 'Kết nối AI', PlugZap], ['audit', 'Nhật ký', ScrollText], ['system', 'Hệ thống', Activity]] as [string, string, LucideIcon][]).map(([p, l, I]) => <NavLink key={p} to={p ? `/admin/${p}` : "/admin"} end><I />{l}</NavLink>)}</nav>
      <Routes><Route index element={<Users />} /><Route path="teams" element={<Teams />} /><Route path="config" element={<Settings />} /><Route path="tags" element={<section className="panel narrow"><TagManager /></section>} /><Route path="ai" element={<AdminAi />} /><Route path="mcp" element={<AdminMcp />} /><Route path="audit" element={<Audit />} /><Route path="system" element={<System />} /></Routes>
    </>
  )
}
const Secret = ({ value, onClose }: { value: string; onClose: () => void }) => <Dialog title="Mật khẩu tạm" onClose={onClose}><p>Gửi mật khẩu này cho người dùng qua kênh riêng. Mật khẩu chỉ hiện một lần và phải đổi khi đăng nhập.</p><p className="secret">{value}</p></Dialog>

function Users() {
  const q = useQuery({ queryKey: ['users'], queryFn: () => get<any[]>('/users') }), send = useSend(), { user: me } = useMe()
  const [dlg, setDlg] = useState<{ k: string; u?: any } | null>(null), [secret, setSecret] = useState(''), [role, setRole] = useState('sales'), close = () => setDlg(null)
  const edit = (u?: any) => { setRole(u?.role ?? 'sales'); setDlg({ k: 'edit', u }) }
  return (
    <section>
      <div className="filters"><button className="primary" onClick={() => edit()}><UserPlus />Thêm người dùng</button></div>
      <Load q={q}>{list => <Table><thead><tr><th>Người dùng</th><th>Vai trò</th><th>Nhóm</th><th>Quyền riêng</th><th>Trạng thái</th><th></th></tr></thead><tbody>{list.map((u: any) => <tr key={u.id}><td><div className="person"><Avatar name={u.name} /><div>{u.name}<small>{u.email}</small></div></div></td><td>{ROLE[u.role]}</td><td>{u.teams.map((t: any) => t.name + (t.is_lead ? ' (trưởng nhóm)' : '')).join(', ') || '–'}</td><td>{[u.can_export && 'Xuất dữ liệu', u.role === 'admin' && u.can_view_business && 'Xem kinh doanh', u.access_expires_at && `Đến ${dateTime(u.access_expires_at)}`].filter(Boolean).join(', ') || '–'}</td><td>{u.active ? 'Hoạt động' : <Tag tone="bad">Đã khóa</Tag>}</td>
        <td><div className="actions"><button className="icon" title="Sửa" aria-label={`Sửa ${u.name}`} onClick={() => edit(u)}><Pencil /></button><button className="icon" title="Đặt lại mật khẩu" aria-label={`Đặt lại mật khẩu ${u.name}`} onClick={() => setDlg({ k: 'reset', u })}><KeyRound /></button><button className="icon" title="Bàn giao hồ sơ" aria-label={`Bàn giao hồ sơ của ${u.name}`} onClick={() => setDlg({ k: 'handover', u })}><ArrowRightLeft /></button>{u.id !== me.id && <button className="icon" title={u.active ? 'Khóa' : 'Mở khóa'} aria-label={`${u.active ? 'Khóa' : 'Mở khóa'} ${u.name}`} onClick={() => setDlg({ k: 'lock', u })}>{u.active ? <Lock /> : <LockOpen />}</button>}</div></td></tr>)}</tbody></Table>}</Load>
      {dlg?.k === 'edit' && <FormDialog title={dlg.u ? 'Sửa người dùng' : 'Thêm người dùng'} submit="Lưu" onClose={close} onSubmit={async v => {
        const body = { name: v.name, email: v.email, role: v.role, can_export: !!v.can_export, can_view_business: !!v.can_view_business, access_expires_at: v.expires ? fromLocal(v.expires) : null }
        const r = await send(dlg.u ? 'PUT' : 'POST', `/users${dlg.u ? `/${dlg.u.id}` : ''}`, body)
        if (r.password) setSecret(r.password)
      }}>
        <Input label="Họ tên" name="name" required autoFocus defaultValue={dlg.u?.name} /><Input label="Email" name="email" type="email" required defaultValue={dlg.u?.email} />
        <Select label="Vai trò" name="role" value={role} onChange={setRole} options={Object.entries(ROLE)} />
        {role === 'support' && <Input label="Hết quyền lúc" name="expires" type="datetime-local" required defaultValue={toLocal(dlg.u?.access_expires_at ?? Date.now() + 8 * 3_600_000)} />}
        {role !== 'support' && <label className="check full"><input type="checkbox" name="can_export" defaultChecked={dlg.u?.can_export} /> Được xuất dữ liệu hàng loạt</label>}
        {role === 'admin' && <label className="check full"><input type="checkbox" name="can_view_business" defaultChecked={dlg.u?.can_view_business} /> Được xem và sửa dữ liệu kinh doanh</label>}
      </FormDialog>}
      {dlg?.k === 'reset' && <FormDialog title="Đặt lại mật khẩu" submit="Đặt lại" onClose={close} onSubmit={async () => setSecret((await api('POST', `/users/${dlg.u.id}/reset-password`, {})).password)}><p className="full">{dlg.u.name} sẽ bị đăng xuất khỏi mọi thiết bị.</p></FormDialog>}
      {dlg?.k === 'handover' && <FormDialog title={`Bàn giao từ ${dlg.u.name}`} submit="Bàn giao" onClose={close} onSubmit={v => send('POST', `/users/${dlg.u.id}/handover`, { to: v.user })}><p className="full muted">Chuyển toàn bộ khách hàng, cơ hội đang mở, lead và lịch hẹn. Cơ hội đã đóng vẫn giữ tên người chốt.</p><PersonSelect label="Người nhận" /></FormDialog>}
      {dlg?.k === 'lock' && <FormDialog title={dlg.u.active ? 'Khóa tài khoản' : 'Mở khóa tài khoản'} submit={dlg.u.active ? 'Khóa' : 'Mở khóa'} danger={dlg.u.active} onClose={close} onSubmit={v => send('POST', `/users/${dlg.u.id}/active`, { active: !dlg.u.active, force: !!v.force })}>
        <p className="full">{dlg.u.active ? `${dlg.u.name} sẽ mất quyền truy cập ngay. Lịch sử vẫn giữ tên người này.` : `${dlg.u.name} sẽ đăng nhập lại được.`}</p>{dlg.u.active && <label className="check full"><input type="checkbox" name="force" /> Khóa ngay cả khi chưa bàn giao hồ sơ</label>}</FormDialog>}
      {secret && <Secret value={secret} onClose={() => setSecret('')} />}
    </section>
  )
}

function Teams() {
  const q = useQuery({ queryKey: ['teams'], queryFn: () => get<any[]>('/teams') }), users = useQuery({ queryKey: ['users'], queryFn: () => get<any[]>('/users') }).data ?? [], send = useSend(), [dlg, setDlg] = useState<any>(null)
  const isTeam = (u: any) => ['sales', 'lead'].includes(u.role) && u.active
  return (
    <section>
      <div className="filters"><button className="primary" onClick={() => setDlg({ members: [] })}><Plus />Thêm nhóm</button></div>
      <Load q={q}>{list => list.length ? <div className="two">{list.map((t: any) => <div className="panel" key={t.id}><header><h2>{t.name}</h2><button onClick={() => setDlg(t)}><Pencil />Sửa</button></header><ul className="rows">{t.members.map((m: any) => <li key={m.user_id}><Avatar name={m.name} size="sm" /><div className="grow">{m.name}</div>{m.is_lead && <Tag tone="brand">Trưởng nhóm</Tag>}</li>)}</ul></div>)}</div> : <Empty>Chưa có nhóm. Trưởng nhóm cần thuộc một nhóm để xem được hồ sơ của thành viên.</Empty>}</Load>
      {dlg && <FormDialog title={dlg.id ? 'Sửa nhóm' : 'Thêm nhóm'} submit="Lưu" onClose={() => setDlg(null)} onSubmit={v => send(dlg.id ? 'PUT' : 'POST', `/teams${dlg.id ? `/${dlg.id}` : ''}`, { name: v.name, members: users.filter(u => v[`m.${u.id}`]).map(u => ({ user_id: u.id, is_lead: v[`m.${u.id}`] === 'lead' })) })}>
        <Input label="Tên nhóm" name="name" required full defaultValue={dlg.name} />
        {users.filter(isTeam).map(u => { const m = dlg.members.find((x: any) => x.user_id === u.id); return <Select key={u.id} label={u.name} name={`m.${u.id}`} value={m ? (m.is_lead ? 'lead' : 'member') : ''} empty="Không thuộc nhóm" options={[['member', 'Thành viên'], ...(u.role === 'lead' ? [['lead', 'Trưởng nhóm'] as [string, string]] : [])]} /> })}
      </FormDialog>}
    </section>
  )
}

const KEY: Record<string, string> = { businessName: 'Tên doanh nghiệp', brandColor: 'Màu thương hiệu', timezone: 'Múi giờ', currency: 'Tiền tệ', workdays: 'Ngày làm việc', leadFirstContactHours: 'Hạn gọi lần đầu', quoteFollowupDays: 'Hẹn sau báo giá', reminderMinutesBefore: 'Nhắc trước', allowSkipStages: 'Bỏ qua giai đoạn', riskQuietDays: 'Cảnh báo khi chưa liên hệ (ngày)', riskStageDays: 'Cảnh báo khi đứng một giai đoạn (ngày)', riskMoves: 'Cảnh báo khi dời một việc (lần)', stages: 'Giai đoạn', sources: 'Nguồn khách', lossReasons: 'Lý do mất', disqualifyReasons: 'Lý do loại', customFields: 'Trường bổ sung' }
/** Tạo mã từ tên; mã cố định sau khi lưu để dữ liệu cũ không mất liên kết. */
const slug = (s: string, used: string[]) => {
  const b = s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 30) || 'muc'
  let k = b, i = 2
  while (used.includes(k)) k = `${b}_${i++}`
  return k
}
const swap = <T,>(a: T[], i: number, j: number) => { const b = [...a]; [b[i], b[j]] = [b[j]!, b[i]!]; return b }

function Settings() {
  const { config, configVersion } = useMe(), send = useSend(), [c, setC] = useState<Config>(config), [base, setBase] = useState(configVersion)
  const [pv, setPv] = useState<any>(null), [error, setError] = useState(''), versions = useQuery({ queryKey: ['versions'], queryFn: () => get<any[]>('/config/versions') })
  const [back, setBack] = useState<any>(null)
  const put = (p: Partial<Config>) => setC(o => ({ ...o, ...p })), num = (k: keyof Config) => ({ type: 'number', value: String(c[k]), onChange: (e: any) => put({ [k]: Number(e.target.value) } as any) })
  const lines = (k: 'lossReasons' | 'disqualifyReasons') => <Field label={KEY[k]!} hint="Mỗi dòng một lý do"><textarea rows={6} value={c[k].join('\n')} onChange={e => put({ [k]: e.target.value.split('\n') } as any)} /></Field>
  const clean = (): Config => ({ ...c, lossReasons: c.lossReasons.map(s => s.trim()).filter(Boolean), disqualifyReasons: c.disqualifyReasons.map(s => s.trim()).filter(Boolean), customFields: c.customFields.map(f => ({ ...f, options: f.type === 'select' ? f.options.map(s => s.trim()).filter(Boolean) : [] })) })
  const preview = async () => { setError(''); try { setPv(await api('POST', '/config/preview', { data: clean() })) } catch (e) { setError((e as Error).message) } }
  const show = (v: any): ReactNode => (Array.isArray(v) ? v.map(x => (typeof x === 'object' ? x.name ?? x.label : x)).join(', ') || 'Trống' : typeof v === 'boolean' ? (v ? 'Có' : 'Không') : String(v))
  const upd = <K extends 'stages' | 'sources' | 'customFields'>(k: K, i: number, p: object) => put({ [k]: c[k].map((x: any, j: number) => (j === i ? { ...x, ...p } : x)) } as any)
  const openStages = c.stages.filter(s => s.kind === 'open' || s.kind === 'quoted')
  return (
    <section>
      <div className="two">
        <div className="panel"><header><h2><Building2 />Doanh nghiệp</h2></header><div className="fields">
          <Input label="Tên doanh nghiệp" value={c.businessName} onChange={e => put({ businessName: e.target.value })} /><Input label="Màu thương hiệu" type="color" value={c.brandColor} onChange={e => put({ brandColor: e.target.value })} />
          <Input label="Múi giờ" value={c.timezone} onChange={e => put({ timezone: e.target.value })} /><Input label="Tiền tệ" value={c.currency} maxLength={3} onChange={e => put({ currency: e.target.value.toUpperCase() })} />
          <div className="field full"><span>Ngày làm việc</span><div className="chips">{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d, i) => <button type="button" key={d} aria-pressed={c.workdays.includes(i + 1)} onClick={() => put({ workdays: c.workdays.includes(i + 1) ? c.workdays.filter(x => x !== i + 1) : [...c.workdays, i + 1].sort() })}>{d}</button>)}</div></div></div></div>
        <div className="panel"><header><h2><BellRing />Thời hạn nhắc</h2></header><div className="fields">
          <Input label="Gọi lead mới trong (giờ)" min={1} {...num('leadFirstContactHours')} /><Input label="Hẹn lại sau báo giá (ngày làm việc)" min={1} {...num('quoteFollowupDays')} /><Input label="Nhắc trước giờ hẹn (phút)" min={0} {...num('reminderMinutesBefore')} />
          <Input label="Cảnh báo khi chưa liên hệ từ (ngày)" min={1} {...num('riskQuietDays')} /><Input label="Cảnh báo khi đứng một giai đoạn từ (ngày)" min={1} {...num('riskStageDays')} /><Input label="Cảnh báo khi một việc bị dời từ (lần)" min={1} {...num('riskMoves')} />
          <label className="check full"><input type="checkbox" checked={c.allowSkipStages} onChange={e => put({ allowSkipStages: e.target.checked })} /> Cho phép bỏ qua giai đoạn</label></div></div>
        <div className="panel"><header><h2><Columns3 />Giai đoạn cơ hội</h2><button onClick={() => put({ stages: [...openStages, { key: slug('giai doan moi', c.stages.map(s => s.key)), name: 'Giai đoạn mới', kind: 'open' }, ...c.stages.filter(s => !openStages.includes(s))] })}><Plus />Thêm</button></header>
          <ul className="rows">{c.stages.map((s, i) => { const o = openStages.includes(s); return <li key={s.key}><input className="grow" aria-label={`Tên giai đoạn ${i + 1}`} value={s.name} onChange={e => upd('stages', i, { name: e.target.value })} />{s.kind !== 'open' && <Tag>{{ quoted: 'Báo giá', won: 'Thắng', lost: 'Thua' }[s.kind]}</Tag>}{o && <><button className="ghost" disabled={!i} aria-label={`Đưa ${s.name} lên`} onClick={() => put({ stages: swap(c.stages, i, i - 1) })}><ArrowUp /></button><button className="ghost" disabled={i >= openStages.length - 1} aria-label={`Đưa ${s.name} xuống`} onClick={() => put({ stages: swap(c.stages, i, i + 1) })}><ArrowDown /></button></>}{s.kind === 'open' && <button className="ghost" onClick={() => put({ stages: c.stages.filter(x => x !== s) })}>Bỏ</button>}</li> })}</ul></div>
        <div className="panel"><header><h2><Magnet />Nguồn khách</h2><button onClick={() => put({ sources: [...c.sources, { key: slug('nguon moi', c.sources.map(s => s.key)), name: 'Nguồn mới' }] })}><Plus />Thêm</button></header>
          <ul className="rows">{c.sources.map((s, i) => <li key={s.key}><input className="grow" aria-label={`Tên nguồn ${i + 1}`} value={s.name} onChange={e => upd('sources', i, { name: e.target.value })} /><button className="ghost" onClick={() => put({ sources: c.sources.filter(x => x !== s) })}>Bỏ</button></li>)}</ul></div>
        <div className="panel"><header><h2><ListChecks />Lý do</h2></header><div className="fields">{lines('lossReasons')}{lines('disqualifyReasons')}</div></div>
        <div className="panel"><header><h2><TextCursorInput />Trường bổ sung</h2><button onClick={() => put({ customFields: [...c.customFields, { entity: 'deal', key: slug('truong moi', c.customFields.map(f => f.key)), label: 'Trường mới', type: 'text', options: [], required: false }] })}><Plus />Thêm</button></header>
          {!c.customFields.length && <Empty>Chưa có trường bổ sung.</Empty>}
          {c.customFields.map((f, i) => { const saved = config.customFields.some(o => o.entity === f.entity && o.key === f.key); return <div className="fields custom-row" key={f.key + i}><Input label="Tên trường" value={f.label} onChange={e => upd('customFields', i, { label: e.target.value })} />
            <Field label="Hồ sơ"><select disabled={saved} value={f.entity} onChange={e => upd('customFields', i, { entity: e.target.value })}><option value="lead">Lead</option><option value="company">Khách hàng</option><option value="deal">Cơ hội</option></select></Field>
            <Field label="Kiểu"><select disabled={saved} value={f.type} onChange={e => upd('customFields', i, { type: e.target.value })}><option value="text">Chữ</option><option value="number">Số</option><option value="date">Ngày</option><option value="boolean">Có/Không</option><option value="select">Chọn từ danh sách</option></select></Field>
            {f.type === 'select' && <Field label="Lựa chọn" hint="Mỗi dòng một lựa chọn"><textarea value={f.options.join('\n')} onChange={e => upd('customFields', i, { options: e.target.value.split('\n') })} /></Field>}
            <label className="check"><input type="checkbox" checked={f.required} onChange={e => upd('customFields', i, { required: e.target.checked })} /> Bắt buộc</label><button className="ghost" onClick={() => put({ customFields: c.customFields.filter((_, j) => j !== i) })}>Bỏ trường này</button></div> })}</div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="filters"><button className="primary" onClick={() => void preview()}><Eye />Xem trước thay đổi</button><button onClick={() => { setC(config); setBase(configVersion) }}>Bỏ thay đổi</button></div>
      <div className="panel"><header><h2><History />Các phiên bản</h2></header><ul className="rows">{versions.data?.map(v => <li key={v.version}><div className="grow"><strong>Phiên bản {v.version}</strong> {v.note}<p className="muted">{v.author ?? 'Hệ thống'} · {dateTime(v.created_at)}</p></div>{v.version === configVersion ? <Tag tone="brand">Đang dùng</Tag> : <button onClick={() => setBack(v)}>Quay về bản này</button>}</li>)}</ul></div>
      {pv && (pv.issues.length || !pv.changes.length ? <Dialog title="Xem trước thay đổi" onClose={() => setPv(null)}>{pv.issues.length ? <><p>Chưa thể áp dụng:</p><ul>{pv.issues.map((x: string) => <li key={x}>{x}</li>)}</ul></> : <p>Chưa có thay đổi nào.</p>}</Dialog>
        : <FormDialog wide title="Xem trước thay đổi" submit="Áp dụng" onClose={() => setPv(null)} onSubmit={async v => { try { setBase((await send('PUT', '/config', { data: clean(), baseVersion: base, note: v.note })).version) } catch (e) { if (e instanceof ApiError) throw e; throw e } }}>
          <Table className="full table"><thead><tr><th>Mục</th><th>Hiện tại</th><th>Sau khi áp dụng</th></tr></thead><tbody>{pv.changes.map((x: any) => <tr key={x.key}><td>{KEY[x.key]}</td><td>{show(x.from)}</td><td>{show(x.to)}</td></tr>)}</tbody></Table><Input label="Ghi chú thay đổi" name="note" full /></FormDialog>)}
      {back && <FormDialog title={`Quay về phiên bản ${back.version}`} submit="Quay về" onClose={() => setBack(null)} onSubmit={async () => { const r = await send('POST', '/config/rollback', { version: back.version }); const me = await get('/me'); setC(me.config); setBase(r.version) }}><p className="full">Hệ thống tạo phiên bản mới với nội dung của phiên bản {back.version}. Hồ sơ hiện có không bị xóa.</p></FormDialog>}
    </section>
  )
}

const ACTION: Record<string, string> = { login: 'Đăng nhập', create: 'Tạo', update: 'Sửa', delete: 'Xóa', assign: 'Giao', transfer: 'Bàn giao', handover: 'Bàn giao toàn bộ', convert: 'Chuyển đổi', disqualify: 'Loại', stage: 'Chuyển giai đoạn', quote: 'Báo giá', export: 'Xuất dữ liệu', import: 'Nhập dữ liệu', lock: 'Khóa', unlock: 'Mở khóa', share: 'Chia sẻ', unshare: 'Thu hồi chia sẻ', rollback: 'Hoàn tác', upload: 'Tải tệp', cancel: 'Hủy', support_access: 'Truy cập hỗ trợ', password_change: 'Đổi mật khẩu', password_reset: 'Đặt lại mật khẩu', retry: 'Chạy lại', tag: 'Đổi nhãn', ai_apply: 'Áp dụng đề xuất AI', ai_opt_out: 'Đổi lựa chọn dùng AI', revoke: 'Thu hồi', risk_snooze: 'Để sau cảnh báo', risk_wrong: 'Báo cảnh báo không đúng' }
const ENTITY: Record<string, string> = { user: 'người dùng', team: 'nhóm', config: 'cấu hình', company: 'khách hàng', contact: 'người liên hệ', lead: 'lead', deal: 'cơ hội', task: 'việc', companies: 'khách hàng', contacts: 'người liên hệ', leads: 'lead', deals: 'cơ hội', request: 'yêu cầu', job: 'tác vụ nền', tag: 'nhãn', ai_provider: 'nhà cung cấp AI', ai_settings: 'cài đặt AI', api_token: 'kết nối công cụ AI', mcp_settings: 'cài đặt kết nối AI', target: 'mục tiêu tháng' }
function Audit() {
  const [offset, set] = useState(0), q = useQuery({ queryKey: ['audit', offset], queryFn: () => get<any[]>(`/audit?offset=${offset}`), placeholderData: x => x })
  return <Load q={q}>{list => <><Table><thead><tr><th>Thời điểm</th><th>Người thực hiện</th><th>Thao tác</th><th>Chi tiết</th></tr></thead><tbody>{list.map((a: any) => <tr key={a.id}><td className="num">{dateTime(a.at)}</td><td>{a.actor ?? 'Hệ thống'}</td><td>{ACTION[a.action] ?? a.action} {a.action !== 'login' && ENTITY[a.entity]}</td><td>{a.data && <details><summary>Xem</summary><pre>{JSON.stringify(a.data, null, 2)}</pre></details>}</td></tr>)}</tbody></Table>
    <nav className="pager"><button disabled={!offset} onClick={() => set(offset - 100)}>Mới hơn</button><button disabled={list.length < 100} onClick={() => set(offset + 100)}>Cũ hơn</button></nav></>}</Load>
}
function System() {
  const q = useQuery({ queryKey: ['system'], queryFn: () => get('/system'), refetchInterval: 10_000 }), send = useSend()
  return <Load q={q}>{s => <div className="two">
    <section className="panel"><header><h2>Tiến trình</h2></header><ul className="rows">{['worker', 'scheduler'].map(n => { const p = s.processes.find((x: any) => x.name === n); return <li key={n}><div className="grow"><strong>{n === 'worker' ? 'Xử lý nền' : 'Lập lịch'}</strong><p className="muted">{p ? `Hoạt động gần nhất ${dateTime(p.at)}` : 'Chưa từng chạy'}</p></div><Tag tone={p?.alive ? 'brand' : 'bad'}>{p?.alive ? 'Đang chạy' : 'Không phản hồi'}</Tag></li> })}</ul></section>
    <section className="panel"><header><h2>Phiên bản</h2></header><dl><div><dt>Ứng dụng</dt><dd>{s.version}</dd></div><div><dt>Lược đồ dữ liệu</dt><dd>{s.schema}</dd></div><div><dt>Việc đang chờ</dt><dd>{s.jobs.queued}, lâu nhất {Math.round(s.jobs.lag_seconds)} giây</dd></div><div><dt>Việc lỗi</dt><dd>{s.jobs.failed}</dd></div></dl></section>
    {s.failures.length > 0 && <section className="panel"><header><h2>Việc lỗi</h2></header><ul className="rows">{s.failures.map((f: any) => <li key={f.id}><div className="grow">{f.kind}<p className="muted">{f.last_error}</p></div><button onClick={() => void send('POST', `/system/jobs/${f.id}/retry`, {})}>Chạy lại</button></li>)}</ul></section>}
  </div>}</Load>
}

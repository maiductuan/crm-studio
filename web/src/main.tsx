import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import './styles.css'
import { api, ApiError, dateTime, get, MeContext, readableBrand, ROLE, setLocale, useMe, type Me } from './api.ts'
import { Avatar, Empty, Form, FormDialog, Input, Load, Menu, useDebounced, center } from './ui.tsx'
import { IntakeDialog, useAi } from './ai.tsx'
import { ConnectDialog, ConnectItem } from './connect.tsx'
import { Credit } from './credit.tsx'
import { CompanyDialog, DealDialog, LeadDialog, TaskDialog } from './forms.tsx'
import { ArrowDownUp, Bell as BellIcon, Building2, ChartColumn, ClipboardPaste, ChevronDown, Gauge, Handshake, KeyRound, ListTodo, LogOut, Magnet, PanelLeftClose, PanelLeftOpen, Plus, Search as SearchIcon, Settings, Sun, Target, type LucideIcon } from 'lucide-react'
import Today from './pages/Today.tsx'
import { Lead, Leads } from './pages/Leads.tsx'
import { Companies, Company } from './pages/Companies.tsx'
import { Deal, Deals } from './pages/Deals.tsx'
import Dashboard from './pages/Dashboard.tsx'
import Reports from './pages/Reports.tsx'
import { Data, ImportBatch } from './pages/Data.tsx'
import Admin from './pages/Admin.tsx'

const client = new QueryClient({ defaultOptions: { queries: { retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500), staleTime: 5000 } } })

function Login() {
  const qc = useQueryClient()
  return <main className="gate"><span className="logo" aria-hidden="true"><Handshake /></span><h1>CRM Studio</h1><Form submit="Đăng nhập" onSubmit={async v => { await api('POST', '/login', v); await qc.resetQueries() }}><Input label="Email" name="email" type="email" required autoFocus autoComplete="username" full /><Input label="Mật khẩu" name="password" type="password" required autoComplete="current-password" full /></Form><p className="muted">Quên mật khẩu? Quản trị viên có thể đặt lại cho bạn.</p><Credit /></main>
}
const PasswordFields = () => <><Input label="Mật khẩu hiện tại" name="current" type="password" required autoComplete="current-password" full /><Input label="Mật khẩu mới" name="next" type="password" required minLength={10} autoComplete="new-password" hint="Ít nhất 10 ký tự" full /></>
const changePassword = async (v: Record<string, string>) => { await api('POST', '/me/password', v); await client.invalidateQueries() }

function Search() {
  const [q, set] = useState(''), d = useDebounced(q.trim()), nav = useNavigate(), loc = useLocation(), ref = useRef<HTMLDivElement>(null)
  const r = useQuery({ queryKey: ['search', d], queryFn: () => get<any[]>(`/search?q=${encodeURIComponent(d)}`), enabled: d.length >= 2 })
  useEffect(() => set(''), [loc.pathname])
  const to = (x: any) => `/${{ company: 'companies', deal: 'deals', lead: 'leads' }[x.kind as 'lead']}/${x.id}`
  return <div className="search" ref={ref} onKeyDown={e => { if (e.key === 'Escape') set('') }}><SearchIcon aria-hidden="true" /><input type="search" aria-label="Tìm trong CRM" placeholder="Tìm khách, cơ hội, số điện thoại" value={q} onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && r.data?.[0]) nav(to(r.data[0])) }} />
    {q.trim().length >= 2 && r.data && <ul className="pop">{r.data.map(x => <li key={x.kind + x.id}><Link to={to(x)}><span>{x.title}</span><small>{{ company: 'Khách hàng', deal: 'Cơ hội', lead: 'Lead' }[x.kind as string]}{x.sub && ` · ${x.sub}`}</small></Link></li>)}{!r.data.length && <li className="empty">Không tìm thấy kết quả</li>}</ul>}</div>
}
function Bell() {
  const qc = useQueryClient(), q = useQuery({ queryKey: ['notifications'], queryFn: () => get('/notifications'), refetchInterval: 30_000 }), n = q.data?.unread ?? 0
  const read = async () => { if (n) { await api('POST', '/notifications/read'); setTimeout(() => void qc.invalidateQueries({ queryKey: ['notifications'] }), 3000) } }
  return <Menu align="right" className="icon round" label={n ? `Thông báo, ${n} chưa đọc` : 'Thông báo'} onOpen={() => void read()} trigger={<><BellIcon />{n > 0 && <span className="badge num">{n > 99 ? '99+' : n}</span>}</>}>
    {q.data?.items.map((x: any) => <li key={x.id} className={x.read_at ? '' : 'unread'}><Link to={x.link ?? '/'}><span>{x.title}</span><small>{dateTime(x.created_at)}</small></Link></li>)}{!q.data?.items.length && <li><Empty>Chưa có thông báo.</Empty></li>}</Menu>
}

const MINI = 'crm:mini-menu'
const readMini = () => { try { return localStorage.getItem(MINI) === '1' } catch { return false } }
function Shell() {
  const { user, config } = useMe(), qc = useQueryClient(), go = useNavigate(), loc = useLocation(), [dlg, setDlg] = useState(''), [mini, setMini] = useState(readMini), close = () => setDlg(''), ai = useAi()
  const menu = useRef<HTMLElement>(null)
  useEffect(() => { window.scrollTo(0, 0); center(menu.current); void document.fonts?.ready.then(() => center(menu.current)) }, [loc.pathname])
  const toggle = () => { setMini(!mini); try { localStorage.setItem(MINI, mini ? '0' : '1') } catch { /* chế độ riêng tư */ } }
  const nav = [...(user.has_business ? [['/dashboard', 'Tổng quan', Gauge], ['/', 'Hôm nay', Sun], ['/leads', 'Lead', Magnet], ['/deals', 'Cơ hội', Target], ['/companies', 'Khách hàng', Building2], ['/reports', 'Báo cáo', ChartColumn], ['/data', 'Nhập, xuất', ArrowDownUp]] : []), ...(user.role === 'admin' ? [['/admin', 'Quản trị', Settings]] : [])] as [string, string, LucideIcon][]
  return (
    <div className={mini ? 'shell mini' : 'shell'}>
      <a className="skip" href="#main">Tới nội dung chính</a>
      <aside className="side">
        <div className="brand"><span className="logo" aria-hidden="true"><Handshake /></span><span className="label">{config.businessName}</span><button className="icon fold" aria-label={mini ? 'Mở rộng menu' : 'Thu gọn menu'} title={mini ? 'Mở rộng menu' : 'Thu gọn menu'} onClick={toggle}>{mini ? <PanelLeftOpen /> : <PanelLeftClose />}</button></div>
        {user.has_business && user.role !== 'support' && <Menu className="quick" label={mini ? 'Thêm nhanh' : undefined} trigger={<><Plus /><span className="label">Thêm nhanh</span></>}>
          {([['lead', 'Lead', Magnet], ['deal', 'Cơ hội', Target], ['company', 'Khách hàng', Building2], ['task', 'Việc cần làm', ListTodo], ...(ai.on ? [['intake', 'Từ văn bản (AI)', ClipboardPaste]] : [])] as [string, string, LucideIcon][]).map(([k, l, I]) => <li key={k}><button onClick={() => setDlg(k)}><I />{l}</button></li>)}</Menu>}
        <nav aria-label="Chính" ref={menu}>{nav.map(([to, l, I]) => <NavLink key={to} to={to} end={to === '/'} title={mini ? l : undefined}><I /><span className="label">{l}</span></NavLink>)}</nav>
        <Credit />
      </aside>
      <div className="stage">
        <div className="top">{user.has_business ? <Search /> : <span />}<div className="actions"><Bell />
          <Menu align="right" className="account" label={`Tài khoản ${user.name}`} trigger={<><Avatar name={user.name} /><span className="label">{user.name}</span><ChevronDown /></>}>
            <li className="account-info"><strong>{user.name}</strong><small>{ROLE[user.role]}</small><small>{user.email}</small></li>
            <li><button onClick={() => setDlg('password')}><KeyRound />Đổi mật khẩu</button></li>
            {user.has_business && user.role !== 'support' && <ConnectItem onOpen={() => setDlg('connect')} />}
            <li><button onClick={async () => { await api('POST', '/logout'); qc.clear(); location.href = '/' }}><LogOut />Đăng xuất</button></li></Menu></div></div>
        {user.role === 'support' && <p className="notice">Phiên hỗ trợ chỉ xem, hết hạn {dateTime(user.access_expires_at!)}. Mọi thao tác đều được ghi nhật ký.</p>}
        <main id="main" key={loc.pathname.split('/').slice(0, 3).join('/')}><Routes>
          {user.has_business && <><Route path="/" element={<Today />} /><Route path="/leads" element={<Leads />} /><Route path="/leads/:id" element={<Lead />} /><Route path="/deals" element={<Deals />} /><Route path="/deals/:id" element={<Deal />} /><Route path="/companies" element={<Companies />} /><Route path="/companies/:id" element={<Company />} /><Route path="/dashboard" element={<Dashboard />} /><Route path="/reports" element={<Reports />} /><Route path="/data" element={<Data />} /><Route path="/import/:id" element={<ImportBatch />} /></>}
          {user.role === 'admin' && <Route path="/admin/*" element={<Admin />} />}
          <Route path="*" element={user.has_business ? <Empty>Không tìm thấy trang này. <Link to="/">Về Việc hôm nay</Link></Empty> : <Navigate to="/admin" replace />} />
        </Routes></main>
        <Credit />
      </div>
      {dlg === 'password' && <FormDialog title="Đổi mật khẩu" submit="Đổi mật khẩu" onClose={close} onSubmit={changePassword}><PasswordFields /></FormDialog>}
      {dlg === 'connect' && <ConnectDialog onClose={close} />}
      {dlg === 'lead' && <LeadDialog onClose={close} onDone={x => go(`/leads/${x.id}`)} />}
      {dlg === 'deal' && <DealDialog onClose={close} onDone={x => go(`/deals/${x.id}`)} />}
      {dlg === 'company' && <CompanyDialog onClose={close} onDone={x => go(`/companies/${x.id}`)} />}
      {dlg === 'intake' && <IntakeDialog onClose={close} />}
      {dlg === 'task' && <TaskDialog parent={{}} onClose={close} />}
    </div>
  )
}

function App() {
  const qc = useQueryClient(), [out, setOut] = useState(false), q = useQuery<Me>({ queryKey: ['me'], queryFn: () => get('/me'), staleTime: 60_000 })
  useEffect(() => { const f = () => setOut(true); window.addEventListener('crm:signed-out', f); return () => window.removeEventListener('crm:signed-out', f) }, [])
  useEffect(() => { if (q.data && q.isSuccess && !q.isError) setOut(false) }, [q.dataUpdatedAt, q.isSuccess, q.isError])
  if (out || (q.error instanceof ApiError && q.error.status === 401)) return <Login />
  if (!q.data) return q.error ? <main className="gate"><Load q={q}>{() => null}</Load></main> : <main className="splash" role="status"><img src="/icon.svg" alt="" width="64" height="64" /><span className="sr">Đang tải…</span></main>
  setLocale(q.data.config)
  document.documentElement.style.setProperty('--brand', q.data.config.brandColor)
  document.documentElement.style.setProperty('--brand-solid', readableBrand(q.data.config.brandColor))
  document.title = q.data.config.businessName
  if (q.data.user.must_change_password) return <main className="gate"><h1>Đặt mật khẩu mới</h1><p className="muted">Bạn đang dùng mật khẩu tạm. Hãy đổi trước khi tiếp tục.</p><Form submit="Đổi mật khẩu" onSubmit={async v => { await changePassword(v); await qc.invalidateQueries() }}><PasswordFields /></Form></main>
  return <MeContext.Provider value={q.data}><Shell /></MeContext.Provider>
}
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={client}><BrowserRouter><App /></BrowserRouter></QueryClientProvider></StrictMode>)

import { Check, Copy, PlugZap, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { dateTime, get, useSend } from './api.ts'
import { Dialog, Empty, Form, Input, Load, Select } from './ui.tsx'

export const mcpUrl = () => `${location.origin}/mcp`
function CopyBox({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false)
  // Trình duyệt chỉ cho sao chép tự động khi dùng HTTPS hoặc localhost; ô bên dưới bấm một lần là chọn hết.
  const copy = async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000) } catch { /* người dùng tự chép */ } }
  return <div className="copy"><div><span>{label}</span><button type="button" onClick={() => void copy()}>{done ? <Check /> : <Copy />}{done ? 'Đã chép' : 'Chép'}</button></div><p className="secret">{value}</p></div>
}

/** Mã truy cập cá nhân cho công cụ AI bên ngoài. Mã chỉ hiện một lần ngay sau khi tạo. */
export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const q = useQuery({ queryKey: ['tokens'], queryFn: () => get('/me/tokens') }), send = useSend(), [made, setMade] = useState<any>(null), [error, setError] = useState('')
  const revoke = async (id: string) => { setError(''); try { await send('DELETE', `/me/tokens/${id}`) } catch (e) { setError((e as Error).message) } }
  if (made) return <Dialog title="Đã tạo kết nối" wide onClose={onClose}>
    <p>Mã chỉ hiện một lần và hết hạn lúc {dateTime(made.expires_at)}. Ai có mã này đọc được dữ liệu CRM bằng quyền của bạn, nên đừng gửi cho người khác.</p>
    <CopyBox label="Lệnh cài cho Claude Code" value={`claude mcp add --transport http crm-studio ${mcpUrl()} --header "Authorization: Bearer ${made.token}"`} />
    <CopyBox label="Địa chỉ MCP" value={mcpUrl()} /><CopyBox label="Mã truy cập" value={made.token} />
    <footer><button className="primary" onClick={onClose}>Tôi đã lưu mã</button></footer></Dialog>
  return <Dialog title="Kết nối công cụ AI" wide onClose={onClose}><Load q={q}>{d => <>
    <p>Hỏi CRM ngay trong Claude Code hoặc công cụ AI hỗ trợ MCP. Công cụ chỉ đọc được những gì bạn xem được; số điện thoại, email và mã số thuế được che.</p>
    {d.items.length > 0 && <ul className="rows">{d.items.map((t: any) => <li key={t.id}><div className="grow"><strong>{t.name}</strong><p className="muted">Mã kết thúc bằng {t.hint} · hết hạn {dateTime(t.expires_at)} · {t.last_used_at ? `dùng gần nhất ${dateTime(t.last_used_at)}` : 'chưa dùng'}</p></div><button onClick={() => void revoke(t.id)} aria-label={`Thu hồi ${t.name}`}><Trash2 />Thu hồi</button></li>)}</ul>}
    {error && <p className="error" role="alert">{error}</p>}
    {!d.enabled ? <Empty>Quản trị viên chưa bật tính năng này.</Empty> : d.items.length >= d.max ? <p className="muted">Bạn đã có {d.max} kết nối. Hãy thu hồi một kết nối để tạo mới.</p>
      : <Form submit="Tạo kết nối" onSubmit={async v => setMade(await send('POST', '/me/tokens', { name: v.name, days: Number(v.days), password: v.password }))}>
        <Input label="Tên kết nối" name="name" required maxLength={60} placeholder="Claude Code trên máy công ty" /><Select label="Thời hạn" name="days" value="30" options={[['30', '30 ngày'], ['90', '90 ngày']]} />
        <Input label="Mật khẩu của bạn" name="password" type="password" required autoComplete="current-password" full /></Form>}
  </>}</Load></Dialog>
}
export const ConnectItem = ({ onOpen }: { onOpen: () => void }) => <li><button onClick={onOpen}><PlugZap />Kết nối công cụ AI</button></li>

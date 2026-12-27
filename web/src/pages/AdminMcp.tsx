import { KeyRound, Pencil, PlugZap, ScrollText, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { dateTime, get, useSend } from '../api.ts'
import { mcpUrl } from '../connect.tsx'
import { Empty, FormDialog, Input, Load, Pager, Table, Tag } from '../ui.tsx'

const TOOL: Record<string, string> = { viec_hom_nay: 'Việc hôm nay', tim_ho_so: 'Tìm hồ sơ', danh_sach_co_hoi: 'Danh sách cơ hội', xem_ho_so: 'Xem hồ sơ', tong_quan: 'Tổng quan', bao_cao: 'Báo cáo', co_hoi_rui_ro: 'Cơ hội cần chú ý' }
const STATUS: Record<string, [string, string]> = { ok: ['Thành công', 'brand'], invalid: ['Yêu cầu sai', 'warn'], limited: ['Quá giới hạn', 'warn'], error: ['Lỗi máy chủ', 'bad'] }

function Calls() {
  const [offset, set] = useState(0), q = useQuery({ queryKey: ['mcp-calls', offset], queryFn: () => get(`/mcp/calls?offset=${offset}`), placeholderData: x => x })
  return <Load q={q}>{d => d.items.length ? <><Table><thead><tr><th>Thời điểm</th><th>Người dùng</th><th>Kết nối</th><th>Công cụ</th><th>Kết quả</th><th className="r">Hồ sơ đã đọc</th></tr></thead><tbody>{d.items.map((l: any) => <tr key={l.id}><td className="num">{dateTime(l.at)}</td><td>{l.user_name}</td><td>{l.token_name ?? 'Đã xóa'}</td><td>{TOOL[l.tool] ?? l.tool}</td><td><Tag tone={STATUS[l.status]![1]}>{STATUS[l.status]![0]}</Tag></td>
    <td className="r num">{l.row_count}{l.record_ids.length > 0 && <details><summary>Mã hồ sơ</summary><pre>{l.record_ids.join('\n')}</pre></details>}</td></tr>)}</tbody></Table><Pager total={d.total} offset={offset} limit={50} onMove={set} /></> : <Empty>Chưa có lượt gọi nào.</Empty>}</Load>
}

export default function AdminMcp() {
  const q = useQuery({ queryKey: ['mcp-settings'], queryFn: () => get('/mcp/settings') }), tokens = useQuery({ queryKey: ['mcp-tokens'], queryFn: () => get<any[]>('/mcp/tokens') })
  const send = useSend(), [dlg, setDlg] = useState<{ k: string; t?: any } | null>(null), [error, setError] = useState(''), close = () => setDlg(null)
  return <Load q={q}>{s => {
    const put = (x: object) => send('PUT', '/mcp/settings', { enabled: s.enabled, daily_rows_per_user: s.daily_rows_per_user, version: s.version, ...x })
    return <div className="ai-admin">
      <section className="panel"><header><h2><PlugZap />Kết nối công cụ AI (MCP)</h2><div className="actions"><Tag tone={s.enabled ? 'brand' : ''}>{s.enabled ? 'Đang bật' : 'Đang tắt'}</Tag>{s.enabled ? <button onClick={() => { setError(''); put({ enabled: false }).catch(e => setError(e.message)) }}>Tắt kết nối</button> : <button className="primary" onClick={() => setDlg({ k: 'enable' })}>Bật kết nối</button>}</div></header>
        <p className="muted">Nhân viên hỏi CRM từ Claude Code hoặc công cụ AI của họ, chỉ đọc và trong đúng quyền của mình. Mỗi người tự tạo mã ở menu tài khoản, mục Kết nối công cụ AI. Tắt ở đây thì mọi mã ngừng hoạt động ngay.</p>
        <dl><div><dt>Địa chỉ</dt><dd>{mcpUrl()}</dd></div><div><dt>Hồ sơ mỗi người đọc mỗi ngày</dt><dd>{s.daily_rows_per_user.toLocaleString('vi-VN')} dòng <button className="link" onClick={() => setDlg({ k: 'limit' })}><Pencil className="tiny" />Sửa</button></dd></div>{s.acknowledged_at && <div><dt>Xác nhận gần nhất</dt><dd>{dateTime(s.acknowledged_at)}</dd></div>}</dl>
        {error && <p className="error" role="alert">{error}</p>}</section>
      <section className="panel"><header><h2><KeyRound />Kết nối đang hoạt động</h2></header><Load q={tokens}>{list => list.length ? <ul className="rows">{list.map((t: any) => <li key={t.id}><div className="grow"><strong>{t.user_name}</strong> {t.name}<p className="muted">Mã kết thúc bằng {t.hint} · hết hạn {dateTime(t.expires_at)} · {t.last_used_at ? `dùng gần nhất ${dateTime(t.last_used_at)}` : 'chưa dùng'}</p></div><button onClick={() => setDlg({ k: 'revoke', t })}><Trash2 />Thu hồi</button></li>)}</ul> : <Empty>Chưa ai tạo kết nối.</Empty>}</Load></section>
      <section className="panel"><header><h2><ScrollText />Nhật ký 90 ngày</h2></header><Calls /></section>
      {dlg?.k === 'limit' && <FormDialog title="Giới hạn đọc hồ sơ" submit="Lưu" onClose={close} onSubmit={v => put({ daily_rows_per_user: Number(v.rows) })}><Input label="Số dòng mỗi người mỗi ngày" name="rows" type="number" min={20} max={5000} required full defaultValue={s.daily_rows_per_user} hint="Để công cụ AI không thành cách xuất toàn bộ dữ liệu. Báo cáo và số liệu tổng hợp không tính vào." /></FormDialog>}
      {dlg?.k === 'revoke' && <FormDialog title="Thu hồi kết nối" submit="Thu hồi" danger onClose={close} onSubmit={() => send('DELETE', `/mcp/tokens/${dlg.t.id}`)}><p className="full">Công cụ AI đang dùng kết nối {dlg.t.name} của {dlg.t.user_name} sẽ mất quyền đọc CRM ngay.</p></FormDialog>}
      {dlg?.k === 'enable' && <FormDialog title="Bật kết nối công cụ AI" submit="Bật kết nối" wide onClose={close} onSubmit={v => put({ enabled: true, acknowledge: !!v.ack })}>
        <div className="full prose"><p>Khi bật, dữ liệu khách hàng có thể rời khỏi CRM theo công cụ AI mà từng nhân viên chọn. Hai điều CRM không kiểm soát được:</p>
          <ul><li><strong>Nơi nhận dữ liệu.</strong> CRM không biết công cụ đó gửi dữ liệu đi đâu và lưu bao lâu. Nhà cung cấp và ngân sách ở mục Trợ lý AI không áp dụng ở đây.</li><li><strong>Nội dung cài bẫy.</strong> Ghi chú hoặc email của khách có thể chứa câu lệnh dành cho AI. CRM chỉ cho đọc nên dữ liệu CRM không bị sửa, nhưng nếu công cụ của nhân viên còn nối với email hay trình duyệt thì câu lệnh đó có thể tác động ở đó.</li></ul>
          <p>Số điện thoại, email và mã số thuế được che. Tên người, tên công ty và nội dung trao đổi thì không. Khách đánh dấu "Không dùng AI" bị ẩn hoàn toàn.</p></div>
        <label className="check full"><input type="checkbox" name="ack" required /> Tôi đã rà soát nghĩa vụ bảo vệ dữ liệu cá nhân của doanh nghiệp và đồng ý cho nhân viên đọc CRM từ công cụ AI</label></FormDialog>}
    </div>
  }}</Load>
}

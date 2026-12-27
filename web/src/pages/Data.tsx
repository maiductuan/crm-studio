import { ArrowDownUp, ArrowLeft, Download, FileDown, FileUp } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { dateTime, get, useMe, useSend } from '../api.ts'
import { Empty, Field, Form, Head, Load, Select, Tag, Table } from '../ui.tsx'

const STATUS: Record<string, string> = { preview: 'Chờ xác nhận', queued: 'Đang nhập', done: 'Đã nhập', failed: 'Lỗi' }
const ROW: Record<string, [string, string]> = { valid: ['Hợp lệ', 'brand'], duplicate: ['Trùng', 'warn'], error: ['Lỗi', 'bad'], imported: ['Đã nhập', 'brand'] }
const sample = 'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFFma_nguon,ten,cong_ty,dien_thoai,email,nguon,nhu_cau,email_phu_trach\r\nK01,Nguyễn Minh An,Công ty Bình Minh,0903111001,an@binhminh.example,Website,Làm website,\r\n')

export function Data() {
  const { user } = useMe(), send = useSend(), nav = useNavigate()
  const q = useQuery({ queryKey: ['imports'], queryFn: () => get<any[]>('/imports'), enabled: user.is_manager })
  return (
    <>
      <Head icon={ArrowDownUp} title="Nhập và xuất dữ liệu" />
      <div className="two">
        {user.is_manager && user.role !== 'support' && <section className="panel"><header><h2><FileUp />Nhập từ CSV</h2><a href={sample} download="mau-nhap-lead.csv">Tải tệp mẫu</a></header>
          <Form submit="Kiểm tra tệp" onSubmit={async () => {
            const file = (document.getElementById('csv') as HTMLInputElement).files?.[0], entity = (document.querySelector('[name=entity]') as HTMLSelectElement).value
            if (!file) throw new Error('Vui lòng chọn tệp CSV')
            let content: string
            try { content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()) } catch { throw new Error('Tệp không dùng mã UTF-8. Trong Excel, hãy lưu dạng "CSV UTF-8".') }
            nav(`/import/${(await send('POST', '/imports', { entity, filename: file.name, content })).id}`)
          }}>
            <Select label="Loại hồ sơ" name="entity" value="leads" options={[['leads', 'Lead'], ['companies', 'Khách hàng']]} />
            <Field label="Tệp CSV" hint="Mã UTF-8, tối đa 5.000 dòng. Bạn sẽ xem trước trước khi nhập."><input id="csv" type="file" accept=".csv,text/csv" required /></Field>
          </Form>
          {q.data && q.data.length > 0 && <ul className="rows">{q.data.map(b => <li key={b.id}><div className="grow"><Link to={`/import/${b.id}`}>{b.filename}</Link><p className="muted">{dateTime(b.created_at)}</p></div><Tag>{STATUS[b.status]}</Tag></li>)}</ul>}
        </section>}
        <section className="panel"><header><h2><FileDown />Xuất CSV</h2></header>{user.can_export && user.role !== 'support'
          ? <><p className="muted">Tệp chỉ gồm hồ sơ bạn được xem. Mỗi lần xuất đều được ghi nhật ký.</p><div className="actions">{[['companies', 'Khách hàng'], ['contacts', 'Người liên hệ'], ['leads', 'Lead'], ['deals', 'Cơ hội']].map(([k, l]) => <a key={k} className="button" href={`/api/exports/${k}`} download><Download />{l}</a>)}</div></>
          : <Empty>Tài khoản của bạn chưa được cấp quyền xuất dữ liệu. Liên hệ quản trị viên nếu cần.</Empty>}</section>
      </div>
    </>
  )
}
export function ImportBatch() {
  const { id } = useParams(), send = useSend(), [only, setOnly] = useState('')
  const q = useQuery({ queryKey: ['import', id], queryFn: () => get(`/imports/${id}`), refetchInterval: x => (x.state.data?.status === 'queued' ? 1500 : false) })
  return <Load q={q}>{b => (
    <>
      <Head icon={FileUp} title={b.filename} sub={STATUS[b.status]}><Link className="button" to="/data"><ArrowLeft />Quay lại</Link></Head>
      <div className="filters" role="group" aria-label="Lọc dòng">{Object.entries(b.counts).filter(([, n]) => n).map(([k, n]) => <button key={k} aria-pressed={only === k} onClick={() => setOnly(only === k ? '' : k)}>{ROW[k]![0]} <span className="count num">{String(n)}</span></button>)}</div>
      {b.status === 'preview' && <div className="panel">{b.counts.valid ? <Form submit={`Nhập ${b.counts.valid} hồ sơ hợp lệ`} onSubmit={() => send('POST', `/imports/${b.id}/commit`, {})}><p className="full">Chưa có hồ sơ nào được tạo. Các dòng trùng và lỗi sẽ được bỏ qua.</p></Form> : <p>Không có dòng nào nhập được. Hãy sửa tệp rồi tải lại.</p>}</div>}
      {b.status === 'queued' && <p className="notice" role="status">Đang nhập. Trang sẽ tự cập nhật khi xong.</p>}
      {b.status === 'failed' && <p className="error" role="alert">Nhập không thành công và chưa tạo hồ sơ nào. Quản trị viên có thể xem lỗi và chạy lại trong mục Hệ thống.</p>}
      <Table><thead><tr><th className="r">Dòng</th><th>Kết quả</th><th>Tên</th><th>Điện thoại</th><th>Email</th><th>Ghi chú</th></tr></thead>
        <tbody>{b.rows.filter((r: any) => !only || r.status === only).slice(0, 500).map((r: any) => <tr key={r.line}><td className="r num">{r.line}</td><td><Tag tone={ROW[r.status]![1]}>{ROW[r.status]![0]}</Tag></td><td>{r.record_id ? <Link to={`/${b.entity}/${r.record_id}`}>{r.data.name}</Link> : r.data.name}</td><td className="num">{r.data.phone}</td><td>{r.data.email}</td><td>{r.message}</td></tr>)}</tbody></Table>
    </>)}</Load>
}

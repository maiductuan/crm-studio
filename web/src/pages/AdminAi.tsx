import { CircleCheck, CircleDollarSign, KeyRound, Pencil, PlugZap, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, get, newKey, useSend } from '../api.ts'
import { Empty, FormDialog, Input, Load, Select, Tag } from '../ui.tsx'

type Preset = { key: string; name: string; kind: 'anthropic' | 'openai'; url: string; mode?: 'object'; model?: string; priced?: boolean; free?: boolean; hint?: string }
const PRESETS: Preset[] = [
  { key: 'claude', name: 'Claude (Anthropic)', kind: 'anthropic', url: '', model: 'claude-opus-5-6', priced: true, hint: 'claude-opus-5-6 yêu cầu Anthropic lưu dữ liệu 30 ngày.' },
  { key: 'openai', name: 'OpenAI', kind: 'openai', url: 'https://api.openai.com/v1', priced: true },
  { key: 'gemini', name: 'Google Gemini', kind: 'openai', url: 'https://generativelanguage.googleapis.com/v1beta/openai', priced: true },
  { key: 'deepseek', name: 'DeepSeek', kind: 'openai', url: 'https://api.deepseek.com', mode: 'object', priced: true },
  { key: 'openrouter', name: 'OpenRouter', kind: 'openai', url: 'https://openrouter.ai/api/v1', priced: true },
  { key: 'ollama', name: 'Ollama trên máy nội bộ', kind: 'openai', url: 'http://localhost:11434/v1', mode: 'object', free: true, hint: 'Không cần khóa API. Dữ liệu không ra khỏi mạng nội bộ.' },
  { key: 'other', name: 'Máy chủ tương thích OpenAI', kind: 'openai', url: '' },
]
const usd = (n: number) => n.toLocaleString('vi-VN', { style: 'currency', currency: 'USD', maximumFractionDigits: n && n < 1 ? 4 : 2 })
const KIND: Record<string, string> = { summary: 'Tóm tắt', next_steps: 'Việc tiếp theo', script: 'Kịch bản', intake: 'Nhập từ văn bản' }

function ProviderDialog({ p, onClose, onDone }: { p?: any; onClose: () => void; onDone: (r: any) => void }) {
  const send = useSend(), first = p ? PRESETS.find(x => x.kind === p.kind && x.url === (p.base_url ?? '')) ?? PRESETS.at(-1)! : PRESETS[0]!
  const [preset, setPreset] = useState(first), [url, setUrl] = useState<string>(p?.base_url ?? first.url), [key, setKey] = useState(''), [model, setModel] = useState<string>(p?.model ?? first.model ?? '')
  const [price, setPrice] = useState<[string, string]>(p ? [String(p.price_in), String(p.price_out)] : ['', '']), [models, setModels] = useState<string[]>([]), [note, setNote] = useState(''), [priceNote, setPriceNote] = useState('')
  // Mỗi lần đổi model hoặc gõ giá tay thì tăng số này, để kết quả tra cũ về muộn không ghi đè.
  const turn = useRef(0), dirty = useRef(!p)
  const lookup = async () => {
    const n = ++turn.current
    setPriceNote('Đang tra giá…')
    try {
      const { price: x } = await api('POST', '/ai/price', { kind: preset.kind, base_url: url || null, model })
      if (n !== turn.current) return
      if (x) setPrice([String(x.price_in), String(x.price_out)])
      setPriceNote(x ? `Giá tự điền từ bảng giá công khai của ${x.source}. Bạn vẫn sửa được.` : 'Không tìm thấy giá của model này. Hãy nhập theo trang của nhà cung cấp.')
    } catch (e) { if (n === turn.current) setPriceNote((e as Error).message) }
  }
  const typePrice = (v: [string, string]) => { turn.current++; setPriceNote(''); setPrice(v) }
  const reprice = () => { dirty.current = true; turn.current++; setPriceNote(''); if (preset.priced) setPrice(['', '']) }
  useEffect(() => {
    if (!dirty.current || !preset.priced || !model.trim()) return
    const t = setTimeout(() => void lookup(), 500)
    return () => clearTimeout(t)
  }, [preset, url, model])
  const choose = (k: string) => { const x = PRESETS.find(v => v.key === k)!; setPreset(x); setUrl(x.url); setModel(x.model ?? ''); setModels([]); setNote(''); dirty.current = true; turn.current++; setPriceNote(''); setPrice(x.free ? ['0', '0'] : ['', '']) }
  const load = async () => {
    setNote('Đang tải…')
    try { const r = await api('POST', '/ai/models', { id: p?.id, kind: preset.kind, base_url: url || null, api_key: key || null }); setModels(r.models); setNote(r.models.length ? `Có ${r.models.length} model, bấm vào ô Model để chọn.` : 'Nhà cung cấp không trả về model nào.') } catch (e) { setNote((e as Error).message) }
  }
  return (
    <FormDialog title={p ? `Sửa ${p.name}` : 'Thêm nhà cung cấp AI'} submit="Lưu" wide onClose={onClose} onSubmit={async v => onDone(await send(p ? 'PUT' : 'POST', `/ai/providers${p ? `/${p.id}` : ''}`, {
      name: v.name, kind: preset.kind, base_url: url || null, model, json_mode: v.json_mode ?? 'schema', api_key: key || null, price_in: Number(v.price_in), price_out: Number(v.price_out), ...(p ? { version: p.version } : {}) }))}>
      <Select label="Nhà cung cấp" name="preset" value={preset.key} onChange={choose} options={PRESETS.map(x => [x.key, x.name])} />
      <Input key={`n${preset.key}`} label="Tên hiển thị" name="name" required maxLength={80} defaultValue={p && preset === first ? p.name : preset.name} />
      {preset.kind === 'openai' && <Input label="Địa chỉ máy chủ" name="url" type="url" required full value={url} onChange={e => { setUrl(e.target.value); reprice() }} placeholder="https://…/v1" />}
      <Input label="Khóa API" name="ai-key" type="password" autoComplete="new-password" full value={key} onChange={e => setKey(e.target.value)} required={!p?.has_key && preset.kind === 'anthropic'} placeholder={p?.has_key ? `Đang dùng khóa kết thúc bằng ${p.key_hint}. Để trống nếu giữ nguyên.` : ''} hint={[!preset.free && 'Khóa được mã hóa khi lưu và không hiển thị lại.', preset.hint].filter(Boolean).join(' ')} />
      <Input label="Model" name="model" required list="ai-models" value={model} onChange={e => { setModel(e.target.value); reprice() }} />
      <div className="field"><span>Danh sách model</span><button type="button" onClick={() => void load()}><RefreshCw />Tải từ nhà cung cấp</button><small role="status">{note}</small></div>
      <datalist id="ai-models">{models.map(m => <option key={m} value={m} />)}</datalist>
      <Input label="Giá token vào (USD/1 triệu)" name="price_in" type="number" step="any" min="0" required value={price[0]} onChange={e => typePrice([e.target.value, price[1]])} />
      <Input label="Giá token ra (USD/1 triệu)" name="price_out" type="number" step="any" min="0" required value={price[1]} onChange={e => typePrice([price[0], e.target.value])} hint="Dùng để tính ngân sách." />
      {preset.priced && <div className="field full"><button type="button" disabled={!model.trim()} onClick={() => void lookup()}><RefreshCw />Lấy giá mới nhất</button><small role="status">{priceNote}</small></div>}
      {preset.kind === 'openai' && <Select key={`m${preset.key}`} label="Cách trả JSON" name="json_mode" value={p && preset === first ? p.json_mode : preset.mode ?? 'schema'} options={[['schema', 'Theo khuôn (json_schema)'], ['object', 'JSON tự do (json_object)']]} />}
    </FormDialog>
  )
}

export default function AdminAi() {
  const q = useQuery({ queryKey: ['ai-settings'], queryFn: () => get('/ai/settings') }), usage = useQuery({ queryKey: ['ai-usage'], queryFn: () => get('/ai/usage') })
  const send = useSend(), [dlg, setDlg] = useState<{ k: string; p?: any } | null>(null), [test, setTest] = useState<Record<string, { ok?: boolean; text: string }>>({}), [error, setError] = useState(''), close = () => setDlg(null)
  const check = async (p: any) => {
    setTest(o => ({ ...o, [p.id]: { text: 'Đang gọi thử…' } }))
    try { const r = await api('POST', `/ai/providers/${p.id}/test`, {}, newKey()); setTest(o => ({ ...o, [p.id]: { ok: true, text: `Kết nối tốt, ${r.model} trả lời sau ${(r.ms / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giây` } })) } catch (e) { setTest(o => ({ ...o, [p.id]: { ok: false, text: (e as Error).message } })) }
  }
  return <Load q={q}>{s => {
    const body = (x: object) => ({ enabled: s.enabled, provider_id: s.provider_id, monthly_budget_usd: s.monthly_budget_usd, daily_runs_per_user: s.daily_runs_per_user, retention_days: s.retention_days, version: s.version, ...x })
    const use = async (id: string) => { setError(''); try { await send('PUT', '/ai/settings', body({ provider_id: id })) } catch (e) { setError((e as Error).message) } }
    const now = s.providers.find((p: any) => p.id === s.provider_id)
    return <div className="ai-admin">
      {!s.secret_ready && <p className="notice"><strong>Máy chủ chưa đặt AI_SECRET</strong> nên chưa lưu được khóa API. Thêm biến này vào tệp .env rồi khởi động lại; hướng dẫn trong docs/VAN-HANH.md.</p>}
      <section className="panel"><header><h2><Sparkles />Trợ lý AI</h2><div className="actions"><Tag tone={s.enabled ? 'brand' : ''}>{s.enabled ? 'Đang bật' : 'Đang tắt'}</Tag>{s.enabled ? <button onClick={() => { setError(''); send('PUT', '/ai/settings', body({ enabled: false })).catch(e => setError(e.message)) }}>Tắt AI</button> : <button className="primary" disabled={!now} onClick={() => setDlg({ k: 'enable' })}>Bật AI</button>}</div></header>
        <p className="muted">{now ? `Đang chọn ${now.name}, model ${now.model}.` : 'Thêm nhà cung cấp và chọn để dùng, sau đó bật AI.'} CRM vẫn chạy đầy đủ khi tắt AI.</p>{error && <p className="error" role="alert">{error}</p>}</section>
      <section className="panel"><header><h2><PlugZap />Nhà cung cấp</h2><button disabled={!s.secret_ready} onClick={() => setDlg({ k: 'edit' })}><Plus />Thêm nhà cung cấp</button></header>
        {!s.providers.length && <Empty>Chưa có nhà cung cấp nào. Dùng khóa API của Claude, OpenAI, Gemini, DeepSeek, OpenRouter hoặc máy chủ nội bộ.</Empty>}
        <ul className="rows">{s.providers.map((p: any) => <li key={p.id}><div className="grow"><strong>{p.name}</strong> {p.id === s.provider_id && <Tag tone="brand"><CircleCheck />{s.enabled ? 'Đang dùng' : 'Đang chọn'}</Tag>} {!p.key_ok && <Tag tone="bad">Cần nhập lại khóa</Tag>}<p className="muted">{p.model} · {usd(p.price_in)} vào, {usd(p.price_out)} ra</p><p className="muted"><KeyRound className="tiny" />{p.has_key ? `Khóa kết thúc bằng ${p.key_hint}` : 'Không dùng khóa'}</p>{test[p.id] && <p className={test[p.id]!.ok === false ? 'late' : 'muted'} role="status">{test[p.id]!.text}</p>}</div>
          <div className="actions">{p.id !== s.provider_id && <button onClick={() => (s.enabled ? setDlg({ k: 'enable', p }) : void use(p.id))}>Dùng</button>}<button onClick={() => void check(p)}>Kiểm tra</button><button className="icon" title="Sửa" aria-label={`Sửa ${p.name}`} onClick={() => setDlg({ k: 'edit', p })}><Pencil /></button><button className="icon" title="Xóa" aria-label={`Xóa ${p.name}`} onClick={() => setDlg({ k: 'del', p })}><Trash2 /></button></div></li>)}</ul></section>
      <div className="two">
        <section className="panel"><header><h2><CircleDollarSign />Giới hạn</h2><button onClick={() => setDlg({ k: 'limits' })}><Pencil />Sửa</button></header>
          <meter min={0} max={s.monthly_budget_usd || 1} high={s.monthly_budget_usd * 0.8 || undefined} value={s.spent_usd} aria-label="Chi phí AI tháng này" />
          <dl><div><dt>Chi phí tháng này</dt><dd>{usd(s.spent_usd)} trong {usd(s.monthly_budget_usd)}</dd></div><div><dt>Lượt mỗi người mỗi ngày</dt><dd>{s.daily_runs_per_user}</dd></div><div><dt>Giữ kết quả AI</dt><dd>{s.retention_days} ngày</dd></div></dl></section>
        <section className="panel"><header><h2>Sử dụng 6 tháng gần đây</h2></header><Load q={usage}>{u => u.kinds.length ? <table><thead><tr><th>Tháng</th><th>Mục</th><th className="r">Lượt</th><th className="r">Lỗi</th><th className="r">Chi phí</th></tr></thead><tbody>{[...u.kinds.map((x: any) => ({ ...x, name: KIND[x.name] })), ...u.users, ...u.models].map((x: any, i: number) => <tr key={i} className={i === u.kinds.length || i === u.kinds.length + u.users.length ? 'group' : ''}><td className="num">{x.month}</td><td>{x.name}</td><td className="r num">{x.runs}</td><td className="r num">{x.failed}</td><td className="r num">{usd(x.usd)}</td></tr>)}</tbody></table> : <Empty>Chưa có lượt nào.</Empty>}</Load></section>
      </div>
      {dlg?.k === 'edit' && <ProviderDialog p={dlg.p} onClose={close} onDone={r => { if (!s.provider_id) void use(r.id) }} />}
      {dlg?.k === 'del' && <FormDialog title={`Xóa ${dlg.p.name}`} submit="Xóa" danger onClose={close} onSubmit={() => send('DELETE', `/ai/providers/${dlg.p.id}`)}><p className="full">Khóa API đã lưu cũng bị xóa. Kết quả AI cũ vẫn giữ nguyên.</p></FormDialog>}
      {dlg?.k === 'limits' && <FormDialog title="Giới hạn sử dụng AI" submit="Lưu" onClose={close} onSubmit={v => send('PUT', '/ai/settings', body({ monthly_budget_usd: Number(v.budget), daily_runs_per_user: Number(v.daily), retention_days: Number(v.days) }))}><Input label="Ngân sách tháng (USD)" name="budget" type="number" min={0} step="any" required defaultValue={s.monthly_budget_usd} hint="Hết ngân sách thì AI tạm dừng tới tháng sau." /><Input label="Lượt mỗi người mỗi ngày" name="daily" type="number" min={1} max={500} required defaultValue={s.daily_runs_per_user} /><Input label="Giữ kết quả AI (ngày)" name="days" type="number" min={7} max={365} required defaultValue={s.retention_days} /></FormDialog>}
      {dlg?.k === 'enable' && <FormDialog title={dlg.p ? `Chuyển sang ${dlg.p.name}` : 'Bật trợ lý AI'} submit={dlg.p ? 'Chuyển' : 'Bật AI'} onClose={close} onSubmit={v => send('PUT', '/ai/settings', body({ enabled: true, acknowledge: !!v.ack, ...(dlg.p ? { provider_id: dlg.p.id } : {}) }))}>
        <p className="full">Khi nhân viên dùng AI, nội dung hồ sơ liên quan được gửi tới <strong>{(dlg.p ?? now)?.name}</strong>. Số điện thoại, email và mã số thuế được che trước khi gửi; tên người, tên công ty và nội dung trao đổi thì không.</p>
        {(dlg.p || !s.acknowledged_at) && <label className="check full"><input type="checkbox" name="ack" required /> Tôi đã rà soát điều khoản của nhà cung cấp và nghĩa vụ bảo vệ dữ liệu cá nhân của doanh nghiệp</label>}</FormDialog>}
    </div>
  }}</Load>
}

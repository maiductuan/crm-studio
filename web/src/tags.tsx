import { Pencil, Plus, Tags as TagsIcon } from 'lucide-react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { get, useMe, useSend } from './api.ts'
import { Dialog, Empty, FormDialog, Input, Load, Tag } from './ui.tsx'

export type TagItem = { id: string; name: string; color: string; active?: boolean }
export const useTags = () => useQuery({ queryKey: ['tags'], queryFn: () => get<{ can_manage: boolean; items: TagItem[] }>('/tags') })

export const TagList = ({ tags }: { tags: TagItem[] }) => (tags.length ? <span className="tags">{tags.map(t => <span key={t.id} className="label-tag" style={{ '--tag': t.color } as React.CSSProperties}>{t.name}</span>)}</span> : null)

export function TagFilter({ value, onChange }: { value: string; onChange: (e: any) => void }) {
  const { data } = useTags()
  return data?.items.length ? <select aria-label="Nhãn" value={value} onChange={onChange}><option value="">Mọi nhãn</option>{data.items.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select> : null
}

export function TagManager() {
  const q = useTags(), send = useSend(), [edit, setEdit] = useState<Partial<TagItem> | null>(null)
  return (
    <>
      <div className="filters"><button className="primary" onClick={() => setEdit({})}><Plus />Thêm nhãn</button></div>
      <Load q={q}>{d => d.items.length ? <ul className="rows">{d.items.map((t: TagItem) => <li key={t.id}><div className="grow"><TagList tags={[t]} /></div>{!t.active && <Tag>Ngừng dùng</Tag>}<button className="icon" title="Sửa" aria-label={`Sửa nhãn ${t.name}`} onClick={() => setEdit(t)}><Pencil /></button></li>)}</ul> : <Empty>Chưa có nhãn nào.</Empty>}</Load>
      {edit && <FormDialog title={edit.id ? 'Sửa nhãn' : 'Thêm nhãn'} submit="Lưu" onClose={() => setEdit(null)} onSubmit={v => send(edit.id ? 'PUT' : 'POST', `/tags${edit.id ? `/${edit.id}` : ''}`, { name: v.name, color: v.color, active: !edit.id || !!v.active })}>
        <Input label="Tên nhãn" name="name" required maxLength={40} defaultValue={edit.name} /><Input label="Màu" name="color" type="color" defaultValue={edit.color ?? '#1d4ed8'} />
        {edit.id && <label className="check full"><input type="checkbox" name="active" defaultChecked={edit.active} /> Đang dùng</label>}
      </FormDialog>}
    </>
  )
}

export function TagEditor({ tags, url }: { tags: TagItem[]; url: string }) {
  const { user } = useMe(), q = useTags(), send = useSend(), [dlg, setDlg] = useState('')
  const all = q.data ? [...q.data.items.filter(t => t.active || tags.some(x => x.id === t.id))] : []
  return (
    <div className="tag-editor">
      <TagList tags={tags} />
      {user.role !== 'support' && <button className="ghost" onClick={() => setDlg('pick')}><TagsIcon />{tags.length ? 'Sửa nhãn' : 'Gắn nhãn'}</button>}
      {dlg === 'pick' && <FormDialog title="Nhãn" submit="Lưu nhãn" onClose={() => setDlg('')} onSubmit={v => send('PUT', url, { tag_ids: Object.keys(v) })}>
        {!all.length && <p className="full muted">Chưa có nhãn nào. {q.data?.can_manage ? 'Hãy thêm nhãn trước.' : 'Trưởng nhóm hoặc quản trị viên tạo nhãn dùng chung.'}</p>}
        {all.map(t => <label key={t.id} className="check"><input type="checkbox" name={t.id} defaultChecked={tags.some(x => x.id === t.id)} /> <TagList tags={[t]} /></label>)}
        {q.data?.can_manage && <button type="button" className="ghost full" onClick={() => setDlg('manage')}>Quản lý danh sách nhãn</button>}
      </FormDialog>}
      {dlg === 'manage' && <Dialog title="Danh sách nhãn" onClose={() => setDlg('pick')}><TagManager /></Dialog>}
    </div>
  )
}

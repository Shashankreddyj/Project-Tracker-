'use client'
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileText, Paperclip, Trash2, Upload } from 'lucide-react'
import { friendlyError, must, supabase } from '@/lib/supabase'
import { signedUrl, uploadAttachment, type AttachmentRow } from '@/lib/files'
import { fmtDateTime } from '@/lib/utils'
import { Badge, Button, Card, Empty, ErrorBox, Spinner, Tabs, Textarea, errMsg, toast } from './ui'
import { useInvalidate } from './forms'

interface Comment { id: string; channel: 'dev' | 'ba' | 'consultant' | 'client'; body: string; client_visible: boolean; author_id: string; cycle: number; created_at: string }
interface Ev { id: string; cycle: number; stage: string; decision: string; reviewer_id: string; reviewer_role: string; comments: string | null; created_at: string }

export function useNames(ids: string[], enabled = true) {
  const key = [...new Set(ids)].sort()
  return useQuery({
    queryKey: ['names', key], enabled: enabled && key.length > 0,
    queryFn: async () => {
      const rows = must(await supabase.from('profiles').select('id, display_name').in('id', key)) as { id: string; display_name: string }[]
      return Object.fromEntries(rows.map((r) => [r.id, r.display_name])) as Record<string, string>
    },
  }).data ?? {}
}

const CH_LABEL = { dev: 'Dev comments', ba: 'BA comments', consultant: 'Consultant comments', client: 'Client comments' } as const

export function Comments({ itemId, writable, internal }: { itemId: string; writable: ('dev' | 'ba' | 'consultant' | 'client')[]; internal: boolean }) {
  const inv = useInvalidate()
  const q = useQuery({ queryKey: ['comments', itemId], queryFn: async () => must(await supabase.from('dev_comments').select('*').eq('item_id', itemId).order('created_at')) as Comment[] })
  const names = useNames((q.data ?? []).map((c) => c.author_id), internal)
  const channels = (internal ? ['dev', 'ba', 'consultant', 'client'] : ['client']) as (keyof typeof CH_LABEL)[]
  const [tab, setTab] = useState<keyof typeof CH_LABEL>(writable.find((w) => channels.includes(w)) ?? channels[0])
  const [text, setText] = useState(''); const [vis, setVis] = useState(false); const [busy, setBusy] = useState(false)
  const list = (q.data ?? []).filter((c) => c.channel === tab)
  async function post() {
    if (!text.trim()) return
    setBusy(true)
    try { must(await supabase.rpc('add_dev_comment', { p_item: itemId, p_channel: tab, p_body: text.trim(), p_client_visible: vis })); setText(''); setVis(false); toast('Comment added'); inv() }
    catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  return (
    <Card title="Comments" pad={false}>
      <Tabs value={tab} onChange={setTab} tabs={channels.map((c) => ({ id: c, label: CH_LABEL[c], count: (q.data ?? []).filter((x) => x.channel === c).length }))} />
      <div className="p-4">
        {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : list.length === 0 ? <p className="text-sm text-slate-400">No comments yet.</p> : (
          <ul className="space-y-3">{list.map((c) => (
            <li key={c.id} className="rounded-lg bg-slate-50 p-3 text-sm">
              <p className="whitespace-pre-wrap">{c.body}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">{internal ? (names[c.author_id] ?? 'Unknown') : (c.channel === 'client' ? 'Client / delivery team' : 'Delivery team')} · {fmtDateTime(c.created_at)} · cycle {c.cycle}
                {internal && c.channel !== 'client' && (c.client_visible ? <Badge value="Client-visible" className="!bg-sky-50 !text-sky-700" /> : <Badge value="Internal" />)}</p>
            </li>))}</ul>)}
        {writable.includes(tab) && (
          <div className="mt-4 space-y-2">
            <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Add to ${CH_LABEL[tab].toLowerCase()}…`} maxLength={4000} aria-label="New comment" />
            <div className="flex items-center justify-between">
              {internal && tab !== 'client' ? <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={vis} onChange={(e) => setVis(e.target.checked)} />Visible to client reviewers</label> : <span />}
              <Button size="sm" onClick={post} loading={busy}>Add comment</Button>
            </div>
          </div>)}
      </div>
    </Card>
  )
}

export function ReviewHistory({ itemId, internal }: { itemId: string; internal: boolean }) {
  const q = useQuery({ queryKey: ['events', itemId], queryFn: async () => must(await supabase.from('review_events').select('*').eq('item_id', itemId).order('created_at')) as Ev[] })
  const names = useNames((q.data ?? []).map((e) => e.reviewer_id), internal)
  const stage = { dev: 'Development', ba: 'Business analyst', consultant: 'Consultant', client: 'Client' } as Record<string, string>
  return (
    <Card title="Review history (kept across rework cycles)" pad={false}>
      {q.isLoading ? <Spinner /> : (q.data ?? []).length === 0 ? <Empty text="No review activity yet." /> : (
        <ol className="divide-y divide-slate-100">{(q.data ?? []).map((e) => (
          <li key={e.id} className="flex gap-3 px-4 py-3 text-sm">
            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{e.cycle}</span>
            <div className="min-w-0"><p><span className="font-medium">{stage[e.stage]}</span> · <Badge value={e.decision} /></p>
              {e.comments && <p className="mt-1 whitespace-pre-wrap text-slate-600">{e.comments}</p>}
              <p className="mt-0.5 text-xs text-slate-400">{internal ? (names[e.reviewer_id] ?? 'Unknown') : stage[e.stage]} · {fmtDateTime(e.created_at)} · cycle {e.cycle}</p></div>
          </li>))}</ol>)}
    </Card>
  )
}

export function Attachments({ itemId, projectId, canUpload, canRemove, clientSide, userId }: { itemId: string; projectId: string; canUpload: boolean; canRemove: (a: AttachmentRow) => boolean; clientSide?: boolean; userId?: string }) {
  const inv = useInvalidate(); const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false); const [vis, setVis] = useState(false)
  const q = useQuery({
    queryKey: ['attachments', itemId],
    queryFn: async () => {
      const rows = must(await supabase.from('attachments').select('*').eq('dev_item_id', itemId).is('deleted_at', null).order('created_at')) as AttachmentRow[]
      const urls = await Promise.all(rows.map(async (a) => (a.mime_type.startsWith('image/') ? await signedUrl(a.storage_path).catch(() => null) : null)))
      return rows.map((a, i) => ({ ...a, preview: urls[i] }))
    },
  })
  async function onFile(files: FileList | null) {
    const f = files?.[0]; if (!f) return
    setBusy(true)
    try { await uploadAttachment({ projectId, itemId, file: f, clientVisible: clientSide ? true : vis }); toast('File uploaded'); inv() }
    catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false); if (fileRef.current) fileRef.current.value = '' }
  }
  async function open(a: AttachmentRow) {
    try { const u = await signedUrl(a.storage_path, a.mime_type === 'application/pdf' ? a.original_name : undefined); window.open(u, '_blank', 'noopener,noreferrer') } catch (e) { toast(errMsg(e), 'err') }
  }
  async function remove(a: AttachmentRow) {
    if (!window.confirm(`Remove ${a.original_name}?`)) return
    const r = await supabase.from('attachments').update({ deleted_at: new Date().toISOString() }).eq('id', a.id)
    if (r.error) return toast(friendlyError(r.error), 'err')
    await supabase.storage.from('attachments').remove([a.storage_path]); toast('Attachment removed'); inv()
  }
  return (
    <Card title={<span className="flex items-center gap-2"><Paperclip className="h-4 w-4" />Image references & files</span>}
      actions={canUpload && <div className="flex items-center gap-3">
        {!clientSide && <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={vis} onChange={(e) => setVis(e.target.checked)} />Client-visible</label>}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" className="hidden" onChange={(e) => onFile(e.target.files)} aria-label="Choose file to upload" />
        <Button size="sm" variant="secondary" loading={busy} onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />Upload</Button></div>}>
      {q.isLoading ? <Spinner /> : (q.data ?? []).length === 0 ? <p className="text-sm text-slate-400">No files attached. PNG, JPEG, GIF, WebP or PDF up to 5 MB. Files are private and only open for people with project access.</p> : (
        <ul className="grid gap-3 sm:grid-cols-2">{(q.data ?? []).map((a) => (
          <li key={a.id} className="flex gap-3 rounded-lg p-2 ring-1 ring-slate-200">
            <button onClick={() => open(a)} className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-md bg-slate-100" aria-label={`Open ${a.original_name}`}>
              {a.preview ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={a.preview} alt={a.original_name} className="h-full w-full object-cover" /> : <FileText className="h-6 w-6 text-slate-400" />}
            </button>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{a.original_name}</p><p className="text-xs text-slate-400">{(a.size_bytes / 1024).toFixed(0)} KB · {fmtDateTime(a.created_at)}{!clientSide && a.client_visible ? ' · client-visible' : ''}</p></div>
            {(canRemove(a) || a.uploaded_by === userId) && <button onClick={() => remove(a)} aria-label={`Remove ${a.original_name}`} className="self-start rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
          </li>))}</ul>)}
    </Card>
  )
}

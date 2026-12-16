'use client'
import Link from 'next/link'
import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Diamond, Pencil, Plus, Archive } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useAudit, useItems, useMilestones, useModule } from '@/lib/data'
import { friendlyError, supabase } from '@/lib/supabase'
import { AuditList } from '@/components/AuditList'
import { ModuleFormModal, useInvalidate } from '@/components/forms'
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Modal, PageHeader, ProgressBar, Select, Spinner, errMsg, toast } from '@/components/ui'
import { fmtDate, fmtDateTime, variance } from '@/lib/utils'

function Inner() {
  const id = useSearchParams().get('id')
  const { profile, isPM } = useAuth(); const inv = useInvalidate()
  const mod = useModule(id); const ms = useMilestones(mod.data?.project_id); const items = useItems(mod.data?.project_id); const audit = useAudit({ entityId: id })
  const [edit, setEdit] = useState(false); const [addMs, setAddMs] = useState(false)
  if (!id) return <ErrorBox error="No module selected." />
  if (mod.isLoading) return <Spinner />
  const m = mod.data
  if (!m) return <Empty text="Module not found, or you do not have access to it." />
  const pm = isPM(m.project_id); const mine = m.owner_id === profile?.id
  const myMs = (ms.data ?? []).filter((x) => x.module_id === m.id)
  const myItems = (items.data ?? []).filter((x) => x.module_id === m.id)
  async function archive() {
    if (!window.confirm('Archive this module? It will be excluded from progress and active totals but its history is kept.')) return
    const r = await supabase.from('modules').update({ archived_at: new Date().toISOString(), change_reason: 'Archived' }).eq('id', m!.id)
    if (r.error) toast(friendlyError(r.error), 'err'); else { toast('Module archived'); inv() }
  }
  async function setMsStatus(mid: string, status: string) {
    const r = await supabase.from('milestones').update({ status }).eq('id', mid)
    if (r.error) toast(friendlyError(r.error), 'err'); else inv()
  }
  const kv = (k: string, v: React.ReactNode) => <div><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-0.5 text-sm font-medium">{v || '—'}</dd></div>
  return (
    <>
      <PageHeader title={`${m.module_code} · ${m.name}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Link className="text-indigo-600 hover:underline" href={`/project/?id=${m.project_id}`}>{m.project_code} · {m.project_name}</Link><Badge value={m.status} />{m.is_overdue && <Badge value="Overdue" className="!bg-red-50 !text-red-700" />}{m.update_overdue && <Badge value="Update overdue" className="!bg-amber-50 !text-amber-800" />}{m.archived_at && <Badge value="Archived" />}</span>}
        actions={(pm || mine) && !m.archived_at && <><Button onClick={() => setEdit(true)}><Pencil className="h-4 w-4" />{pm ? 'Edit' : 'Update progress'}</Button>{pm && <Button variant="secondary" onClick={archive}><Archive className="h-4 w-4" />Archive</Button>}</>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Overview">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {kv('Owner', m.owner_name)}{kv('Category', m.category)}{kv('Weight', m.weight)}
              {kv('Baseline', `${fmtDate(m.baseline_start)} → ${fmtDate(m.baseline_end)}`)}{kv('Forecast', `${fmtDate(m.forecast_start)} → ${fmtDate(m.forecast_end)}`)}
              {kv('Variance', <span className={m.variance_days && m.variance_days > 0 ? 'text-red-600' : ''}>{variance(m.variance_days)}</span>)}
              {kv('Actual start', fmtDate(m.actual_start))}{kv('Actual finish', fmtDate(m.actual_finish))}{kv('Critical', m.is_critical ? 'Yes' : 'No')}
            </dl>
            <div className="mt-4"><p className="mb-1 text-xs text-slate-500">Progress</p><ProgressBar value={m.progress_percent} /></div>
            {m.description && <p className="mt-4 whitespace-pre-wrap text-sm text-slate-600">{m.description}</p>}
          </Card>
          <Card title="Latest update">
            {m.blocker_reason && <p className="mb-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700"><b>Blocked:</b> {m.blocker_reason}</p>}
            {m.hold_reason && <p className="mb-2 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-800"><b>On hold:</b> {m.hold_reason}</p>}
            <p className="whitespace-pre-wrap text-sm">{m.latest_update ?? <span className="text-slate-400">No update recorded.</span>}</p>
            <p className="mt-2 text-xs text-slate-400">Next checkpoint: {m.next_checkpoint ?? '—'} · last updated {fmtDateTime(m.last_update_at)} · status changed {fmtDateTime(m.status_changed_at)}</p>
          </Card>
          <Card title={`Development items (${myItems.length})`} pad={false}>
            {myItems.length === 0 ? <Empty text="No development items for this module." /> : <ul className="divide-y divide-slate-100">{myItems.map((i) => (
              <li key={i.id}><Link href={`/item/?id=${i.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50"><span className="truncate">#{i.seq} {i.description}</span><span className="flex shrink-0 gap-1"><Badge value={i.dev_status} /><Badge value={i.closure_status} /></span></Link></li>))}</ul>}
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Milestones" actions={pm && <Button size="sm" variant="secondary" onClick={() => setAddMs(true)}><Plus className="h-4 w-4" />Add</Button>} pad={false}>
            {myMs.length === 0 ? <Empty text="No milestones." /> : <ul className="divide-y divide-slate-100">{myMs.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm"><span className="flex items-center gap-2"><Diamond className="h-4 w-4" /><span><span className="block font-medium">{x.name}</span><span className="text-xs text-slate-500">Target {fmtDate(x.target_date)}{x.forecast_date ? ` · forecast ${fmtDate(x.forecast_date)}` : ''}</span></span></span>
                {(pm || mine) ? <Select aria-label={`Status of ${x.name}`} value={x.status} onChange={(e) => setMsStatus(x.id, e.target.value)} className="!w-28 !py-1 text-xs">{['Pending', 'Completed', 'Missed'].map((s) => <option key={s}>{s}</option>)}</Select> : <Badge value={x.status} />}</li>))}</ul>}
          </Card>
        </div>
      </div>
      <Card title="Change history" className="mt-4" pad={false}>{audit.isLoading ? <Spinner /> : <AuditList rows={audit.data ?? []} />}</Card>
      <ModuleFormModal open={edit} onClose={() => setEdit(false)} projectId={m.project_id} module={m} />
      <MilestoneModal open={addMs} onClose={() => setAddMs(false)} projectId={m.project_id} moduleId={m.id} />
    </>
  )
}

function MilestoneModal({ open, onClose, projectId, moduleId }: { open: boolean; onClose: () => void; projectId: string; moduleId: string }) {
  const inv = useInvalidate(); const [f, setF] = useState({ name: '', target: '', forecast: '' }); const [err, setErr] = useState<string | null>(null)
  return (
    <Modal open={open} onClose={onClose} title="Add milestone">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setErr(null)
        const r = await supabase.from('milestones').insert({ project_id: projectId, module_id: moduleId, name: f.name.trim(), target_date: f.target, forecast_date: f.forecast || null })
        if (r.error) return setErr(friendlyError(r.error) || errMsg(r.error))
        toast('Milestone added'); setF({ name: '', target: '', forecast: '' }); inv(); onClose()
      }}>
        <Field label="Name *">{(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} placeholder="e.g. UAT sign-off" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Target date *">{(id) => <Input id={id} type="date" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} required />}</Field>
          <Field label="Forecast date">{(id) => <Input id={id} type="date" value={f.forecast} onChange={(e) => setF({ ...f, forecast: e.target.value })} />}</Field>
        </div>
        {err && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit">Add milestone</Button></div>
      </form>
    </Modal>
  )
}
export default function ModulePage() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

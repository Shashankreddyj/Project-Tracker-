'use client'
import Link from 'next/link'
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Rocket, Lock, SkipForward } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useAudit, useItem, useMembers, useModules } from '@/lib/data'
import { must, supabase, friendlyError } from '@/lib/supabase'
import { Attachments, Comments, ReviewHistory } from '@/components/ItemParts'
import { AuditList } from '@/components/AuditList'
import { useInvalidate } from '@/components/forms'
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Modal, PageHeader, ProgressBar, Select, Spinner, Textarea, errMsg, toast } from '@/components/ui'
import { DEV_NEXT, fmtDate, fmtDateTime, ITEM_TYPES, PRIORITIES } from '@/lib/utils'
import type { DevItemRow } from '@/lib/types'

const STAGES = [
  { key: 'ba', label: 'Business Analyst', field: 'ba_status', age: 'ba_age_days', role: 'business_analyst' },
  { key: 'consultant', label: 'Consultant', field: 'consultant_status', age: 'consultant_age_days', role: 'consultant' },
  { key: 'client', label: 'Client', field: 'client_status', age: 'client_age_days', role: 'client_reviewer' },
] as const

function Inner() {
  const id = useSearchParams().get('id')
  const { profile, roleIn, isAdmin } = useAuth()
  const item = useItem(id); const inv = useInvalidate()
  const deployments = useQuery({ queryKey: ['deployments', id], enabled: !!id, queryFn: async () => must(await supabase.from('deployments').select('*').eq('item_id', id!).order('deployed_at', { ascending: false })) as { id: string; environment: string; release_build: string | null; result: string; notes: string | null; override_reason: string | null; deployed_by: string; deployed_at: string }[] })
  const audit = useAudit({ entityId: id })
  const [modal, setModal] = useState<null | 'edit' | 'complete' | 'review' | 'na' | 'deploy' | 'close' | 'status'>(null)
  const [pickStage, setPickStage] = useState<'ba' | 'consultant' | 'client'>('ba')
  const [targetStatus, setTargetStatus] = useState('')
  if (!id) return <ErrorBox error="No item selected." />
  if (item.isLoading) return <Spinner />
  const i = item.data
  if (!i) return <Empty text="Item not found, or you do not have access to it." />
  const role = roleIn(i.project_id); const pm = role === 'project_manager'
  const isAssigned = i.assigned_to === profile?.id
  const canDevWork = pm || (role === 'developer' && isAssigned)
  const closed = i.closure_status === 'Closed'
  const next = DEV_NEXT[i.dev_status] ?? []

  async function setPercent(v: number) {
    const r = await supabase.from('dev_items').update({ percent_completed: v }).eq('id', i!.id)
    if (r.error) toast(friendlyError(r.error), 'err'); else inv()
  }
  async function rpc(fn: string, args: Record<string, unknown>, ok: string) {
    try { must(await supabase.rpc(fn, args)); toast(ok); inv(); setModal(null) } catch (e) { toast(errMsg(e), 'err') }
  }
  const canReview = (stage: (typeof STAGES)[number]) => role === stage.role && !isAdmin && !isAssigned && i[stage.field] !== undefined && ['Pending Review', 'In Review'].includes(i[stage.field as keyof DevItemRow] as string) && i.dev_status === 'Development Completed'

  return (
    <>
      <PageHeader title={`#${i.seq} · ${i.module_name}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Link href={`/project/?id=${i.project_id}`} className="text-indigo-600 hover:underline">{i.project_code} · {i.project_name}</Link><Badge value={i.priority} /><span>{i.item_type}</span>{i.review_cycle > 1 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">Review cycle {i.review_cycle}</span>}</span>}
        actions={(pm || i.added_by === profile?.id) && !closed && <Button variant="secondary" onClick={() => setModal('edit')}><Pencil className="h-4 w-4" />Edit details</Button>} />

      {/* workflow */}
      <Card className="mb-4">
        <ol className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-label="Workflow">
          <Step title="Development" status={i.dev_status} />
          {STAGES.map((s) => <Step key={s.key} title={s.label} status={i[s.field as keyof DevItemRow] as string} age={i[s.age as keyof DevItemRow] as number | null} />)}
          <Step title="Deployment" status={i.deployment_status} />
          <Step title="Closure" status={i.closure_status} />
        </ol>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          {!closed && canDevWork && next.filter((n) => n !== 'Development Completed').map((n) => <Button key={n} size="sm" variant={n === 'Cancelled' ? 'danger' : 'secondary'} onClick={() => { setTargetStatus(n); setModal('status') }}>→ {n}</Button>)}
          {!closed && canDevWork && next.includes('Development Completed') && <Button size="sm" onClick={() => setModal('complete')} disabled={i.percent_completed < 100} title={i.percent_completed < 100 ? 'Set % completed to 100 first' : ''}>Mark development completed</Button>}
          {STAGES.filter(canReview).map((s) => <Button key={s.key} size="sm" onClick={() => { setPickStage(s.key); setModal('review') }}>Review as {s.label}</Button>)}
          {pm && !closed && <Button size="sm" variant="ghost" onClick={() => setModal('na')}><SkipForward className="h-4 w-4" />Skip / restore a review stage</Button>}
          {canDevWork && !closed && i.dev_status === 'Development Completed' && <Button size="sm" variant="secondary" onClick={() => setModal('deploy')}><Rocket className="h-4 w-4" />Record deployment</Button>}
          {pm && !closed && <Button size="sm" variant={i.closure_status === 'Ready to Close' ? 'primary' : 'ghost'} onClick={() => setModal('close')}><Lock className="h-4 w-4" />Close item</Button>}
          {closed && <span className="text-sm font-medium text-emerald-700">This item is closed.</span>}
        </div>
        {i.dev_status === 'Development Completed' && !i.approvals_satisfied && <p className="mt-3 text-xs text-slate-500">Development completion is not approval. BA, consultant and client decisions are explicit reviewer actions; the developer cannot approve their own work.</p>}
        {i.approvals_satisfied && i.deployment_status !== 'Deployed to Production' && <p className="mt-3 rounded-lg bg-emerald-50 p-2.5 text-sm text-emerald-800">All configured approvals are complete — ready for deployment.</p>}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Description"><p className="whitespace-pre-wrap text-sm">{i.description}</p>
            {i.completion_note && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600"><b>Completion note:</b> {i.completion_note}</p>}</Card>
          <Comments itemId={i.id} internal writable={[
            ...(pm || role === 'developer' ? ['dev' as const] : []), ...(role === 'business_analyst' ? ['ba' as const] : []),
            ...(role === 'consultant' ? ['consultant' as const] : []), ...(pm ? ['client' as const] : [])]} />
          <ReviewHistory itemId={i.id} internal />
          <Attachments itemId={i.id} projectId={i.project_id} canUpload={['project_manager', 'developer', 'business_analyst', 'consultant'].includes(role ?? '') && !closed} canRemove={() => pm} userId={profile?.id} />
        </div>
        <div className="space-y-4">
          <Card title="Details"><dl className="grid grid-cols-2 gap-3 text-sm">
            <Info k="Date created" v={fmtDate(i.created_at)} /><Info k="Estimated delivery" v={fmtDate(i.estimated_delivery)} />
            <Info k="Development hours" v={i.dev_hours ?? '—'} /><Info k="Is deployed" v={i.is_deployed ? 'Yes' : 'No'} />
            <Info k="Assigned to" v={i.assigned_to_name ?? '—'} /><Info k="Added by" v={i.added_by_name ?? '—'} />
          </dl>
            <div className="mt-4"><p className="mb-1 text-xs text-slate-500">% Completed</p><ProgressBar value={i.percent_completed} />
              {canDevWork && !closed && ['In Development', 'Rework Required', 'Ready for Development', 'Backlog', 'On Hold'].includes(i.dev_status) &&
                <div className="mt-2 flex items-center gap-2"><input type="range" min={0} max={100} step={5} defaultValue={i.percent_completed} key={i.percent_completed} aria-label="Set percent completed" className="flex-1" onMouseUp={(e) => setPercent(Number((e.target as HTMLInputElement).value))} onKeyUp={(e) => setPercent(Number((e.target as HTMLInputElement).value))} onTouchEnd={(e) => setPercent(Number((e.target as HTMLInputElement).value))} /></div>}</div>
          </Card>
          <Card title="Deployments" pad={false}>
            {(deployments.data ?? []).length === 0 ? <Empty text="Not deployed." /> : <ul className="divide-y divide-slate-100">{(deployments.data ?? []).map((d) => (
              <li key={d.id} className="px-4 py-3 text-sm"><p className="font-medium">{d.environment} · {d.result}</p><p className="text-xs text-slate-500">Build {d.release_build ?? '—'} · {fmtDateTime(d.deployed_at)}</p>
                {d.notes && <p className="mt-1 text-slate-600">{d.notes}</p>}{d.override_reason && <p className="mt-1 text-xs text-amber-700">Override: {d.override_reason}</p>}</li>))}</ul>}
          </Card>
        </div>
      </div>
      <Card title="Change history" className="mt-4" pad={false}>{audit.isLoading ? <Spinner /> : <AuditList rows={audit.data ?? []} />}</Card>

      {modal === 'edit' && <EditModal item={i} onClose={() => setModal(null)} pm={pm} />}
      <ReasonModal open={modal === 'status'} title={`Move to "${targetStatus}"`} label="Note (optional)" required={false} cta="Update status" onClose={() => setModal(null)}
        onSubmit={(note) => rpc('set_dev_status', { p_item: i.id, p_status: targetStatus, p_note: note || null }, 'Status updated')} />
      <ReasonModal open={modal === 'complete'} title="Mark development completed" label="Completion note *" required cta="Submit for review" onClose={() => setModal(null)}
        help="This submits the item for BA review. It does not count as approval."
        onSubmit={(note) => rpc('set_dev_status', { p_item: i.id, p_status: 'Development Completed', p_note: note }, 'Submitted for review')} />
      {modal === 'review' && <ReviewModal item={i} stage={pickStage} onClose={() => setModal(null)} onSubmit={(d, c) => rpc('review_decide', { p_item: i.id, p_stage: pickStage, p_decision: d, p_comments: c || null }, 'Decision recorded')} />}
      {modal === 'na' && <NaModal item={i} onClose={() => setModal(null)} onSubmit={(stage, applicable, reason) => rpc('set_review_applicability', { p_item: i.id, p_stage: stage, p_applicable: applicable, p_reason: reason }, 'Review stage updated')} />}
      {modal === 'deploy' && <DeployModal item={i} onClose={() => setModal(null)} onSubmit={(a) => rpc('record_deployment', a, 'Deployment recorded')} />}
      <ReasonModal open={modal === 'close'} title="Close item" label={i.closure_status === 'Ready to Close' ? 'Note (optional)' : 'Exception reason *'} required={i.closure_status !== 'Ready to Close'} cta="Close item" onClose={() => setModal(null)}
        help={i.closure_status === 'Ready to Close' ? 'All approvals and production deployment are complete.' : 'Approvals and production deployment are not both complete. Closing now needs an audited exception reason.'}
        onSubmit={(r) => rpc('close_dev_item', { p_item: i.id, p_exception_reason: r || null }, 'Item closed')} />
    </>
  )
}

const Info = ({ k, v }: { k: string; v: React.ReactNode }) => <div><dt className="text-xs text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>
function Step({ title, status, age }: { title: string; status: string; age?: number | null }) {
  return <li className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-medium text-slate-500">{title}</p><div className="mt-1.5"><Badge value={status} /></div>{age != null && ['Pending Review', 'In Review'].includes(status) && <p className="mt-1 text-xs text-slate-400">Waiting {age}d</p>}</li>
}

function ReasonModal({ open, onClose, title, label, required, cta, help, onSubmit }: { open: boolean; onClose: () => void; title: string; label: string; required: boolean; cta: string; help?: string; onSubmit: (v: string) => Promise<void> }) {
  const [v, setV] = useState(''); const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) setV('') }, [open])
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSubmit(v.trim()); setBusy(false) }}>
        {help && <p className="text-sm text-slate-600">{help}</p>}
        <Field label={label}>{(id) => <Textarea id={id} value={v} onChange={(e) => setV(e.target.value)} required={required} maxLength={2000} />}</Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>{cta}</Button></div>
      </form>
    </Modal>
  )
}

function ReviewModal({ item, stage, onClose, onSubmit }: { item: DevItemRow; stage: string; onClose: () => void; onSubmit: (d: string, c: string) => Promise<void> }) {
  const [d, setD] = useState('Approved'); const [c, setC] = useState(''); const [busy, setBusy] = useState(false)
  const needReason = d === 'Changes Requested' || d === 'Rejected'
  return (
    <Modal open onClose={onClose} title={`Review item #${item.seq} as ${stage}`}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSubmit(d, c.trim()); setBusy(false) }}>
        <Field label="Decision">{(id) => <Select id={id} value={d} onChange={(e) => setD(e.target.value)}><option>In Review</option><option>Approved</option><option>Changes Requested</option><option>Rejected</option></Select>}</Field>
        <Field label={needReason ? 'Reason *' : 'Comments'} hint={needReason ? 'The item returns to development as Rework Required. Earlier approvals stay in history.' : 'Approval is an explicit action and is recorded with your name and time.'}>
          {(id) => <Textarea id={id} value={c} onChange={(e) => setC(e.target.value)} required={needReason} maxLength={2000} />}</Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy} variant={needReason ? 'danger' : 'primary'}>Record decision</Button></div>
      </form>
    </Modal>
  )
}

function NaModal({ item, onClose, onSubmit }: { item: DevItemRow; onClose: () => void; onSubmit: (stage: string, applicable: boolean, reason: string) => Promise<void> }) {
  const [stage, setStage] = useState('ba'); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false)
  const cur = { ba: item.ba_status, consultant: item.consultant_status, client: item.client_status }[stage as 'ba']
  const restore = cur === 'Not Applicable'
  return (
    <Modal open onClose={onClose} title="Skip or restore a review stage">
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSubmit(stage, restore, reason.trim()); setBusy(false) }}>
        <Field label="Stage">{(id) => <Select id={id} value={stage} onChange={(e) => setStage(e.target.value)}><option value="ba">Business analyst ({item.ba_status})</option><option value="consultant">Consultant ({item.consultant_status})</option><option value="client">Client ({item.client_status})</option></Select>}</Field>
        <Field label="Reason *" hint={restore ? 'Restores this stage as required.' : 'Marks the stage Not Applicable (an authorised, audited skip).'}>{(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} />}</Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>{restore ? 'Restore stage' : 'Mark not applicable'}</Button></div>
      </form>
    </Modal>
  )
}

function DeployModal({ item, onClose, onSubmit }: { item: DevItemRow; onClose: () => void; onSubmit: (a: Record<string, unknown>) => Promise<void> }) {
  const { roleIn } = useAuth(); const pm = roleIn(item.project_id) === 'project_manager'
  const [f, setF] = useState({ env: 'Test/UAT', build: '', result: 'Deployed', notes: '', override: '' }); const [busy, setBusy] = useState(false)
  const gatesMet = item.approvals_satisfied || f.env === 'Test/UAT' || f.result !== 'Deployed'
  return (
    <Modal open onClose={onClose} title={`Record deployment · item #${item.seq}`}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSubmit({ p_item: item.id, p_environment: f.env, p_build: f.build || null, p_result: f.result, p_notes: f.notes || null, p_override_reason: f.override || null }); setBusy(false) }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Environment">{(id) => <Select id={id} value={f.env} onChange={(e) => setF({ ...f, env: e.target.value })}><option>Test/UAT</option><option>Production</option></Select>}</Field>
          <Field label="Result">{(id) => <Select id={id} value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })}><option>Scheduled</option><option>Deployed</option><option>Failed</option><option>Rolled Back</option></Select>}</Field>
        </div>
        <Field label={f.result === 'Deployed' ? 'Release / build identifier *' : 'Release / build identifier'}>{(id) => <Input id={id} value={f.build} onChange={(e) => setF({ ...f, build: e.target.value })} required={f.result === 'Deployed'} />}</Field>
        <Field label="Notes">{(id) => <Textarea id={id} rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />}</Field>
        {!gatesMet && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-amber-200">Production deployment needs all configured approvals. {pm ? 'As project manager you may override with an audited reason:' : 'Ask a project manager to authorise an exception.'}
          {pm && <Input className="mt-2" aria-label="Override reason" placeholder="Override reason (min 5 characters)" value={f.override} onChange={(e) => setF({ ...f, override: e.target.value })} />}</div>}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Record</Button></div>
      </form>
    </Modal>
  )
}

function EditModal({ item, onClose, pm }: { item: DevItemRow; onClose: () => void; pm: boolean }) {
  const inv = useInvalidate(); const modules = useModules(item.project_id); const members = useMembers(item.project_id)
  const [f, setF] = useState({ module_id: item.module_id, description: item.description, priority: item.priority, item_type: item.item_type, est: item.estimated_delivery ?? '', hours: item.dev_hours?.toString() ?? '', assigned_to: item.assigned_to ?? '', reason: '' })
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const devs = (members.data ?? []).filter((m) => ['project_manager', 'developer'].includes(m.role))
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null)
    const body: Record<string, unknown> = { module_id: f.module_id, description: f.description.trim(), priority: f.priority, item_type: f.item_type, change_reason: f.reason || null }
    if (pm) { body.estimated_delivery = f.est || null; body.dev_hours = f.hours ? Number(f.hours) : null; body.assigned_to = f.assigned_to || null }
    const r = await supabase.from('dev_items').update(body).eq('id', item.id)
    setBusy(false)
    if (r.error) return setErr(friendlyError(r.error))
    toast('Item updated'); inv(); onClose()
  }
  return (
    <Modal open onClose={onClose} title={`Edit item #${item.seq}`} wide>
      <form onSubmit={save} className="space-y-4">
        <Field label="Module">{(id) => <Select id={id} value={f.module_id} onChange={(e) => setF({ ...f, module_id: e.target.value })}>{(modules.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.module_code} · {m.name}</option>)}</Select>}</Field>
        <Field label="Description">{(id) => <Textarea id={id} rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required minLength={3} />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Priority">{(id) => <Select id={id} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</Select>}</Field>
          <Field label="Type">{(id) => <Select id={id} value={f.item_type} onChange={(e) => setF({ ...f, item_type: e.target.value })}>{ITEM_TYPES.map((p) => <option key={p}>{p}</option>)}</Select>}</Field>
          {pm && <>
            <Field label="Estimated delivery date">{(id) => <Input id={id} type="date" value={f.est} onChange={(e) => setF({ ...f, est: e.target.value })} />}</Field>
            <Field label="Development hours">{(id) => <Input id={id} type="number" min="0" step="0.5" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} />}</Field>
            <Field label="Assigned to" className="sm:col-span-2">{(id) => <Select id={id} value={f.assigned_to} onChange={(e) => setF({ ...f, assigned_to: e.target.value })}><option value="">— unassigned —</option>{devs.map((m) => <option key={m.user_id} value={m.user_id}>{m.profiles?.display_name}</option>)}</Select>}</Field></>}
        </div>
        <Field label="Reason for change (optional)">{(id) => <Input id={id} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />}</Field>
        {err && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save</Button></div>
      </form>
    </Modal>
  )
}

export default function ItemPage() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

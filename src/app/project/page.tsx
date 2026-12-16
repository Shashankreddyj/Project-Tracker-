'use client'
import Link from 'next/link'
import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useAudit, useItems, useMembers, useMilestones, useModules, useProject } from '@/lib/data'
import { friendlyError, must, supabase } from '@/lib/supabase'
import { ROLE_LABEL, type ProjectRole } from '@/lib/types'
import { Gantt } from '@/components/Gantt'
import { ItemTable } from '@/components/ItemTable'
import { ItemCreateModal, ModuleFormModal, ProjectFormModal, UserPicker, useInvalidate } from '@/components/forms'
import { AuditList } from '@/components/AuditList'
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Modal, PageHeader, ProgressBar, Select, Spinner, Tabs, Textarea, errMsg, toast } from '@/components/ui'
import { durationDays, fmtDate, fmtDateTime, variance } from '@/lib/utils'
import type { ModuleRow } from '@/lib/types'

type Tab = 'overview' | 'modules' | 'tracker' | 'timeline' | 'team' | 'history'

function Inner() {
  const id = useSearchParams().get('id')
  const { profile, isPM, roleIn } = useAuth()
  const proj = useProject(id); const modules = useModules(id); const items = useItems(id); const milestones = useMilestones(id)
  const [tab, setTab] = useState<Tab>('overview')
  const [editing, setEditing] = useState(false); const [addMod, setAddMod] = useState(false); const [addItem, setAddItem] = useState(false)
  const inv = useInvalidate()

  if (!id) return <ErrorBox error="No project selected." />
  if (proj.isLoading) return <Spinner />
  const p = proj.data
  if (!p) return <Empty text="Project not found, or you do not have access to it." />
  const pm = isPM(id); const role = roleIn(id)
  const mods = (modules.data ?? []).filter((m) => !m.archived_at)
  const canDev = pm || role === 'developer' || role === 'business_analyst'

  async function archive() {
    const r = await supabase.from('projects').update({ archived_at: p!.archived_at ? null : new Date().toISOString(), change_reason: 'Archive toggled' }).eq('id', id!)
    if (r.error) return toast(friendlyError(r.error), 'err')
    toast(p!.archived_at ? 'Project restored' : 'Project archived'); inv()
  }

  return (
    <>
      <PageHeader
        title={`${p.project_code} · ${p.name}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge value={p.lifecycle_status} /><Badge value={p.health} />{p.archived_at && <Badge value="Archived" />}{p.update_overdue && <Badge value="Update overdue" className="!bg-amber-50 !text-amber-800" />}<span>{p.client_or_unit}</span></span>}
        actions={pm && <><Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" />Edit</Button><Button variant="secondary" onClick={archive}>{p.archived_at ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}{p.archived_at ? 'Restore' : 'Archive'}</Button></>} />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'modules', label: 'Modules', count: mods.length }, { id: 'tracker', label: 'Development & Review', count: items.data?.length },
        { id: 'timeline', label: 'Gantt / Timeline' }, { id: 'team', label: 'Team' }, { id: 'history', label: 'History' }]} />
      <div className="mt-5">
        {tab === 'overview' && <Overview projectId={id} modules={mods} pm={pm} />}
        {tab === 'modules' && (
          <Card pad={false} title="Modules" actions={pm && <Button size="sm" onClick={() => setAddMod(true)}><Plus className="h-4 w-4" />Add module</Button>}>
            {mods.length === 0 ? <Empty text="No modules yet." /> : (
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Code</th><th>Module</th><th>Owner</th><th>Status</th><th>Progress</th><th>Weight</th><th>Baseline</th><th>Forecast</th><th>Variance</th><th>Next checkpoint</th></tr></thead>
                <tbody>{mods.map((m) => (
                  <tr key={m.id}><td>{m.module_code}{m.is_critical && <span title="Critical module" className="ml-1 text-red-600">●</span>}</td>
                    <td className="max-w-72"><Link href={`/module/?id=${m.id}`} className="block truncate font-medium text-indigo-700 hover:underline">{m.name}</Link>{m.blocker_reason && <span className="text-xs text-red-600">Blocked: {m.blocker_reason}</span>}</td>
                    <td>{m.owner_name ?? '—'}</td><td><Badge value={m.status} /></td><td className="min-w-32"><ProgressBar value={m.progress_percent} /></td><td>{m.weight}</td>
                    <td className="whitespace-nowrap text-xs">{fmtDate(m.baseline_start)} → {fmtDate(m.baseline_end)}</td><td className="whitespace-nowrap text-xs">{fmtDate(m.forecast_start)} → {fmtDate(m.forecast_end)}</td>
                    <td className={m.variance_days && m.variance_days > 0 ? 'font-medium text-red-600' : ''}>{variance(m.variance_days)}</td><td className="max-w-48 truncate">{m.next_checkpoint ?? '—'}</td></tr>))}</tbody></table></div>)}
          </Card>)}
        {tab === 'tracker' && (
          <div className="space-y-3">
            {canDev && <div className="flex justify-end"><Button onClick={() => setAddItem(true)} disabled={mods.length === 0}><Plus className="h-4 w-4" />New item</Button></div>}
            {mods.length === 0 && canDev && <p className="text-sm text-slate-500">Add at least one module before creating development items.</p>}
            <ItemTable items={items.data ?? []} meId={profile?.id} />
          </div>)}
        {tab === 'timeline' && (modules.isLoading ? <Spinner /> :
          <Gantt projects={[p]} modules={mods} milestones={milestones.data ?? []} items={items.data ?? []} defaultZoom="week" title={`gantt-${p.project_code}`}
            canEditProject={() => pm} canEditModule={(m: ModuleRow) => pm || m.owner_id === profile?.id} />)}
        {tab === 'team' && <Team projectId={id} pm={pm} />}
        {tab === 'history' && <History projectId={id} />}
      </div>
      <ProjectFormModal open={editing} onClose={() => setEditing(false)} project={p} />
      <ModuleFormModal open={addMod} onClose={() => setAddMod(false)} projectId={id} />
      <ItemCreateModal open={addItem} onClose={() => setAddItem(false)} projectId={id} modules={mods} />
    </>
  )
}

function Overview({ projectId, modules, pm }: { projectId: string; modules: ModuleRow[]; pm: boolean }) {
  const { data: p } = useProject(projectId)
  const inv = useInvalidate()
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false)
  const updates = useUpdates(projectId)
  if (!p) return null
  const sumW = modules.reduce((a, m) => a + Number(m.weight), 0)
  async function post() {
    if (!text.trim()) return
    setBusy(true)
    try { const r = await supabase.from('project_updates').insert({ project_id: projectId, body: text.trim() }); if (r.error) throw new Error(friendlyError(r.error)); setText(''); inv(); toast('Update posted') }
    catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  const kv = (k: string, v: React.ReactNode) => <div><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-0.5 text-sm font-medium text-slate-800">{v || '—'}</dd></div>
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Card title="Details"><dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {kv('Owner / manager', p.owner_name)}{kv('Category', p.category)}{kv('Client / unit', p.client_or_unit)}
          {kv('Baseline', `${fmtDate(p.baseline_start)} → ${fmtDate(p.baseline_end)}`)}{kv('Forecast', `${fmtDate(p.forecast_start)} → ${fmtDate(p.forecast_end)}`)}
          {kv('Schedule variance', <span className={p.variance_days && p.variance_days > 0 ? 'text-red-600' : ''}>{variance(p.variance_days)} <span className="text-xs font-normal text-slate-400">(calendar days)</span></span>)}
          {kv('Planned duration', durationDays(p.baseline_start, p.baseline_end) ? `${durationDays(p.baseline_start, p.baseline_end)} calendar days` : null)}
          {kv('Forecast duration', durationDays(p.forecast_start, p.forecast_end) ? `${durationDays(p.forecast_start, p.forecast_end)} calendar days` : null)}
          {kv('Client approval needed', p.require_client_approval ? 'Yes' : 'No')}
        </dl>{p.description && <p className="mt-4 whitespace-pre-wrap text-sm text-slate-600">{p.description}</p>}</Card>
        <Card title="Progress roll-up" pad={false}>
          <div className="p-4"><p className="mb-2 text-sm text-slate-600">Project progress <b>{p.progress ?? '—'}%</b> = Σ(module progress × weight) ÷ Σ(weights) over active modules. Method: manual percentage, weighted.</p><ProgressBar value={p.progress} /></div>
          {modules.length > 0 && <table className="tbl"><thead><tr><th>Module</th><th>Progress</th><th>Weight</th><th>Share of project</th><th>Contribution</th></tr></thead>
            <tbody>{modules.map((m) => <tr key={m.id}><td><Link className="text-indigo-700" href={`/module/?id=${m.id}`}>{m.name}</Link></td><td>{m.progress_percent}%</td><td>{m.weight}</td><td>{sumW ? ((Number(m.weight) / sumW) * 100).toFixed(1) : 0}%</td><td>{sumW ? ((Number(m.progress_percent) * Number(m.weight)) / sumW).toFixed(1) : 0} pts</td></tr>)}</tbody></table>}
        </Card>
      </div>
      <div className="space-y-4">
        <Card title="Health">
          <Badge value={p.health} className="!text-sm" />
          <p className="mt-2 text-xs text-slate-500">{p.health_override ? <>Manual override: {p.health_reason}</> : 'Suggested from dates and module status (14-day warning window, 0-day tolerance).'}</p>
          <ul className="mt-3 space-y-1 text-sm text-slate-600"><li>{p.module_count} active modules · {p.completed_count} completed</li><li className={p.overdue_count ? 'text-red-600' : ''}>{p.overdue_count} overdue</li><li className={p.blocked_count ? 'text-red-600' : ''}>{p.blocked_count} blocked</li><li className="text-xs text-slate-400">Last update: {fmtDateTime(p.last_update_at)}</li></ul>
        </Card>
        <Card title="Status updates">
          {pm && <div className="mb-3 space-y-2"><Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Concise status update…" maxLength={2000} aria-label="New status update" /><Button size="sm" onClick={post} loading={busy}>Post update</Button></div>}
          {updates.length === 0 ? <p className="text-sm text-slate-400">No updates yet.</p> : <ul className="space-y-3">{updates.map((u) => <li key={u.id} className="text-sm"><p className="whitespace-pre-wrap">{u.body}</p><p className="text-xs text-slate-400">{u.author_name} · {fmtDateTime(u.created_at)}</p></li>)}</ul>}
        </Card>
      </div>
    </div>
  )
}

import { useQuery } from '@tanstack/react-query'
function useUpdates(projectId: string) {
  const q = useQuery({
    queryKey: ['updates', projectId],
    queryFn: async () => {
      const rows = must(await supabase.from('project_updates').select('*').eq('project_id', projectId).order('created_at', { ascending: false }).limit(30)) as { id: string; body: string; author_id: string; created_at: string }[]
      const ids = [...new Set(rows.map((r) => r.author_id))]
      const names = ids.length ? must(await supabase.from('profiles').select('id, display_name').in('id', ids)) as { id: string; display_name: string }[] : []
      return rows.map((r) => ({ ...r, author_name: names.find((n) => n.id === r.author_id)?.display_name ?? 'Unknown' }))
    },
  })
  return q.data ?? []
}

function Team({ projectId, pm }: { projectId: string; pm: boolean }) {
  const members = useMembers(projectId); const inv = useInvalidate(); const { profile } = useAuth()
  const [staged, setStaged] = useState<{ id: string; display_name: string; email?: string; user_type?: string }[]>([])
  const [role, setRole] = useState<ProjectRole>('developer'); const [confirm, setConfirm] = useState(false)
  const [picker, setPicker] = useState<{ id: string; display_name: string } | null>(null)
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  async function apply() {
    setBusy(true); setErr(null)
    try {
      const r = await supabase.from('project_members').insert(staged.map((u) => ({ project_id: projectId, user_id: u.id, role })))
      if (r.error) throw new Error(friendlyError(r.error))
      toast(`${staged.length} user(s) added as ${ROLE_LABEL[role]}`); setStaged([]); setConfirm(false); inv()
    } catch (e) { setErr(errMsg(e)) } finally { setBusy(false) }
  }
  async function changeRole(mid: string, r: string) { const x = await supabase.from('project_members').update({ role: r }).eq('id', mid); if (x.error) toast(friendlyError(x.error), 'err'); else { toast('Role updated'); inv() } }
  async function remove(mid: string, name: string) {
    if (!confirmDialog(`Remove ${name} from this project? Their access is revoked immediately.`)) return
    const x = await supabase.from('project_members').delete().eq('id', mid); if (x.error) toast(friendlyError(x.error), 'err'); else { toast('Access removed'); inv() }
  }
  return (
    <div className="space-y-4">
      <Card pad={false} title={`Project team (${members.data?.length ?? 0})`}>
        {members.isLoading ? <Spinner /> : (
          <table className="tbl"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Added</th>{pm && <th />}</tr></thead>
            <tbody>{(members.data ?? []).map((m) => (
              <tr key={m.id}><td className="font-medium">{m.profiles?.display_name}{m.user_id === profile?.id && <span className="ml-1 text-xs text-slate-400">(you)</span>}</td><td>{m.profiles?.email}</td>
                <td>{pm && m.profiles?.user_type !== 'client' ? <Select aria-label={`Role for ${m.profiles?.display_name}`} value={m.role} onChange={(e) => changeRole(m.id, e.target.value)} className="!py-1 text-xs">{(Object.keys(ROLE_LABEL) as ProjectRole[]).filter((r) => r !== 'client_reviewer').map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select> : <Badge value={ROLE_LABEL[m.role]} className="!bg-slate-100 !text-slate-700" />}</td>
                <td className="text-xs text-slate-500">{fmtDate(m.created_at)}</td>
                {pm && <td className="text-right"><button aria-label={`Remove ${m.profiles?.display_name}`} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => remove(m.id, m.profiles?.display_name ?? 'user')}><Trash2 className="h-4 w-4" /></button></td>}</tr>))}</tbody></table>)}
      </Card>
      {pm && (
        <Card title="Add team members">
          <p className="mb-3 text-xs text-slate-500">Access is deny-by-default: people see this project only after being added here. Search by name or email — the person must have registered first. Add several people with the same role, then review and confirm.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2"><UserPicker label="Find user" value={picker} onChange={(u) => { if (u && !staged.some((s) => s.id === u.id)) setStaged([...staged, u]); setPicker(null) }} /></div>
            <Field label="Role">{(id) => <Select id={id} value={role} onChange={(e) => setRole(e.target.value as ProjectRole)}>{(Object.keys(ROLE_LABEL) as ProjectRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>}</Field>
          </div>
          {staged.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2">{staged.map((u) => <span key={u.id} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs text-indigo-800">{u.display_name}{u.user_type === 'client' && ' (client)'}<button aria-label={`Unstage ${u.display_name}`} onClick={() => setStaged(staged.filter((s) => s.id !== u.id))}>×</button></span>)}
            <Button size="sm" onClick={() => setConfirm(true)}>Review & add {staged.length}</Button></div>}
        </Card>)}
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirm access grant">
        <p className="text-sm text-slate-600">Grant <b>{ROLE_LABEL[role]}</b> access to this project for:</p>
        <ul className="my-3 list-disc pl-5 text-sm">{staged.map((u) => <li key={u.id}>{u.display_name} <span className="text-slate-400">{u.email}</span></li>)}</ul>
        {role === 'client_reviewer' && <p className="mb-3 rounded bg-amber-50 p-2 text-xs text-amber-800">Client reviewers only see client-facing fields and comments explicitly marked for them.</p>}
        {err && <ErrorBox error={err} />}
        <div className="mt-3 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirm(false)}>Cancel</Button><Button onClick={apply} loading={busy}>Grant access</Button></div>
      </Modal>
    </div>
  )
}
const confirmDialog = (m: string) => typeof window !== 'undefined' && window.confirm(m)

function History({ projectId }: { projectId: string }) {
  const a = useAudit({ projectId, limit: 300 })
  return <Card title="Change history (status, progress, dates, owner, access)" pad={false}>{a.isLoading ? <Spinner /> : a.error ? <ErrorBox error={a.error} /> : <AuditList rows={a.data ?? []} />}</Card>
}

export default function ProjectPage() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

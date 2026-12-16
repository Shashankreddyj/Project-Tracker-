'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { friendlyError, must, supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { useMembers, useModules } from '@/lib/data'
import type { DevItemRow, ModuleRow, ProjectRow } from '@/lib/types'
import { VERTICALS } from '@/lib/verticals'
import { ITEM_TYPES, MODULE_STATUSES, PRIORITIES, PROJECT_STATUSES, HEALTHS } from '@/lib/utils'
import { Button, ErrorBox, Field, Input, Modal, Select, Textarea, toast, errMsg } from './ui'

type Submit = (e: FormEvent) => void
const Row = ({ children }: { children: ReactNode }) => <div className="grid gap-3 sm:grid-cols-2">{children}</div>
const nul = (v: string) => (v.trim() === '' ? null : v.trim())

export function useInvalidate() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries()
}

/** Search for an existing user by name/email (server-side, project managers only). */
export function UserPicker({ label, value, onChange, required }: { label: string; value: { id: string; display_name: string } | null; onChange: (u: { id: string; display_name: string; email?: string; user_type?: string } | null) => void; required?: boolean }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<{ id: string; display_name: string; email: string; user_type: string }[]>([])
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return }
    const t = setTimeout(async () => {
      const r = await supabase.rpc('search_users', { q })
      setRes((r.data as typeof res) ?? [])
    }, 250)
    return () => clearTimeout(t)
  }, [q])
  return (
    <Field label={label} hint="Type at least 2 letters of a name or email">
      {(id) => value ? (
        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200">
          <span>{value.display_name}</span><button type="button" className="text-xs text-indigo-600" onClick={() => onChange(null)}>Change</button>
        </div>
      ) : (
        <div className="relative">
          <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search users…" required={required} />
          {res.length > 0 && (
            <ul className="absolute z-10 mt-1 max-h-48 w-full overflow-auto rounded-lg bg-white shadow-lg ring-1 ring-slate-200">
              {res.map((u) => <li key={u.id}><button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { onChange(u); setQ(''); setRes([]) }}>
                {u.display_name} <span className="text-xs text-slate-400">{u.email}{u.user_type === 'client' ? ' · client' : ''}</span></button></li>)}
            </ul>)}
        </div>
      )}
    </Field>
  )
}

export function ProjectFormModal({ open, onClose, project }: { open: boolean; onClose: () => void; project?: ProjectRow }) {
  const router = useRouter(); const inv = useInvalidate(); const { profile, isAdmin } = useAuth()
  const editing = !!project
  const [f, setF] = useState({ project_code: '', name: '', description: '', category: '', client_or_unit: '', baseline_start: '', baseline_end: '', forecast_start: '', forecast_end: '', simple_initiative: false, require_client_approval: true, industry_vertical: '', vertical_to_confirm: false, overall_flow: '', lifecycle_status: 'Planned', health_override: false, health_manual: 'On Track', health_reason: '', change_reason: '' })
  const [owner, setOwner] = useState<{ id: string; display_name: string } | null>(null)
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setErr(null)
    if (project) {
      setF({ project_code: project.project_code, name: project.name, description: project.description ?? '', category: project.category ?? '', client_or_unit: project.client_or_unit ?? '',
        baseline_start: project.baseline_start ?? '', baseline_end: project.baseline_end ?? '', forecast_start: project.forecast_start ?? '', forecast_end: project.forecast_end ?? '',
        simple_initiative: project.simple_initiative, require_client_approval: project.require_client_approval, industry_vertical: project.industry_vertical ?? '', vertical_to_confirm: project.vertical_to_confirm, overall_flow: project.overall_flow ?? '', lifecycle_status: project.lifecycle_status,
        health_override: project.health_override, health_manual: project.health_manual ?? 'On Track', health_reason: project.health_reason ?? '', change_reason: '' })
      setOwner(project.owner_id ? { id: project.owner_id, display_name: project.owner_name ?? 'Owner' } : null)
    } else setOwner(isAdmin || !profile ? null : { id: profile.id, display_name: profile.display_name })
  }, [open, project, profile, isAdmin])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))

  const submit: Submit = async (e) => {
    e.preventDefault(); setErr(null)
    if (!owner) return setErr('Select a project owner / manager.')
    if (f.baseline_start && f.baseline_end && f.baseline_start > f.baseline_end) return setErr('Baseline start must be on or before baseline end.')
    if (f.forecast_start && f.forecast_end && f.forecast_start > f.forecast_end) return setErr('Forecast start must be on or before forecast end.')
    setBusy(true)
    try {
      const body = {
        project_code: f.project_code.trim(), name: f.name.trim(), description: nul(f.description), category: nul(f.category), client_or_unit: nul(f.client_or_unit),
        owner_id: owner.id, baseline_start: nul(f.baseline_start), baseline_end: nul(f.baseline_end),
        forecast_start: nul(f.forecast_start) ?? nul(f.baseline_start), forecast_end: nul(f.forecast_end) ?? nul(f.baseline_end),
        simple_initiative: f.simple_initiative, require_client_approval: f.require_client_approval,
        industry_vertical: nul(f.industry_vertical), vertical_to_confirm: f.vertical_to_confirm, overall_flow: nul(f.overall_flow),
      }
      if (editing) {
        const r = await supabase.from('projects').update({ ...body, lifecycle_status: f.lifecycle_status, health_override: f.health_override,
          health_manual: f.health_override ? f.health_manual : null, health_reason: f.health_override ? f.health_reason : null, change_reason: nul(f.change_reason) }).eq('id', project!.id)
        if (r.error) throw new Error(friendlyError(r.error))
        toast('Project updated'); inv(); onClose()
      } else {
        const id = crypto.randomUUID() // client-generated so we need no read-back before membership exists
        const r = await supabase.from('projects').insert({ id, ...body })
        if (r.error) throw new Error(friendlyError(r.error))
        toast('Project created'); inv(); onClose(); router.push(`/project/?id=${id}`)
      }
    } catch (x) { setErr(errMsg(x)) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Edit project' : 'New project'} wide>
      <form onSubmit={submit} className="space-y-4">
        <Row>
          <Field label="Project code *">{(id) => <Input id={id} value={f.project_code} onChange={(e) => set('project_code', e.target.value)} required pattern="[A-Za-z0-9][A-Za-z0-9._\-]{1,31}" title="2-32 letters, numbers, . _ -" />}</Field>
          <Field label="Project name *">{(id) => <Input id={id} value={f.name} onChange={(e) => set('name', e.target.value)} required minLength={2} maxLength={200} />}</Field>
        </Row>
        <Field label="Description">{(id) => <Textarea id={id} value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={4000} />}</Field>
        <Row>
          <Field label="Category / type">{(id) => <><Input id={id} list="cats" value={f.category} onChange={(e) => set('category', e.target.value)} /><datalist id="cats">{['Client delivery', 'Internal initiative', 'Product', 'Support & maintenance'].map((c) => <option key={c} value={c} />)}</datalist></>}</Field>
          <Field label="Client / business unit">{(id) => <Input id={id} value={f.client_or_unit} onChange={(e) => set('client_or_unit', e.target.value)} />}</Field>
        </Row>
        <Row>
          <Field label="Industry vertical" hint="Groups the project in the Module Matrix">{(id) => <Select id={id} value={f.industry_vertical} onChange={(e) => set('industry_vertical', e.target.value)}><option value="">— not set (To be confirmed) —</option>{VERTICALS.map((v) => <option key={v}>{v}</option>)}</Select>}</Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.vertical_to_confirm} onChange={(e) => set('vertical_to_confirm', e.target.checked)} />Vertical still needs confirming</label>
        </Row>
        <Field label="Overall flow" hint="Steps separated by →, e.g. Order → Production → Dispatch">{(id) => <Input id={id} value={f.overall_flow} onChange={(e) => set('overall_flow', e.target.value)} maxLength={4000} />}</Field>
        <UserPicker label="Project owner / manager *" value={owner} onChange={setOwner} required />
        <Row>
          <Field label="Baseline start">{(id) => <Input id={id} type="date" value={f.baseline_start} onChange={(e) => set('baseline_start', e.target.value)} />}</Field>
          <Field label="Baseline (target) end">{(id) => <Input id={id} type="date" value={f.baseline_end} onChange={(e) => set('baseline_end', e.target.value)} />}</Field>
          <Field label="Forecast start" hint="Defaults to baseline">{(id) => <Input id={id} type="date" value={f.forecast_start} onChange={(e) => set('forecast_start', e.target.value)} />}</Field>
          <Field label="Forecast end" hint="Defaults to baseline">{(id) => <Input id={id} type="date" value={f.forecast_end} onChange={(e) => set('forecast_end', e.target.value)} />}</Field>
        </Row>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.simple_initiative} onChange={(e) => set('simple_initiative', e.target.checked)} />Simple initiative (no modules required)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.require_client_approval} onChange={(e) => set('require_client_approval', e.target.checked)} />Client approval required before closure</label>
        </div>
        {editing && (
          <div className="space-y-3 rounded-lg bg-slate-50 p-3">
            <Row>
              <Field label="Lifecycle status">{(id) => <Select id={id} value={f.lifecycle_status} onChange={(e) => set('lifecycle_status', e.target.value)}>{PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>}</Field>
              <Field label="Reason for change" hint="Required when changing baseline dates, or completing with open modules">{(id) => <Input id={id} value={f.change_reason} onChange={(e) => set('change_reason', e.target.value)} />}</Field>
            </Row>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.health_override} onChange={(e) => set('health_override', e.target.checked)} />Manually override suggested health (audited)</label>
            {f.health_override && <Row>
              <Field label="Health">{(id) => <Select id={id} value={f.health_manual} onChange={(e) => set('health_manual', e.target.value)}>{HEALTHS.map((s) => <option key={s}>{s}</option>)}</Select>}</Field>
              <Field label="Reason *">{(id) => <Input id={id} value={f.health_reason} onChange={(e) => set('health_reason', e.target.value)} required />}</Field></Row>}
          </div>)}
        {err && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>{editing ? 'Save changes' : 'Create project'}</Button></div>
      </form>
    </Modal>
  )
}

export function ModuleFormModal({ open, onClose, projectId, module }: { open: boolean; onClose: () => void; projectId: string; module?: ModuleRow }) {
  const inv = useInvalidate(); const { isPM, profile } = useAuth(); const members = useMembers(projectId); const allMods = useModules()
  const editing = !!module; const pm = isPM(projectId); const isOwner = module?.owner_id === profile?.id
  const [f, setF] = useState({ module_code: '', name: '', description: '', category: '', standard_module: '', owner_id: '', weight: '1', is_critical: false, baseline_start: '', baseline_end: '', forecast_start: '', forecast_end: '', status: 'Not Started', progress_percent: '0', blocker_reason: '', hold_reason: '', latest_update: '', next_checkpoint: '', change_reason: '' })
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setErr(null)
    if (module) setF({ module_code: module.module_code, name: module.name, description: module.description ?? '', category: module.category ?? '', standard_module: module.standard_module ?? '', owner_id: module.owner_id ?? '', weight: String(module.weight), is_critical: module.is_critical,
      baseline_start: module.baseline_start ?? '', baseline_end: module.baseline_end ?? '', forecast_start: module.forecast_start ?? '', forecast_end: module.forecast_end ?? '', status: module.status, progress_percent: String(module.progress_percent),
      blocker_reason: module.blocker_reason ?? '', hold_reason: module.hold_reason ?? '', latest_update: module.latest_update ?? '', next_checkpoint: module.next_checkpoint ?? '', change_reason: '' })
    else setF((x) => ({ ...x, module_code: '', name: '', description: '', category: '', standard_module: '', owner_id: '', status: 'Not Started', progress_percent: '0', change_reason: '' }))
  }, [open, module])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const owners = (members.data ?? []).filter((m) => ['project_manager', 'developer'].includes(m.role))
  const lockStruct = editing && !pm // module owners may only change progress/status/forecast/updates

  const submit: Submit = async (e) => {
    e.preventDefault(); setErr(null); setBusy(true)
    try {
      const ownerFields = {
        status: f.status, progress_percent: Number(f.progress_percent), forecast_start: nul(f.forecast_start), forecast_end: nul(f.forecast_end),
        blocker_reason: nul(f.blocker_reason), hold_reason: nul(f.hold_reason), latest_update: nul(f.latest_update), next_checkpoint: nul(f.next_checkpoint),
        change_reason: nul(f.change_reason),
      }
      if (editing && !pm) {
        const r = await supabase.from('modules').update(ownerFields).eq('id', module!.id)
        if (r.error) throw new Error(friendlyError(r.error))
      } else {
        const body = { module_code: f.module_code.trim(), name: f.name.trim(), description: nul(f.description), category: nul(f.category), standard_module: nul(f.standard_module), owner_id: f.owner_id || null,
          weight: Number(f.weight), is_critical: f.is_critical, baseline_start: nul(f.baseline_start), baseline_end: nul(f.baseline_end), ...ownerFields }
        const r = editing ? await supabase.from('modules').update(body).eq('id', module!.id)
          : await supabase.from('modules').insert({ project_id: projectId, ...body, forecast_start: body.forecast_start ?? body.baseline_start, forecast_end: body.forecast_end ?? body.baseline_end })
        if (r.error) throw new Error(friendlyError(r.error))
      }
      toast(editing ? 'Module updated' : 'Module added'); inv(); onClose()
    } catch (x) { setErr(errMsg(x)) } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={onClose} title={editing ? (pm ? 'Edit module' : 'Update module progress') : 'Add module'} wide>
      <form onSubmit={submit} className="space-y-4">
        {editing && !pm && !isOwner && <ErrorBox error="Only the module owner or a project manager can change this module." />}
        <Row>
          <Field label="Module code *">{(id) => <Input id={id} value={f.module_code} onChange={(e) => set('module_code', e.target.value)} required disabled={lockStruct} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{0,31}" />}</Field>
          <Field label="Module name *">{(id) => <Input id={id} value={f.name} onChange={(e) => set('name', e.target.value)} required disabled={lockStruct} />}</Field>
        </Row>
        <Field label="Scope description">{(id) => <Textarea id={id} value={f.description} onChange={(e) => set('description', e.target.value)} disabled={lockStruct} />}</Field>
        <Row>
          <Field label="Owner (delivery lead)">{(id) => <Select id={id} value={f.owner_id} onChange={(e) => set('owner_id', e.target.value)} disabled={lockStruct}><option value="">— none —</option>{owners.map((m) => <option key={m.user_id} value={m.user_id}>{m.profiles?.display_name}</option>)}</Select>}</Field>
          <Field label="Category" hint="Column group in the Module Matrix">{(id) => <Input id={id} value={f.category} onChange={(e) => set('category', e.target.value)} disabled={lockStruct} />}</Field>
          <Field label="Standard module" hint="Ticks this module in the Module Matrix">{(id) => <><Input id={id} list="stdmods" value={f.standard_module} onChange={(e) => set('standard_module', e.target.value)} disabled={lockStruct} placeholder="Defaults to the module name" /><datalist id="stdmods">{[...new Set((allMods.data ?? []).map((m) => m.standard_module).filter(Boolean))].map((c) => <option key={c} value={c as string} />)}</datalist></>}</Field>
          <Field label="Weight" hint="Used in the weighted project progress">{(id) => <Input id={id} type="number" min="0.1" step="0.1" value={f.weight} onChange={(e) => set('weight', e.target.value)} disabled={lockStruct} />}</Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.is_critical} disabled={lockStruct} onChange={(e) => set('is_critical', e.target.checked)} />Critical module</label>
        </Row>
        <Row>
          <Field label="Baseline start">{(id) => <Input id={id} type="date" value={f.baseline_start} onChange={(e) => set('baseline_start', e.target.value)} disabled={lockStruct} />}</Field>
          <Field label="Baseline end">{(id) => <Input id={id} type="date" value={f.baseline_end} onChange={(e) => set('baseline_end', e.target.value)} disabled={lockStruct} />}</Field>
          <Field label="Forecast start">{(id) => <Input id={id} type="date" value={f.forecast_start} onChange={(e) => set('forecast_start', e.target.value)} />}</Field>
          <Field label="Forecast end">{(id) => <Input id={id} type="date" value={f.forecast_end} onChange={(e) => set('forecast_end', e.target.value)} />}</Field>
        </Row>
        <Row>
          <Field label="Status">{(id) => <Select id={id} value={f.status} onChange={(e) => { set('status', e.target.value); if (e.target.value === 'Completed') set('progress_percent', '100') }}>{MODULE_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>}</Field>
          <Field label="Progress %">{(id) => <Input id={id} type="number" min="0" max="100" step="1" value={f.progress_percent} onChange={(e) => set('progress_percent', e.target.value)} />}</Field>
        </Row>
        {f.status === 'Blocked' && <Field label="Blocker reason *">{(id) => <Input id={id} value={f.blocker_reason} onChange={(e) => set('blocker_reason', e.target.value)} required />}</Field>}
        {f.status === 'On Hold' && <Field label="Reason for hold *">{(id) => <Input id={id} value={f.hold_reason} onChange={(e) => set('hold_reason', e.target.value)} required />}</Field>}
        <Field label="Latest update">{(id) => <Textarea id={id} rows={2} value={f.latest_update} onChange={(e) => set('latest_update', e.target.value)} maxLength={1000} />}</Field>
        <Row>
          <Field label="Next expected checkpoint">{(id) => <Input id={id} value={f.next_checkpoint} onChange={(e) => set('next_checkpoint', e.target.value)} />}</Field>
          {editing && <Field label="Reason for change" hint="Required to change baseline dates">{(id) => <Input id={id} value={f.change_reason} onChange={(e) => set('change_reason', e.target.value)} />}</Field>}
        </Row>
        {err && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>{editing ? 'Save' : 'Add module'}</Button></div>
      </form>
    </Modal>
  )
}

export function ItemCreateModal({ open, onClose, projectId, modules }: { open: boolean; onClose: () => void; projectId: string; modules: { id: string; name: string; module_code: string }[] }) {
  const inv = useInvalidate(); const router = useRouter(); const { isPM } = useAuth(); const members = useMembers(projectId)
  const [f, setF] = useState({ module_id: '', description: '', priority: 'Medium', item_type: 'New Development', est: '', hours: '', assigned_to: '' })
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setErr(null); setF((x) => ({ ...x, module_id: x.module_id || modules[0]?.id || '', description: '' })) } }, [open, modules])
  const devs = (members.data ?? []).filter((m) => ['project_manager', 'developer'].includes(m.role))
  const submit: Submit = async (e) => {
    e.preventDefault(); setErr(null); setBusy(true)
    try {
      const id = must(await supabase.rpc('create_dev_item', { p_project: projectId, p_module: f.module_id, p_description: f.description.trim(), p_priority: f.priority,
        p_type: f.item_type, p_estimated_delivery: nul(f.est), p_dev_hours: f.hours ? Number(f.hours) : null, p_assigned_to: f.assigned_to || null })) as string
      toast('Item created'); inv(); onClose(); router.push(`/item/?id=${id}`)
    } catch (x) { setErr(errMsg(x)) } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={onClose} title="New development / review item" wide>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Module *">{(id) => <Select id={id} value={f.module_id} onChange={(e) => setF({ ...f, module_id: e.target.value })} required>{modules.map((m) => <option key={m.id} value={m.id}>{m.module_code} · {m.name}</option>)}</Select>}</Field>
        <Field label="Description *">{(id) => <Textarea id={id} rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required minLength={3} maxLength={5000} />}</Field>
        <Row>
          <Field label="Priority">{(id) => <Select id={id} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</Select>}</Field>
          <Field label="Type">{(id) => <Select id={id} value={f.item_type} onChange={(e) => setF({ ...f, item_type: e.target.value })}>{ITEM_TYPES.map((p) => <option key={p}>{p}</option>)}</Select>}</Field>
          <Field label="Estimated delivery date">{(id) => <Input id={id} type="date" value={f.est} onChange={(e) => setF({ ...f, est: e.target.value })} />}</Field>
          <Field label="Development hours (estimate)">{(id) => <Input id={id} type="number" min="0" step="0.5" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} />}</Field>
        </Row>
        {isPM(projectId) && <Field label="Assigned to">{(id) => <Select id={id} value={f.assigned_to} onChange={(e) => setF({ ...f, assigned_to: e.target.value })}><option value="">— unassigned —</option>{devs.map((m) => <option key={m.user_id} value={m.user_id}>{m.profiles?.display_name}</option>)}</Select>}</Field>}
        {err && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Create item</Button></div>
      </form>
    </Modal>
  )
}

export type { DevItemRow }

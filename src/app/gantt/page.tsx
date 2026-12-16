'use client'
import { Suspense, useCallback, useMemo } from 'react'
import { useAuth } from '@/lib/auth'
import { useItems, useMilestones, useModules, useProjects } from '@/lib/data'
import { useUrlFilters } from '@/components/Filters'
import { Gantt } from '@/components/Gantt'
import { Card, ErrorBox, Input, PageHeader, Select, Spinner } from '@/components/ui'
import { HEALTHS, MODULE_STATUSES, PROJECT_STATUSES } from '@/lib/utils'
import type { ModuleRow } from '@/lib/types'

function Inner() {
  const { profile, isPM } = useAuth()
  const projects = useProjects(); const modules = useModules(); const milestones = useMilestones(); const items = useItems()
  const { values: v, set } = useUrlFilters(['project', 'status', 'health', 'owner', 'mstatus', 'from', 'to', 'mine', 'industry'])
  const canP = useCallback((pid: string) => isPM(pid), [isPM])
  const canM = useCallback((m: ModuleRow) => isPM(m.project_id) || m.owner_id === profile?.id, [isPM, profile])

  const owners = [...new Set((projects.data ?? []).map((p) => p.owner_name).filter(Boolean))] as string[]
  const mods = useMemo(() => (modules.data ?? []).filter((m) => (!v.mstatus || m.status === v.mstatus) && (!v.mine || m.owner_id === profile?.id)), [modules.data, v, profile])
  const projs = useMemo(() => (projects.data ?? []).filter((p) => !p.archived_at &&
    (!v.project || p.id === v.project) && (!v.industry || (p.category ?? 'Other / unassigned industry') === v.industry) && (!v.status || p.lifecycle_status === v.status) && (!v.health || p.health === v.health) && (!v.owner || p.owner_name === v.owner) &&
    (!v.from || (p.forecast_end ?? '9999') >= v.from) && (!v.to || (p.forecast_start ?? p.baseline_start ?? '0000') <= v.to) &&
    (!v.mine || mods.some((m) => m.project_id === p.id))), [projects.data, v, mods])
  const ids = new Set(projs.map((p) => p.id))
  const loading = projects.isLoading || modules.isLoading
  const err = projects.error || modules.error

  return (
    <>
      <PageHeader title="Gantt / Timeline" subtitle={v.project ? 'Project Gantt' : v.mine ? 'My assigned work' : 'Company portfolio Gantt — expand a project to see its modules'} />
      <Card className="mb-4">
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          <Select aria-label="Project" value={v.project} onChange={(e) => set('project', e.target.value)} className="lg:col-span-2"><option value="">All projects (portfolio)</option>{(projects.data ?? []).filter((p) => !p.archived_at).map((p) => <option key={p.id} value={p.id}>{p.project_code} · {p.name}</option>)}</Select>
          <Select aria-label="Industry" value={v.industry} onChange={(e) => set('industry', e.target.value)}><option value="">Any industry</option>{[...new Set((projects.data ?? []).map((p) => p.category ?? 'Other / unassigned industry'))].sort().map((s) => <option key={s}>{s}</option>)}</Select>
          <Select aria-label="Project status" value={v.status} onChange={(e) => set('status', e.target.value)}><option value="">Any project status</option>{PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select aria-label="Health" value={v.health} onChange={(e) => set('health', e.target.value)}><option value="">Any health</option>{HEALTHS.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select aria-label="Owner" value={v.owner} onChange={(e) => set('owner', e.target.value)}><option value="">Any owner</option>{owners.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select aria-label="Module status" value={v.mstatus} onChange={(e) => set('mstatus', e.target.value)}><option value="">Any module status</option>{MODULE_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>
          <label className="flex items-center gap-1.5 text-xs text-slate-500">From<Input type="date" value={v.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="flex items-center gap-1.5 text-xs text-slate-500">To<Input type="date" value={v.to} onChange={(e) => set('to', e.target.value)} /></label>
        </div>
        <label className="mt-2 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={!!v.mine} onChange={(e) => set('mine', e.target.checked ? '1' : '')} />My assigned work only (modules I own)</label>
      </Card>
      {loading ? <Spinner /> : err ? <ErrorBox error={err} /> : (
        <Gantt key={`${v.project}-${v.mine}`} projects={projs} modules={mods.filter((m) => ids.has(m.project_id))} milestones={(milestones.data ?? []).filter((m) => ids.has(m.project_id))}
          items={(items.data ?? []).filter((i) => ids.has(i.project_id) && (!v.mine || i.assigned_to === profile?.id))} canEditProject={canP} canEditModule={canM}
          defaultZoom={v.project ? 'week' : 'month'} title={v.project ? 'project-gantt' : 'portfolio-gantt'} />)}
    </>
  )
}
export default function GanttPage() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

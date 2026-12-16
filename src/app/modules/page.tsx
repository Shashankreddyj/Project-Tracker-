'use client'
import Link from 'next/link'
import { Suspense, useMemo, useState } from 'react'
import { Download, Search } from 'lucide-react'
import { useModules, useProjects } from '@/lib/data'
import { Pager, useUrlFilters } from '@/components/Filters'
import { Badge, Button, Card, Empty, ErrorBox, Input, PageHeader, ProgressBar, Select, Spinner } from '@/components/ui'
import { exportRows, fmtDate, MODULE_STATUSES, variance } from '@/lib/utils'

const PAGE = 20
function Inner() {
  const mods = useModules(); const projects = useProjects()
  const { values: v, set } = useUrlFilters(['q', 'status', 'project', 'owner', 'flag'])
  const [page, setPage] = useState(1)
  const rows = useMemo(() => {
    const q = v.q.toLowerCase()
    return (mods.data ?? []).filter((m) => !m.archived_at &&
      (!q || `${m.name} ${m.module_code} ${m.project_name} ${m.category ?? ''}`.toLowerCase().includes(q)) &&
      (!v.status || m.status === v.status) && (!v.project || m.project_id === v.project) && (!v.owner || m.owner_name === v.owner) &&
      (v.flag !== 'overdue' || m.is_overdue) && (v.flag !== 'due' || m.due_soon) && (v.flag !== 'stale' || m.update_overdue))
  }, [mods.data, v])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)); const cur = Math.min(page, pages)
  const owners = [...new Set((mods.data ?? []).map((m) => m.owner_name).filter(Boolean))] as string[]
  const onF = (k: string) => (e: { target: { value: string } }) => { set(k, e.target.value); setPage(1) }
  const exp = (kind: 'csv' | 'xlsx') => exportRows('modules', rows.map((m) => ({ Project: m.project_code, Code: m.module_code, Module: m.name, Owner: m.owner_name, Status: m.status, 'Progress %': m.progress_percent,
    'Baseline start': m.baseline_start, 'Baseline end': m.baseline_end, 'Forecast start': m.forecast_start, 'Forecast end': m.forecast_end, 'Variance (days)': m.variance_days, Blocker: m.blocker_reason, 'Latest update': m.latest_update })), kind)
  return (
    <>
      <PageHeader title="Modules" subtitle="All modules across the projects you can access"
        actions={<><Button variant="secondary" size="sm" onClick={() => exp('csv')}><Download className="h-4 w-4" />CSV</Button><Button variant="secondary" size="sm" onClick={() => exp('xlsx')}><Download className="h-4 w-4" />Excel</Button></>} />
      <Card pad={false}>
        <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input aria-label="Search modules" placeholder="Search module, project, category…" className="pl-9" value={v.q} onChange={onF('q')} /></div>
          <Select aria-label="Project" value={v.project} onChange={onF('project')}><option value="">All projects</option>{(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.project_code} · {p.name}</option>)}</Select>
          <Select aria-label="Status" value={v.status} onChange={onF('status')}><option value="">All statuses</option>{MODULE_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select aria-label="Owner" value={v.owner} onChange={onF('owner')}><option value="">All owners</option>{owners.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select aria-label="Flag" value={v.flag} onChange={onF('flag')}><option value="">Any schedule state</option><option value="overdue">Overdue</option><option value="due">Due soon</option><option value="stale">Update overdue</option></Select>
        </div>
        {mods.isLoading ? <Spinner /> : mods.error ? <div className="p-4"><ErrorBox error={mods.error} /></div> : rows.length === 0 ? <Empty text="No modules match these filters." /> : (
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>Project</th><th>Module</th><th>Owner</th><th>Status</th><th>Progress</th><th>Baseline</th><th>Forecast</th><th>Variance</th><th>Flags</th></tr></thead>
            <tbody>{rows.slice((cur - 1) * PAGE, cur * PAGE).map((m) => (
              <tr key={m.id}>
                <td><Link href={`/project/?id=${m.project_id}`} className="text-indigo-700">{m.project_code}</Link></td>
                <td className="max-w-72"><Link href={`/module/?id=${m.id}`} className="block truncate font-medium hover:underline">{m.module_code} · {m.name}</Link>{m.category && <span className="text-xs text-slate-400">{m.category}</span>}</td>
                <td>{m.owner_name ?? '—'}</td><td><Badge value={m.status} /></td><td className="min-w-32"><ProgressBar value={m.progress_percent} /></td>
                <td className="whitespace-nowrap text-xs">{fmtDate(m.baseline_start)} → {fmtDate(m.baseline_end)}</td>
                <td className="whitespace-nowrap text-xs">{fmtDate(m.forecast_start)} → {fmtDate(m.forecast_end)}</td>
                <td className={m.variance_days && m.variance_days > 0 ? 'font-medium text-red-600' : ''}>{variance(m.variance_days)}</td>
                <td className="space-x-1">{m.is_overdue && <Badge value="Overdue" className="!bg-red-50 !text-red-700" />}{m.due_soon && <Badge value="Due soon" className="!bg-amber-50 !text-amber-800" />}{m.update_overdue && <Badge value="Update overdue" className="!bg-slate-100" />}</td>
              </tr>))}</tbody></table></div>)}
        <Pager page={cur} pages={pages} onPage={setPage} total={rows.length} />
      </Card>
    </>
  )
}
export default function ModulesPage() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

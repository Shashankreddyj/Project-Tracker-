'use client'
import Link from 'next/link'
import { Suspense, useMemo, useState } from 'react'
import { Download, Plus, Search } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useProjects } from '@/lib/data'
import { Pager, useUrlFilters } from '@/components/Filters'
import { ProjectFormModal } from '@/components/forms'
import { Badge, Button, Card, Empty, ErrorBox, Input, PageHeader, ProgressBar, Select, Spinner } from '@/components/ui'
import { exportRows, fmtDate, HEALTHS, PROJECT_STATUSES, variance } from '@/lib/utils'

const PAGE = 15
function Inner() {
  const { anyPM } = useAuth()
  const { data, isLoading, error } = useProjects()
  const { values: v, set } = useUrlFilters(['q', 'status', 'health', 'category', 'owner', 'archived', 'from', 'to'])
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 }>({ k: 'project_code', dir: 1 })
  const [open, setOpen] = useState(false)

  const rows = useMemo(() => {
    const q = v.q.toLowerCase()
    const r = (data ?? []).filter((p) =>
      (v.archived ? !!p.archived_at : !p.archived_at) &&
      (!q || `${p.project_code} ${p.name} ${p.client_or_unit ?? ''}`.toLowerCase().includes(q)) &&
      (!v.status || p.lifecycle_status === v.status) && (!v.health || p.health === v.health) &&
      (!v.category || p.category === v.category) && (!v.owner || p.owner_name === v.owner) &&
      (!v.from || (p.forecast_end ?? '9999') >= v.from) && (!v.to || (p.baseline_start ?? '0000') <= v.to))
    const key = sort.k as keyof (typeof r)[number]
    return [...r].sort((a, b) => ((a[key] ?? '') > (b[key] ?? '') ? 1 : (a[key] ?? '') < (b[key] ?? '') ? -1 : 0) * sort.dir)
  }, [data, v, sort])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const cur = Math.min(page, pages)
  const owners = [...new Set((data ?? []).map((p) => p.owner_name).filter(Boolean))] as string[]
  const cats = [...new Set((data ?? []).map((p) => p.category).filter(Boolean))] as string[]
  const th = (k: string, label: string) => (
    <th><button onClick={() => setSort((s) => ({ k, dir: s.k === k ? (-s.dir as 1 | -1) : 1 }))} aria-label={`Sort by ${label}`}>{label}{sort.k === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</button></th>)
  const exp = (kind: 'csv' | 'xlsx') => exportRows('projects', rows.map((p) => ({ Code: p.project_code, Name: p.name, 'Client/Unit': p.client_or_unit, Owner: p.owner_name, Status: p.lifecycle_status, Health: p.health,
    'Baseline start': p.baseline_start, 'Baseline end': p.baseline_end, 'Forecast end': p.forecast_end, 'Variance (days)': p.variance_days, 'Progress %': p.progress, Modules: p.module_count })), kind)
  const onF = (k: string) => (e: { target: { value: string } }) => { set(k, e.target.value); setPage(1) }

  return (
    <>
      <PageHeader title="Projects" subtitle="Master project register"
        actions={<>
          <Button variant="secondary" size="sm" onClick={() => exp('csv')}><Download className="h-4 w-4" />CSV</Button>
          <Button variant="secondary" size="sm" onClick={() => exp('xlsx')}><Download className="h-4 w-4" />Excel</Button>
          {anyPM && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New project</Button>}</>} />
      <Card pad={false}>
        <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input aria-label="Search projects" placeholder="Search code, name, client…" className="pl-9" value={v.q} onChange={onF('q')} /></div>
          <Select aria-label="Status" value={v.status} onChange={onF('status')}><option value="">All statuses</option>{PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select aria-label="Health" value={v.health} onChange={onF('health')}><option value="">All health</option>{HEALTHS.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select aria-label="Category" value={v.category} onChange={onF('category')}><option value="">All categories</option>{cats.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select aria-label="Owner" value={v.owner} onChange={onF('owner')}><option value="">All owners</option>{owners.map((s) => <option key={s}>{s}</option>)}</Select>
          <label className="flex items-center gap-1.5 text-xs text-slate-500">From<Input type="date" value={v.from} onChange={onF('from')} aria-label="Date range from" /></label>
          <label className="flex items-center gap-1.5 text-xs text-slate-500">To<Input type="date" value={v.to} onChange={onF('to')} aria-label="Date range to" /></label>
          <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={!!v.archived} onChange={(e) => { set('archived', e.target.checked ? '1' : ''); setPage(1) }} />Show archived</label>
        </div>
        {isLoading ? <Spinner /> : error ? <div className="p-4"><ErrorBox error={error} /></div> : rows.length === 0 ? <Empty text="No projects match these filters." /> : (
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr>{th('project_code', 'Code')}{th('name', 'Project')}<th>Client / unit</th>{th('owner_name', 'Owner')}{th('lifecycle_status', 'Status')}{th('health', 'Health')}{th('baseline_start', 'Start')}{th('baseline_end', 'Baseline end')}{th('forecast_end', 'Forecast end')}<th>Variance</th>{th('progress', 'Progress')}{th('last_update_at', 'Last update')}</tr></thead>
            <tbody>{rows.slice((cur - 1) * PAGE, cur * PAGE).map((p) => (
              <tr key={p.id}>
                <td className="font-medium text-indigo-700"><Link href={`/project/?id=${p.id}`}>{p.project_code}</Link></td>
                <td className="max-w-64"><Link href={`/project/?id=${p.id}`} className="block truncate font-medium hover:underline">{p.name}</Link><span className="text-xs text-slate-400">{p.module_count} modules</span></td>
                <td>{p.client_or_unit ?? '—'}</td><td>{p.owner_name ?? '—'}</td>
                <td><Badge value={p.lifecycle_status} /></td><td><Badge value={p.health} /></td>
                <td>{fmtDate(p.baseline_start)}</td><td>{fmtDate(p.baseline_end)}</td><td>{fmtDate(p.forecast_end)}</td>
                <td className={p.variance_days && p.variance_days > 0 ? 'font-medium text-red-600' : ''}>{variance(p.variance_days)}</td>
                <td className="min-w-32"><ProgressBar value={p.progress} /></td>
                <td className="whitespace-nowrap text-xs">{p.update_overdue ? <Badge value="Update overdue" className="!bg-amber-50 !text-amber-800" /> : fmtDate(p.last_update_at)}</td>
              </tr>))}</tbody></table></div>)}
        <Pager page={cur} pages={pages} onPage={setPage} total={rows.length} />
      </Card>
      <ProjectFormModal open={open} onClose={() => setOpen(false)} />
    </>
  )
}
export default function ProjectsPage() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

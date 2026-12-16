'use client'
import { Suspense, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Printer } from 'lucide-react'
import { useItems, useModules, useProjects } from '@/lib/data'
import { must, supabase } from '@/lib/supabase'
import { useUrlFilters } from '@/components/Filters'
import { Button, Card, Empty, PageHeader, Select, Spinner } from '@/components/ui'
import { cn, exportRows, fmtDate, today, variance } from '@/lib/utils'

type Row = Record<string, string | number | null>
const REPORTS = [
  { id: 'portfolio', label: 'Portfolio summary', group: 'Schedule & progress' },
  { id: 'modules', label: 'Module register', group: 'Schedule & progress' },
  { id: 'overdue', label: 'Overdue modules', group: 'Schedule & progress' },
  { id: 'upcoming', label: 'Upcoming deadlines', group: 'Schedule & progress' },
  { id: 'variance', label: 'Baseline vs forecast variance', group: 'Schedule & progress' },
  { id: 'ba', label: 'Pending BA review', group: 'Development & review' },
  { id: 'cons', label: 'Pending consultant review', group: 'Development & review' },
  { id: 'client', label: 'Pending client review', group: 'Development & review' },
  { id: 'rework', label: 'Changes requested / rework', group: 'Development & review' },
  { id: 'ready', label: 'Ready for deployment', group: 'Development & review' },
  { id: 'deploy', label: 'Deployment register', group: 'Development & review' },
  { id: 'ageing', label: 'Review ageing', group: 'Development & review' },
  { id: 'changes', label: 'Project change register', group: 'Development & review' },
]

function Inner() {
  const { values: v, set } = useUrlFilters(['r', 'project', 'window'])
  const rid = v.r || 'portfolio'
  const projects = useProjects(); const modules = useModules(); const items = useItems()
  const deployments = useQuery({ queryKey: ['deployments-all'], enabled: rid === 'deploy', queryFn: async () => must(await supabase.from('deployments').select('*').order('deployed_at', { ascending: false }).limit(2000)) as { item_id: string; project_id: string; environment: string; release_build: string | null; result: string; deployed_at: string; notes: string | null; override_reason: string | null }[] })
  const [wait, setWait] = useState(false)
  void wait; void setWait

  const rows: Row[] = useMemo(() => {
    const ps = (projects.data ?? []).filter((p) => !p.archived_at && (!v.project || p.id === v.project))
    const pid = new Set(ps.map((p) => p.id))
    const ms = (modules.data ?? []).filter((m) => !m.archived_at && pid.has(m.project_id))
    const its = (items.data ?? []).filter((i) => pid.has(i.project_id))
    const win = Number(v.window || 30); const t = today()
    const mrow = (m: (typeof ms)[number]): Row => ({ Project: m.project_code, Module: `${m.module_code} · ${m.name}`, Owner: m.owner_name, Status: m.status, 'Progress %': m.progress_percent, 'Baseline end': fmtDate(m.baseline_end), 'Forecast end': fmtDate(m.forecast_end), Variance: variance(m.variance_days) })
    const irow = (i: (typeof its)[number]): Row => ({ Project: i.project_code, 'S.No': i.seq, Module: i.module_name, Description: i.description, Priority: i.priority, 'Assigned to': i.assigned_to_name, 'Dev status': i.dev_status, 'BA': i.ba_status, Consultant: i.consultant_status, Client: i.client_status, Deployment: i.deployment_status, Closure: i.closure_status, Cycle: i.review_cycle })
    switch (rid) {
      case 'portfolio': return ps.map((p) => ({ Code: p.project_code, Project: p.name, Owner: p.owner_name, Status: p.lifecycle_status, Health: p.health, Modules: p.module_count, 'Progress %': p.progress, 'Baseline end': fmtDate(p.baseline_end), 'Forecast end': fmtDate(p.forecast_end), Variance: variance(p.variance_days), Overdue: p.overdue_count, Blocked: p.blocked_count }))
      case 'modules': return ms.map(mrow)
      case 'overdue': return ms.filter((m) => m.is_overdue).map(mrow)
      case 'upcoming': return ms.filter((m) => m.status !== 'Completed' && m.forecast_end && m.forecast_end >= t && (new Date(m.forecast_end).getTime() - Date.now()) / 864e5 <= win).sort((a, b) => (a.forecast_end! > b.forecast_end! ? 1 : -1)).map(mrow)
      case 'variance': return ms.filter((m) => (m.variance_days ?? 0) !== 0).sort((a, b) => (b.variance_days ?? 0) - (a.variance_days ?? 0)).map(mrow)
      case 'ba': return its.filter((i) => i.dev_status === 'Development Completed' && ['Pending Review', 'In Review'].includes(i.ba_status)).map((i) => ({ ...irow(i), 'Waiting (days)': i.ba_age_days }))
      case 'cons': return its.filter((i) => ['Pending Review', 'In Review'].includes(i.consultant_status)).map((i) => ({ ...irow(i), 'Waiting (days)': i.consultant_age_days }))
      case 'client': return its.filter((i) => ['Pending Review', 'In Review'].includes(i.client_status)).map((i) => ({ ...irow(i), 'Waiting (days)': i.client_age_days }))
      case 'rework': return its.filter((i) => i.dev_status === 'Rework Required').map(irow)
      case 'ready': return its.filter((i) => i.approvals_satisfied && i.dev_status === 'Development Completed' && i.deployment_status !== 'Deployed to Production' && i.closure_status !== 'Closed').map(irow)
      case 'deploy': return (deployments.data ?? []).filter((d) => pid.has(d.project_id)).map((d) => { const i = its.find((x) => x.id === d.item_id); return { Project: i?.project_code ?? '', 'S.No': i?.seq ?? null, Item: i?.description ?? '', Environment: d.environment, 'Release / build': d.release_build, Result: d.result, 'Deployed at': d.deployed_at.slice(0, 16).replace('T', ' '), Notes: d.notes, Override: d.override_reason } })
      case 'ageing': return its.filter((i) => ['Pending Review', 'In Review'].some((s) => [i.ba_status, i.consultant_status, i.client_status].includes(s))).map((i) => ({ Project: i.project_code, 'S.No': i.seq, Description: i.description, 'BA waiting (d)': ['Pending Review', 'In Review'].includes(i.ba_status) ? i.ba_age_days : null, 'Consultant waiting (d)': ['Pending Review', 'In Review'].includes(i.consultant_status) ? i.consultant_age_days : null, 'Client waiting (d)': ['Pending Review', 'In Review'].includes(i.client_status) ? i.client_age_days : null, Cycle: i.review_cycle }))
      case 'changes': return its.map(irow)
      default: return []
    }
  }, [rid, v.project, v.window, projects.data, modules.data, items.data, deployments.data])

  const cols = rows[0] ? Object.keys(rows[0]) : []
  const cur = REPORTS.find((r) => r.id === rid)!
  const loading = projects.isLoading || modules.isLoading || items.isLoading || (rid === 'deploy' && deployments.isLoading)
  const groups = [...new Set(REPORTS.map((r) => r.group))]
  return (
    <>
      <PageHeader title="Reports & exports" subtitle="Reports respect your project access; exports contain only the rows you can see."
        actions={<><Button variant="secondary" size="sm" onClick={() => exportRows(cur.id, rows, 'csv')} disabled={!rows.length}><Download className="h-4 w-4" />CSV</Button><Button variant="secondary" size="sm" onClick={() => exportRows(cur.id, rows, 'xlsx')} disabled={!rows.length}><Download className="h-4 w-4" />Excel</Button><Button variant="secondary" size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" />Print / PDF</Button></>} />
      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <nav className="no-print space-y-4" aria-label="Reports">{groups.map((g) => (
          <div key={g}><p className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{g}</p>
            {REPORTS.filter((r) => r.group === g).map((r) => <button key={r.id} onClick={() => set('r', r.id)} className={cn('block w-full rounded-lg px-3 py-2 text-left text-sm', rid === r.id ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-600 hover:bg-slate-100')}>{r.label}</button>)}</div>))}</nav>
        <Card title={cur.label} pad={false} actions={<div className="no-print flex gap-2">
          <Select aria-label="Project" value={v.project} onChange={(e) => set('project', e.target.value)} className="!w-56 !py-1.5 text-xs"><option value="">All my projects</option>{(projects.data ?? []).filter((p) => !p.archived_at).map((p) => <option key={p.id} value={p.id}>{p.project_code} · {p.name}</option>)}</Select>
          {rid === 'upcoming' && <Select aria-label="Window" value={v.window || '30'} onChange={(e) => set('window', e.target.value)} className="!w-32 !py-1.5 text-xs"><option value="7">Next 7 days</option><option value="14">Next 14 days</option><option value="30">Next 30 days</option></Select>}</div>}>
          {loading ? <Spinner /> : rows.length === 0 ? <Empty text="No records for this report." /> : (
            <div className="overflow-x-auto"><table className="tbl"><thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c} className="max-w-64">{r[c] ?? '—'}</td>)}</tr>)}</tbody></table></div>)}
          {rows.length > 0 && <p className="px-4 py-2 text-xs text-slate-400">{rows.length} rows · generated {new Date().toLocaleString()}</p>}
        </Card>
      </div>
    </>
  )
}
export default function ReportsPage() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

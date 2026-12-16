'use client'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Download, Search } from 'lucide-react'
import type { DevItemRow } from '@/lib/types'
import { Pager, useUrlFilters } from './Filters'
import { Badge, Button, Card, Empty, Input, ProgressBar, Select } from './ui'
import { CLOSURE_STATUSES, DEPLOY_STATUSES, DEV_STATUSES, exportRows, fmtDate, PRIORITIES, REVIEW_STATUSES } from '@/lib/utils'

const PAGE = 20
/** Development & Review register (screenshot columns + BA/Client review columns). Used per-project and portfolio-wide. */
export function ItemTable({ items, showProject, meId }: { items: DevItemRow[]; showProject?: boolean; meId?: string }) {
  const { values: v, set } = useUrlFilters(['q', 'dev', 'ba', 'cons', 'client', 'deploy', 'prio', 'assignee', 'due', 'closure'])
  const [page, setPage] = useState(1)
  const rows = useMemo(() => {
    const q = v.q.toLowerCase(); const t = new Date().toISOString().slice(0, 10)
    return items.filter((i) => (!q || `${i.description} ${i.module_name} ${i.project_code}`.toLowerCase().includes(q)) &&
      (!v.dev || i.dev_status === v.dev) && (!v.ba || i.ba_status === v.ba) && (!v.cons || i.consultant_status === v.cons) && (!v.client || i.client_status === v.client) &&
      (!v.deploy || i.deployment_status === v.deploy) && (!v.prio || i.priority === v.prio) && (!v.closure || i.closure_status === v.closure) &&
      (!v.assignee || (v.assignee === 'me' ? i.assigned_to === meId : i.assigned_to_name === v.assignee)) &&
      (v.due !== 'overdue' || (!!i.estimated_delivery && i.estimated_delivery < t && !['Development Completed', 'Cancelled'].includes(i.dev_status) && i.closure_status !== 'Closed')))
  }, [items, v, meId])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)); const cur = Math.min(page, pages)
  const people = [...new Set(items.map((i) => i.assigned_to_name).filter(Boolean))] as string[]
  const onF = (k: string) => (e: { target: { value: string } }) => { set(k, e.target.value); setPage(1) }
  const sel = (k: string, label: string, opts: string[]) => <Select aria-label={label} value={v[k]} onChange={onF(k)}><option value="">{label}</option>{opts.map((o) => <option key={o}>{o}</option>)}</Select>
  const exp = (kind: 'csv' | 'xlsx') => exportRows('development-review-register', rows.map((i) => ({ 'S. No.': i.seq, Project: i.project_code, Module: i.module_name, 'Added By': i.added_by_name, Description: i.description,
    Priority: i.priority, Type: i.item_type, 'Date Created': i.created_at?.slice(0, 10), 'Estimated Delivery': i.estimated_delivery, 'Dev Hours': i.dev_hours, 'Dev Status': i.dev_status,
    'BA Status': i.ba_status, 'Consultant Status': i.consultant_status, 'Client Status': i.client_status, 'Is Deployed': i.is_deployed ? 'Yes' : 'No', Deployment: i.deployment_status, Closure: i.closure_status,
    '% Completed': i.percent_completed, 'Assigned To': i.assigned_to_name })), kind)
  return (
    <Card pad={false} title="Development & Review register" actions={<div className="flex gap-2"><Button variant="secondary" size="sm" onClick={() => exp('csv')}><Download className="h-4 w-4" />CSV</Button><Button variant="secondary" size="sm" onClick={() => exp('xlsx')}><Download className="h-4 w-4" />Excel</Button></div>}>
      <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="relative lg:col-span-2"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input aria-label="Search items" placeholder="Search description, module…" className="pl-9" value={v.q} onChange={onF('q')} /></div>
        {sel('dev', 'Dev status', DEV_STATUSES)}{sel('ba', 'BA status', REVIEW_STATUSES)}{sel('cons', 'Consultant status', REVIEW_STATUSES)}{sel('client', 'Client status', REVIEW_STATUSES)}
        {sel('deploy', 'Deployment', DEPLOY_STATUSES)}{sel('prio', 'Priority', PRIORITIES)}{sel('closure', 'Closure', CLOSURE_STATUSES)}
        <Select aria-label="Assigned to" value={v.assignee} onChange={onF('assignee')}><option value="">Assigned to</option>{meId && <option value="me">Me</option>}{people.map((p) => <option key={p}>{p}</option>)}</Select>
        <Select aria-label="Due" value={v.due} onChange={onF('due')}><option value="">Any due date</option><option value="overdue">Past estimated delivery</option></Select>
      </div>
      {rows.length === 0 ? <Empty text="No development items match." /> : (
        <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>S.No</th>{showProject && <th>Project</th>}<th>Module</th><th>Description</th><th>Priority</th><th>Type</th><th>Est. delivery</th><th>Hrs</th><th>Dev</th><th>BA</th><th>Consultant</th><th>Client</th><th>Deployed</th><th>% Done</th><th>Assigned to</th><th>Added by</th></tr></thead>
          <tbody>{rows.slice((cur - 1) * PAGE, cur * PAGE).map((i) => (
            <tr key={i.id}>
              <td className="font-medium"><Link href={`/item/?id=${i.id}`} className="text-indigo-700">#{i.seq}</Link></td>
              {showProject && <td><Link href={`/project/?id=${i.project_id}`} className="text-indigo-700">{i.project_code}</Link></td>}
              <td>{i.module_name}</td><td className="max-w-72"><Link href={`/item/?id=${i.id}`} className="line-clamp-2 hover:underline">{i.description}</Link></td>
              <td><Badge value={i.priority} /></td><td className="whitespace-nowrap">{i.item_type}</td><td className="whitespace-nowrap">{fmtDate(i.estimated_delivery)}</td><td>{i.dev_hours ?? '—'}</td>
              <td><Badge value={i.dev_status} /></td><td><Badge value={i.ba_status} /></td><td><Badge value={i.consultant_status} /></td><td><Badge value={i.client_status} /></td>
              <td>{i.is_deployed ? <Badge value={i.deployment_status} /> : <span className="text-xs text-slate-400">{i.deployment_status === 'Not Deployed' ? 'No' : i.deployment_status}</span>}</td>
              <td className="min-w-28"><ProgressBar value={i.percent_completed} /></td><td>{i.assigned_to_name ?? '—'}</td><td>{i.added_by_name ?? '—'}</td>
            </tr>))}</tbody></table></div>)}
      <Pager page={cur} pages={pages} onPage={setPage} total={rows.length} />
    </Card>
  )
}

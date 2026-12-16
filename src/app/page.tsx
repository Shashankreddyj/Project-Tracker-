'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, CalendarClock, ClipboardCheck } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useItems, useModules, useProjects } from '@/lib/data'
import { Badge, Card, Empty, ErrorBox, PageHeader, ProgressBar, Select, Spinner, Stat } from '@/components/ui'
import { fmtDate, HEALTHS, MODULE_STATUSES } from '@/lib/utils'

const HEALTH_COLOR: Record<string, string> = { 'On Track': '#10b981', 'At Risk': '#f59e0b', 'Off Track': '#ef4444', Blocked: '#7f1d1d' }
const STATUS_COLOR: Record<string, string> = { 'Not Started': '#94a3b8', 'In Progress': '#3b82f6', Blocked: '#ef4444', 'In Review': '#8b5cf6', Completed: '#10b981', 'On Hold': '#f59e0b' }

export default function Dashboard() {
  const router = useRouter()
  const { profile, memberships } = useAuth()
  const projects = useProjects(); const modules = useModules(); const items = useItems()
  const [window, setWindow] = useState('14')
  const [category, setCategory] = useState('')

  const active = useMemo(() => (projects.data ?? []).filter((p) => !p.archived_at && (!category || p.category === category)), [projects.data, category])
  const ids = useMemo(() => new Set(active.map((p) => p.id)), [active])
  const mods = useMemo(() => (modules.data ?? []).filter((m) => !m.archived_at && ids.has(m.project_id)), [modules.data, ids])
  const count = (s: string) => active.filter((p) => p.lifecycle_status === s).length
  const healthData = HEALTHS.map((h) => ({ name: h, value: active.filter((p) => p.health === h).length }))
  const statusData = MODULE_STATUSES.map((s) => ({ name: s, value: mods.filter((m) => m.status === s).length }))
  const overdue = mods.filter((m) => m.is_overdue)
  const upcoming = mods.filter((m) => m.status !== 'Completed' && m.forecast_end && m.forecast_end >= new Date().toISOString().slice(0, 10)
    && (new Date(m.forecast_end).getTime() - Date.now()) / 864e5 <= Number(window)).sort((a, b) => (a.forecast_end! > b.forecast_end! ? 1 : -1))
  const myRoles = new Set(memberships.map((m) => `${m.project_id}:${m.role}`))
  const myReviews = (items.data ?? []).filter((i) =>
    (myRoles.has(`${i.project_id}:business_analyst`) && ['Pending Review', 'In Review'].includes(i.ba_status)) ||
    (myRoles.has(`${i.project_id}:consultant`) && ['Pending Review', 'In Review'].includes(i.consultant_status)))
  const myWork = (items.data ?? []).filter((i) => i.assigned_to === profile?.id && !['Closed'].includes(i.closure_status) && !['Cancelled'].includes(i.dev_status))
  const categories = [...new Set((projects.data ?? []).map((p) => p.category).filter(Boolean))] as string[]

  if (projects.isLoading) return <Spinner />
  if (projects.error) return <ErrorBox error={projects.error} />
  if (!projects.data?.length) return (
    <>
      <PageHeader title="Portfolio dashboard" />
      <Card><Empty text="You have no projects yet. Access is granted per project: ask an administrator to add you to a project, or create one if you are a project manager.">
        <Link href="/projects" className="mt-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white">Go to projects</Link></Empty></Card>
    </>
  )

  return (
    <>
      <PageHeader title="Portfolio dashboard" subtitle={`${active.length} projects · ${mods.length} modules in your authorised scope`}
        actions={<Select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="w-48"><option value="">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</Select>} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="In progress" value={count('In Progress')} onClick={() => router.push('/projects/?status=In Progress')} />
        <Stat label="Planned" value={count('Planned')} onClick={() => router.push('/projects/?status=Planned')} />
        <Stat label="On hold" value={count('On Hold')} onClick={() => router.push('/projects/?status=On Hold')} />
        <Stat label="Completed" value={count('Completed')} onClick={() => router.push('/projects/?status=Completed')} />
      </div>
      <div className="mb-5 grid gap-4 lg:grid-cols-3">
        <Card title="Project health" className="lg:col-span-1">
          <p className="mb-1 text-xs text-slate-400">Click a segment to list those projects</p>
          <div className="h-56"><ResponsiveContainer>
            <PieChart><Pie data={healthData.filter((d) => d.value)} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}
              onClick={(d) => router.push(`/projects/?health=${encodeURIComponent(d.name as string)}`)} cursor="pointer" label={(d) => `${d.name}: ${d.value}`}>
              {healthData.filter((d) => d.value).map((d) => <Cell key={d.name} fill={HEALTH_COLOR[d.name]} />)}</Pie><Tooltip /></PieChart>
          </ResponsiveContainer></div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{healthData.map((d) => <li key={d.name} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: HEALTH_COLOR[d.name] }} />{d.name} {d.value}</li>)}</ul>
        </Card>
        <Card title="Module status" className="lg:col-span-2">
          <p className="mb-1 text-xs text-slate-400">Click a bar to list those modules</p>
          <div className="h-60"><ResponsiveContainer>
            <BarChart data={statusData} margin={{ left: -20 }}><XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip />
              <Bar dataKey="value" radius={[6, 6, 0, 0]} cursor="pointer" onClick={(d) => router.push(`/modules/?status=${encodeURIComponent((d as unknown as { name: string }).name)}`)}>
                {statusData.map((d) => <Cell key={d.name} fill={STATUS_COLOR[d.name]} />)}</Bar></BarChart>
          </ResponsiveContainer></div>
        </Card>
      </div>
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-red-500" />Overdue modules ({overdue.length})</span>} pad={false}>
          {overdue.length === 0 ? <Empty text="Nothing overdue." /> : (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">{overdue.slice(0, 30).map((m) => (
              <li key={m.id}><Link href={`/module/?id=${m.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50">
                <span className="min-w-0"><span className="block truncate font-medium">{m.name}</span><span className="text-xs text-slate-500">{m.project_code} · {m.owner_name ?? 'No owner'}</span></span>
                <span className="shrink-0 text-right text-xs"><span className="font-medium text-red-600">due {fmtDate(m.forecast_end)}</span><br /><Badge value={m.status} /></span></Link></li>))}</ul>)}
        </Card>
        <Card title={<span className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-amber-500" />Upcoming deadlines ({upcoming.length})</span>}
          actions={<Select aria-label="Window" value={window} onChange={(e) => setWindow(e.target.value)} className="w-32 !py-1 text-xs"><option value="7">Next 7 days</option><option value="14">Next 14 days</option><option value="30">Next 30 days</option></Select>} pad={false}>
          {upcoming.length === 0 ? <Empty text="No deadlines in this window." /> : (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">{upcoming.slice(0, 30).map((m) => (
              <li key={m.id}><Link href={`/module/?id=${m.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50">
                <span className="min-w-0"><span className="block truncate font-medium">{m.name}</span><span className="text-xs text-slate-500">{m.project_code} · {m.owner_name ?? 'No owner'}</span></span>
                <span className="shrink-0 text-xs text-slate-600">{fmtDate(m.forecast_end)}</span></Link></li>))}</ul>)}
        </Card>
      </div>
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-violet-500" />Needs my action</span>} pad={false}>
          {myReviews.length + myWork.length === 0 ? <Empty text="No assigned items or pending reviews." /> : (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {myReviews.map((i) => <li key={'r' + i.id}><Link href={`/item/?id=${i.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50"><span className="truncate">#{i.seq} {i.description}</span><Badge value="Review needed" className="!bg-violet-50 !text-violet-700" /></Link></li>)}
              {myWork.map((i) => <li key={'w' + i.id}><Link href={`/item/?id=${i.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50"><span className="truncate">#{i.seq} {i.description}</span><Badge value={i.dev_status} /></Link></li>)}
            </ul>)}
        </Card>
        <Card title="Project progress (weighted roll-up of module progress)" pad={false}>
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">{active.filter((p) => !['Cancelled'].includes(p.lifecycle_status)).slice(0, 40).map((p) => (
            <li key={p.id} className="px-4 py-2.5"><Link href={`/project/?id=${p.id}`} className="mb-1 flex items-center justify-between gap-2 text-sm"><span className="truncate font-medium">{p.project_code} · {p.name}</span><Badge value={p.health} /></Link><ProgressBar value={p.progress} /></li>))}</ul>
        </Card>
      </div>
    </>
  )
}

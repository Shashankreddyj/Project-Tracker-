'use client'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { must, supabase } from '@/lib/supabase'
import { Badge, Card, Empty, ErrorBox, PageHeader, ProgressBar, Spinner } from '@/components/ui'
import { fmtDate } from '@/lib/utils'

export interface ClientProject { id: string; project_code: string; name: string; description: string | null; lifecycle_status: string; baseline_end: string | null; forecast_end: string | null; progress: number | null }

export default function ClientHome() {
  const q = useQuery({ queryKey: ['client-projects'], queryFn: async () => must(await supabase.from('client_projects').select('*').order('project_code')) as ClientProject[] })
  const pending = useQuery({ queryKey: ['client-pending'], queryFn: async () => must(await supabase.from('client_dev_items').select('id, project_id, client_status').in('client_status', ['Pending Review', 'In Review'])) as { id: string; project_id: string }[] })
  return (
    <>
      <PageHeader title="My projects" subtitle="Projects shared with you. You can review items sent for your acceptance." />
      {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : (q.data ?? []).length === 0 ? <Card><Empty text="No projects have been shared with you yet." /></Card> : (
        <div className="grid gap-4 md:grid-cols-2">{(q.data ?? []).map((p) => {
          const n = (pending.data ?? []).filter((i) => i.project_id === p.id).length
          return (
            <Link key={p.id} href={`/client/project/?id=${p.id}`} className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:ring-indigo-300">
              <div className="flex items-start justify-between gap-2"><div><p className="text-xs text-slate-500">{p.project_code}</p><h2 className="font-semibold">{p.name}</h2></div><Badge value={p.lifecycle_status} /></div>
              <div className="mt-4"><ProgressBar value={p.progress} /></div>
              <p className="mt-3 text-xs text-slate-500">Target {fmtDate(p.baseline_end)} · forecast {fmtDate(p.forecast_end)}</p>
              {n > 0 && <p className="mt-3 rounded-lg bg-violet-50 px-3 py-2 text-sm font-medium text-violet-700">{n} item{n === 1 ? '' : 's'} waiting for your review</p>}
            </Link>)})}</div>)}
    </>
  )
}

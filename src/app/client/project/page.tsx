'use client'
import Link from 'next/link'
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { must, supabase } from '@/lib/supabase'
import type { ClientProject } from '../page'
import { Badge, Card, Empty, ErrorBox, PageHeader, ProgressBar, Spinner } from '@/components/ui'
import { fmtDate } from '@/lib/utils'

export interface ClientItem { id: string; project_id: string; seq: number; module_name: string; description: string; priority: string; item_type: string; created_at: string; estimated_delivery: string | null; percent_completed: number; client_status: string; deployment_status: string; closure_status: string; review_cycle: number }

function Inner() {
  const id = useSearchParams().get('id')
  const p = useQuery({ queryKey: ['client-project', id], enabled: !!id, queryFn: async () => must(await supabase.from('client_projects').select('*').eq('id', id!).maybeSingle()) as ClientProject | null })
  const items = useQuery({ queryKey: ['client-items', id], enabled: !!id, queryFn: async () => must(await supabase.from('client_dev_items').select('*').eq('project_id', id!).order('seq')) as ClientItem[] })
  if (p.isLoading) return <Spinner />
  if (!p.data) return <Empty text="Project not found, or not shared with you." />
  const proj = p.data
  return (
    <>
      <PageHeader title={`${proj.project_code} · ${proj.name}`} subtitle={<span className="flex items-center gap-2"><Badge value={proj.lifecycle_status} />Target {fmtDate(proj.baseline_end)} · forecast {fmtDate(proj.forecast_end)}</span>} />
      <Card className="mb-4"><p className="mb-2 text-sm text-slate-600">{proj.description}</p><ProgressBar value={proj.progress} /></Card>
      <Card title="Items for your review" pad={false}>
        {items.isLoading ? <Spinner /> : items.error ? <ErrorBox error={items.error} /> : (items.data ?? []).length === 0 ? <Empty text="Nothing has been sent to you for review yet." /> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>#</th><th>Module</th><th>Description</th><th>Priority</th><th>Your status</th><th>Deployment</th><th>Closure</th></tr></thead>
            <tbody>{(items.data ?? []).map((i) => <tr key={i.id}><td className="font-medium"><Link className="text-indigo-700" href={`/client/item/?id=${i.id}`}>#{i.seq}</Link></td><td>{i.module_name}</td><td className="max-w-md"><Link href={`/client/item/?id=${i.id}`} className="line-clamp-2 hover:underline">{i.description}</Link></td><td><Badge value={i.priority} /></td><td><Badge value={i.client_status} /></td><td><Badge value={i.deployment_status} /></td><td><Badge value={i.closure_status} /></td></tr>)}</tbody></table></div>)}
      </Card>
    </>
  )
}
export default function Page() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

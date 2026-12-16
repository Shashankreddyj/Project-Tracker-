'use client'
import Link from 'next/link'
import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { friendlyError, must, supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import type { ClientItem } from '../project/page'
import { Attachments, Comments, ReviewHistory } from '@/components/ItemParts'
import { useInvalidate } from '@/components/forms'
import { Badge, Button, Card, Empty, Field, PageHeader, ProgressBar, Select, Spinner, Textarea, errMsg, toast } from '@/components/ui'
import { fmtDate } from '@/lib/utils'

function Inner() {
  const id = useSearchParams().get('id'); const inv = useInvalidate(); const { profile } = useAuth()
  const q = useQuery({ queryKey: ['client-item', id], enabled: !!id, queryFn: async () => must(await supabase.from('client_dev_items').select('*').eq('id', id!).maybeSingle()) as ClientItem | null })
  const [d, setD] = useState('Approved'); const [c, setC] = useState(''); const [busy, setBusy] = useState(false)
  if (q.isLoading) return <Spinner />
  const i = q.data
  if (!i) return <Empty text="Item not found, or not shared with you." />
  const open = ['Pending Review', 'In Review'].includes(i.client_status)
  const needReason = d === 'Changes Requested' || d === 'Rejected'
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true)
    try { must(await supabase.rpc('review_decide', { p_item: i!.id, p_stage: 'client', p_decision: d, p_comments: c.trim() || null })); toast('Your decision was recorded'); setC(''); inv() }
    catch (x) { toast(errMsg(x) || friendlyError({ message: 'Failed' }), 'err') } finally { setBusy(false) }
  }
  return (
    <>
      <PageHeader title={`Item #${i.seq} · ${i.module_name}`} subtitle={<span className="flex items-center gap-2"><Link href={`/client/project/?id=${i.project_id}`} className="text-indigo-600 hover:underline">Back to project</Link><Badge value={i.priority} /><span>{i.item_type}</span></span>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Description"><p className="whitespace-pre-wrap text-sm">{i.description}</p></Card>
          {open && (
            <Card title="Your review">
              <form onSubmit={submit} className="space-y-3">
                <Field label="Decision">{(fid) => <Select id={fid} value={d} onChange={(e) => setD(e.target.value)}><option>In Review</option><option>Approved</option><option>Changes Requested</option><option>Rejected</option></Select>}</Field>
                <Field label={needReason ? 'Reason *' : 'Comments'}>{(fid) => <Textarea id={fid} value={c} onChange={(e) => setC(e.target.value)} required={needReason} maxLength={2000} />}</Field>
                <Button type="submit" loading={busy} variant={needReason ? 'danger' : 'primary'}>Submit decision</Button>
              </form>
            </Card>)}
          <Comments itemId={i.id} internal={false} writable={['client']} />
          <ReviewHistory itemId={i.id} internal={false} />
          <Attachments itemId={i.id} projectId={i.project_id} canUpload clientSide canRemove={() => false} userId={profile?.id} />
        </div>
        <Card title="Status"><dl className="space-y-3 text-sm">
          <div><dt className="text-xs text-slate-500">Your review</dt><dd><Badge value={i.client_status} /></dd></div>
          <div><dt className="text-xs text-slate-500">Development progress</dt><dd><ProgressBar value={i.percent_completed} /></dd></div>
          <div><dt className="text-xs text-slate-500">Deployment</dt><dd><Badge value={i.deployment_status} /></dd></div>
          <div><dt className="text-xs text-slate-500">Closure</dt><dd><Badge value={i.closure_status} /></dd></div>
          <div><dt className="text-xs text-slate-500">Estimated delivery</dt><dd>{fmtDate(i.estimated_delivery)}</dd></div>
          <div><dt className="text-xs text-slate-500">Review cycle</dt><dd>{i.review_cycle}</dd></div></dl></Card>
      </div>
    </>
  )
}
export default function Page() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

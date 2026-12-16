'use client'
import Link from 'next/link'
import { Bell } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useNotifications } from '@/lib/data'
import { supabase } from '@/lib/supabase'
import { useInvalidate } from '@/components/forms'
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner } from '@/components/ui'
import { cn, fmtDateTime } from '@/lib/utils'

export default function NotificationsPage() {
  const q = useNotifications(); const inv = useInvalidate(); const { profile } = useAuth()
  const unread = (q.data ?? []).filter((n) => !n.read_at)
  async function markAll() { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null); inv() }
  async function markOne(id: string) { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id); inv() }
  return (
    <>
      <PageHeader title="Notifications" subtitle="Blockers, schedule slips, assignments, review requests and access changes" actions={unread.length > 0 && <Button variant="secondary" onClick={markAll}>Mark all read ({unread.length})</Button>} />
      <Card pad={false}>
        {q.isLoading ? <Spinner /> : q.error ? <div className="p-4"><ErrorBox error={q.error} /></div> : (q.data ?? []).length === 0 ? <Empty text="You're all caught up." /> : (
          <ul className="divide-y divide-slate-100">{(q.data ?? []).map((n) => {
            const href = n.link && profile?.user_type !== 'client' ? n.link : n.link
            const body = (<><span className="flex items-start gap-3"><Bell className={cn('mt-0.5 h-4 w-4 shrink-0', n.read_at ? 'text-slate-300' : 'text-indigo-600')} /><span><span className={cn('block text-sm', !n.read_at && 'font-semibold')}>{n.title}</span>{n.body && <span className="block text-sm text-slate-600">{n.body}</span>}<span className="text-xs text-slate-400">{fmtDateTime(n.created_at)}</span></span></span></>)
            return <li key={n.id}>{href ? <Link href={href} onClick={() => markOne(n.id)} className="block px-4 py-3 hover:bg-slate-50">{body}</Link> : <button onClick={() => markOne(n.id)} className="block w-full px-4 py-3 text-left hover:bg-slate-50">{body}</button>}</li>
          })}</ul>)}
      </Card>
    </>
  )
}

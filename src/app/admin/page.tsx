'use client'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import { useAudit, useProjects, useSettings } from '@/lib/data'
import { friendlyError, must, supabase } from '@/lib/supabase'
import type { Profile } from '@/lib/types'
import { AuditList } from '@/components/AuditList'
import { useInvalidate } from '@/components/forms'
import { Badge, Button, Card, ErrorBox, Field, Input, PageHeader, Select, Spinner, Tabs, errMsg, toast } from '@/components/ui'
import { fmtDate } from '@/lib/utils'
import Link from 'next/link'

type Tab = 'users' | 'projects' | 'audit' | 'settings'
export default function AdminPage() {
  const { isAdmin, loading } = useAuth(); const router = useRouter()
  const [tab, setTab] = useState<Tab>('users')
  if (loading) return <Spinner />
  if (!isAdmin) { router.replace('/'); return null }
  return (
    <>
      <PageHeader title="Administration" subtitle="Users and access, all projects, the audit log and thresholds" />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: 'users', label: 'Users' }, { id: 'projects', label: 'All projects' }, { id: 'audit', label: 'Audit log' }, { id: 'settings', label: 'Settings' }]} />
      <div className="mt-5">{tab === 'users' ? <Users /> : tab === 'projects' ? <AllProjects /> : tab === 'audit' ? <AuditTab /> : <Settings />}</div>
    </>
  )
}

function Users() {
  const inv = useInvalidate(); const { profile } = useAuth()
  const q = useQuery({ queryKey: ['users'], queryFn: async () => must(await supabase.from('profiles').select('*').order('created_at')) as Profile[] })
  async function save(u: Profile, patch: Partial<Profile>) {
    try { must(await supabase.rpc('admin_update_user', { p_user: u.id, p_system_role: patch.system_role ?? u.system_role, p_user_type: patch.user_type ?? u.user_type, p_active: patch.active ?? u.active })); toast('User updated'); inv() }
    catch (e) { toast(errMsg(e), 'err') }
  }
  return (
    <Card pad={false} title={`Users (${q.data?.length ?? 0})`}>
      <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">People register themselves on the sign-in page. New accounts have <b>no access</b> until added to a project. Mark external customers as <b>Client</b> before adding them as client reviewers.</p>
      {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : (
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Name</th><th>Email</th><th>Joined</th><th>System role</th><th>Type</th><th>Active</th></tr></thead>
          <tbody>{(q.data ?? []).map((u) => (
            <tr key={u.id}><td className="font-medium">{u.display_name}{u.id === profile?.id && <span className="ml-1 text-xs text-slate-400">(you)</span>}</td><td>{u.email}</td><td className="text-xs">{fmtDate(u.created_at)}</td>
              <td><Select aria-label={`System role for ${u.display_name}`} value={u.system_role} onChange={(e) => save(u, { system_role: e.target.value as Profile['system_role'] })} className="!w-40 !py-1 text-xs"><option value="user">Standard user</option><option value="system_admin">System administrator</option></Select></td>
              <td><Select aria-label={`Type for ${u.display_name}`} value={u.user_type} onChange={(e) => save(u, { user_type: e.target.value as Profile['user_type'] })} className="!w-28 !py-1 text-xs"><option value="internal">Internal</option><option value="client">Client</option></Select></td>
              <td><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={u.active} onChange={(e) => save(u, { active: e.target.checked })} aria-label={`Active: ${u.display_name}`} />{u.active ? 'Active' : 'Disabled'}</label></td></tr>))}</tbody></table></div>)}
    </Card>
  )
}

function AllProjects() {
  const p = useProjects()
  return (
    <Card pad={false} title="All projects (including archived)">
      {p.isLoading ? <Spinner /> : <table className="tbl"><thead><tr><th>Code</th><th>Project</th><th>Owner</th><th>Status</th><th>Modules</th><th /></tr></thead>
        <tbody>{(p.data ?? []).map((x) => <tr key={x.id}><td className="font-medium">{x.project_code}</td><td>{x.name}{x.archived_at && <Badge value="Archived" className="ml-2" />}</td><td>{x.owner_name ?? <span className="text-amber-700">Unassigned</span>}</td><td><Badge value={x.lifecycle_status} /></td><td>{x.module_count}</td><td><Link className="text-indigo-600" href={`/project/?id=${x.id}`}>Open / manage team</Link></td></tr>)}</tbody></table>}
    </Card>
  )
}

function AuditTab() {
  const [project, setProject] = useState(''); const projects = useProjects()
  const a = useAudit({ projectId: project || null, limit: 500 })
  return (
    <Card pad={false} title="Audit log (append-only)" actions={<Select aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)} className="!w-56 !py-1.5 text-xs"><option value="">All projects</option>{(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.project_code}</option>)}</Select>}>
      {a.isLoading ? <Spinner /> : a.error ? <ErrorBox error={a.error} /> : <AuditList rows={a.data ?? []} showProject />}
    </Card>
  )
}

function Settings() {
  const s = useSettings(); const inv = useInvalidate()
  const [f, setF] = useState<{ warning_days: string; tolerance_days: string; update_cadence_days: string } | null>(null)
  const cur = f ?? (s.data ? { warning_days: String(s.data.warning_days), tolerance_days: String(s.data.tolerance_days), update_cadence_days: String(s.data.update_cadence_days) } : null)
  if (!cur) return <Spinner />
  return (
    <Card title="Health & update thresholds">
      <form className="grid max-w-xl gap-4 sm:grid-cols-3" onSubmit={async (e) => {
        e.preventDefault()
        const r = await supabase.from('app_settings').update({ warning_days: Number(cur.warning_days), tolerance_days: Number(cur.tolerance_days), update_cadence_days: Number(cur.update_cadence_days) }).eq('id', true)
        if (r.error) toast(friendlyError(r.error), 'err'); else { toast('Settings saved'); inv() }
      }}>
        <Field label="Deadline warning (days)" hint="At Risk window">{(id) => <Input id={id} type="number" min={1} max={90} value={cur.warning_days} onChange={(e) => setF({ ...cur, warning_days: e.target.value })} />}</Field>
        <Field label="Delay tolerance (days)" hint="Off Track beyond">{(id) => <Input id={id} type="number" min={0} max={60} value={cur.tolerance_days} onChange={(e) => setF({ ...cur, tolerance_days: e.target.value })} />}</Field>
        <Field label="Update cadence (days)" hint="Then 'Update overdue'">{(id) => <Input id={id} type="number" min={1} max={90} value={cur.update_cadence_days} onChange={(e) => setF({ ...cur, update_cadence_days: e.target.value })} />}</Field>
        <div className="sm:col-span-3"><Button type="submit">Save settings</Button></div>
      </form>
    </Card>
  )
}

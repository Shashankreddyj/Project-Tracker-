'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PanelLeftClose, PanelLeftOpen, Grid3x3, Bell, BarChart3, FolderKanban, GanttChartSquare, GitPullRequestArrow, LayoutDashboard, LogOut, Puzzle, Settings, FileBarChart, Briefcase } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { isConfigured, isDemo, supabase } from '@/lib/supabase'
import { loadSeed, resetDemo } from '@/lib/demo/client'
import { cn } from '@/lib/utils'
import { Spinner } from './ui'

const PUBLIC = ['/login', '/update-password']
const NAV = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/projects', label: 'Projects', icon: FolderKanban },
  { href: '/modules', label: 'Modules', icon: Puzzle },
  { href: '/matrix', label: 'Module Matrix', icon: Grid3x3 },
  { href: '/tracker', label: 'Dev & Review', icon: GitPullRequestArrow },
  { href: '/gantt', label: 'Gantt / Timeline', icon: GanttChartSquare },
  { href: '/reports', label: 'Reports', icon: FileBarChart },
]

export function Shell({ children }: { children: ReactNode }) {
  const path = (usePathname() ?? '/').replace(/\/$/, '') || '/'
  const router = useRouter()
  const { session, profile, loading, isAdmin, isClient, signOut } = useAuth()
  const isPublic = PUBLIC.includes(path)
  const [mini, setMini] = useState(false)
  useEffect(() => { try { setMini(localStorage.getItem('sidebar-mini') === '1') } catch { /* ignore */ } }, [])
  const toggleMini = () => setMini((m) => { try { localStorage.setItem('sidebar-mini', m ? '0' : '1') } catch { /* ignore */ } return !m })

  useEffect(() => {
    if (loading || !isConfigured) return
    if (!session && !isPublic) router.replace('/login/')
    else if (session && path === '/login') router.replace(isClient ? '/client/' : '/')
    else if (session && isClient && !path.startsWith('/client') && !['/notifications', '/update-password'].includes(path)) router.replace('/client/')
  }, [loading, session, isPublic, path, isClient, router])

  const unread = useQuery({
    queryKey: ['unread', session?.user.id], enabled: !!session, refetchInterval: 30_000,
    queryFn: async () => (await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)).count ?? 0,
  })

  if (!isConfigured) return <SetupNotice />
  if (isPublic) return <>{isDemo && <DemoBanner />}{children}</>
  if (loading || !session || !profile) return <div className="grid min-h-screen place-items-center"><Spinner /></div>
  if (!profile.active) return <div className="grid min-h-screen place-items-center p-6 text-center"><div><p className="font-semibold">Your account is disabled.</p><button className="mt-3 text-indigo-600 underline" onClick={signOut}>Sign out</button></div></div>

  const nav = isClient ? [{ href: '/client', label: 'My Projects', icon: Briefcase }] : NAV
  const active = (h: string) => (h === '/' ? path === '/' : path === h || path.startsWith(h + '/') || (h === '/projects' && path === '/project') || (h === '/modules' && path === '/module') || (h === '/tracker' && path === '/item'))

  return (
    <div className="flex min-h-screen flex-col">{isDemo && <DemoBanner />}<div className="flex min-h-0 flex-1">
      <aside className={cn('sticky top-0 hidden h-screen shrink-0 flex-col bg-slate-900 p-4 text-slate-300 transition-[width] duration-200 md:flex', mini ? 'w-[72px] items-center px-2' : 'w-60')}>
        <div className={cn('mb-6 flex items-center gap-2 text-white', mini ? 'flex-col' : 'px-2')}>
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-500"><BarChart3 className="h-4 w-4" /></span>
          {!mini && <span className="font-semibold leading-tight">Project<br /><span className="text-xs font-normal text-slate-400">& Module Tracker</span></span>}
        </div>
        <nav className="w-full flex-1 space-y-1" aria-label="Main">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} title={n.label} aria-label={n.label} className={cn('flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition', mini && 'justify-center', active(n.href) ? 'bg-slate-800 text-white' : 'hover:bg-slate-800/60 hover:text-white')}>
              <n.icon className="h-4 w-4 shrink-0" aria-hidden />{!mini && n.label}
            </Link>
          ))}
          {isAdmin && (
            <Link href="/admin" className={cn('mt-4 flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition', path.startsWith('/admin') ? 'bg-slate-800 text-white' : 'hover:bg-slate-800/60 hover:text-white')}>
              <Settings className="h-4 w-4 shrink-0" aria-hidden />{!mini && 'Administration'}
            </Link>
          )}
        </nav>
        <button type="button" onClick={toggleMini} className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-400 hover:bg-slate-800 hover:text-white" title={mini ? 'Expand the menu' : 'Collapse the menu to get more room'} aria-label={mini ? 'Expand the menu' : 'Collapse the menu'}>
          {mini ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" />Collapse menu</>}</button>
        <div className={cn('border-t border-slate-800 pt-3 text-xs', mini && 'hidden')}>
          <p className="truncate font-medium text-white">{profile.display_name}</p>
          <p className="truncate text-slate-400">{profile.email}</p>
          <p className="mt-0.5 text-slate-500">{isAdmin ? 'System administrator' : isClient ? 'Client reviewer' : 'Team member'}</p>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="app-header sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-2.5 backdrop-blur md:px-6">
          <nav className="flex gap-1 overflow-x-auto md:hidden" aria-label="Mobile">
            {nav.map((n) => <Link key={n.href} href={n.href} className={cn('rounded-md px-2.5 py-1.5 text-xs font-medium', active(n.href) ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600')}>{n.label}</Link>)}
            {isAdmin && <Link href="/admin" className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600">Admin</Link>}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <Link href="/notifications" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`Notifications${unread.data ? `, ${unread.data} unread` : ''}`}>
              <Bell className="h-5 w-5" />
              {!!unread.data && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">{unread.data > 99 ? '99+' : unread.data}</span>}
            </Link>
            <button onClick={signOut} className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-slate-600 hover:bg-slate-100"><LogOut className="h-4 w-4" /><span className="hidden sm:inline">Sign out</span></button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div></div>
  )
}

function DemoBanner() {
  return (
    <div className="no-print flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-amber-100 px-3 py-1.5 text-xs text-amber-900">
      <span><b>Local demo mode</b> — the real database rules run in this browser; data is stored only here and is not shared.</span>
      <button className="underline" onClick={async () => { try { await loadSeed(); location.reload() } catch (e) { alert(e instanceof Error ? e.message : 'Failed') } }}>Load spreadsheet sample</button>
      <button className="underline" onClick={() => { if (confirm('Delete all demo data in this browser?')) resetDemo() }}>Reset demo data</button>
    </div>
  )
}

function SetupNotice() {
  return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className="max-w-lg rounded-2xl bg-white p-8 shadow ring-1 ring-slate-200">
        <h1 className="text-lg font-semibold">Supabase is not configured</h1>
        <p className="mt-2 text-sm text-slate-600">Set <code className="rounded bg-slate-100 px-1">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="rounded bg-slate-100 px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> (copy <code>.env.example</code> to <code>.env.local</code> locally, or add them as GitHub repository secrets for deployment). See the README.</p>
      </div>
    </div>
  )
}

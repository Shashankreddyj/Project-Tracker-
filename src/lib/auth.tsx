'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { Member, Profile, ProjectRole } from './types'

interface AuthCtx {
  session: Session | null
  profile: Profile | null
  loading: boolean
  isAdmin: boolean
  isClient: boolean
  memberships: Member[]
  roleIn: (projectId: string) => ProjectRole | null
  isPM: (projectId: string) => boolean
  anyPM: boolean
  signOut: () => Promise<void>
  refresh: () => void
}
const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = session?.user.id
  const prof = useQuery({
    queryKey: ['me', uid], enabled: !!uid,
    queryFn: async () => {
      const [p, m] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', uid!).single(),
        supabase.from('project_members').select('*').eq('user_id', uid!),
      ])
      if (p.error) throw p.error
      return { profile: p.data as Profile, memberships: (m.data ?? []) as Member[] }
    },
  })

  const profile = prof.data?.profile ?? null
  const memberships = prof.data?.memberships ?? []
  const isAdmin = profile?.system_role === 'system_admin' && profile.active
  const roleIn = useCallback((pid: string): ProjectRole | null =>
    isAdmin ? 'project_manager' : memberships.find((m) => m.project_id === pid)?.role ?? null, [isAdmin, memberships])

  const value = useMemo<AuthCtx>(() => ({
    session, profile, loading: !ready || (!!uid && prof.isLoading), isAdmin: !!isAdmin,
    isClient: profile?.user_type === 'client', memberships, roleIn,
    isPM: (pid) => roleIn(pid) === 'project_manager',
    anyPM: !!isAdmin || memberships.some((m) => m.role === 'project_manager'),
    signOut: async () => { await supabase.auth.signOut() },
    refresh: () => { prof.refetch() },
  }), [session, profile, ready, uid, prof.isLoading, isAdmin, memberships, roleIn, prof])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth outside AuthProvider')
  return c
}

'use client'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { must, supabase } from './supabase'
import type { StandardModule, AuditRow, DevItemRow, Member, Milestone, ModuleRow, Notification, ProjectRow } from './types'

export const useProjects = () => useQuery({
  queryKey: ['projects'],
  queryFn: async () => must(await supabase.from('project_overview').select('*').order('project_code').limit(2000)) as ProjectRow[],
})
export const useProject = (id?: string | null) => useQuery({
  queryKey: ['project', id], enabled: !!id,
  queryFn: async () => must(await supabase.from('project_overview').select('*').eq('id', id!).maybeSingle()) as ProjectRow | null,
})
export const useModules = (projectId?: string | null) => useQuery({
  queryKey: ['modules', projectId ?? 'all'],
  queryFn: async () => {
    let q = supabase.from('module_overview').select('*').order('module_code').limit(5000)
    if (projectId) q = q.eq('project_id', projectId)
    return must(await q) as ModuleRow[]
  },
})
export const useModule = (id?: string | null) => useQuery({
  queryKey: ['module', id], enabled: !!id,
  queryFn: async () => must(await supabase.from('module_overview').select('*').eq('id', id!).maybeSingle()) as ModuleRow | null,
})
export const useItems = (projectId?: string | null) => useQuery({
  queryKey: ['items', projectId ?? 'all'],
  queryFn: async () => {
    let q = supabase.from('dev_item_overview').select('*').order('created_at', { ascending: false }).limit(5000)
    if (projectId) q = q.eq('project_id', projectId)
    return must(await q) as DevItemRow[]
  },
})
export const useItem = (id?: string | null) => useQuery({
  queryKey: ['item', id], enabled: !!id,
  queryFn: async () => must(await supabase.from('dev_item_overview').select('*').eq('id', id!).maybeSingle()) as DevItemRow | null,
})
export const useMilestones = (projectId?: string | null) => useQuery({
  queryKey: ['milestones', projectId ?? 'all'],
  queryFn: async () => {
    let q = supabase.from('milestones').select('*').order('target_date').limit(5000)
    if (projectId) q = q.eq('project_id', projectId)
    return must(await q) as Milestone[]
  },
})
export const useMembers = (projectId?: string | null) => useQuery({
  queryKey: ['members', projectId], enabled: !!projectId,
  queryFn: async () => must(await supabase.from('project_members').select('*, profiles(display_name, email, user_type)')
    .eq('project_id', projectId!).order('created_at')) as unknown as Member[],
})
export const useAudit = (filter: { projectId?: string | null; entityId?: string | null; limit?: number }) => useQuery({
  queryKey: ['audit', filter],
  queryFn: async () => {
    let q = supabase.from('audit_overview').select('*').order('id', { ascending: false }).limit(filter.limit ?? 200)
    if (filter.projectId) q = q.eq('project_id', filter.projectId)
    if (filter.entityId) q = q.eq('entity_id', filter.entityId)
    return must(await q) as AuditRow[]
  },
})
export const useNotifications = () => useQuery({
  queryKey: ['notifications'],
  queryFn: async () => must(await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100)) as Notification[],
})
export const useSettings = () => useQuery({
  queryKey: ['settings'],
  queryFn: async () => must(await supabase.from('app_settings').select('*').single()) as { warning_days: number; tolerance_days: number; update_cadence_days: number },
})

export function useRefreshAll() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries()
}

export const useCatalogue = () => useQuery({
  queryKey: ['catalogue'],
  queryFn: async () => must(await supabase.from('standard_modules').select('*').order('sort_order').limit(1000)) as StandardModule[],
})

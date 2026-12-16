import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { BASE_PATH } from './base'
import { createDemoClient } from './demo/client'

export { BASE_PATH }
/** Local-only demo: the real schema runs in browser Postgres (see src/lib/demo). Never enabled in the deployed build. */
export const isDemo = process.env.NEXT_PUBLIC_DEMO === '1'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

export const isConfigured = isDemo || Boolean(url && key)

// A placeholder URL keeps the static build working before keys are supplied; the UI shows a setup notice instead.
export const supabase: SupabaseClient = isDemo
  ? (createDemoClient() as unknown as SupabaseClient)
  : createClient(url || 'http://localhost:54321', key || 'missing-key', {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
    })

export function appUrl(path = '/'): string {
  return `${window.location.origin}${BASE_PATH}${path}`
}

/** Unwrap a Supabase response or throw a readable error. */
export function must<T>(r: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (r.error) throw new Error(friendlyError(r.error))
  return r.data as T
}

export function friendlyError(e: { message: string; code?: string }): string {
  if (e.code === '42501' || /row-level security/i.test(e.message)) return 'You do not have permission to do that.'
  if (e.code === '23505') return 'That value already exists (codes must be unique).'
  if (e.code === '23514') return 'A value is outside the allowed range or rule.'
  if (/permission denied/i.test(e.message)) return 'You do not have permission to do that.'
  return e.message
}

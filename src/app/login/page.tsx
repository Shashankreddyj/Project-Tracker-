'use client'
import { useState, type FormEvent } from 'react'
import { BarChart3 } from 'lucide-react'
import { supabase, appUrl, friendlyError, isDemo } from '@/lib/supabase'
import { DEMO_EMAIL, DEMO_PASSWORD } from '@/lib/demo/client'
import { Button, Field, Input, ErrorBox } from '@/components/ui'

export default function LoginPage() {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setInfo(null); setBusy(true)
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : friendlyError(error))
      } else if (mode === 'up') {
        if (password.length < 10) throw new Error('Use a password of at least 10 characters.')
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: name || email.split('@')[0] }, emailRedirectTo: appUrl('/') } })
        if (error) throw new Error(friendlyError(error))
        if (!data.session) setInfo('Check your inbox to confirm your email, then sign in. An administrator must add you to a project before you can see any data.')
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: appUrl('/update-password/') })
        if (error) throw new Error(friendlyError(error))
        setInfo('If that email has an account, a reset link is on its way.')
      }
    } catch (x) { setErr(x instanceof Error ? x.message : 'Failed') } finally { setBusy(false) }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><BarChart3 className="h-5 w-5" /></span>
          <div><h1 className="text-lg font-semibold">Project & Module Tracker</h1><p className="text-xs text-slate-500">{mode === 'in' ? 'Sign in to continue' : mode === 'up' ? 'Create your account' : 'Reset your password'}</p></div>
        </div>
        {isDemo && mode === 'in' && (
          <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <b>Local demo account</b><br />{DEMO_EMAIL} / {DEMO_PASSWORD}
            <button type="button" className="ml-2 underline" onClick={() => { setEmail(DEMO_EMAIL); setPassword(DEMO_PASSWORD) }}>Fill in</button>
          </div>)}
        <form onSubmit={submit} className="space-y-4">
          {mode === 'up' && <Field label="Full name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />}</Field>}
          <Field label="Email">{(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />}</Field>
          {mode !== 'reset' && <Field label="Password" hint={mode === 'up' ? 'At least 10 characters' : undefined}>{(id) => <Input id={id} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />}</Field>}
          {err && <ErrorBox error={err} />}
          {info && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">{info}</p>}
          <Button type="submit" loading={busy} className="w-full">{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</Button>
        </form>
        <div className="mt-5 flex justify-between text-sm">
          {mode === 'in' ? (<><button className="text-indigo-600 hover:underline" onClick={() => setMode('up')}>Create account</button><button className="text-slate-500 hover:underline" onClick={() => setMode('reset')}>Forgot password?</button></>)
            : <button className="text-indigo-600 hover:underline" onClick={() => setMode('in')}>Back to sign in</button>}
        </div>
      </div>
    </div>
  )
}

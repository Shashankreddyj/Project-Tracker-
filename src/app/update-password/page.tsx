'use client'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { Button, Field, Input, ErrorBox } from '@/components/ui'

export default function UpdatePassword() {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const router = useRouter()
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null)
    if (pw.length < 10) return setErr('Use a password of at least 10 characters.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) setErr(error.message); else router.replace('/')
  }
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-8 shadow ring-1 ring-slate-200">
        <h1 className="text-lg font-semibold">Choose a new password</h1>
        <Field label="New password" hint="At least 10 characters">{(id) => <Input id={id} type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="new-password" />}</Field>
        {err && <ErrorBox error={err} />}
        <Button type="submit" loading={busy} className="w-full">Update password</Button>
      </form>
    </div>
  )
}

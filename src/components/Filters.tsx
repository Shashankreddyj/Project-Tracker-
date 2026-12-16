'use client'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback } from 'react'

/** Filters stored in the URL so charts can deep-link into filtered lists and views survive refresh. */
export function useUrlFilters(keys: string[]) {
  const sp = useSearchParams()
  const router = useRouter()
  const values: Record<string, string> = {}
  keys.forEach((k) => { values[k] = sp.get(k) ?? '' })
  const set = useCallback((k: string, v: string) => {
    const p = new URLSearchParams(sp.toString())
    if (v) p.set(k, v); else p.delete(k)
    const qs = p.toString()
    router.replace(qs ? `?${qs}` : '?', { scroll: false })
  }, [sp, router])
  return { values, set }
}

export function Pager({ page, pages, onPage, total }: { page: number; pages: number; onPage: (p: number) => void; total: number }) {
  if (pages <= 1) return <p className="px-4 py-2 text-xs text-slate-400">{total} record{total === 1 ? '' : 's'}</p>
  return (
    <div className="flex items-center justify-between px-4 py-2 text-xs text-slate-500">
      <span>{total} records</span>
      <div className="flex items-center gap-2">
        <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded px-2 py-1 ring-1 ring-slate-300 disabled:opacity-40">Prev</button>
        <span>Page {page} / {pages}</span>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="rounded px-2 py-1 ring-1 ring-slate-300 disabled:opacity-40">Next</button>
      </div>
    </div>
  )
}

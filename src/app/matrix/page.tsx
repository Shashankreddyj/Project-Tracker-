'use client'
import Link from 'next/link'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Download, Maximize2, Minimize2, Search, ZoomIn } from 'lucide-react'
import { useModules, useProjects } from '@/lib/data'
import { useUrlFilters } from '@/components/Filters'
import { Badge, Button, Empty, ErrorBox, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui'
import { cn, exportRows } from '@/lib/utils'
import type { ModuleRow, ProjectRow } from '@/lib/types'

const UNGROUPED = 'Other / unassigned industry'
const NO_CAT = 'Uncategorised modules'

/**
 * Live Project x Standard-module matrix. Everything is derived from the current data:
 * a new project becomes a row, a new module (with its Standard module, or its own name) ticks/creates a column.
 */
function Inner() {
  const projects = useProjects(); const modules = useModules()
  const { values: v, set } = useUrlFilters(['q', 'industry', 'cat', 'status'])
  const [collapsedInd, setCollapsedInd] = useState<Record<string, boolean>>({})
  const [collapsedCat, setCollapsedCat] = useState<Record<string, boolean>>({})
  const [full, setFull] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [detail, setDetail] = useState<{ project: ProjectRow; col: string; mods: ModuleRow[] } | null>(null)

  useEffect(() => {
    if (!full) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false)
    window.addEventListener('keydown', h); document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = '' }
  }, [full])

  const model = useMemo(() => {
    const ps = (projects.data ?? []).filter((p) => !p.archived_at)
    const ms = (modules.data ?? []).filter((m) => !m.archived_at && (!v.status || m.status === v.status))
    const colKey = (m: ModuleRow) => (m.standard_module?.trim() || m.name.trim())
    // columns: category -> standard module names (only those in use)
    const cols = new Map<string, Set<string>>()
    const cell = new Map<string, ModuleRow[]>() // `${projectId}|${col}`
    for (const m of ms) {
      const cat = m.category?.trim() || NO_CAT
      const c = colKey(m)
      if (!cols.has(cat)) cols.set(cat, new Set())
      cols.get(cat)!.add(c)
      const k = `${m.project_id}|${c}`
      cell.set(k, [...(cell.get(k) ?? []), m])
    }
    const catList = [...cols.keys()].sort((a, b) => (a === NO_CAT ? 1 : b === NO_CAT ? -1 : a.localeCompare(b)))
    const catCols = catList.map((cat) => ({ cat, cols: [...cols.get(cat)!].sort((a, b) => a.localeCompare(b)) }))
    const industries = new Map<string, ProjectRow[]>()
    for (const p of ps) {
      const ind = p.category?.trim() || UNGROUPED
      industries.set(ind, [...(industries.get(ind) ?? []), p])
    }
    return { ps, ms, catCols, cell, industries: [...industries.entries()].sort(([a], [b]) => (a === UNGROUPED ? 1 : b === UNGROUPED ? -1 : a.localeCompare(b))) }
  }, [projects.data, modules.data, v.status])

  const q = v.q.toLowerCase()
  const visibleCats = model.catCols.filter((c) => !v.cat || c.cat === v.cat)
    .map((c) => ({ ...c, cols: c.cols.filter((x) => !q || x.toLowerCase().includes(q) || c.cat.toLowerCase().includes(q) || /* keep columns when searching a project */ model.ps.some((p) => `${p.project_code} ${p.name} ${p.client_or_unit ?? ''}`.toLowerCase().includes(q))) }))
    .filter((c) => c.cols.length)
  const shownCols = visibleCats.flatMap((c) => (collapsedCat[c.cat] ? [] : c.cols.map((x) => ({ cat: c.cat, name: x }))))
  const projMatch = (p: ProjectRow) => !q || `${p.project_code} ${p.name} ${p.client_or_unit ?? ''} ${p.category ?? ''}`.toLowerCase().includes(q) || shownCols.some((c) => c.name.toLowerCase().includes(q) && model.cell.has(`${p.id}|${c.name}`))
  const groups = model.industries.filter(([ind]) => !v.industry || ind === v.industry).map(([ind, ps]) => [ind, ps.filter(projMatch)] as [string, ProjectRow[]]).filter(([, ps]) => ps.length)
  const visibleProjects = groups.flatMap(([, ps]) => ps)
  const tickCount = (p: ProjectRow, cols = visibleCats.flatMap((c) => c.cols)) => cols.filter((c) => model.cell.has(`${p.id}|${c}`)).length
  const usage = (col: string, ps = visibleProjects) => ps.filter((p) => model.cell.has(`${p.id}|${col}`)).length
  const totalTicks = visibleProjects.reduce((a, p) => a + tickCount(p), 0)
  const allIndustries = model.industries.map(([i]) => i)

  function exp(kind: 'csv' | 'xlsx') {
    const cols = visibleCats.flatMap((c) => c.cols.map((x) => ({ cat: c.cat, name: x })))
    exportRows('module-matrix', visibleProjects.map((p) => {
      const r: Record<string, unknown> = { Industry: p.category ?? UNGROUPED, Project: `${p.project_code} ${p.name}`, 'Client / unit': p.client_or_unit, 'Modules used': tickCount(p) }
      cols.forEach((c) => { r[`${c.cat} › ${c.name}`] = model.cell.has(`${p.id}|${c.name}`) ? '✓' : '' })
      return r
    }), kind)
  }

  if (projects.isLoading || modules.isLoading) return <Spinner />
  if (projects.error || modules.error) return <ErrorBox error={projects.error ?? modules.error} />

  return (
    <>
      {!full && <PageHeader title="Industry – Module Matrix" subtitle="Which standard modules each project uses, grouped by industry. It updates automatically as projects and modules are added."
        actions={<><Button variant="secondary" size="sm" onClick={() => exp('csv')}><Download className="h-4 w-4" />CSV</Button><Button variant="secondary" size="sm" onClick={() => exp('xlsx')}><Download className="h-4 w-4" />Excel</Button></>} />}
      {!full && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[['Projects', visibleProjects.length], ['Industries', groups.length], ['Standard modules', visibleCats.reduce((a, c) => a + c.cols.length, 0)], ['Module ticks', totalTicks]].map(([l, n]) => (
          <div key={l as string} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200"><p className="text-xs text-slate-500">{l}</p><p className="text-2xl font-semibold tabular-nums text-emerald-800">{n}</p></div>))}
      </div>}
      <div className={full ? 'fixed inset-0 z-50 flex flex-col bg-white' : 'rounded-xl bg-white shadow-sm ring-1 ring-slate-200'}>
        <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input aria-label="Search" placeholder="Search a project, client, industry or module…" className="pl-9" value={v.q} onChange={(e) => set('q', e.target.value)} /></div>
          <Select aria-label="Industry" value={v.industry} onChange={(e) => set('industry', e.target.value)}><option value="">All industries</option>{allIndustries.map((i) => <option key={i}>{i}</option>)}</Select>
          <Select aria-label="Module category" value={v.cat} onChange={(e) => set('cat', e.target.value)}><option value="">All module categories</option>{model.catCols.map((c) => <option key={c.cat}>{c.cat}</option>)}</Select>
          <Select aria-label="Module status" value={v.status} onChange={(e) => set('status', e.target.value)}><option value="">Any module status</option>{['Not Started', 'In Progress', 'Blocked', 'In Review', 'Completed', 'On Hold'].map((s) => <option key={s}>{s}</option>)}</Select>
          <div className="flex items-center gap-2 lg:col-span-5">
            <label className="flex items-center gap-1.5 text-xs text-slate-600"><ZoomIn className="h-4 w-4" aria-hidden />Zoom
              <Select aria-label="Zoom" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="!w-24 !py-1 text-xs">{[50, 60, 70, 80, 90, 100, 120].map((z) => <option key={z} value={z}>{z}%</option>)}</Select></label>
            <Button size="sm" variant="secondary" onClick={() => setCollapsedInd(Object.fromEntries(groups.map(([i]) => [i, true])))}>Collapse industries</Button>
            <Button size="sm" variant="secondary" onClick={() => setCollapsedInd({})}>Expand industries</Button>
            <span className="ml-auto text-xs text-slate-400">{visibleProjects.length} projects · {visibleCats.reduce((a, c) => a + c.cols.length, 0)} modules</span>
            <Button size="sm" onClick={() => setFull((f) => !f)}>{full ? <><Minimize2 className="h-4 w-4" />Exit full screen (Esc)</> : <><Maximize2 className="h-4 w-4" />Full screen</>}</Button>
          </div>
        </div>
        {visibleProjects.length === 0 || shownCols.length === 0 && visibleCats.length === 0 ? <Empty text="Nothing to show yet. Add projects with modules (set each module's Standard module) and they appear here automatically." /> : (
          <div className={cn('overflow-auto', full ? 'min-h-0 flex-1' : 'max-h-[calc(100vh-170px)] min-h-[420px]')}>
            <table className="border-separate border-spacing-0 text-[13px]" style={{ zoom: zoom / 100 }}>
              <thead>
                <tr>
                  <th rowSpan={2} className="sticky left-0 top-0 z-30 min-w-64 border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs uppercase tracking-wide text-slate-500">Project / client</th>
                  <th rowSpan={2} className="sticky top-0 z-20 border-b border-r border-slate-200 bg-slate-50 px-2 text-center text-xs uppercase text-slate-500">Used</th>
                  {visibleCats.map((c) => (
                    <th key={c.cat} colSpan={collapsedCat[c.cat] ? 1 : c.cols.length} style={{ height: 36, maxHeight: 36 }} className="sticky top-0 z-20 h-9 overflow-hidden border-b border-r border-slate-200 bg-emerald-50 px-2 text-left text-xs font-semibold text-emerald-900">
                      <button title={c.cat} className="flex h-9 w-full items-center gap-1 whitespace-nowrap" onClick={() => setCollapsedCat((s) => ({ ...s, [c.cat]: !s[c.cat] }))} aria-expanded={!collapsedCat[c.cat]}>
                        {collapsedCat[c.cat] ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}<span className="truncate">{c.cat}</span><span className="font-normal text-emerald-700">({c.cols.length})</span></button></th>))}
                </tr>
                <tr>
                  {visibleCats.map((c) => collapsedCat[c.cat]
                    ? <th key={c.cat} className="sticky top-[36px] z-20 border-b border-r border-slate-200 bg-slate-50 px-2 text-xs font-normal text-slate-400">…</th>
                    : c.cols.map((col) => <th key={c.cat + col} className="sticky top-[36px] z-20 h-36 w-9 min-w-9 border-b border-r border-slate-200 bg-slate-50 p-0 align-bottom"><span className="block px-1 pb-2 text-left text-xs font-medium text-slate-700 [writing-mode:vertical-rl] rotate-180" title={col}>{col.length > 28 ? col.slice(0, 27) + '…' : col}</span></th>))}
                </tr>
              </thead>
              <tbody>
                {groups.map(([ind, ps]) => (
                  <GroupRows key={ind} ind={ind} ps={ps} open={!collapsedInd[ind]} toggle={() => setCollapsedInd((s) => ({ ...s, [ind]: !s[ind] }))}
                    cats={visibleCats} collapsedCat={collapsedCat} cell={model.cell} tickCount={tickCount} onTick={(p, col) => setDetail({ project: p, col, mods: model.cell.get(`${p.id}|${col}`) ?? [] })} />))}
                <tr>
                  <td className="sticky left-0 z-10 border-r border-t-2 border-slate-300 bg-slate-100 px-3 py-2 font-semibold">No. of projects using module</td>
                  <td className="border-t-2 border-slate-300 bg-slate-100 text-center font-semibold tabular-nums">{totalTicks}</td>
                  {visibleCats.map((c) => collapsedCat[c.cat] ? <td key={c.cat} className="border-t-2 border-slate-300 bg-slate-100" /> : c.cols.map((col) => <td key={c.cat + col} className="border-t-2 border-r border-slate-300 bg-slate-100 text-center text-xs font-semibold tabular-nums">{usage(col)}</td>))}
                </tr>
              </tbody>
            </table>
          </div>)}
      </div>
      <p className="mt-2 text-xs text-slate-400">A tick means the project has an active module mapped to that standard module (set per module in the module form; if left blank the module's own name is used). Select a tick to see the module(s); select a project name to open it.</p>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `${detail.project.project_code} · ${detail.col}` : ''}>
        {detail && (<div className="space-y-3">
          <p className="text-sm text-slate-600">{detail.project.name}{detail.project.client_or_unit ? ` — ${detail.project.client_or_unit}` : ''}</p>
          <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">{detail.mods.map((m) => (
            <li key={m.id}><Link href={`/module/?id=${m.id}`} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm hover:bg-slate-50"><span className="min-w-0"><span className="block truncate font-medium">{m.module_code} · {m.name}</span>{m.description && <span className="line-clamp-2 text-xs text-slate-500">{m.description}</span>}</span><Badge value={m.status} /></Link></li>))}</ul>
          <Link href={`/gantt/?project=${detail.project.id}`} className="inline-block text-sm text-indigo-600 hover:underline">View this project on the Gantt chart →</Link>
        </div>)}
      </Modal>
    </>
  )
}

function GroupRows({ ind, ps, open, toggle, cats, collapsedCat, cell, tickCount, onTick }: {
  ind: string; ps: ProjectRow[]; open: boolean; toggle: () => void; cats: { cat: string; cols: string[] }[]; collapsedCat: Record<string, boolean>
  cell: Map<string, ModuleRow[]>; tickCount: (p: ProjectRow) => number; onTick: (p: ProjectRow, col: string) => void
}) {
  const span = 2 + cats.reduce((a, c) => a + (collapsedCat[c.cat] ? 1 : c.cols.length), 0)
  return (
    <>
      <tr><td colSpan={span} className="sticky left-0 border-b border-slate-200 bg-emerald-900 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-white">
        <button className="flex items-center gap-1.5" onClick={toggle} aria-expanded={open}>{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}{ind}<span className="font-normal text-emerald-200">· {ps.length} project{ps.length === 1 ? '' : 's'}</span></button></td></tr>
      {open && ps.map((p) => (
        <tr key={p.id} className="group">
          <td className="sticky left-0 z-10 max-w-80 border-b border-r border-slate-100 bg-white px-3 py-1.5 group-hover:bg-slate-50">
            <Link href={`/project/?id=${p.id}`} className="block truncate font-medium text-slate-900 hover:underline" title={p.name}>{p.project_code} · {p.name}</Link>
            <span className="block truncate text-xs text-slate-500">{p.client_or_unit ?? '—'}</span></td>
          <td className="border-b border-r border-slate-100 bg-white text-center text-xs font-semibold tabular-nums group-hover:bg-slate-50">{tickCount(p)}</td>
          {cats.map((c) => collapsedCat[c.cat] ? <td key={c.cat} className="border-b border-r border-slate-100 bg-slate-50/60" /> : c.cols.map((col) => {
            const has = cell.get(`${p.id}|${col}`)
            const done = has?.every((m) => m.status === 'Completed')
            return (
              <td key={c.cat + col} className={cn('border-b border-r border-slate-100 p-0 text-center group-hover:bg-slate-50', has ? 'bg-emerald-50/60' : 'bg-white')}>
                {has && <button onClick={() => onTick(p, col)} className={cn('mx-auto grid h-7 w-7 place-items-center rounded-md hover:bg-emerald-100', done ? 'text-emerald-700' : 'text-emerald-600')} aria-label={`${p.project_code} uses ${col}${has.length > 1 ? ` (${has.length} modules)` : ''}`} title={`${has.map((m) => m.name).join(', ')} — ${has.map((m) => m.status).join(', ')}`}>
                  <Check className="h-4 w-4" strokeWidth={3} />{has.length > 1 && <sup className="-ml-0.5 text-[9px] font-bold">{has.length}</sup>}</button>}
              </td>)
          }))}
        </tr>))}
    </>
  )
}

export default function MatrixPage() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

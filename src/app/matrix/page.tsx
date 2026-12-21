'use client'
import Link from 'next/link'
import { Fragment, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bot, Building2, Check, ChevronDown, ChevronRight, ChevronsDown, ChevronsUp, Clock, Download, Grid3x3, LayoutGrid, List, Maximize2, Minimize2, Rows3, Search, Smartphone, X } from 'lucide-react'
import { useCatalogue, useModules, useProjects } from '@/lib/data'
import { PLATFORM, TO_CONFIRM, VERTICALS } from '@/lib/verticals'
import type { ModuleRow, ProjectRow } from '@/lib/types'
import { Button, ErrorBox, Spinner } from '@/components/ui'
import { cn, exportRows } from '@/lib/utils'

/* ------------------------------------------------------------------ model */
interface CatMod { n: string; old: { n: string; c: string; w: string; u: number }[] }
interface Cat { n: string; mods: CatMod[] }
interface PRow {
  pid: string; id: string; client: string; sys: string; ind: string; v: string; conf: boolean; desc: string; flow: string
  mods: Set<string>; subs: Record<string, ModuleRow[]>; orig: number; mob: boolean; ai: boolean
}
type Sel = null | { list: 'projects' | 'modules' | 'cats' | 'verts' } | { p: string; m: string | null } | { pf: 'mob' | 'ai' } | { mod: string }
type View = 'matrix' | 'project' | 'module'

const OTHER = 'Other modules (not in the catalogue)'
const strip = (s: string) => s.replace(/^\d+\s+/, '').trim().toLowerCase()
const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d } catch { return d } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* ignore */ } },
}
const PFN: string[] = PLATFORM.map((x) => x.n)
const label = (p: PRow) => p.client || p.sys

function buildModel(projects: ProjectRow[], modules: ModuleRow[], catalogue: { name: string; category: string; absorbs: CatMod['old'] }[]) {
  const rows = new Map<string, PRow>()
  for (const p of projects.filter((x) => !x.archived_at)) {
    rows.set(p.id, {
      pid: p.id, id: p.project_code, client: p.client_or_unit ?? '', sys: p.name, ind: p.category ?? '', v: p.industry_vertical?.trim() || TO_CONFIRM,
      conf: p.vertical_to_confirm || !p.industry_vertical, desc: p.description ?? '', flow: p.overall_flow ?? '', mods: new Set(), subs: {}, orig: 0, mob: false, ai: false,
    })
  }
  const extraInfo = new Map<string, string | null>()
  for (const m of modules.filter((x) => !x.archived_at)) {
    const r = rows.get(m.project_id); if (!r) continue
    const std = m.standard_module?.trim() || m.name.trim()
    r.mods.add(std); r.orig++; (r.subs[std] ??= []).push(m)
    if (!extraInfo.has(std)) extraInfo.set(std, m.category)
  }
  for (const r of rows.values()) { r.mob = r.mods.has(PFN[0]); r.ai = r.mods.has(PFN[1]) }

  const cats: Cat[] = []; const idx = new Map<string, Cat>(); const known = new Set<string>(PFN)
  for (const c of catalogue) {
    let cat = idx.get(c.category); if (!cat) { cat = { n: c.category, mods: [] }; idx.set(c.category, cat); cats.push(cat) }
    cat.mods.push({ n: c.name, old: c.absorbs ?? [] }); known.add(c.name)
  }
  const byStripped = new Map(cats.map((c) => [strip(c.n), c]))
  const extras = [...extraInfo.keys()].filter((n) => !known.has(n)).sort((a, b) => a.localeCompare(b))
  for (const n of extras) {
    const lab = extraInfo.get(n)
    let cat = lab ? byStripped.get(strip(lab)) ?? idx.get(lab) : undefined
    if (!cat) { const name = lab?.trim() || OTHER; cat = idx.get(name); if (!cat) { cat = { n: name, mods: [] }; idx.set(name, cat); cats.push(cat) } }
    cat.mods.push({ n, old: [] })
  }
  const used = new Set([...rows.values()].map((r) => r.v))
  const verts = [...VERTICALS.filter((v) => used.has(v)), ...[...used].filter((v) => !VERTICALS.includes(v)).sort()]
  return { rows: [...rows.values()].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })), cats, verts }
}
type Model = ReturnType<typeof buildModel>

function CatHead({ n }: { n: string }) {
  const m = n.match(/^(\d+)\s+(.*)$/)
  return m ? <><b className="cn">{m[1]}</b><span className="cr">{m[2]}</span></> : <span className="cr">{n}</span>
}

/* ------------------------------------------------------------------ multi-select */
function Combo({ label: lbl, placeholder, icon, items, sel, onChange, short }: {
  label: string; placeholder: string; icon: React.ReactNode; items: { v: string; t: string; n: number; keys?: string[] }[]
  sel: Set<string>; onChange: (s: Set<string>) => void; short: (v: string) => string
}) {
  const [text, setText] = useState(''); const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', h); return () => document.removeEventListener('pointerdown', h)
  }, [])
  const t = text.trim().toLowerCase()
  const list = items.filter((x) => !t || x.t.toLowerCase().includes(t) || (x.keys ?? []).some((k) => k.toLowerCase().includes(t)))
  const toggle = (v: string) => { const n = new Set(sel); if (n.has(v)) n.delete(v); else n.add(v); onChange(n); setText('') }
  return (
    <div ref={ref} className="relative min-w-48 flex-1">
      <div className="flex min-h-9 cursor-text flex-wrap items-center gap-1 rounded-lg border border-slate-400 bg-white px-2 py-0.5 pl-8 focus-within:border-emerald-800 focus-within:ring-2 focus-within:ring-emerald-100" onClick={() => setOpen(true)}>
        <span className="absolute left-2.5 top-2 text-slate-500" aria-hidden>{icon}</span>
        {[...sel].map((v) => (
          <span key={v} className="inline-flex max-w-full items-center gap-1 rounded-full bg-emerald-50 py-0.5 pl-2.5 pr-1 text-[13px] font-semibold text-emerald-900">
            <span className="truncate">{short(v)}</span>
            <button type="button" aria-label={`Remove ${v}`} className="grid h-5 w-5 place-items-center rounded-full hover:bg-emerald-100" onClick={(e) => { e.stopPropagation(); toggle(v) }}><X className="h-3 w-3" /></button>
          </span>))}
        <input role="combobox" aria-expanded={open} aria-label={lbl} className="h-7 min-w-10 flex-1 border-0 bg-transparent px-1 text-sm outline-none"
          placeholder={sel.size ? '' : placeholder} value={text} onFocus={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true) }}
          onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); if (e.key === 'Backspace' && !text && sel.size) toggle([...sel].pop()!) }} />
      </div>
      {open && (
        <ul role="listbox" aria-multiselectable className="absolute z-30 mt-1 max-h-80 w-full min-w-72 overflow-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
          {list.length === 0 && <li className="px-3 py-2 text-sm text-slate-400">No match</li>}
          {list.map((x) => (
            <li key={x.v} role="option" aria-selected={sel.has(x.v)}>
              <button type="button" className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-emerald-50" onMouseDown={(e) => e.preventDefault()} onClick={() => toggle(x.v)}>
                <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center text-emerald-700">{sel.has(x.v) && <Check className="h-4 w-4" />}</span>
                <span className="flex-1">{x.t}</span><span className="tabular-nums text-slate-400">{x.n}</span>
              </button>
            </li>))}
        </ul>)}
    </div>
  )
}

/* ------------------------------------------------------------------ page */
function Inner() {
  const projects = useProjects(); const modules = useModules(); const catq = useCatalogue()
  const [open, setOpen] = useState<Set<string>>(new Set()); const [shut, setShut] = useState<Set<string>>(new Set())
  const [fv, setFv] = useState<Set<string>>(new Set()); const [fc, setFc] = useState<Set<string>>(new Set())
  const [q, setQ] = useState(''); const [qLive, setQLive] = useState(''); const [sel, setSel] = useState<Sel>(null)
  const [full, setFull] = useState(false); const [ready, setReady] = useState(false)
  const [view, setView] = useState<View>('matrix'); const [dense, setDense] = useState(true)
  const mxRef = useRef<HTMLDivElement>(null); const tblRef = useRef<HTMLTableElement>(null); const rootRef = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<'' | 'wide' | 'stretch'>(''); const [h1, setH1] = useState(44); const [mxH, setMxH] = useState(560)
  const hoverCol = useRef<string | null>(null)

  const D = useMemo(() => buildModel(projects.data ?? [], modules.data ?? [], (catq.data ?? []).map((c) => ({ name: c.name, category: c.category, absorbs: c.absorbs }))), [projects.data, modules.data, catq.data])

  useEffect(() => {
    if (ready || !catq.isSuccess || !D.cats.length) return
    setOpen(new Set(store.get<string[]>('pmmx-open2', []).filter((c) => D.cats.some((x) => x.n === c))))
    setShut(new Set(store.get<string[]>('pmmx-shut', [])))
    setFv(new Set(store.get<string[]>('pmmx-fv', []).filter((v) => D.verts.includes(v))))
    setFc(new Set(store.get<string[]>('pmmx-fc', []).filter((c) => D.cats.some((x) => x.n === c) || /^PF:(mob|ai)$/.test(c))))
    setView(store.get<View>('pmmx-view', 'matrix')); setDense(store.get<boolean>('pmmx-dense', true))
    setReady(true)
  }, [D, ready, catq.isSuccess])
  useEffect(() => {
    if (!ready) return
    store.set('pmmx-open2', [...open]); store.set('pmmx-shut', [...shut]); store.set('pmmx-fv', [...fv]); store.set('pmmx-fc', [...fc]); store.set('pmmx-view', view); store.set('pmmx-dense', dense)
  }, [open, shut, fv, fc, view, dense, ready])
  useEffect(() => { const t = setTimeout(() => setQ(qLive.trim().toLowerCase()), 150); return () => clearTimeout(t) }, [qLive])
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (sel) setSel(null); else if (full) setFull(false) } }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [sel, full])

  /* ---- filters ---- */
  const matchP = useCallback((p: PRow) => {
    if (!q) return true
    if (`${p.id} ${p.client} ${p.sys} ${p.ind} ${p.v} ${p.desc} ${p.flow}`.toLowerCase().includes(q)) return true
    for (const m of p.mods) { if (m.toLowerCase().includes(q)) return true; for (const s of p.subs[m] ?? []) if (`${s.name} ${s.description ?? ''}`.toLowerCase().includes(q)) return true }
    return false
  }, [q])
  const hitMod = useCallback((p: PRow, m: string) => !!q && (m.toLowerCase().includes(q) || (p.subs[m] ?? []).some((s) => `${s.name} ${s.description ?? ''}`.toLowerCase().includes(q))), [q])
  const catSel = [...fc].filter((c) => !c.startsWith('PF:'))
  const pfSel = PLATFORM.filter((x) => fc.has('PF:' + x.k))
  const C = catSel.length ? D.cats.filter((c) => catSel.includes(c.n)) : D.cats
  const usesCat = (p: PRow, c: Cat) => c.mods.some((m) => p.mods.has(m.n))
  const R = D.rows.filter((p) => (!fv.size || fv.has(p.v)) && matchP(p) && (!catSel.length || C.some((c) => usesCat(p, c))) && pfSel.every((x) => p[x.k]))
  const qcats = new Set<string>()
  if (q) for (const p of R) for (const c of C) if (c.mods.some((m) => p.mods.has(m.n) && hitMod(p, m.n))) qcats.add(c.n)
  const isOpen = (c: Cat) => open.has(c.n) || qcats.has(c.n) || fc.has(c.n)
  const anyFilter = !!(q || fv.size || fc.size)
  const allMods = D.cats.reduce((a, c) => a + c.mods.length, 0)
  const catCount = (p: PRow, cs = C) => cs.reduce((x, c) => x + c.mods.filter((m) => p.mods.has(m.n)).length, 0)

  /* ---- layout: the matrix fills the rest of the window; stretch when narrow; exact sticky offsets ---- */
  useLayoutEffect(() => {
    const mt = tblRef.current; const mx = mxRef.current
    if (!mt || !mx) return
    mt.classList.remove('wide', 'stretch')
    let next: '' | 'wide' | 'stretch' = ''
    if (mt.offsetWidth < mx.clientWidth) { mt.classList.add('wide'); next = 'wide'; if (mt.offsetWidth > mx.clientWidth + 1) { mt.classList.remove('wide'); mt.classList.add('stretch'); next = 'stretch' } }
    setMode(next)
    const th = mt.querySelector('thead tr th.cat') as HTMLElement | null; if (th) setH1(th.offsetHeight)
  })
  // the matrix takes exactly the space left in the window; re-measured whenever anything above it changes height (filters wrapping, category buttons, window resize)
  useEffect(() => {
    const measure = () => {
      const mx = mxRef.current; if (!mx) return
      const top = mx.getBoundingClientRect().top + window.scrollY
      const h = Math.max(300, Math.round(window.innerHeight - top - 22))
      setMxH((old) => (Math.abs(old - h) > 1 ? h : old)); setMode((m) => m)
    }
    measure()
    // content above the matrix (app header, banner, wrapped filters) can shift it without changing its own size: watch the whole page too
    const ro = new ResizeObserver(measure); if (rootRef.current) ro.observe(rootRef.current); ro.observe(document.body)
    window.addEventListener('resize', measure); window.addEventListener('load', measure)
    const timers = [60, 300, 900, 2000].map((ms) => setTimeout(measure, ms))
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('load', measure); timers.forEach(clearTimeout) }
  }, [view, full, ready, R.length === 0])

  // row + column crosshair: hovering a cell highlights its whole column header and cells
  const onMove = (e: React.MouseEvent) => {
    const t = (e.target as HTMLElement).closest('[data-col]') as HTMLElement | null; const col = t?.dataset.col ?? null
    if (col === hoverCol.current) return
    const tbl = tblRef.current; if (!tbl) return
    tbl.querySelectorAll('.hc').forEach((n) => n.classList.remove('hc'))
    hoverCol.current = col
    if (col) tbl.querySelectorAll('[data-col]').forEach((n) => { if ((n as HTMLElement).dataset.col === col) n.classList.add('hc') })
  }
  const onLeave = () => { hoverCol.current = null; tblRef.current?.querySelectorAll('.hc').forEach((n) => n.classList.remove('hc')) }

  const toggleSet = (s: Set<string>, v: string, set: (x: Set<string>) => void) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); set(n) }
  const clearFilters = () => { setFv(new Set()); setFc(new Set()) }
  const verts = D.verts.filter((v) => R.some((p) => p.v === v))
  const span = C.reduce((a, c) => a + (isOpen(c) ? c.mods.length : 1), 0) + 4

  function exp(kind: 'csv' | 'xlsx') {
    const cols = C.flatMap((c) => c.mods.map((m) => ({ c: c.n, m: m.n })))
    exportRows('module-matrix', R.map((p) => {
      const r: Record<string, unknown> = { Vertical: p.v, Project: `${p.id} ${label(p)}`, System: p.sys, 'Mobile / handheld': p.mob ? '✓' : '', 'AI assistant': p.ai ? '✓' : '', 'Standard modules used': catCount(p) }
      cols.forEach((x) => { r[`${x.c} › ${x.m}`] = p.mods.has(x.m) ? '✓' : '' }); return r
    }), kind)
  }

  if (projects.isLoading || modules.isLoading || catq.isLoading) return <Spinner />
  if (projects.error || modules.error) return <ErrorBox error={projects.error ?? modules.error} />

  const Tick = () => <Check aria-label="Uses this module" strokeWidth={3.5} />
  const kpi = [
    ['projects', R.length, D.rows.length, 'Projects', 'Rank projects by number of modules'],
    ['modules', new Set(R.flatMap((p) => C.flatMap((c) => c.mods.filter((m) => p.mods.has(m.n)).map((m) => m.n)))).size, allMods, 'Modules in use', 'Most reused modules'],
    ['cats', C.filter((c) => R.some((p) => usesCat(p, c))).length, D.cats.length, 'Categories', 'Projects per category; select one to filter'],
    ['verts', new Set(R.map((p) => p.v)).size, new Set(D.rows.map((p) => p.v)).size, 'Verticals', 'Projects per vertical; select one to filter'],
  ] as const
  const views: { k: View; t: string; icon: React.ReactNode; tip: string }[] = [
    { k: 'matrix', t: 'Matrix', icon: <Grid3x3 className="h-4 w-4" />, tip: 'Projects against modules, with ticks and counts' },
    { k: 'project', t: 'By project', icon: <LayoutGrid className="h-4 w-4" />, tip: 'Every project with the names of all its modules' },
    { k: 'module', t: 'By module', icon: <List className="h-4 w-4" />, tip: 'Every module with the projects that use it' },
  ]

  return (
    <div ref={rootRef} className={cn('mtx', dense && 'dense', sel && 'min-[1100px]:pr-[480px] transition-[padding] duration-200', full && 'full fixed inset-0 z-40 flex flex-col overflow-auto bg-[#f5f3ec] p-3')}>
      {/* slim header: title, stat pills, view switch */}
      <header className="mb-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="text-xl font-semibold leading-tight text-[var(--gc-brand)]">Industry – Module Matrix</h1>
          <p className="text-[13px] text-[var(--gc-text-3)]" title="Numbers show how many of a category’s modules a project uses (darker = more). Use the category buttons, or click a number or header, to show the actual modules as ticks. Hover a cell to follow its row and column. By project and By module list everything as plain text. A clock marks a vertical that still needs confirming.">Which standard modules each project uses, grouped by industry · <u className="cursor-help decoration-dotted">how to read this</u></p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {kpi.map(([k, n, tot, lbl, tip]) => (
            <button key={k} type="button" title={tip} aria-pressed={!!sel && 'list' in sel && sel.list === k} onClick={() => setSel(sel && 'list' in sel && sel.list === k ? null : { list: k })}
              className={cn('rounded-lg border px-2.5 py-1 text-left text-[13px] leading-tight hover:border-[var(--gc-brand-2)]', sel && 'list' in sel && sel.list === k ? 'border-[var(--gc-brand)] bg-[var(--gc-tint)]' : 'border-[var(--gc-info-border)] bg-[var(--gc-wash)]')}>
              <b className="text-base tabular-nums text-[var(--gc-brand)]">{n}</b>{anyFilter && n !== tot && <small className="text-[var(--gc-text-3)]"> / {tot}</small>} <span className="text-[var(--gc-text-2)]">{lbl}</span>
            </button>))}
          <div role="tablist" aria-label="View" className="ml-1 inline-flex overflow-hidden rounded-lg border border-slate-300 bg-white">
            {views.map((x) => (
              <button key={x.k} role="tab" aria-selected={view === x.k} title={x.tip} onClick={() => setView(x.k)}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium', view === x.k ? 'bg-emerald-800 text-white' : 'text-slate-700 hover:bg-emerald-50')}>{x.icon}{x.t}</button>))}
          </div>
        </div>
      </header>

      {/* one compact tool row */}
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-[1_1_240px]">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" aria-hidden />
          <input type="search" aria-label="Search projects, modules or sub-modules" placeholder="Search projects, modules or sub-modules" value={qLive} onChange={(e) => setQLive(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-400 bg-white pl-8 pr-3 text-sm focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
        </div>
        <Combo label="Filter by industry vertical" placeholder="All industry verticals" icon={<Building2 className="h-4 w-4" />} sel={fv} onChange={setFv}
          short={(v) => v.split(',')[0].split(' and ')[0]} items={D.verts.map((v) => ({ v, t: v, n: D.rows.filter((p) => p.v === v).length }))} />
        <Combo label="Filter by module category or platform" placeholder="All module categories" icon={<Grid3x3 className="h-4 w-4" />} sel={fc} onChange={setFc}
          short={(v) => (v.startsWith('PF:') ? 'Platform: ' + PLATFORM.find((x) => 'PF:' + x.k === v)!.t : v)}
          items={[...D.cats.map((c) => ({ v: c.n, t: c.n, keys: c.mods.map((m) => m.n), n: D.rows.filter((p) => usesCat(p, c)).length })), ...PLATFORM.map((x) => ({ v: 'PF:' + x.k, t: 'Platform: ' + x.t, keys: ['platform', x.t], n: D.rows.filter((p) => p[x.k]).length }))]} />
        {(fv.size > 0 || fc.size > 0) && <button type="button" className="h-9 text-sm font-medium text-emerald-800 underline" onClick={clearFilters}>Clear filters</button>}
        {anyFilter && <span className="text-sm text-slate-500">{R.length} of {D.rows.length} projects</span>}
        <div className="ml-auto flex items-center gap-1.5">
          {view === 'matrix' && (<>
            <button type="button" className="grid h-9 place-items-center rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] hover:bg-emerald-50" title="Open every category" onClick={() => { setOpen(new Set(D.cats.map((c) => c.n))); setShut(new Set()) }}><span className="flex items-center gap-1"><ChevronsDown className="h-4 w-4" />Expand all</span></button>
            <button type="button" className="grid h-9 place-items-center rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] hover:bg-emerald-50" title="Collapse every category and industry group" onClick={() => { setOpen(new Set()); setShut(new Set()) }}><span className="flex items-center gap-1"><ChevronsUp className="h-4 w-4" />Collapse all</span></button>
            <button type="button" className="grid h-9 place-items-center rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] hover:bg-emerald-50" title={dense ? 'Switch to larger rows' : 'Switch to compact rows'} onClick={() => setDense((d) => !d)}><span className="flex items-center gap-1"><Rows3 className="h-4 w-4" />{dense ? 'Compact' : 'Comfortable'}</span></button>
          </>)}
          <button type="button" className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 bg-white hover:bg-emerald-50" title={full ? 'Exit full screen (Esc)' : 'Full screen'} aria-label={full ? 'Exit full screen' : 'Full screen'} onClick={() => setFull((f) => !f)}>{full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
          <Button size="sm" variant="secondary" className="h-9" onClick={() => exp('csv')}><Download className="h-4 w-4" />CSV</Button>
          <Button size="sm" variant="secondary" className="h-9" onClick={() => exp('xlsx')}><Download className="h-4 w-4" />Excel</Button>
        </div>
      </div>

      {view === 'matrix' && (
        <>
          {/* category switcher: one click opens or closes a category's module columns */}
          <div className="mb-1.5 flex items-center gap-1 overflow-x-auto pb-1" aria-label="Open or close categories">
            <span className="mr-1 shrink-0 text-[12.5px] font-semibold text-slate-500">Show modules for:</span>
            {D.cats.map((c) => { const o = isOpen(c); const n = R.filter((p) => usesCat(p, c)).length
              return (
                <button key={c.n} type="button" aria-pressed={o} title={`${o ? 'Hide' : 'Show'} the ${c.mods.length} modules of ${c.n} (${n} project${n === 1 ? '' : 's'} use it)`}
                  onClick={() => { if (!fc.has(c.n)) toggleSet(open, c.n, setOpen) }}
                  className={cn('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[12.5px] leading-5', o ? 'border-emerald-800 bg-emerald-800 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-700 hover:bg-emerald-50')}>
                  {c.n}<span className={cn('rounded-full px-1.5 text-[11px] tabular-nums', o ? 'bg-white/25' : 'bg-slate-100 text-slate-500')}>{n}</span>
                </button>) })}
          </div>

          <div className="rounded-xl border border-[var(--gc-border)] bg-white shadow-sm">
            <div ref={mxRef} className="mx" style={{ height: full ? 'calc(100dvh - 150px)' : mxH, maxHeight: 'none' }}>
              {R.length === 0 ? (
                <p className="p-6 text-[15px] text-[var(--gc-text-2)]">{D.rows.length === 0 ? 'No projects yet. Add a project and its modules (set each module’s Standard module) and they appear here automatically.' : 'No project matches these filters. Remove a filter or shorten the search.'}</p>
              ) : (
                <table ref={tblRef} className={cn('m', mode)} style={{ ['--h1' as string]: h1 + 'px' }} onMouseOver={onMove} onMouseLeave={onLeave}>
                  <thead>
                    <tr>
                      <th className="p" rowSpan={2}>Project / client<small>grouped by industry vertical</small></th>
                      <th className="cat open pfg" colSpan={2} title="How the system is delivered">Platform</th>
                      {C.map((c) => { const o = isOpen(c); return (
                        <th key={c.n} data-col={o ? undefined : c.n} className={cn('cat', o && 'open')} colSpan={o ? c.mods.length : 1} title={`${o ? 'Collapse' : 'Expand'} ${c.n}`} onClick={() => { if (!fc.has(c.n)) toggleSet(open, c.n, setOpen) }}>
                          {o ? <><ChevronDown /> {c.n}</> : <CatHead n={c.n} />}</th>) })}
                      <th rowSpan={2} data-col="__total" style={{ padding: 8, fontSize: 12.5 }}>Total</th>
                    </tr>
                    <tr>
                      {PLATFORM.map((x) => (
                        <th key={x.k} data-col={'PF:' + x.k} className={cn('mh pf', sel && 'pf' in sel && sel.pf === x.k && 'sel')} title={`${x.t}: projects that include it`} onClick={() => setSel({ pf: x.k })}>
                          <span>{x.k === 'mob' ? <Smartphone className="inline h-3.5 w-3.5" /> : <Bot className="inline h-3.5 w-3.5" />} {x.t}</span></th>))}
                      {C.map((c) => isOpen(c)
                        ? c.mods.map((m) => <th key={c.n + m.n} data-col={m.n} className={cn('mh', sel && 'mod' in sel && sel.mod === m.n && 'sel')} title={m.n} onClick={() => setSel({ mod: m.n })}><span>{m.n}</span></th>)
                        : <th key={c.n} data-col={c.n} className="ch"><span>{c.mods.length} module{c.mods.length > 1 ? 's' : ''}</span></th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {verts.map((v) => {
                      const ps = R.filter((p) => p.v === v); const closed = shut.has(v) && !q
                      return (
                        <Fragment key={v}>
                          <tr className="grp"><td colSpan={span}><button type="button" aria-expanded={!closed} onClick={() => toggleSet(shut, v, setShut)}>{closed ? <ChevronRight /> : <ChevronDown />}{v} <span>· {ps.length} project{ps.length > 1 ? 's' : ''}</span></button></td></tr>
                          {!closed && ps.map((p) => {
                            const selP = sel && 'p' in sel && sel.p === p.pid
                            let tot = 0
                            return (
                              <tr key={p.pid}>
                                <td className={cn('p', selP && !(sel as { m: string | null }).m && 'sel')}>
                                  <button type="button" title={`${p.id} ${label(p)}${p.sys && p.client ? ' – ' + p.sys : ''}${p.desc ? '\n' + p.desc : ''}`} onClick={() => setSel({ p: p.pid, m: null })}>
                                    {dense ? (
                                      <span className="flex items-baseline gap-1.5 overflow-hidden whitespace-nowrap"><b className="shrink-0">{p.id}</b><b className="min-w-0 truncate font-semibold">{label(p)}</b>{p.client && p.sys && <small className="min-w-0 flex-1 truncate">· {p.sys}</small>}{p.conf && <Clock className="cf ml-auto inline-block shrink-0" aria-label="Vertical to confirm" />}</span>
                                    ) : (
                                      <><b>{p.id} {label(p)}</b><small>{p.client ? p.sys : p.ind} {p.conf && <span className="cf" title="Nearest fit: please confirm the vertical"><Clock className="inline" /> confirm</span>}</small></>
                                    )}
                                  </button></td>
                                {PLATFORM.map((x) => p[x.k]
                                  ? <td key={x.k} data-col={'PF:' + x.k} className={cn('c y', selP && (sel as { m: string | null }).m === x.n && 'sel')} title={`${label(p)} · ${x.t}`} onClick={() => setSel({ p: p.pid, m: x.n })}><Tick /></td>
                                  : <td key={x.k} data-col={'PF:' + x.k} className="c" />)}
                                {C.map((c) => {
                                  if (isOpen(c)) return c.mods.map((m) => { const y = p.mods.has(m.n); if (y) tot++
                                    return y ? <td key={c.n + m.n} data-col={m.n} className={cn('c y', hitMod(p, m.n) && 'hit', selP && (sel as { m: string | null }).m === m.n && 'sel')} title={`${label(p)} · ${m.n}`} onClick={() => setSel({ p: p.pid, m: m.n })}><Tick /></td> : <td key={c.n + m.n} data-col={m.n} className="c" /> })
                                  const n = c.mods.filter((m) => p.mods.has(m.n)).length; tot += n
                                  const ratio = n / c.mods.length
                                  return n
                                    ? <td key={c.n} data-col={c.n} className="c k" style={{ background: `rgba(47,158,91,${(0.14 + 0.5 * ratio).toFixed(2)})` }} title={`${label(p)} · ${c.n}: ${n} of ${c.mods.length} modules. Click to show them`} onClick={() => toggleSet(open, c.n, setOpen)}>{n}</td>
                                    : <td key={c.n} data-col={c.n} className="c e" title={`${label(p)} · ${c.n}: none`} onClick={() => toggleSet(open, c.n, setOpen)} />
                                })}
                                <td data-col="__total" className="c t" title={catSel.length ? 'Modules in the selected categories' : 'All standard modules'}>{catSel.length ? tot : [...p.mods].filter((m) => !PFN.includes(m)).length}</td>
                              </tr>)
                          })}
                        </Fragment>)
                    })}
                    <tr className="tot">
                      <td className="p">Projects using it</td>
                      {PLATFORM.map((x) => <td key={x.k} data-col={'PF:' + x.k}>{R.filter((p) => p[x.k]).length}</td>)}
                      {C.map((c) => isOpen(c) ? c.mods.map((m) => <td key={c.n + m.n} data-col={m.n}>{R.filter((p) => p.mods.has(m.n)).length}</td>) : <td key={c.n} data-col={c.n}>{R.filter((p) => usesCat(p, c)).length}</td>)}
                      <td data-col="__total">{R.reduce((a, p) => a + catCount(p), 0)}</td>
                    </tr>
                  </tbody>
                </table>)}
            </div>
          </div>

        </>
      )}

      {view === 'project' && <ByProject D={D} R={R} C={C} setSel={setSel} q={q} hitMod={hitMod} />}
      {view === 'module' && <ByModule D={D} R={R} C={C} setSel={setSel} q={q} hitMod={hitMod} />}

      <Sheet D={D} R={R} C={C} sel={sel} setSel={setSel} fv={fv} fc={fc} setFv={setFv} setFc={setFc} catSel={catSel} pfSel={pfSel} matchP={matchP} usesCat={usesCat} anyFilter={anyFilter} clear={clearFilters} />
    </div>
  )
}

/* ------------------------------------------------------------------ plain-text views */
function ByProject({ D, R, C, setSel, q, hitMod }: { D: Model; R: PRow[]; C: Cat[]; setSel: (s: Sel) => void; q: string; hitMod: (p: PRow, m: string) => boolean }) {
  const verts = D.verts.filter((v) => R.some((p) => p.v === v))
  if (!R.length) return <p className="p-6 text-[15px] text-[var(--gc-text-2)]">No project matches these filters.</p>
  return (
    <div className="space-y-5 pb-8">
      {verts.map((v) => (
        <section key={v}>
          <h2 className="sticky top-0 z-10 mb-2 bg-[#f5f3ec]/95 py-1 text-[15px] font-semibold text-[var(--gc-brand)] backdrop-blur">{v} <span className="font-normal text-[var(--gc-text-2)]">· {R.filter((p) => p.v === v).length} projects</span></h2>
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {R.filter((p) => p.v === v).map((p) => {
              const total = [...p.mods].filter((m) => !PFN.includes(m)).length
              return (
                <article key={p.pid} className="rounded-xl border border-[var(--gc-border)] bg-white p-3.5 shadow-sm">
                  <button type="button" className="block w-full text-left" onClick={() => setSel({ p: p.pid, m: null })}>
                    <h3 className="text-[15px] font-semibold leading-snug text-[var(--gc-text)] hover:text-[var(--gc-brand)]">{p.id} · {label(p)}</h3>
                    {p.client && p.sys && <p className="text-[13px] text-[var(--gc-text-2)]">{p.sys}</p>}
                  </button>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[12px]">
                    <span className="rounded-full bg-[var(--gc-wash)] px-2 py-0.5 font-semibold text-[var(--gc-brand)] ring-1 ring-[var(--gc-info-border)]">{total} standard modules</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{p.orig} original</span>
                    {p.mob && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">Mobile / handheld</span>}{p.ai && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">AI assistant</span>}
                    {p.conf && <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gc-warn-bg)] px-2 py-0.5 text-[var(--gc-warn)]"><Clock className="h-3 w-3" />vertical to confirm</span>}
                  </div>
                  <div className="mt-2.5 space-y-2">
                    {C.map((c) => { const ms = c.mods.filter((m) => p.mods.has(m.n)); if (!ms.length) return null
                      return (
                        <div key={c.n}>
                          <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">{c.n} <span className="font-normal normal-case text-slate-400">({ms.length}/{c.mods.length})</span></p>
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            {ms.map((m) => <button key={m.n} type="button" title={`${(p.subs[m.n] ?? []).length} original module(s)`} onClick={() => setSel({ p: p.pid, m: m.n })}
                              className={cn('rounded-md px-2 py-0.5 text-left text-[13px] ring-1 hover:bg-emerald-100', hitMod(p, m.n) ? 'bg-amber-100 ring-amber-300' : 'bg-emerald-50 ring-emerald-200 text-emerald-950')}>{m.n}</button>)}
                          </div>
                        </div>) })}
                    {total === 0 && <p className="text-[13px] text-slate-400">No standard modules recorded yet.</p>}
                  </div>
                </article>)
            })}
          </div>
        </section>))}
      {q && <p className="text-[13px] text-slate-500">Modules matching “{q}” are highlighted.</p>}
    </div>
  )
}

function ByModule({ D, R, C, setSel, q, hitMod }: { D: Model; R: PRow[]; C: Cat[]; setSel: (s: Sel) => void; q: string; hitMod: (p: PRow, m: string) => boolean }) {
  return (
    <div className="space-y-4 pb-8">
      {C.map((c) => {
        const rowsM = c.mods.map((m) => ({ m, ps: R.filter((p) => p.mods.has(m.n)) })); const any = rowsM.some((x) => x.ps.length)
        if (anyFilterOnly(q, R, D) && !any) return null
        return (
          <section key={c.n} className="rounded-xl border border-[var(--gc-border)] bg-white shadow-sm">
            <h2 className="rounded-t-xl bg-[var(--gc-tint)] px-4 py-2 text-[15px] font-semibold text-[var(--gc-brand)]">{c.n} <span className="font-normal text-[var(--gc-text-2)]">· {c.mods.length} modules · {R.filter((p) => c.mods.some((m) => p.mods.has(m.n))).length} projects</span></h2>
            <ul className="divide-y divide-[var(--gc-border)]">
              {rowsM.map(({ m, ps }) => (
                <li key={m.n} className="grid gap-x-4 gap-y-1 px-4 py-2.5 md:grid-cols-[minmax(220px,300px)_1fr]">
                  <div><button type="button" className="text-left text-[14px] font-semibold hover:text-[var(--gc-brand)]" onClick={() => setSel({ mod: m.n })}>{m.n}</button>
                    <p className="text-[12.5px] text-slate-500">{ps.length} project{ps.length === 1 ? '' : 's'}</p></div>
                  <div className="flex flex-wrap gap-1">
                    {ps.length === 0 && <span className="text-[13px] text-slate-400">No project uses this module yet</span>}
                    {ps.map((p) => <button key={p.pid} type="button" title={`${p.v}${p.sys && p.client ? ' – ' + p.sys : ''}`} onClick={() => setSel({ p: p.pid, m: m.n })}
                      className={cn('rounded-md px-2 py-0.5 text-[13px] ring-1 hover:bg-emerald-100', hitMod(p, m.n) ? 'bg-amber-100 ring-amber-300' : 'bg-emerald-50 ring-emerald-200 text-emerald-950')}><b className="font-semibold">{p.id}</b> {label(p)}</button>)}
                  </div>
                </li>))}
            </ul>
          </section>)
      })}
    </div>
  )
}
const anyFilterOnly = (q: string, R: PRow[], D: Model) => !!q || R.length !== D.rows.length

/* ------------------------------------------------------------------ side sheet */
function SubList({ list }: { list: ModuleRow[] }) {
  if (!list.length) return <p className="py-2 text-sm text-slate-400">No sub-modules recorded.</p>
  return <ul className="sub">{list.map((s) => <li key={s.id}><b>{s.name}</b>{s.status !== 'Not Started' && <span className="text-slate-400"> · {s.status}</span>}{s.description && <p>{s.description}</p>}</li>)}</ul>
}
const Sum = ({ t, n }: { t: React.ReactNode; n: React.ReactNode }) => <summary><ChevronRight />{t}<span>{n}</span></summary>

function Ranked({ items }: { items: { t: string; n: number; s?: string; on?: boolean; click: () => void }[] }) {
  const mx = Math.max(1, ...items.map((x) => x.n))
  return <ul className="rk">{items.map((x) => <li key={x.t} className={x.on ? 'on' : ''}><button type="button" onClick={x.click}><b>{x.t}</b><em>{x.n}</em>{x.s && <small>{x.s}</small>}<i><s style={{ width: `${Math.round((100 * x.n) / mx)}%` }} /></i></button></li>)}</ul>
}

function Sheet({ D, R, C, sel, setSel, fv, fc, setFv, setFc, catSel, pfSel, matchP, usesCat, anyFilter, clear }: {
  D: Model; R: PRow[]; C: Cat[]; sel: Sel; setSel: (s: Sel) => void; fv: Set<string>; fc: Set<string>
  setFv: (s: Set<string>) => void; setFc: (s: Set<string>) => void; catSel: string[]; pfSel: typeof PLATFORM; matchP: (p: PRow) => boolean
  usesCat: (p: PRow, c: Cat) => boolean; anyFilter: boolean; clear: () => void
}) {
  const find = (pid: string) => D.rows.find((x) => x.pid === pid)
  const toggle = (s: Set<string>, v: string, set: (x: Set<string>) => void) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); set(n) }
  let T: React.ReactNode = ''; let K: React.ReactNode = ''; let B: React.ReactNode = null; let A: React.ReactNode = null
  const modByName = (n: string) => { for (const c of D.cats) for (const m of c.mods) if (m.n === n) return { c, m }; return null }
  const sc = anyFilter ? ' (current filters)' : ''
  const openBtn = (pid: string, t: string) => <Link className="inline-flex items-center rounded-lg bg-emerald-800 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-900" href={`/project/?id=${pid}`}>{t}</Link>
  if (sel && 'list' in sel) {
    if (sel.list === 'projects') { T = 'Projects by module count'; K = `${R.length} project${R.length === 1 ? '' : 's'}${sc}`
      B = <><p className="hint">Select a project to open it.</p><Ranked items={R.map((p) => ({ t: `${p.id} ${label(p)}`, n: catSel.length ? C.reduce((a, c) => a + c.mods.filter((m) => p.mods.has(m.n)).length, 0) : [...p.mods].filter((m) => !PFN.includes(m)).length, s: p.v, click: () => setSel({ p: p.pid, m: null }) })).sort((a, b) => b.n - a.n)} /></> }
    else if (sel.list === 'modules') { const ms: { t: string; n: number; s: string; click: () => void }[] = []
      for (const c of C) for (const m of c.mods) { const n = R.filter((p) => p.mods.has(m.n)).length; if (n) ms.push({ t: m.n, n, s: c.n, click: () => setSel({ mod: m.n }) }) }
      T = 'Most reused modules'; K = `${ms.length} module${ms.length === 1 ? '' : 's'} in use${sc}`; B = <><p className="hint">Number of projects using each module. Select one to open it.</p><Ranked items={ms.sort((a, b) => b.n - a.n)} /></> }
    else if (sel.list === 'cats') { T = 'Projects per category'; K = `${D.cats.length} categories${sc}`
      const base = D.rows.filter((p) => (!fv.size || fv.has(p.v)) && matchP(p) && pfSel.every((x) => p[x.k]))
      B = <><p className="hint">Select a category to add it to the filter, or select it again to remove it.</p><Ranked items={D.cats.map((c) => ({ t: c.n, n: base.filter((p) => usesCat(p, c)).length, s: `${c.mods.length} module${c.mods.length > 1 ? 's' : ''}`, on: fc.has(c.n), click: () => toggle(fc, c.n, setFc) })).sort((a, b) => b.n - a.n)} /></> }
    else { T = 'Projects per vertical'; K = 'Industry verticals'
      const base = D.rows.filter((p) => matchP(p) && (!catSel.length || C.some((c) => usesCat(p, c))) && pfSel.every((x) => p[x.k]))
      B = <><p className="hint">Select a vertical to add it to the filter, or select it again to remove it.</p><Ranked items={D.verts.map((v) => ({ t: v, n: base.filter((p) => p.v === v).length, on: fv.has(v), click: () => toggle(fv, v, setFv) })).filter((x) => x.n).sort((a, b) => b.n - a.n)} /></> }
    if (anyFilter) A = <Button variant="secondary" onClick={clear}>Clear filters</Button>
  } else if (sel && 'p' in sel) {
    const p = find(sel.p)
    if (p) {
      if (sel.m) { const pf = PLATFORM.find((x) => x.n === sel.m); const found = modByName(sel.m)
        T = pf ? pf.t : sel.m; K = `${p.id} ${label(p)} · ${pf ? 'Platform' : found?.c.n ?? ''}`
        B = <><h3>Original sub-modules</h3><SubList list={p.subs[sel.m] ?? []} /></>
        A = <>{openBtn(p.pid, 'Open the project')}{pf ? <Button variant="secondary" onClick={() => setSel({ pf: pf.k })}>All {pf.t} projects</Button> : <Button variant="secondary" onClick={() => setSel({ mod: sel.m! })}>All projects using it</Button>}</>
      } else {
        T = label(p); K = `${p.id}${p.client && p.sys ? ' · ' + p.sys : ''}`
        B = <>
          <span className="chip v">{p.v}</span>{p.conf && <span className="chip w"><Clock className="h-3.5 w-3.5" />Vertical to confirm</span>}{p.ind && <span className="chip">{p.ind}</span>}{p.mob && <span className="chip">Mobile / handheld</span>}{p.ai && <span className="chip">AI assistant</span>}
          <h3>About</h3>{p.desc ? <p className="whitespace-pre-wrap leading-relaxed">{p.desc}</p> : <p className="text-slate-400">No description recorded yet.</p>}
          {p.flow && <><h3>Overall flow</h3><ol className="flow">{p.flow.split('→').map((x) => x.trim()).filter(Boolean).map((x, i, a) => <Fragment key={i}><li>{x}</li>{i < a.length - 1 && <li className="ar" aria-hidden>→</li>}</Fragment>)}</ol></>}
          <p className="mt-3 text-[13px] text-slate-500">{[...p.mods].filter((m) => !PFN.includes(m)).length} standard modules · {p.orig} original modules</p>
          {D.cats.map((c) => { const ms = c.mods.filter((m) => p.mods.has(m.n)); if (!ms.length) return null
            return <Fragment key={c.n}><h3>{c.n}</h3>{ms.map((m) => <details key={m.n}><Sum t={m.n} n={(p.subs[m.n] ?? []).length} /><SubList list={p.subs[m.n] ?? []} /></details>)}</Fragment> })}
          {PFN.some((m) => p.subs[m]) && <><h3>Platform</h3>{PFN.filter((m) => p.subs[m]).map((m) => <details key={m}><Sum t={m} n={p.subs[m].length} /><SubList list={p.subs[m]} /></details>)}</>}
        </>
        A = openBtn(p.pid, 'Open the project page')
      }
    }
  } else if (sel && 'pf' in sel) {
    const x = PLATFORM.find((y) => y.k === sel.pf)!; const ps = D.rows.filter((p) => p[x.k])
    T = x.t; K = `Platform · ${ps.length} project${ps.length === 1 ? '' : 's'}`
    B = <><h3>Projects</h3>{ps.map((p) => <details key={p.pid}><Sum t={`${p.id} ${label(p)}`} n={(p.subs[x.n] ?? []).length} /><SubList list={p.subs[x.n] ?? []} /></details>)}</>
    A = <Button variant="secondary" onClick={() => toggle(fc, 'PF:' + x.k, setFc)}>{fc.has('PF:' + x.k) ? 'Show all projects' : 'Show only these projects'}</Button>
  } else if (sel && 'mod' in sel) {
    const f = modByName(sel.mod); const ps = D.rows.filter((p) => p.mods.has(sel.mod))
    T = sel.mod; K = `${f?.c.n ?? 'Module'} · used by ${ps.length} project${ps.length === 1 ? '' : 's'}`
    B = <><h3>Projects</h3>{ps.length ? ps.map((p) => <details key={p.pid}><Sum t={`${p.id} ${label(p)}`} n={(p.subs[sel.mod] ?? []).length} /><SubList list={p.subs[sel.mod] ?? []} /></details>) : <p className="text-slate-400">No projects use this module yet.</p>}
      {f && f.m.old.length > 0 && <><h3>Built from the original modules</h3><ul className="sub">{f.m.old.map((o) => <li key={o.n}><b>{o.n}</b> <span className="text-slate-400">· {o.c} · {o.u} project{o.u === 1 ? '' : 's'}</span>{o.w && <p>{o.w}</p>}</li>)}</ul></>}</>
  }
  return (
    <aside className={cn('sheet', sel && 'on')} role="dialog" aria-modal="false" aria-labelledby="mtx-shT">
      <div className="sh"><div><h2 id="mtx-shT">{T}</h2><p>{K}</p></div>
        <button type="button" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-emerald-50" aria-label="Close details" title="Close (Esc)" onClick={() => setSel(null)}><X className="h-4 w-4" /></button></div>
      <div className="sb">{B}</div>
      {A && <div className="flex flex-wrap gap-2 border-t border-[var(--gc-border)] p-3.5">{A}</div>}
    </aside>
  )
}

export default function MatrixPage() { return <Suspense fallback={<Spinner />}><Inner /></Suspense> }

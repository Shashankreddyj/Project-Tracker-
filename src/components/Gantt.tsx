'use client'
import { useRouter } from 'next/navigation'
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { addDays, addMonths, addYears, differenceInCalendarDays, format, parseISO, startOfMonth, startOfQuarter, startOfWeek, startOfYear } from 'date-fns'
import { ChevronDown, ChevronRight, Diamond, Download, Printer, AlertTriangle, Ban } from 'lucide-react'
import { friendlyError, supabase } from '@/lib/supabase'
import type { DevItemRow, Milestone, ModuleRow, ProjectRow } from '@/lib/types'
import { cn, fmtDate, today, variance } from '@/lib/utils'
import { Button, ErrorBox, Field, Input, Modal, errMsg, toast } from './ui'
import { useInvalidate } from './forms'

type Zoom = 'day' | 'week' | 'month' | 'quarter' | 'year'
const PX: Record<Zoom, number> = { day: 30, week: 9, month: 3.2, quarter: 1.1, year: 0.32 }
const ROW_H = 38
const LEFT_W = 340
const iso = (d: Date) => format(d, 'yyyy-MM-dd')

interface GRow {
  key: string; level: 0 | 1 | 2; kind: 'project' | 'module' | 'item'; label: string; sub: string; href: string; status?: string
  progress: number | null; bs?: string | null; be?: string | null; fs?: string | null; fe?: string | null
  overdue?: boolean; blocked?: boolean; atRisk?: boolean; done?: boolean; owner?: string | null; health?: string | null
  milestones: Milestone[]; entityId: string; editable: boolean; table: 'projects' | 'modules' | null; hasChildren?: boolean
}

interface Props {
  projects: ProjectRow[]; modules: ModuleRow[]; milestones: Milestone[]; items?: DevItemRow[]
  canEditProject: (pid: string) => boolean; canEditModule: (m: ModuleRow) => boolean
  defaultZoom?: Zoom; showItems?: boolean; title?: string
}

export function Gantt({ projects, modules, milestones, items = [], canEditProject, canEditModule, defaultZoom = 'month', showItems = false, title = 'timeline' }: Props) {
  const router = useRouter()
  const [zoom, setZoom] = useState<Zoom>(defaultZoom)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [layer, setLayer] = useState(showItems)
  const [drag, setDrag] = useState<{ key: string; mode: 'move' | 'start' | 'end'; x0: number; delta: number } | null>(null)
  const [pending, setPending] = useState<{ row: GRow; fs: string; fe: string } | null>(null)
  const [hover, setHover] = useState<{ row: GRow; x: number; y: number } | null>(null)
  const dragMoved = useRef(false)
  const px = PX[zoom]
  const t = today()

  const rows = useMemo(() => {
    const out: GRow[] = []
    for (const p of projects) {
      const mods = modules.filter((m) => m.project_id === p.id && !m.archived_at)
      const fsAll = mods.map((m) => m.forecast_start).filter(Boolean) as string[]
      const feAll = mods.map((m) => m.forecast_end).filter(Boolean) as string[]
      const isOpen = open[p.id] ?? projects.length === 1
      out.push({
        key: p.id, level: 0, kind: 'project', label: `${p.project_code} · ${p.name}`, sub: p.lifecycle_status, href: `/project/?id=${p.id}`, status: p.lifecycle_status,
        progress: p.progress, bs: p.baseline_start ?? (mods.map((m) => m.baseline_start).filter(Boolean).sort()[0] as string | undefined),
        be: p.baseline_end ?? (mods.map((m) => m.baseline_end).filter(Boolean).sort().at(-1) as string | undefined),
        fs: p.forecast_start ?? fsAll.sort()[0], fe: p.forecast_end ?? feAll.sort().at(-1),
        overdue: !!p.forecast_end && p.forecast_end < t && !['Completed', 'Cancelled'].includes(p.lifecycle_status),
        blocked: p.health === 'Blocked', atRisk: p.health === 'At Risk' || p.health === 'Off Track', done: p.lifecycle_status === 'Completed',
        owner: p.owner_name, health: p.health, milestones: milestones.filter((x) => x.project_id === p.id && !x.module_id),
        entityId: p.id, editable: canEditProject(p.id), table: 'projects', hasChildren: mods.length > 0,
      })
      if (!isOpen) continue
      for (const m of mods) {
        out.push({
          key: m.id, level: 1, kind: 'module', label: `${m.module_code} · ${m.name}`, sub: m.status, href: `/module/?id=${m.id}`, status: m.status, progress: m.progress_percent,
          bs: m.baseline_start, be: m.baseline_end, fs: m.forecast_start, fe: m.forecast_end, overdue: m.is_overdue, blocked: m.status === 'Blocked', atRisk: m.due_soon,
          done: m.status === 'Completed', owner: m.owner_name, milestones: milestones.filter((x) => x.module_id === m.id),
          entityId: m.id, editable: canEditModule(m), table: 'modules', hasChildren: items.some((i) => i.module_id === m.id),
        })
        if (layer) for (const i of items.filter((x) => x.module_id === m.id && x.dev_status !== 'Cancelled')) {
          out.push({
            key: i.id, level: 2, kind: 'item', label: `#${i.seq} ${i.description}`, sub: i.dev_status, href: `/item/?id=${i.id}`, status: i.dev_status, progress: i.percent_completed,
            fs: i.created_at.slice(0, 10), fe: i.estimated_delivery, owner: i.assigned_to_name, milestones: [], entityId: i.id, editable: false, table: null,
            overdue: !!i.estimated_delivery && i.estimated_delivery < t && i.dev_status !== 'Development Completed' && i.closure_status !== 'Closed',
            done: i.closure_status === 'Closed' || i.dev_status === 'Development Completed',
          })
        }
      }
    }
    return out
  }, [projects, modules, milestones, items, open, layer, canEditProject, canEditModule, t])

  const { start, end } = useMemo(() => {
    const all: string[] = [t]
    rows.forEach((r) => { [r.bs, r.be, r.fs, r.fe].forEach((d) => d && all.push(d)); r.milestones.forEach((m) => { all.push(m.target_date); if (m.forecast_date) all.push(m.forecast_date) }) })
    all.sort()
    let s = parseISO(all[0]); let e = parseISO(all[all.length - 1])
    const snap = { day: startOfWeek, week: startOfWeek, month: startOfMonth, quarter: startOfQuarter, year: startOfYear }[zoom]
    s = snap(addDays(s, zoom === 'day' ? -3 : -7)); e = addDays(e, zoom === 'day' ? 7 : 30)
    return { start: s, end: e }
  }, [rows, zoom, t])

  const totalDays = differenceInCalendarDays(end, start) + 1
  const width = totalDays * px
  const x = (d: string) => differenceInCalendarDays(parseISO(d), start) * px
  const barW = (a: string, b: string) => Math.max((differenceInCalendarDays(parseISO(b), parseISO(a)) + 1) * px, 6)

  const { upper, lower } = useMemo(() => {
    const up: { label: string; x: number; w: number }[] = []; const lo: { label: string; x: number }[] = []
    const pushGroup = (label: string, from: Date, to: Date) => up.push({ label, x: Math.max(differenceInCalendarDays(from, start), 0) * px, w: (differenceInCalendarDays(to, from < start ? start : from)) * px })
    if (zoom === 'day' || zoom === 'week') {
      for (let m = startOfMonth(start); m <= end; m = addMonths(m, 1)) pushGroup(format(m, 'MMMM yyyy'), m, addMonths(m, 1))
      const step = zoom === 'day' ? 1 : 7
      for (let d = zoom === 'day' ? start : startOfWeek(start, { weekStartsOn: 1 }); d <= end; d = addDays(d, step)) lo.push({ label: zoom === 'day' ? format(d, 'd') : format(d, 'd MMM'), x: differenceInCalendarDays(d, start) * px })
    } else {
      for (let y = startOfYear(start); y <= end; y = addYears(y, 1)) pushGroup(format(y, 'yyyy'), y, addYears(y, 1))
      if (zoom === 'month') for (let m = startOfMonth(start); m <= end; m = addMonths(m, 1)) lo.push({ label: format(m, 'MMM'), x: differenceInCalendarDays(m, start) * px })
      else if (zoom === 'quarter') for (let q = startOfQuarter(start); q <= end; q = addMonths(q, 3)) lo.push({ label: `Q${Math.floor(q.getMonth() / 3) + 1}`, x: differenceInCalendarDays(q, start) * px })
      else for (let y = startOfYear(start); y <= end; y = addYears(y, 1)) lo.push({ label: format(y, 'yyyy'), x: differenceInCalendarDays(y, start) * px })
    }
    return { upper: up, lower: lo }
  }, [zoom, start, end, px])

  const scroller = useRef<HTMLDivElement>(null)
  const jumpToday = () => scroller.current?.scrollTo({ left: Math.max(x(t) - 200, 0), behavior: 'smooth' })

  // ---- drag to reschedule (forecast dates only; baseline is never touched) ----
  function down(e: RPointerEvent, r: GRow, mode: 'move' | 'start' | 'end') {
    if (!r.editable || !r.fe || !r.fs) return
    e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    dragMoved.current = false
    setDrag({ key: r.key, mode, x0: e.clientX, delta: 0 })
  }
  function move(e: RPointerEvent) {
    if (!drag) return
    const delta = Math.round((e.clientX - drag.x0) / px)
    if (delta !== drag.delta) { dragMoved.current = true; setDrag({ ...drag, delta }) }
  }
  function up(r: GRow) {
    if (!drag) return
    const { delta, mode } = drag
    setDrag(null)
    if (!delta || !r.fs || !r.fe) return
    let fs = r.fs; let fe = r.fe
    if (mode !== 'end') fs = iso(addDays(parseISO(r.fs), delta))
    if (mode !== 'start') fe = iso(addDays(parseISO(r.fe), delta))
    if (fs > fe) return toast('Start must be on or before finish.', 'err')
    setPending({ row: r, fs, fe })
  }
  const shifted = (r: GRow) => {
    if (!drag || drag.key !== r.key || !r.fs || !r.fe) return { fs: r.fs, fe: r.fe }
    const d = drag.delta
    return { fs: drag.mode !== 'end' ? iso(addDays(parseISO(r.fs), d)) : r.fs, fe: drag.mode !== 'start' ? iso(addDays(parseISO(r.fe), d)) : r.fe }
  }

  // ---- export ----
  function exportPng() {
    const lw = LEFT_W; const H = 56 + rows.length * ROW_H; const W = lw + width
    if (W * H > 60_000_000) return toast('Timeline is too large to export as an image at this zoom. Try a wider zoom level.', 'err')
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.font = '12px sans-serif'; g.textBaseline = 'middle'
    g.fillStyle = '#f1f5f9'; g.fillRect(0, 0, W, 56)
    upper.forEach((u) => { g.fillStyle = '#334155'; g.fillText(u.label, lw + u.x + 6, 14) })
    lower.forEach((l) => { g.fillStyle = '#64748b'; g.fillText(l.label, lw + l.x + 4, 40); g.fillStyle = '#e2e8f0'; g.fillRect(lw + l.x, 28, 1, H - 28) })
    rows.forEach((r, i) => {
      const y = 56 + i * ROW_H
      g.fillStyle = '#e2e8f0'; g.fillRect(0, y + ROW_H - 1, W, 1)
      g.fillStyle = '#0f172a'; g.font = r.level === 0 ? 'bold 12px sans-serif' : '12px sans-serif'
      g.fillText((r.label.length > 44 - r.level * 4 ? r.label.slice(0, 41 - r.level * 4) + '…' : r.label), 10 + r.level * 16, y + ROW_H / 2)
      if (r.bs && r.be) { g.fillStyle = '#94a3b8'; g.fillRect(lw + x(r.bs), y + ROW_H - 10, barW(r.bs, r.be), 4) }
      if (r.fs && r.fe) {
        g.fillStyle = r.done ? '#10b981' : r.blocked ? '#7f1d1d' : r.overdue ? '#ef4444' : r.atRisk ? '#f59e0b' : '#6366f1'
        g.fillRect(lw + x(r.fs), y + 6, barW(r.fs, r.fe), 16)
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(lw + x(r.fs), y + 6, barW(r.fs, r.fe) * ((r.progress ?? 0) / 100), 16)
        g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.fillText(`${Math.round(r.progress ?? 0)}%${r.overdue ? ' !' : ''}`, lw + x(r.fs) + 4, y + 14)
      }
      r.milestones.forEach((m) => { g.fillStyle = '#0f172a'; const mx = lw + x(m.target_date) + px / 2; g.beginPath(); g.moveTo(mx, y + 4); g.lineTo(mx + 7, y + 14); g.lineTo(mx, y + 24); g.lineTo(mx - 7, y + 14); g.fill() })
    })
    g.strokeStyle = '#ef4444'; g.lineWidth = 2; g.beginPath(); g.moveTo(lw + x(t), 28); g.lineTo(lw + x(t), H); g.stroke()
    c.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${title}.png`; a.click() })
  }

  if (!rows.length) return <p className="p-8 text-center text-sm text-slate-500">Nothing to show for the current filters.</p>
  const todayX = x(t)

  return (
    <div>
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Zoom" className="inline-flex overflow-hidden rounded-lg ring-1 ring-slate-300">
          {(['day', 'week', 'month', 'quarter', 'year'] as Zoom[]).map((z) => (
            <button key={z} onClick={() => setZoom(z)} aria-pressed={zoom === z} className={cn('px-3 py-1.5 text-xs font-medium capitalize', zoom === z ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50')}>{z}</button>))}
        </div>
        <Button size="sm" variant="secondary" onClick={jumpToday}>Jump to today</Button>
        <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={layer} onChange={(e) => setLayer(e.target.checked)} />Show development items</label>
        <Button size="sm" variant="ghost" onClick={() => { const all: Record<string, boolean> = {}; projects.forEach((p) => (all[p.id] = true)); setOpen(all) }}>Expand all</Button>
        <Button size="sm" variant="ghost" onClick={() => { const all: Record<string, boolean> = {}; projects.forEach((p) => (all[p.id] = false)); setOpen(all) }}>Collapse all</Button>
        <div className="ml-auto flex gap-2"><Button size="sm" variant="secondary" onClick={exportPng}><Download className="h-4 w-4" />PNG</Button><Button size="sm" variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />Print / PDF</Button></div>
      </div>

      <div ref={scroller} className="relative max-h-[70vh] overflow-auto rounded-xl bg-white ring-1 ring-slate-200" onPointerMove={move}>
        <div style={{ width: LEFT_W + width, minWidth: '100%' }}>
          {/* header */}
          <div className="sticky top-0 z-20 flex border-b border-slate-200 bg-slate-50" style={{ height: 56 }}>
            <div className="sticky left-0 z-30 flex shrink-0 items-end border-r border-slate-200 bg-slate-50 px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500" style={{ width: LEFT_W }}>Project / module</div>
            <div className="relative" style={{ width }} aria-hidden>
              {upper.map((u, i) => <div key={i} className="absolute top-0 truncate border-l border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700" style={{ left: u.x, width: u.w, height: 28 }}>{u.label}</div>)}
              {lower.map((l, i) => <div key={i} className="absolute border-l border-slate-200 px-1 py-1 text-[11px] text-slate-500" style={{ left: l.x, top: 28, height: 28 }}>{l.label}</div>)}
            </div>
          </div>
          {/* rows */}
          <div className="relative">
            {rows.map((r) => {
              const s = shifted(r)
              const bar = s.fs && s.fe ? { left: x(s.fs), w: barW(s.fs, s.fe) } : null
              const color = r.done ? 'bg-emerald-500' : r.blocked ? 'bg-red-900' : r.overdue ? 'bg-red-500' : r.atRisk ? 'bg-amber-500' : r.kind === 'item' ? 'bg-sky-500' : 'bg-indigo-500'
              const isDragging = drag?.key === r.key
              return (
                <div key={r.key} className="group flex border-b border-slate-100 hover:bg-slate-50/70" style={{ height: ROW_H }}>
                  <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-slate-200 bg-white px-2 group-hover:bg-slate-50" style={{ width: LEFT_W, paddingLeft: 8 + r.level * 16 }}>
                    {r.kind !== 'item' && r.hasChildren ? (
                      <button aria-label={open[r.key] ?? (projects.length === 1 && r.kind === 'project') ? 'Collapse' : 'Expand'} aria-expanded={!!(open[r.key] ?? (projects.length === 1 && r.kind === 'project'))}
                        onClick={() => setOpen((o) => ({ ...o, [r.key]: !(o[r.key] ?? (projects.length === 1 && r.kind === 'project')) }))} className="rounded p-0.5 text-slate-500 hover:bg-slate-200">
                        {(open[r.key] ?? (projects.length === 1 && r.kind === 'project')) ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>
                    ) : <span className="w-5" />}
                    <button onClick={() => router.push(r.href)} className={cn('min-w-0 flex-1 truncate text-left text-[13px] hover:underline', r.level === 0 ? 'font-semibold text-slate-900' : 'text-slate-700')} title={r.label}>{r.label}</button>
                    {r.overdue && <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-500" aria-label="Overdue" />}
                    {r.blocked && <Ban className="h-3.5 w-3.5 shrink-0 text-red-900" aria-label="Blocked" />}
                    {r.editable && r.fs && r.fe && <button className="no-print shrink-0 rounded px-1.5 text-[11px] text-indigo-600 hover:bg-indigo-50" onClick={() => setPending({ row: r, fs: r.fs!, fe: r.fe! })} aria-label={`Edit forecast dates for ${r.label}`}>Dates</button>}
                  </div>
                  <div className="relative" style={{ width }} onMouseMove={(e) => setHover({ row: r, x: e.clientX, y: e.clientY })} onMouseLeave={() => setHover(null)}>
                    {r.bs && r.be && <div className="absolute rounded-sm bg-slate-400/80" style={{ left: x(r.bs), width: barW(r.bs, r.be), bottom: 5, height: 4 }} aria-hidden />}
                    {bar ? (
                      <div
                        role="img" tabIndex={0}
                        aria-label={`${r.label}. Status ${r.status}. Progress ${Math.round(r.progress ?? 0)} percent. Forecast ${fmtDate(s.fs)} to ${fmtDate(s.fe)}${r.bs ? `. Baseline ${fmtDate(r.bs)} to ${fmtDate(r.be)}` : ''}${r.overdue ? '. Overdue' : ''}`}
                        onKeyDown={(e) => { if (e.key === 'Enter') router.push(r.href); if ((e.key === 'e' || e.key === 'E') && r.editable) setPending({ row: r, fs: r.fs!, fe: r.fe! }) }}
                        onClick={() => { if (!dragMoved.current) router.push(r.href) }}
                        onPointerDown={(e) => down(e, r, 'move')} onPointerUp={() => up(r)}
                        className={cn('absolute flex items-center overflow-hidden rounded-md text-[11px] font-medium text-white shadow-sm', color, r.editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer', r.overdue && 'stripe', isDragging && 'opacity-80 ring-2 ring-indigo-300')}
                        style={{ left: bar.left, width: bar.w, top: 6, height: 18, touchAction: 'none' }}>
                        <div className="absolute inset-y-0 left-0 bg-black/25" style={{ width: `${r.progress ?? 0}%` }} aria-hidden />
                        {r.editable && bar.w > 24 && (<>
                          <span onPointerDown={(e) => { e.stopPropagation(); down(e, r, 'start') }} onPointerUp={() => up(r)} className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-white/30" aria-hidden />
                          <span onPointerDown={(e) => { e.stopPropagation(); down(e, r, 'end') }} onPointerUp={() => up(r)} className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-white/30" aria-hidden /></>)}
                        <span className="relative z-10 truncate px-2">{r.overdue ? '! ' : ''}{r.blocked ? '⛔ ' : ''}{Math.round(r.progress ?? 0)}%{bar.w > 90 ? ` · ${r.sub}` : ''}</span>
                      </div>
                    ) : <span className="absolute left-3 top-2.5 text-xs italic text-slate-400">Not scheduled</span>}
                    {r.milestones.map((m) => (
                      <span key={m.id} className="absolute z-10 -translate-x-1/2" style={{ left: x(m.target_date) + px / 2, top: 3 }} title={`Milestone: ${m.name} · target ${fmtDate(m.target_date)}${m.forecast_date ? ` · forecast ${fmtDate(m.forecast_date)}` : ''} · ${m.status}`}>
                        <Diamond className={cn('h-5 w-5 fill-current', m.status === 'Completed' ? 'text-emerald-600' : m.status === 'Missed' ? 'text-red-600' : 'text-slate-800')} aria-label={`Milestone ${m.name}, ${m.status}`} />
                      </span>))}
                  </div>
                </div>
              )
            })}
            {/* today marker */}
            <div className="pointer-events-none absolute z-[15] w-0.5 bg-red-500" style={{ left: LEFT_W + todayX, top: 0, bottom: 0 }} aria-hidden>
              <span className="absolute -top-0 -translate-x-1/2 rounded-b bg-red-500 px-1 text-[10px] font-semibold text-white">Today</span>
            </div>
          </div>
        </div>
      </div>

      {/* legend */}
      <ul className="no-print mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-600" aria-label="Legend">
        <li className="flex items-center gap-1.5"><span className="h-1 w-6 rounded bg-slate-400" />Baseline</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-6 rounded bg-indigo-500" />Forecast</li>
        <li className="flex items-center gap-1.5"><span className="relative h-3 w-6 overflow-hidden rounded bg-indigo-500"><span className="absolute inset-y-0 left-0 w-3 bg-black/25" /></span>Completed progress</li>
        <li className="flex items-center gap-1.5"><span className="stripe h-3 w-6 rounded bg-red-500" />! Overdue</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-6 rounded bg-amber-500" />At risk / due soon</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-6 rounded bg-red-900" />⛔ Blocked</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-6 rounded bg-emerald-500" />Completed</li>
        <li className="flex items-center gap-1.5"><Diamond className="h-4 w-4 fill-slate-800" />Milestone</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-0.5 bg-red-500" />Today</li>
      </ul>
      <p className="no-print mt-1 text-xs text-slate-400">Tip: drag a bar (or its edges) to move forecast dates — baseline is never changed. Keyboard: focus a bar, press Enter to open, E to edit dates.</p>

      {hover && !drag && (
        <div className="pointer-events-none fixed z-50 max-w-xs rounded-lg bg-slate-900 p-3 text-xs text-white shadow-xl" style={{ left: Math.min(hover.x + 14, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 300), top: hover.y + 14 }}>
          <p className="font-semibold">{hover.row.label}</p>
          <p className="mt-1 text-slate-300">{hover.row.status}{hover.row.owner ? ` · ${hover.row.owner}` : ''} · {Math.round(hover.row.progress ?? 0)}% complete</p>
          {hover.row.bs && <p className="mt-1">Baseline: {fmtDate(hover.row.bs)} → {fmtDate(hover.row.be)}</p>}
          {hover.row.fs && <p>Forecast: {fmtDate(hover.row.fs)} → {fmtDate(hover.row.fe)}</p>}
          {hover.row.be && hover.row.fe && <p className={differenceInCalendarDays(parseISO(hover.row.fe), parseISO(hover.row.be)) > 0 ? 'text-red-300' : ''}>Variance: {variance(differenceInCalendarDays(parseISO(hover.row.fe), parseISO(hover.row.be)))}</p>}
          {hover.row.overdue && <p className="text-red-300">Overdue</p>}
        </div>)}

      {pending && <DateChangeModal pending={pending} onClose={() => setPending(null)} />}
    </div>
  )
}

function DateChangeModal({ pending, onClose }: { pending: { row: GRow; fs: string; fe: string }; onClose: () => void }) {
  const inv = useInvalidate()
  const [fs, setFs] = useState(pending.fs); const [fe, setFe] = useState(pending.fe); const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const r = pending.row
  const slip = r.be && fe > r.be ? differenceInCalendarDays(parseISO(fe), parseISO(r.be)) : 0
  async function save() {
    setErr(null)
    if (fs > fe) return setErr('Start must be on or before finish.')
    setBusy(true)
    try {
      const res = await supabase.from(r.table!).update({ forecast_start: fs, forecast_end: fe, change_reason: reason.trim() || null }).eq('id', r.entityId)
      if (res.error) throw new Error(friendlyError(res.error))
      toast('Forecast dates updated'); inv(); onClose()
    } catch (e) { setErr(errMsg(e)) } finally { setBusy(false) }
  }
  return (
    <Modal open onClose={onClose} title="Confirm schedule change">
      <div className="space-y-4">
        <p className="text-sm text-slate-600"><b>{r.label}</b> — changes the <b>forecast</b> dates. The baseline ({fmtDate(r.bs)} → {fmtDate(r.be)}) is preserved, and this change is recorded in the audit history.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Forecast start">{(id) => <Input id={id} type="date" value={fs} onChange={(e) => setFs(e.target.value)} />}</Field>
          <Field label="Forecast finish">{(id) => <Input id={id} type="date" value={fe} onChange={(e) => setFe(e.target.value)} />}</Field>
        </div>
        {slip > 0 && <p role="alert" className="rounded-lg bg-amber-50 p-2.5 text-sm text-amber-800 ring-1 ring-amber-200">Forecast finish is {slip} day{slip === 1 ? '' : 's'} after the baseline finish. Project managers will be notified.</p>}
        <Field label="Reason (optional)">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />}</Field>
        {err && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>Confirm change</Button></div>
      </div>
    </Modal>
  )
}


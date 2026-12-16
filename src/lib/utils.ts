import { clsx, type ClassValue } from 'clsx'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'

export const cn = (...a: ClassValue[]) => clsx(a)

export const PROJECT_STATUSES = ['Planned', 'In Progress', 'On Hold', 'Completed', 'Cancelled']
export const HEALTHS = ['On Track', 'At Risk', 'Off Track', 'Blocked']
export const MODULE_STATUSES = ['Not Started', 'In Progress', 'Blocked', 'In Review', 'Completed', 'On Hold']
export const PRIORITIES = ['Critical', 'High', 'Medium', 'Low']
export const ITEM_TYPES = ['New Development', 'Enhancement', 'Bug Fix', 'Change Request', 'Configuration']
export const DEV_STATUSES = ['Backlog', 'Ready for Development', 'In Development', 'Development Completed', 'Rework Required', 'On Hold', 'Cancelled']
export const REVIEW_STATUSES = ['Not Submitted', 'Pending Review', 'In Review', 'Approved', 'Changes Requested', 'Rejected', 'Not Applicable']
export const DEPLOY_STATUSES = ['Not Deployed', 'Deployment Scheduled', 'Deployed to Test/UAT', 'Deployed to Production', 'Deployment Failed', 'Rolled Back']
export const CLOSURE_STATUSES = ['Open', 'Awaiting Approval', 'Ready to Close', 'Closed']

/** Allowed manual next states in the dev lifecycle (mirrors the server rule). */
export const DEV_NEXT: Record<string, string[]> = {
  'Backlog': ['Ready for Development', 'On Hold', 'Cancelled'],
  'Ready for Development': ['In Development', 'Backlog', 'On Hold', 'Cancelled'],
  'In Development': ['Development Completed', 'On Hold', 'Cancelled'],
  'Development Completed': [],
  'Rework Required': ['In Development', 'On Hold', 'Cancelled'],
  'On Hold': ['Ready for Development', 'In Development', 'Backlog', 'Cancelled'],
  'Cancelled': ['Backlog'],
}

export const fmtDate = (d?: string | null) => (d ? format(parseISO(d), 'dd MMM yyyy') : '—')
export const fmtDateTime = (d?: string | null) => (d ? format(parseISO(d), 'dd MMM yyyy, HH:mm') : '—')
export const today = () => format(new Date(), 'yyyy-MM-dd')
export const daysBetween = (a: string, b: string) => differenceInCalendarDays(parseISO(b), parseISO(a))
export const durationDays = (s?: string | null, e?: string | null) => (s && e ? daysBetween(s, e) + 1 : null)

export function variance(v: number | null | undefined) {
  if (v == null) return '—'
  if (v === 0) return 'On plan'
  return v > 0 ? `${v}d late` : `${-v}d early`
}

const TONE: Record<string, string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', amber: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  red: 'bg-red-50 text-red-700 ring-red-600/20', blue: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  slate: 'bg-slate-100 text-slate-700 ring-slate-500/20', violet: 'bg-violet-50 text-violet-700 ring-violet-600/20',
}
const STATUS_TONE: Record<string, string> = {
  'On Track': 'green', 'At Risk': 'amber', 'Off Track': 'red', 'Blocked': 'red',
  'Completed': 'green', 'In Progress': 'blue', 'Planned': 'slate', 'On Hold': 'amber', 'Cancelled': 'slate', 'Not Started': 'slate',
  'In Review': 'violet', 'Approved': 'green', 'Changes Requested': 'amber', 'Rejected': 'red', 'Pending Review': 'violet',
  'Not Submitted': 'slate', 'Not Applicable': 'slate', 'Development Completed': 'green', 'In Development': 'blue',
  'Rework Required': 'amber', 'Backlog': 'slate', 'Ready for Development': 'blue',
  'Deployed to Production': 'green', 'Deployed to Test/UAT': 'blue', 'Deployment Failed': 'red', 'Rolled Back': 'red',
  'Deployment Scheduled': 'violet', 'Not Deployed': 'slate', 'Open': 'slate', 'Awaiting Approval': 'violet',
  'Ready to Close': 'green', 'Closed': 'green', 'Critical': 'red', 'High': 'amber', 'Medium': 'blue', 'Low': 'slate',
}
export const toneClass = (s?: string | null) => TONE[STATUS_TONE[s ?? ''] ?? 'slate']

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return ''
  const cols = Object.keys(rows[0])
  const esc = (v: unknown) => {
    let s = v == null ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s // neutralise spreadsheet formula injection
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n')
}

export function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportRows(name: string, rows: Record<string, unknown>[], kind: 'csv' | 'xlsx') {
  if (!rows.length) return
  if (kind === 'csv') return download(`${name}.csv`, '\uFEFF' + toCsv(rows), 'text/csv;charset=utf-8')
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const cols = Object.keys(rows[0])
  const data = [
    cols.map((c) => ({ value: c, fontWeight: 'bold' as const })),
    ...rows.map((r) => cols.map((c) => ({ value: r[c] == null ? '' : String(r[c]) }))),
  ]
  await writeXlsxFile(data as never).toFile(`${name}.xlsx`)
}

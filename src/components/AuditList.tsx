'use client'
import type { AuditRow } from '@/lib/types'
import { fmtDateTime } from '@/lib/utils'
import { Empty } from './ui'

const label = (f: string | null) => (f ? f.replace(/_/g, ' ') : '')

export function AuditList({ rows, showProject }: { rows: AuditRow[]; showProject?: boolean }) {
  if (!rows.length) return <Empty text="No recorded changes yet." />
  return (
    <div className="overflow-x-auto"><table className="tbl">
      <thead><tr><th>When</th><th>Who</th>{showProject && <th>Project</th>}<th>Record</th><th>Change</th><th>Reason</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.id}>
          <td className="whitespace-nowrap text-xs text-slate-500">{fmtDateTime(r.at)}</td><td>{r.actor_name ?? 'System'}</td>
          {showProject && <td>{r.project_code ?? '—'}</td>}
          <td className="whitespace-nowrap capitalize">{r.entity_type.replace('_', ' ')}</td>
          <td className="max-w-md">
            {r.action === 'update' && <><span className="font-medium capitalize">{label(r.field_name)}</span>: <span className="text-slate-400 line-through">{r.old_value ?? '∅'}</span> → <span className="text-slate-900">{r.new_value ?? '∅'}</span></>}
            {r.action !== 'update' && <span className="capitalize">{r.action.replace('_', ' ')}{r.field_name ? ` · ${label(r.field_name)}` : ''}{r.new_value ? `: ${r.new_value}` : ''}</span>}
          </td>
          <td className="max-w-64 text-slate-600">{r.reason ?? ''}</td>
        </tr>))}</tbody></table></div>
  )
}

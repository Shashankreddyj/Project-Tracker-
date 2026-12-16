export type ProjectRole = 'project_manager' | 'developer' | 'business_analyst' | 'consultant' | 'leadership_viewer' | 'viewer' | 'client_reviewer'

export const ROLE_LABEL: Record<ProjectRole, string> = {
  project_manager: 'Project Manager', developer: 'Developer / Module Owner', business_analyst: 'Business Analyst',
  consultant: 'Consultant', leadership_viewer: 'Leadership Viewer', viewer: 'General Viewer', client_reviewer: 'Client Reviewer',
}

export interface Profile {
  id: string; email: string; display_name: string
  system_role: 'system_admin' | 'user'; user_type: 'internal' | 'client'; active: boolean; created_at: string
}
export interface ProjectRow {
  id: string; project_code: string; name: string; description: string | null; category: string | null
  client_or_unit: string | null; owner_id: string | null; owner_name: string | null; sponsor_id: string | null
  lifecycle_status: string; health_override: boolean; health_manual: string | null; health_reason: string | null
  baseline_start: string | null; baseline_end: string | null; forecast_start: string | null; forecast_end: string | null
  simple_initiative: boolean; require_client_approval: boolean; archived_at: string | null; created_at: string
  module_count: number; completed_count: number; overdue_count: number; blocked_count: number
  progress: number | null; variance_days: number | null; health: string | null
  last_update_at: string | null; update_overdue: boolean
  industry_vertical: string | null; vertical_to_confirm: boolean; overall_flow: string | null
}
export interface StandardModule { name: string; category: string; sort_order: number; absorbs: { n: string; c: string; w: string; u: number }[] }
export interface ModuleRow {
  id: string; project_id: string; project_code: string; project_name: string; module_code: string; name: string
  description: string | null; category: string | null; owner_id: string | null; owner_name: string | null
  status: string; progress_percent: number; weight: number; is_critical: boolean
  baseline_start: string | null; baseline_end: string | null; forecast_start: string | null; forecast_end: string | null
  actual_start: string | null; actual_finish: string | null; blocker_reason: string | null; hold_reason: string | null
  latest_update: string | null; next_checkpoint: string | null; status_changed_at: string; last_update_at: string
  archived_at: string | null; variance_days: number | null; is_overdue: boolean; due_soon: boolean; update_overdue: boolean
  standard_module: string | null
}
export interface DevItemRow {
  id: string; project_id: string; project_code: string; project_name: string; seq: number; module_id: string; module_name: string
  added_by: string; added_by_name: string | null; description: string; priority: string; item_type: string; created_at: string
  estimated_delivery: string | null; dev_hours: number | null; dev_status: string; ba_status: string; consultant_status: string
  client_status: string; deployment_status: string; closure_status: string; is_deployed: boolean; percent_completed: number
  assigned_to: string | null; assigned_to_name: string | null; completion_note: string | null; review_cycle: number
  client_shared: boolean; approvals_satisfied: boolean; ba_age_days: number | null; consultant_age_days: number | null
  client_age_days: number | null
}
export interface Member { id: string; project_id: string; user_id: string; role: ProjectRole; created_at: string; profiles?: { display_name: string; email: string; user_type: string } | null }
export interface Milestone { id: string; project_id: string; module_id: string | null; name: string; target_date: string; forecast_date: string | null; status: string }
export interface Notification { id: string; type: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string; project_id: string | null }
export interface AuditRow { id: number; at: string; actor_name: string | null; project_id: string | null; project_code: string | null; action: string; entity_type: string; entity_id: string | null; field_name: string | null; old_value: string | null; new_value: string | null; reason: string | null }

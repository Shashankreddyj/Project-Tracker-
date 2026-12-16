-- =====================================================================
-- Project & Module Tracker – Supabase schema (prototype)
-- Run once in Supabase Dashboard > SQL Editor. Safe to re-run.
-- All authorisation is enforced here (RLS + column grants + triggers +
-- security-definer RPCs); the static frontend is never trusted.
-- =====================================================================
create schema if not exists app;
grant usage on schema app to authenticated;

-- ---------- tables ----------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null,
  system_role text not null default 'user' check (system_role in ('system_admin','user')),
  user_type text not null default 'internal' check (user_type in ('internal','client')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_email_key on public.profiles (lower(email));

create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  warning_days int not null default 14 check (warning_days between 1 and 90),
  tolerance_days int not null default 0 check (tolerance_days between 0 and 60),
  update_cadence_days int not null default 7 check (update_cadence_days between 1 and 90)
);
insert into public.app_settings (id) values (true) on conflict do nothing;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  project_code text not null check (project_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,31}$'),
  name text not null check (length(trim(name)) between 2 and 200),
  description text check (length(description) <= 4000),
  category text, client_or_unit text,
  owner_id uuid references public.profiles(id),
  sponsor_id uuid references public.profiles(id),
  lifecycle_status text not null default 'Planned'
    check (lifecycle_status in ('Planned','In Progress','On Hold','Completed','Cancelled')),
  health_override boolean not null default false,
  health_manual text check (health_manual in ('On Track','At Risk','Off Track','Blocked')),
  health_reason text,
  baseline_start date, baseline_end date, forecast_start date, forecast_end date,
  simple_initiative boolean not null default false,
  require_client_approval boolean not null default true,
  dev_seq int not null default 0,
  archived_at timestamptz,
  change_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (baseline_start is null or baseline_end is null or baseline_start <= baseline_end),
  check (forecast_start is null or forecast_end is null or forecast_start <= forecast_end)
);
create unique index if not exists projects_code_key on public.projects (lower(project_code));

create table if not exists public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('project_manager','developer','business_analyst','consultant','leadership_viewer','viewer','client_reviewer')),
  added_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create table if not exists public.modules (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  module_code text not null check (module_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$'),
  name text not null check (length(trim(name)) between 2 and 200),
  description text check (length(description) <= 4000),
  category text,
  owner_id uuid references public.profiles(id),
  status text not null default 'Not Started'
    check (status in ('Not Started','In Progress','Blocked','In Review','Completed','On Hold')),
  progress_percent numeric(5,2) not null default 0 check (progress_percent between 0 and 100),
  weight numeric(8,2) not null default 1 check (weight > 0),
  is_critical boolean not null default false,
  baseline_start date, baseline_end date, forecast_start date, forecast_end date,
  actual_start date, actual_finish date,
  blocker_reason text, hold_reason text,
  latest_update text, next_checkpoint text,
  status_changed_at timestamptz not null default now(),
  last_update_at timestamptz not null default now(),
  last_update_by uuid,
  archived_at timestamptz,
  change_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, module_code),
  check (baseline_start is null or baseline_end is null or baseline_start <= baseline_end),
  check (forecast_start is null or forecast_end is null or forecast_start <= forecast_end)
);
alter table public.modules add column if not exists standard_module text check (length(standard_module) <= 200);
alter table public.projects add column if not exists industry_vertical text check (length(industry_vertical) <= 120);
alter table public.projects add column if not exists vertical_to_confirm boolean not null default false;
alter table public.projects add column if not exists overall_flow text check (length(overall_flow) <= 4000);

-- Catalogue of standard modules (the matrix columns, grouped by category). Modules used in projects but missing here still appear.
create table if not exists public.standard_modules (
  name text primary key check (length(trim(name)) between 2 and 200),
  category text not null check (length(trim(category)) between 2 and 120),
  sort_order int not null default 0,
  absorbs jsonb not null default '[]'::jsonb
);
create index if not exists modules_project_idx on public.modules (project_id);

create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  module_id uuid references public.modules(id),
  name text not null check (length(trim(name)) >= 2),
  target_date date not null,
  forecast_date date,
  status text not null default 'Pending' check (status in ('Pending','Completed','Missed')),
  change_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dev_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  seq int not null,
  module_id uuid not null references public.modules(id),
  added_by uuid not null,
  description text not null check (length(trim(description)) between 3 and 5000),
  priority text not null check (priority in ('Critical','High','Medium','Low')),
  item_type text not null check (item_type in ('New Development','Enhancement','Bug Fix','Change Request','Configuration')),
  created_at timestamptz not null default now(),
  estimated_delivery date,
  dev_hours numeric(8,2) check (dev_hours >= 0),
  dev_status text not null default 'Backlog' check (dev_status in
    ('Backlog','Ready for Development','In Development','Development Completed','Rework Required','On Hold','Cancelled')),
  ba_status text not null default 'Not Submitted' check (ba_status in
    ('Not Submitted','Pending Review','In Review','Approved','Changes Requested','Rejected','Not Applicable')),
  consultant_status text not null default 'Not Submitted' check (consultant_status in
    ('Not Submitted','Pending Review','In Review','Approved','Changes Requested','Rejected','Not Applicable')),
  client_status text not null default 'Not Submitted' check (client_status in
    ('Not Submitted','Pending Review','In Review','Approved','Changes Requested','Rejected','Not Applicable')),
  deployment_status text not null default 'Not Deployed' check (deployment_status in
    ('Not Deployed','Deployment Scheduled','Deployed to Test/UAT','Deployed to Production','Deployment Failed','Rolled Back')),
  closure_status text not null default 'Open' check (closure_status in ('Open','Awaiting Approval','Ready to Close','Closed')),
  is_deployed boolean generated always as (deployment_status in ('Deployed to Test/UAT','Deployed to Production')) stored,
  percent_completed numeric(5,2) not null default 0 check (percent_completed between 0 and 100),
  assigned_to uuid references public.profiles(id),
  completion_note text,
  review_cycle int not null default 1,
  client_shared boolean not null default false,
  ba_since timestamptz, consultant_since timestamptz, client_since timestamptz,
  closed_at timestamptz,
  change_reason text,
  updated_at timestamptz not null default now(),
  unique (project_id, seq)
);
create index if not exists dev_items_project_idx on public.dev_items (project_id);

create table if not exists public.review_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  item_id uuid not null references public.dev_items(id),
  cycle int not null,
  stage text not null check (stage in ('dev','ba','consultant','client')),
  decision text not null check (decision in ('Submitted','In Review','Approved','Changes Requested','Rejected','Not Applicable')),
  reviewer_id uuid not null,
  reviewer_role text not null,
  comments text,
  created_at timestamptz not null default now()
);

create table if not exists public.dev_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  item_id uuid not null references public.dev_items(id),
  channel text not null check (channel in ('dev','ba','consultant','client')),
  body text not null check (length(trim(body)) between 1 and 4000),
  client_visible boolean not null default false,
  author_id uuid not null,
  cycle int not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists public.deployments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  item_id uuid not null references public.dev_items(id),
  environment text not null check (environment in ('Test/UAT','Production')),
  release_build text,
  result text not null check (result in ('Scheduled','Deployed','Failed','Rolled Back')),
  notes text,
  override_reason text,
  deployed_by uuid not null,
  deployed_at timestamptz not null default now()
);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  dev_item_id uuid references public.dev_items(id),
  module_id uuid references public.modules(id),
  storage_path text not null unique,
  original_name text not null,
  mime_type text not null check (mime_type in ('image/png','image/jpeg','image/gif','image/webp','application/pdf')),
  size_bytes bigint not null check (size_bytes between 1 and 5242880),
  uploaded_by uuid not null default auth.uid(),
  client_visible boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  author_id uuid not null default auth.uid(),
  body text not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id),
  type text not null, title text not null, body text, link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  project_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  field_name text, old_value text, new_value text, reason text
);
create index if not exists audit_project_idx on public.audit_log (project_id, at desc);

-- ---------- helper functions (non-exposed schema) ---------------------
create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and system_role = 'system_admin')
$$;

-- Effective project role of the caller (admins act as project managers everywhere).
create or replace function app.role_of(pid uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when app.is_admin() then 'project_manager'
    else (select m.role from public.project_members m join public.profiles p on p.id = m.user_id
          where m.project_id = pid and m.user_id = auth.uid() and p.active) end
$$;
create or replace function app.is_internal(pid uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(app.role_of(pid) <> 'client_reviewer', false)
$$;
create or replace function app.is_pm(pid uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(app.role_of(pid) = 'project_manager', false)
$$;
create or replace function app.is_any_pm() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app.is_admin() or exists (select 1 from public.project_members where user_id = auth.uid() and role = 'project_manager')
$$;
create or replace function app.name_of(uid uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select display_name from public.profiles where id = uid
$$;
create or replace function app.shares_project(other uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.project_members a join public.project_members b on a.project_id = b.project_id
                 where a.user_id = auth.uid() and a.role <> 'client_reviewer' and b.user_id = other)
$$;
create or replace function app.item_shared(item uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select client_shared from public.dev_items where id = item), false)
$$;
create or replace function app.deny() returns void language plpgsql as $$
begin raise exception 'Not found or not authorised' using errcode = '42501'; end $$;
create or replace function app.fail(msg text) returns void language plpgsql as $$
begin raise exception '%', msg using errcode = 'P0001'; end $$;

create or replace function app.notify(p_user uuid, p_project uuid, p_type text, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  insert into public.notifications (user_id, project_id, type, title, body, link)
  values (p_user, p_project, p_type, p_title, p_body, p_link);
end $$;
create or replace function app.notify_role(p_project uuid, p_role text, p_type text, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in select user_id from public.project_members where project_id = p_project and role = p_role loop
    perform app.notify(r.user_id, p_project, p_type, p_title, p_body, p_link);
  end loop;
end $$;

-- ---------- audit ----------------------------------------------------
create or replace function app.audit(p_project uuid, p_action text, p_etype text, p_eid uuid,
  p_field text, p_old text, p_new text, p_reason text) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.audit_log (actor_id, project_id, action, entity_type, entity_id, field_name, old_value, new_value, reason)
  values (auth.uid(), p_project, p_action, p_etype, p_eid, p_field, left(p_old, 1000), left(p_new, 1000), p_reason)
$$;

create or replace function app.audit_row() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare k text; o jsonb; n jsonb := to_jsonb(new); pid uuid;
  skip text[] := array['updated_at','change_reason','status_changed_at','last_update_at','last_update_by','created_at'];
begin
  pid := case when tg_table_name = 'projects' then new.id else (n->>'project_id')::uuid end;
  if tg_op = 'INSERT' then
    perform app.audit(pid, 'create', tg_argv[0], (n->>'id')::uuid, null, null, null, null);
    return new;
  end if;
  o := to_jsonb(old);
  for k in select jsonb_object_keys(n) loop
    if k = any(skip) then continue; end if;
    if n->k is distinct from o->k then
      perform app.audit(pid, 'update', tg_argv[0], (n->>'id')::uuid, k, o->>k, n->>k, n->>'change_reason');
    end if;
  end loop;
  if tg_table_name <> 'project_members' then new.change_reason := null; end if;
  return new;
end $$;
create or replace function app.audit_delete() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform app.audit(old.project_id, 'delete', tg_argv[0], old.id, 'user_id', old.user_id::text, null, null);
  return old;
end $$;
create or replace function app.block_mutation() returns trigger language plpgsql as $$
begin raise exception 'Audit records are append-only'; end $$;
drop trigger if exists audit_immutable on public.audit_log;
create trigger audit_immutable before update or delete on public.audit_log
  for each row execute function app.block_mutation();

-- ---------- validation triggers ---------------------------------------
create or replace function app.touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- projects
create or replace function app.a_projects_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare open_modules int;
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.dev_seq := 0;
    return new;
  end if;
  if new.id <> old.id then perform app.fail('Immutable column'); end if;
  new.created_by := old.created_by; new.created_at := old.created_at;
  if (old.baseline_start is not null and new.baseline_start is distinct from old.baseline_start)
     or (old.baseline_end is not null and new.baseline_end is distinct from old.baseline_end) then
    if coalesce(trim(new.change_reason), '') = '' then
      perform app.fail('A reason is required to change baseline dates (re-baselining is audited)');
    end if;
  end if;
  if new.health_override and (new.health_manual is null or coalesce(trim(new.health_reason), '') = '') then
    perform app.fail('Manual health override needs a health value and a reason');
  end if;
  if new.lifecycle_status is distinct from old.lifecycle_status then
    if new.lifecycle_status = 'In Progress' and not new.simple_initiative
       and not exists (select 1 from public.modules where project_id = new.id and archived_at is null) then
      perform app.fail('Add at least one module before marking the project In Progress');
    end if;
    if new.lifecycle_status = 'Completed' then
      select count(*) into open_modules from public.modules
        where project_id = new.id and archived_at is null and status <> 'Completed';
      if open_modules > 0 and coalesce(trim(new.change_reason), '') = '' then
        perform app.fail(open_modules || ' module(s) are not completed - enter an override reason to complete the project');
      end if;
    end if;
  end if;
  return new;
end $$;

create or replace function app.after_project_insert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.owner_id is not null then
    insert into public.project_members (project_id, user_id, role) values (new.id, new.owner_id, 'project_manager')
    on conflict (project_id, user_id) do nothing;
  end if;
  if auth.uid() is not null and not app.is_admin() then
    insert into public.project_members (project_id, user_id, role) values (new.id, auth.uid(), 'project_manager')
    on conflict (project_id, user_id) do nothing;
  end if;
  return new;
end $$;

-- modules
create or replace function app.a_modules_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare pm boolean; owner_cols text[] := array['status','progress_percent','forecast_start','forecast_end','actual_start',
  'actual_finish','blocker_reason','hold_reason','latest_update','next_checkpoint','change_reason','updated_at',
  'status_changed_at','last_update_at','last_update_by'];
begin
  pm := app.is_pm(new.project_id);
  if tg_op = 'INSERT' then
    if exists (select 1 from public.projects where id = new.project_id and archived_at is not null) then
      perform app.fail('Cannot add modules to an archived project');
    end if;
    new.created_by := auth.uid();
  else
    if new.project_id <> old.project_id or new.id <> old.id then perform app.fail('Immutable column'); end if;
    new.created_by := old.created_by; new.created_at := old.created_at;
    if not pm and current_user = 'authenticated' then
      if (to_jsonb(new) - owner_cols) is distinct from (to_jsonb(old) - owner_cols) then
        perform app.deny();
      end if;
    end if;
    if (old.baseline_start is not null and new.baseline_start is distinct from old.baseline_start)
       or (old.baseline_end is not null and new.baseline_end is distinct from old.baseline_end) then
      if coalesce(trim(new.change_reason), '') = '' then
        perform app.fail('A reason is required to change baseline dates');
      end if;
    end if;
  end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not exists (select 1 from public.project_members m
       where m.project_id = new.project_id and m.user_id = new.owner_id and m.role in ('project_manager','developer'))
     and not exists (select 1 from public.profiles where id = new.owner_id and system_role = 'system_admin') then
    perform app.fail('Module owner must be a project manager or developer member of this project');
  end if;
  if new.status = 'Completed' and new.progress_percent <> 100 then
    perform app.fail('A Completed module must be at 100% progress');
  end if;
  if new.status = 'Not Started' and new.progress_percent <> 0 then
    perform app.fail('A Not Started module must be at 0% progress');
  end if;
  if new.status = 'Blocked' and coalesce(trim(new.blocker_reason), '') = '' then
    perform app.fail('A blocker description is required when status is Blocked');
  end if;
  if new.status = 'On Hold' and coalesce(trim(new.hold_reason), '') = '' then
    perform app.fail('A reason is required when status is On Hold');
  end if;
  if new.status <> 'Blocked' then new.blocker_reason := null; end if;
  if new.status <> 'On Hold' then new.hold_reason := null; end if;
  if tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      new.status_changed_at := now();
      if new.status = 'In Progress' and new.actual_start is null then new.actual_start := current_date; end if;
      if new.status = 'Completed' and new.actual_finish is null then new.actual_finish := current_date; end if;
      if new.status = 'Blocked' then
        perform app.notify_role(new.project_id, 'project_manager', 'blocked', 'Module blocked: ' || new.name,
          new.blocker_reason, '/module/?id=' || new.id);
      end if;
    end if;
    if new.status is distinct from old.status or new.progress_percent is distinct from old.progress_percent
       or new.forecast_end is distinct from old.forecast_end or new.forecast_start is distinct from old.forecast_start
       or new.latest_update is distinct from old.latest_update then
      new.last_update_at := now(); new.last_update_by := auth.uid();
    end if;
    if new.forecast_end is distinct from old.forecast_end and new.baseline_end is not null
       and new.forecast_end > new.baseline_end then
      perform app.notify_role(new.project_id, 'project_manager', 'slip', 'Forecast beyond baseline: ' || new.name,
        'Forecast end ' || new.forecast_end || ' is after baseline ' || new.baseline_end, '/module/?id=' || new.id);
    end if;
  end if;
  return new;
end $$;

-- membership rules
create or replace function app.a_members_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare t text;
begin
  if tg_op = 'DELETE' then
    if old.role = 'project_manager' and not exists (select 1 from public.project_members
        where project_id = old.project_id and role = 'project_manager' and id <> old.id)
       and exists (select 1 from public.projects where id = old.project_id) then
      perform app.fail('A project must keep at least one project manager');
    end if;
    return old;
  end if;
  select user_type into t from public.profiles where id = new.user_id;
  if t is null then perform app.fail('Unknown user'); end if;
  if (t = 'client') <> (new.role = 'client_reviewer') then
    perform app.fail('Client users may only be client reviewers, and client reviewer is only for client users');
  end if;
  if tg_op = 'INSERT' then
    new.added_by := auth.uid();
    perform app.notify(new.user_id, new.project_id, 'access', 'You were added to a project',
      'Role: ' || replace(new.role, '_', ' '), case when new.role = 'client_reviewer' then '/client/project/?id=' else '/project/?id=' end || new.project_id);
  else
    if new.project_id <> old.project_id or new.user_id <> old.user_id then perform app.fail('Immutable column'); end if;
    if old.role = 'project_manager' and new.role <> 'project_manager' and not exists (select 1 from public.project_members
        where project_id = old.project_id and role = 'project_manager' and id <> old.id) then
      perform app.fail('A project must keep at least one project manager');
    end if;
  end if;
  return new;
end $$;

-- milestones
create or replace function app.a_milestones_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare is_owner boolean;
begin
  if tg_op = 'UPDATE' and not app.is_pm(new.project_id) and current_user = 'authenticated' then
    select exists (select 1 from public.modules where id = new.module_id and owner_id = auth.uid()) into is_owner;
    if not is_owner or (to_jsonb(new) - array['status','forecast_date','change_reason','updated_at'])
       is distinct from (to_jsonb(old) - array['status','forecast_date','change_reason','updated_at']) then
      perform app.deny();
    end if;
  end if;
  if new.module_id is not null and not exists (select 1 from public.modules where id = new.module_id and project_id = new.project_id) then
    perform app.fail('Module does not belong to this project');
  end if;
  return new;
end $$;

-- dev items (descriptive columns only; workflow columns are RPC-only via column grants)
create or replace function app.a_dev_items_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare r text := app.role_of(new.project_id);
begin
  if current_user = 'authenticated' then
    if new.project_id <> old.project_id or new.id <> old.id then perform app.fail('Immutable column'); end if;
    if new.closure_status = 'Closed' or new.dev_status = 'Cancelled' then perform app.fail('This item is closed or cancelled'); end if;
    if new.assigned_to is distinct from old.assigned_to or new.module_id is distinct from old.module_id
       or new.priority is distinct from old.priority or new.item_type is distinct from old.item_type
       or new.description is distinct from old.description then
      if r <> 'project_manager' and old.added_by <> auth.uid() then perform app.deny(); end if;
    end if;
    if new.percent_completed is distinct from old.percent_completed or new.dev_hours is distinct from old.dev_hours
       or new.estimated_delivery is distinct from old.estimated_delivery then
      if not (r = 'project_manager' or (r = 'developer' and old.assigned_to = auth.uid())) then perform app.deny(); end if;
    end if;
  end if;
  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to and not exists (select 1 from public.project_members
      where project_id = new.project_id and user_id = new.assigned_to and role in ('project_manager','developer'))
     and not exists (select 1 from public.profiles where id = new.assigned_to and system_role = 'system_admin') then
    perform app.fail('Assignee must be a project manager or developer on this project');
  end if;
  if new.module_id is not null and not exists (select 1 from public.modules where id = new.module_id and project_id = new.project_id) then
    perform app.fail('Module does not belong to this project');
  end if;
  if tg_op = 'UPDATE' and new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null then
    perform app.notify(new.assigned_to, new.project_id, 'assigned', 'Item #' || new.seq || ' assigned to you',
      left(new.description, 120), '/item/?id=' || new.id);
  end if;
  return new;
end $$;

-- attach triggers
drop trigger if exists a_projects_guard on public.projects;
create trigger a_projects_guard before insert or update on public.projects for each row execute function app.a_projects_guard();
drop trigger if exists b_touch on public.projects;
create trigger b_touch before update on public.projects for each row execute function app.touch();
drop trigger if exists z_audit on public.projects;
create trigger z_audit before insert or update on public.projects for each row execute function app.audit_row('project');
drop trigger if exists zz_after_insert on public.projects;
create trigger zz_after_insert after insert on public.projects for each row execute function app.after_project_insert();

drop trigger if exists a_modules_guard on public.modules;
create trigger a_modules_guard before insert or update on public.modules for each row execute function app.a_modules_guard();
drop trigger if exists b_touch on public.modules;
create trigger b_touch before update on public.modules for each row execute function app.touch();
drop trigger if exists z_audit on public.modules;
create trigger z_audit before insert or update on public.modules for each row execute function app.audit_row('module');

drop trigger if exists a_members_guard on public.project_members;
create trigger a_members_guard before insert or update or delete on public.project_members for each row execute function app.a_members_guard();
drop trigger if exists z_audit on public.project_members;
create trigger z_audit before insert or update on public.project_members for each row execute function app.audit_row('membership');
drop trigger if exists z_audit_del on public.project_members;
create trigger z_audit_del after delete on public.project_members for each row execute function app.audit_delete('membership');

drop trigger if exists a_milestones_guard on public.milestones;
create trigger a_milestones_guard before insert or update on public.milestones for each row execute function app.a_milestones_guard();
drop trigger if exists b_touch on public.milestones;
create trigger b_touch before update on public.milestones for each row execute function app.touch();
drop trigger if exists z_audit on public.milestones;
create trigger z_audit before insert or update on public.milestones for each row execute function app.audit_row('milestone');

drop trigger if exists a_dev_items_guard on public.dev_items;
create trigger a_dev_items_guard before update on public.dev_items for each row execute function app.a_dev_items_guard();
drop trigger if exists b_touch on public.dev_items;
create trigger b_touch before update on public.dev_items for each row execute function app.touch();
drop trigger if exists z_audit on public.dev_items;
create trigger z_audit before insert or update on public.dev_items for each row execute function app.audit_row('dev_item');

-- new auth user -> profile (first user becomes system admin)
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, email, display_name, system_role)
  values (new.id, new.email,
    coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), split_part(new.email, '@', 1)),
    case when exists (select 1 from public.profiles where system_role = 'system_admin') then 'user' else 'system_admin' end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function app.handle_new_user();

-- ---------- views ------------------------------------------------------
create or replace view public.project_overview with (security_invoker = true) as
select p.id, p.project_code, p.name, p.description, p.category, p.client_or_unit, p.owner_id,
  app.name_of(p.owner_id) as owner_name, p.sponsor_id, p.lifecycle_status, p.health_override, p.health_manual, p.health_reason,
  p.baseline_start, p.baseline_end, p.forecast_start, p.forecast_end, p.simple_initiative, p.require_client_approval,
  p.archived_at, p.created_at, p.updated_at,
  coalesce(a.module_count, 0) as module_count, coalesce(a.completed_count, 0) as completed_count,
  coalesce(a.overdue_count, 0) as overdue_count, coalesce(a.blocked_count, 0) as blocked_count,
  a.progress,
  case when p.forecast_end is not null and p.baseline_end is not null then p.forecast_end - p.baseline_end end as variance_days,
  case when p.lifecycle_status in ('Completed','Cancelled') then null
       when p.health_override then p.health_manual
       when a.critical_blocked > 0 then 'Blocked'
       when (p.forecast_end is not null and p.baseline_end is not null and p.forecast_end > p.baseline_end + s.tolerance_days)
         or (p.forecast_end is not null and p.forecast_end < current_date) or a.critical_overdue > 0 then 'Off Track'
       when a.blocked_count > 0 or a.overdue_count > 0 or a.due_soon > 0 then 'At Risk'
       else 'On Track' end as health,
  greatest(a.last_mod_update, (select max(u.created_at) from public.project_updates u where u.project_id = p.id)) as last_update_at,
  (p.lifecycle_status = 'In Progress' and coalesce(greatest(a.last_mod_update,
      (select max(u.created_at) from public.project_updates u where u.project_id = p.id)), p.created_at)
      < now() - make_interval(days => s.update_cadence_days)) as update_overdue,
  p.industry_vertical, p.vertical_to_confirm, p.overall_flow
from public.projects p
cross join public.app_settings s
left join lateral (
  select count(*) as module_count,
    count(*) filter (where m.status = 'Completed') as completed_count,
    count(*) filter (where m.status <> 'Completed' and m.forecast_end < current_date) as overdue_count,
    count(*) filter (where m.status = 'Blocked') as blocked_count,
    count(*) filter (where m.status = 'Blocked' and m.is_critical) as critical_blocked,
    count(*) filter (where m.status <> 'Completed' and m.is_critical and m.forecast_end < current_date) as critical_overdue,
    count(*) filter (where m.status <> 'Completed' and m.forecast_end between current_date and current_date + s.warning_days) as due_soon,
    case when sum(m.weight) > 0 then round(sum(m.progress_percent * m.weight) / sum(m.weight), 1) end as progress,
    max(m.last_update_at) as last_mod_update
  from public.modules m where m.project_id = p.id and m.archived_at is null
) a on true
where app.is_internal(p.id);

create or replace view public.module_overview with (security_invoker = true) as
select m.id, m.project_id, p.project_code, p.name as project_name, m.module_code, m.name, m.description, m.category,
  m.owner_id, app.name_of(m.owner_id) as owner_name, m.status, m.progress_percent, m.weight, m.is_critical,
  m.baseline_start, m.baseline_end, m.forecast_start, m.forecast_end, m.actual_start, m.actual_finish,
  m.blocker_reason, m.hold_reason, m.latest_update, m.next_checkpoint, m.status_changed_at, m.last_update_at,
  m.archived_at, m.created_at,
  case when m.forecast_end is not null and m.baseline_end is not null then m.forecast_end - m.baseline_end end as variance_days,
  (m.status <> 'Completed' and m.forecast_end < current_date) as is_overdue,
  (m.status <> 'Completed' and m.forecast_end between current_date and current_date + s.warning_days) as due_soon,
  (m.status in ('In Progress','In Review','Blocked') and m.last_update_at < now() - make_interval(days => s.update_cadence_days)) as update_overdue,
  m.standard_module
from public.modules m
join public.projects p on p.id = m.project_id
cross join public.app_settings s
where app.is_internal(m.project_id);

create or replace view public.dev_item_overview with (security_invoker = true) as
select d.*, p.project_code, p.name as project_name, mo.name as module_name,
  app.name_of(d.added_by) as added_by_name, app.name_of(d.assigned_to) as assigned_to_name,
  (d.ba_status in ('Approved','Not Applicable') and d.consultant_status in ('Approved','Not Applicable')
    and (not p.require_client_approval or d.client_status in ('Approved','Not Applicable'))) as approvals_satisfied,
  extract(day from now() - d.ba_since)::int as ba_age_days,
  extract(day from now() - d.consultant_since)::int as consultant_age_days,
  extract(day from now() - d.client_since)::int as client_age_days
from public.dev_items d
join public.projects p on p.id = d.project_id
join public.modules mo on mo.id = d.module_id
where app.is_internal(d.project_id);

-- client-facing views run as owner and expose only client-safe columns
create or replace view public.client_projects as
select p.id, p.project_code, p.name, p.description, p.lifecycle_status, p.baseline_end, p.forecast_end, a.progress
from public.projects p
left join lateral (select round(sum(m.progress_percent * m.weight) / nullif(sum(m.weight), 0), 1) as progress
  from public.modules m where m.project_id = p.id and m.archived_at is null) a on true
where app.role_of(p.id) = 'client_reviewer' and not app.is_admin();

create or replace view public.client_dev_items as
select d.id, d.project_id, d.seq, mo.name as module_name, d.description, d.priority, d.item_type, d.created_at,
  d.estimated_delivery, d.percent_completed, d.client_status, d.deployment_status, d.closure_status, d.review_cycle
from public.dev_items d join public.modules mo on mo.id = d.module_id
where d.client_shared and app.role_of(d.project_id) = 'client_reviewer' and not app.is_admin();

create or replace view public.audit_overview with (security_invoker = true) as
select a.*, app.name_of(a.actor_id) as actor_name, p.project_code
from public.audit_log a left join public.projects p on p.id = a.project_id;

-- ---------- workflow RPCs ---------------------------------------------
create or replace function app.advance_review(p_item uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.dev_items; req boolean; ba text; c text; cl text; ok boolean;
begin
  select * into v from public.dev_items where id = p_item;
  if v.dev_status <> 'Development Completed' then return; end if;
  select require_client_approval into req from public.projects where id = v.project_id;
  ba := v.ba_status; c := v.consultant_status; cl := v.client_status;
  if ba = 'Not Submitted' then
    ba := 'Pending Review'; v.ba_since := now();
    perform app.notify_role(v.project_id, 'business_analyst', 'review', 'BA review needed: item #' || v.seq, left(v.description, 120), '/item/?id=' || v.id);
  end if;
  if ba in ('Approved','Not Applicable') and c = 'Not Submitted' then
    c := 'Pending Review'; v.consultant_since := now();
    perform app.notify_role(v.project_id, 'consultant', 'review', 'Consultant review needed: item #' || v.seq, left(v.description, 120), '/item/?id=' || v.id);
  end if;
  if req and c in ('Approved','Not Applicable') and ba in ('Approved','Not Applicable') and cl = 'Not Submitted' then
    cl := 'Pending Review'; v.client_since := now(); v.client_shared := true;
    perform app.notify_role(v.project_id, 'client_reviewer', 'review', 'Review requested: item #' || v.seq, left(v.description, 120), '/client/item/?id=' || v.id);
  end if;
  ok := ba in ('Approved','Not Applicable') and c in ('Approved','Not Applicable') and (not req or cl in ('Approved','Not Applicable'));
  update public.dev_items set ba_status = ba, consultant_status = c, client_status = cl,
    ba_since = v.ba_since, consultant_since = v.consultant_since, client_since = v.client_since, client_shared = v.client_shared,
    closure_status = case when closure_status = 'Closed' then 'Closed'
      when ok and deployment_status = 'Deployed to Production' then 'Ready to Close' else 'Awaiting Approval' end
  where id = p_item;
  if ok then
    perform app.notify_role(v.project_id, 'project_manager', 'approved', 'All approvals complete: item #' || v.seq, 'Ready for deployment', '/item/?id=' || v.id);
  end if;
end $$;

create or replace function public.create_dev_item(p_project uuid, p_module uuid, p_description text, p_priority text,
  p_type text, p_estimated_delivery date, p_dev_hours numeric, p_assigned_to uuid default null) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare n int; v_id uuid;
begin
  if app.role_of(p_project) is null or app.role_of(p_project) not in ('project_manager','developer','business_analyst') then perform app.deny(); end if;
  if not exists (select 1 from modules where id = p_module and project_id = p_project and archived_at is null) then
    perform app.fail('Choose a valid module of this project');
  end if;
  update projects set dev_seq = dev_seq + 1 where id = p_project returning dev_seq into n;
  insert into dev_items (project_id, seq, module_id, added_by, description, priority, item_type, estimated_delivery, dev_hours, assigned_to)
  values (p_project, n, p_module, auth.uid(), p_description, p_priority, p_type, p_estimated_delivery, p_dev_hours, null)
  returning dev_items.id into v_id;
  if p_assigned_to is not null then
    if app.role_of(p_project) <> 'project_manager' then perform app.fail('Only a project manager can assign items'); end if;
    update dev_items set assigned_to = p_assigned_to where dev_items.id = v_id;
  end if;
  return v_id;
end $$;

create or replace function public.set_dev_status(p_item uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v dev_items; r text;
begin
  select * into v from dev_items where id = p_item for update;
  if not found or not app.is_internal(v.project_id) then perform app.deny(); end if;
  r := app.role_of(v.project_id);
  if not (r = 'project_manager' or (r = 'developer' and v.assigned_to = auth.uid())) then perform app.deny(); end if;
  if v.closure_status = 'Closed' then perform app.fail('Item is closed'); end if;
  if not ((v.dev_status, p_status) in (
      ('Backlog','Ready for Development'),('Backlog','On Hold'),('Backlog','Cancelled'),
      ('Ready for Development','In Development'),('Ready for Development','Backlog'),('Ready for Development','On Hold'),('Ready for Development','Cancelled'),
      ('In Development','Development Completed'),('In Development','On Hold'),('In Development','Cancelled'),
      ('Rework Required','In Development'),('Rework Required','On Hold'),('Rework Required','Cancelled'),
      ('On Hold','Ready for Development'),('On Hold','In Development'),('On Hold','Backlog'),('On Hold','Cancelled'),
      ('Cancelled','Backlog'))) then
    perform app.fail('Status change ' || v.dev_status || ' -> ' || p_status || ' is not allowed');
  end if;
  if p_status in ('Ready for Development','In Development') and (v.estimated_delivery is null or v.assigned_to is null) then
    perform app.fail('Assigned To and Estimated Delivery Date are required before development starts');
  end if;
  if p_status = 'Development Completed' then
    if v.percent_completed <> 100 then perform app.fail('% Completed must be 100 before Development Completed'); end if;
    if coalesce(trim(p_note), '') = '' then perform app.fail('A completion note is required'); end if;
    update dev_items set dev_status = p_status, completion_note = p_note,
      ba_status = case when ba_status = 'Not Applicable' then ba_status else 'Not Submitted' end,
      consultant_status = case when consultant_status = 'Not Applicable' then consultant_status else 'Not Submitted' end,
      client_status = case when client_status = 'Not Applicable' then client_status else 'Not Submitted' end,
      closure_status = 'Awaiting Approval' where id = p_item;
    insert into review_events (project_id, item_id, cycle, stage, decision, reviewer_id, reviewer_role, comments)
    values (v.project_id, p_item, v.review_cycle, 'dev', 'Submitted', auth.uid(), r, p_note);
    perform app.advance_review(p_item);
  else
    update dev_items set dev_status = p_status, change_reason = p_note,
      closure_status = case when p_status in ('Cancelled') then 'Open' else closure_status end where id = p_item;
  end if;
end $$;

create or replace function public.review_decide(p_item uuid, p_stage text, p_decision text, p_comments text default null) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v dev_items; need text; cur text; r text;
begin
  select * into v from dev_items where id = p_item for update;
  if not found or app.role_of(v.project_id) is null then perform app.deny(); end if;
  r := app.role_of(v.project_id);
  need := case p_stage when 'ba' then 'business_analyst' when 'consultant' then 'consultant' when 'client' then 'client_reviewer' end;
  if need is null or r is distinct from need or app.is_admin() then perform app.deny(); end if;
  if p_stage = 'client' and not v.client_shared then perform app.deny(); end if;
  if v.assigned_to = auth.uid() then perform app.fail('You cannot review an item assigned to you'); end if;
  if p_decision not in ('In Review','Approved','Changes Requested','Rejected') then perform app.fail('Invalid decision'); end if;
  if v.dev_status <> 'Development Completed' then perform app.fail('Item is not awaiting review'); end if;
  cur := case p_stage when 'ba' then v.ba_status when 'consultant' then v.consultant_status else v.client_status end;
  if cur not in ('Pending Review','In Review') then perform app.fail('This review stage is not open'); end if;
  if p_decision in ('Changes Requested','Rejected') and length(coalesce(trim(p_comments), '')) < 3 then
    perform app.fail('A reason is required when requesting changes or rejecting');
  end if;
  insert into review_events (project_id, item_id, cycle, stage, decision, reviewer_id, reviewer_role, comments)
  values (v.project_id, p_item, v.review_cycle, p_stage, p_decision, auth.uid(), r, p_comments);
  if p_decision in ('In Review','Approved') then
    update dev_items set
      ba_status = case when p_stage = 'ba' then p_decision else ba_status end,
      consultant_status = case when p_stage = 'consultant' then p_decision else consultant_status end,
      client_status = case when p_stage = 'client' then p_decision else client_status end
    where id = p_item;
    if p_decision = 'Approved' then perform app.advance_review(p_item); end if;
  else
    -- rework: earlier approvals become history, not current approvals
    update dev_items set
      ba_status = case when p_stage = 'ba' then p_decision when ba_status = 'Not Applicable' then ba_status else 'Not Submitted' end,
      consultant_status = case when p_stage = 'consultant' then p_decision when consultant_status = 'Not Applicable' then consultant_status else 'Not Submitted' end,
      client_status = case when p_stage = 'client' then p_decision when client_status = 'Not Applicable' then client_status else 'Not Submitted' end,
      dev_status = 'Rework Required', percent_completed = 90, review_cycle = review_cycle + 1, closure_status = 'Open'
    where id = p_item;
    perform app.notify(v.assigned_to, v.project_id, 'changes', 'Changes requested on item #' || v.seq, p_comments, '/item/?id=' || v.id);
    perform app.notify_role(v.project_id, 'project_manager', 'changes', 'Changes requested on item #' || v.seq, p_comments, '/item/?id=' || v.id);
  end if;
end $$;

create or replace function public.set_review_applicability(p_item uuid, p_stage text, p_applicable boolean, p_reason text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v dev_items; cur text;
begin
  select * into v from dev_items where id = p_item for update;
  if not found or not app.is_pm(v.project_id) then perform app.deny(); end if;
  if p_stage not in ('ba','consultant','client') then perform app.fail('Invalid stage'); end if;
  if length(coalesce(trim(p_reason), '')) < 3 then perform app.fail('A reason is required'); end if;
  cur := case p_stage when 'ba' then v.ba_status when 'consultant' then v.consultant_status else v.client_status end;
  if p_applicable and cur <> 'Not Applicable' then perform app.fail('Stage is already applicable'); end if;
  if not p_applicable and cur not in ('Not Submitted','Pending Review') then perform app.fail('Stage is already under review'); end if;
  update dev_items set
    ba_status = case when p_stage = 'ba' then (case when p_applicable then 'Not Submitted' else 'Not Applicable' end) else ba_status end,
    consultant_status = case when p_stage = 'consultant' then (case when p_applicable then 'Not Submitted' else 'Not Applicable' end) else consultant_status end,
    client_status = case when p_stage = 'client' then (case when p_applicable then 'Not Submitted' else 'Not Applicable' end) else client_status end,
    change_reason = p_reason
  where id = p_item;
  insert into review_events (project_id, item_id, cycle, stage, decision, reviewer_id, reviewer_role, comments)
  values (v.project_id, p_item, v.review_cycle, p_stage, case when p_applicable then 'In Review' else 'Not Applicable' end, auth.uid(), 'project_manager', p_reason);
  perform app.advance_review(p_item);
end $$;

create or replace function public.add_dev_comment(p_item uuid, p_channel text, p_body text, p_client_visible boolean default false) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v dev_items; r text; v_id uuid; vis boolean;
begin
  select * into v from dev_items where id = p_item;
  r := case when found then app.role_of(v.project_id) end;
  if r is null then perform app.deny(); end if;
  if not (
    (p_channel = 'dev' and r in ('developer','project_manager')) or
    (p_channel = 'ba' and r = 'business_analyst') or
    (p_channel = 'consultant' and r = 'consultant') or
    (p_channel = 'client' and (r = 'client_reviewer' or r = 'project_manager'))) then perform app.deny(); end if;
  if r = 'client_reviewer' and not v.client_shared then perform app.deny(); end if;
  vis := case when p_channel = 'client' or r = 'client_reviewer' then true else coalesce(p_client_visible, false) end;
  insert into dev_comments (project_id, item_id, channel, body, client_visible, author_id, cycle)
  values (v.project_id, p_item, p_channel, p_body, vis, auth.uid(), v.review_cycle) returning dev_comments.id into v_id;
  return v_id;
end $$;

create or replace function public.record_deployment(p_item uuid, p_environment text, p_build text, p_result text,
  p_notes text default null, p_override_reason text default null) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v dev_items; r text; ok boolean; req boolean; st text; gate_ok boolean;
begin
  select * into v from dev_items where id = p_item for update;
  if not found or not app.is_internal(v.project_id) then perform app.deny(); end if;
  r := app.role_of(v.project_id);
  if not (r = 'project_manager' or (r = 'developer' and v.assigned_to = auth.uid())) then perform app.deny(); end if;
  if p_environment not in ('Test/UAT','Production') or p_result not in ('Scheduled','Deployed','Failed','Rolled Back') then
    perform app.fail('Invalid environment or result');
  end if;
  if p_result = 'Deployed' and coalesce(trim(p_build), '') = '' then perform app.fail('Release / build identifier is required'); end if;
  select require_client_approval into req from projects where id = v.project_id;
  ok := v.ba_status in ('Approved','Not Applicable') and v.consultant_status in ('Approved','Not Applicable')
        and (not req or v.client_status in ('Approved','Not Applicable'));
  gate_ok := case when p_result <> 'Deployed' then true
                  when p_environment = 'Test/UAT' then v.dev_status = 'Development Completed'
                  else v.dev_status = 'Development Completed' and ok end;
  if not gate_ok then
    if r <> 'project_manager' or length(coalesce(trim(p_override_reason), '')) < 5 then
      perform app.fail('Approval gates are not satisfied. A project manager may deploy only with an override reason.');
    end if;
    perform app.audit(v.project_id, 'deployment_override', 'dev_item', p_item, 'deployment_status', v.deployment_status, p_environment, p_override_reason);
  end if;
  st := case p_result when 'Scheduled' then 'Deployment Scheduled' when 'Failed' then 'Deployment Failed' when 'Rolled Back' then 'Rolled Back'
         else case p_environment when 'Production' then 'Deployed to Production' else 'Deployed to Test/UAT' end end;
  insert into deployments (project_id, item_id, environment, release_build, result, notes, override_reason, deployed_by)
  values (v.project_id, p_item, p_environment, p_build, p_result, p_notes, p_override_reason, auth.uid());
  update dev_items set deployment_status = st,
    closure_status = case when closure_status = 'Closed' then 'Closed'
      when st = 'Deployed to Production' and ok and dev_status = 'Development Completed' then 'Ready to Close' else closure_status end
  where id = p_item;
end $$;

create or replace function public.close_dev_item(p_item uuid, p_exception_reason text default null) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v dev_items;
begin
  select * into v from dev_items where id = p_item for update;
  if not found or not app.is_pm(v.project_id) then perform app.deny(); end if;
  if v.closure_status = 'Closed' then perform app.fail('Already closed'); end if;
  if v.closure_status <> 'Ready to Close' then
    if length(coalesce(trim(p_exception_reason), '')) < 5 then
      perform app.fail('Approvals and production deployment are required to close, or enter an exception reason');
    end if;
    perform app.audit(v.project_id, 'close_exception', 'dev_item', p_item, 'closure_status', v.closure_status, 'Closed', p_exception_reason);
  end if;
  update dev_items set closure_status = 'Closed', closed_at = now() where id = p_item;
end $$;

create or replace function public.admin_update_user(p_user uuid, p_system_role text, p_user_type text, p_active boolean) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if not app.is_admin() then perform app.deny(); end if;
  if p_system_role not in ('system_admin','user') or p_user_type not in ('internal','client') then perform app.fail('Invalid value'); end if;
  if p_system_role = 'user' or not p_active then
    if not exists (select 1 from profiles where system_role = 'system_admin' and active and id <> p_user) then
      perform app.fail('There must be at least one active system administrator');
    end if;
  end if;
  if p_user_type is distinct from (select user_type from profiles where id = p_user)
     and exists (select 1 from project_members where user_id = p_user) then
    perform app.fail('Remove the user from all projects before changing their type');
  end if;
  update profiles set system_role = p_system_role, user_type = p_user_type, active = p_active where id = p_user;
  perform app.audit(null, 'update', 'user', p_user, 'role/type/active', null, p_system_role || '/' || p_user_type || '/' || p_active, null);
end $$;

create or replace function public.search_users(q text) returns table (id uuid, display_name text, email text, user_type text)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select p.id, p.display_name, p.email, p.user_type from profiles p
  where app.is_any_pm() and p.active and length(trim(q)) >= 2
    and (p.email ilike '%' || trim(q) || '%' or p.display_name ilike '%' || trim(q) || '%')
  order by p.display_name limit 15
$$;

-- ---------- privileges & row level security ----------------------------
do $$ declare t text; begin
  for t in select unnest(array['profiles','app_settings','projects','project_members','modules','milestones','dev_items',
    'review_events','dev_comments','deployments','attachments','project_updates','notifications','audit_log','standard_modules']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on public.project_overview, public.module_overview, public.dev_item_overview, public.client_projects,
  public.client_dev_items, public.audit_overview from anon, authenticated;
grant select on public.project_overview, public.module_overview, public.dev_item_overview, public.client_projects,
  public.client_dev_items, public.audit_overview to authenticated;
grant select on public.profiles, public.app_settings, public.projects, public.project_members, public.modules,
  public.milestones, public.dev_items, public.review_events, public.dev_comments, public.deployments,
  public.attachments, public.project_updates, public.notifications, public.audit_log, public.standard_modules to authenticated;
grant insert, update, delete on public.standard_modules to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant update (warning_days, tolerance_days, update_cadence_days) on public.app_settings to authenticated;
grant insert on public.projects to authenticated;
grant update (project_code, name, description, category, client_or_unit, owner_id, sponsor_id, lifecycle_status,
  health_override, health_manual, health_reason, baseline_start, baseline_end, forecast_start, forecast_end,
  simple_initiative, require_client_approval, archived_at, change_reason, industry_vertical, vertical_to_confirm, overall_flow) on public.projects to authenticated;
grant insert, update, delete on public.project_members to authenticated;
grant insert on public.modules to authenticated;
grant update (module_code, name, description, category, standard_module, owner_id, status, progress_percent, weight, is_critical,
  baseline_start, baseline_end, forecast_start, forecast_end, actual_start, actual_finish, blocker_reason, hold_reason,
  latest_update, next_checkpoint, archived_at, change_reason) on public.modules to authenticated;
grant insert, update, delete on public.milestones to authenticated;
grant update (module_id, description, priority, item_type, estimated_delivery, dev_hours, percent_completed,
  assigned_to, change_reason) on public.dev_items to authenticated;
grant insert (project_id, dev_item_id, module_id, storage_path, original_name, mime_type, size_bytes, client_visible)
  on public.attachments to authenticated;
grant update (deleted_at) on public.attachments to authenticated;
grant insert (project_id, body) on public.project_updates to authenticated;
grant update (read_at) on public.notifications to authenticated;

do $$ declare pol record; begin
  for pol in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

create policy p_sel on public.profiles for select to authenticated
  using (id = auth.uid() or app.is_admin() or app.shares_project(id) or app.is_any_pm());
create policy p_upd on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy s_sel on public.app_settings for select to authenticated using (true);
create policy s_upd on public.app_settings for update to authenticated using (app.is_admin()) with check (app.is_admin());

create policy pr_sel on public.projects for select to authenticated using (app.is_internal(id));
create policy pr_ins on public.projects for insert to authenticated
  with check (app.is_any_pm() and exists (select 1 from public.profiles where id = auth.uid() and user_type = 'internal'));
create policy pr_upd on public.projects for update to authenticated using (app.is_pm(id)) with check (app.is_pm(id));

create policy pm_sel on public.project_members for select to authenticated
  using (user_id = auth.uid() or app.is_internal(project_id));
create policy pm_ins on public.project_members for insert to authenticated with check (app.is_pm(project_id));
create policy pm_upd on public.project_members for update to authenticated using (app.is_pm(project_id)) with check (app.is_pm(project_id));
create policy pm_del on public.project_members for delete to authenticated using (app.is_pm(project_id));

create policy m_sel on public.modules for select to authenticated using (app.is_internal(project_id));
create policy m_ins on public.modules for insert to authenticated with check (app.is_pm(project_id));
create policy m_upd on public.modules for update to authenticated
  using (app.is_pm(project_id) or (owner_id = auth.uid() and app.is_internal(project_id)))
  with check (app.is_pm(project_id) or (owner_id = auth.uid() and app.is_internal(project_id)));

create policy ms_sel on public.milestones for select to authenticated using (app.is_internal(project_id));
create policy ms_ins on public.milestones for insert to authenticated with check (app.is_pm(project_id));
create policy ms_upd on public.milestones for update to authenticated using (app.is_internal(project_id)) with check (app.is_internal(project_id));
create policy ms_del on public.milestones for delete to authenticated using (app.is_pm(project_id));

create policy d_sel on public.dev_items for select to authenticated using (app.is_internal(project_id));
create policy d_upd on public.dev_items for update to authenticated using (app.is_internal(project_id)) with check (app.is_internal(project_id));

create policy re_sel on public.review_events for select to authenticated
  using (app.is_internal(project_id) or (stage = 'client' and app.role_of(project_id) = 'client_reviewer'));
create policy dc_sel on public.dev_comments for select to authenticated
  using (app.is_internal(project_id) or (app.role_of(project_id) = 'client_reviewer' and (channel = 'client' or client_visible)
    and app.item_shared(item_id)));
create policy dp_sel on public.deployments for select to authenticated using (app.is_internal(project_id));

create policy a_sel on public.attachments for select to authenticated
  using (deleted_at is null and (app.is_internal(project_id) or (client_visible and app.role_of(project_id) = 'client_reviewer')));
create policy a_ins on public.attachments for insert to authenticated
  with check (uploaded_by = auth.uid() and storage_path like project_id::text || '/%'
    and app.role_of(project_id) in ('project_manager','developer','business_analyst','consultant','client_reviewer')
    and (app.role_of(project_id) <> 'client_reviewer' or client_visible));
create policy a_upd on public.attachments for update to authenticated
  using (uploaded_by = auth.uid() or app.is_pm(project_id)) with check (uploaded_by = auth.uid() or app.is_pm(project_id));

create policy pu_sel on public.project_updates for select to authenticated using (app.is_internal(project_id));
create policy pu_ins on public.project_updates for insert to authenticated with check (app.is_pm(project_id));

create policy n_sel on public.notifications for select to authenticated using (user_id = auth.uid());
create policy n_upd on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy sm_sel on public.standard_modules for select to authenticated using (true);
create policy sm_ins on public.standard_modules for insert to authenticated with check (app.is_admin());
create policy sm_upd on public.standard_modules for update to authenticated using (app.is_admin()) with check (app.is_admin());
create policy sm_del on public.standard_modules for delete to authenticated using (app.is_admin());

create policy au_sel on public.audit_log for select to authenticated
  using (app.is_admin() or (project_id is not null and app.is_internal(project_id)));

-- RPC exposure: authenticated only
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('create_dev_item','set_dev_status','review_decide','set_review_applicability','add_dev_comment',
        'record_deployment','close_dev_item','admin_update_user','search_users') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
grant execute on all functions in schema app to authenticated;

-- ---------- private file storage --------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 5242880, array['image/png','image/jpeg','image/gif','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/png','image/jpeg','image/gif','image/webp','application/pdf'];

create or replace function app.can_read_object(obj text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.attachments a where a.storage_path = obj and a.deleted_at is null
    and (app.is_internal(a.project_id) or (a.client_visible and app.role_of(a.project_id) = 'client_reviewer')))
$$;
create or replace function app.can_write_object(obj text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select obj ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'
    and app.role_of(split_part(obj, '/', 1)::uuid) in ('project_manager','developer','business_analyst','consultant','client_reviewer')
$$;
create or replace function app.can_delete_object(obj text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.attachments a where a.storage_path = obj and (a.uploaded_by = auth.uid() or app.is_pm(a.project_id)))
$$;
grant execute on all functions in schema app to authenticated;

drop policy if exists att_select on storage.objects;
drop policy if exists att_insert on storage.objects;
drop policy if exists att_delete on storage.objects;
create policy att_select on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and app.can_read_object(name));
create policy att_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and app.can_write_object(name));
create policy att_delete on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and app.can_delete_object(name));

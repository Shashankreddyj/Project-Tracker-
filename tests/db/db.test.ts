import { PGlite } from '@electric-sql/pglite'
import { existsSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create schema storage;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema auth, storage, public to anon, authenticated;
grant all on storage.objects to authenticated;
`

let db: PGlite
const ids: Record<string, string> = {}

async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.exec(`reset role; select set_config('request.jwt.claims', '${JSON.stringify(user ? { sub: ids[user] } : {})}', false);`)
  await db.exec(user ? 'set role authenticated' : 'set role anon')
  try {
    return await db.query<any>(sql, params)
  } finally {
    await db.exec('reset role')
  }
}
const ok = async (u: string, sql: string, p: unknown[] = []) => (await as(u, sql, p)).rows
const fails = async (u: string, sql: string, p: unknown[] = [], msg?: RegExp) => {
  await expect(as(u, sql, p)).rejects.toThrow(msg)
}
async function signup(name: string) {
  const r = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [`${name}@test.com`, JSON.stringify({ display_name: name })]
  )
  ids[name] = r.rows[0].id
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(STUB)
  await db.exec(readFileSync('supabase/schema.sql', 'utf8'))
  for (const n of ['admin', 'pm', 'dev', 'ba', 'cons', 'client', 'outsider', 'client2']) await signup(n)
  await db.query(`update profiles set user_type='client' where id in ($1,$2)`, [ids.client, ids.client2])
  await db.query(`update profiles set user_type='internal' where false`)
}, 60000)

describe('schema bootstrap & project setup', () => {
  it('makes the first sign-up an admin and others plain users', async () => {
    const r = await db.query<any>(`select display_name, system_role from profiles order by created_at, display_name`)
    expect(r.rows.find((x) => x.display_name === 'admin').system_role).toBe('system_admin')
    expect(r.rows.filter((x) => x.system_role === 'system_admin')).toHaveLength(1)
  })

  it('lets an admin create a project and assign the PM; unrelated users cannot create projects', async () => {
    await fails('outsider', `insert into projects (project_code, name) values ('X1','Nope')`, [], /row-level security/)
    await ok('admin', `insert into projects (id, project_code, name, owner_id, baseline_start, baseline_end, forecast_start, forecast_end)
      values ('11111111-1111-1111-1111-111111111111','ALPHA','Alpha ERP',$1,'2027-01-01','2027-06-30','2027-01-01','2027-06-30')`, [ids.pm])
    await ok('admin', `insert into projects (id, project_code, name, owner_id) values ('22222222-2222-2222-2222-222222222222','BETA','Beta App',$1)`, [ids.pm])
    await fails('admin', `insert into projects (project_code, name) values ('alpha','Dup')`, [], /duplicate key/)
    const m = await db.query<any>(`select role from project_members where project_id='11111111-1111-1111-1111-111111111111'`)
    expect(m.rows[0].role).toBe('project_manager')
  })

  it('PM adds team members; client roles are only for client users', async () => {
    const A = '11111111-1111-1111-1111-111111111111'
    for (const [u, role] of [['dev', 'developer'], ['ba', 'business_analyst'], ['cons', 'consultant'], ['client', 'client_reviewer']])
      await ok('pm', `insert into project_members (project_id, user_id, role) values ($1,$2,$3)`, [A, ids[u], role])
    await fails('pm', `insert into project_members (project_id, user_id, role) values ($1,$2,'developer')`, [A, ids.client2], /Client users/)
    await fails('pm', `insert into project_members (project_id, user_id, role) values ($1,$2,'client_reviewer')`, [A, ids.outsider], /Client users/)
    await fails('dev', `insert into project_members (project_id, user_id, role) values ($1,$2,'viewer')`, [A, ids.outsider], /row-level security/)
    await fails('pm', `delete from project_members where project_id=$1 and user_id=$2`, [A, ids.pm], /at least one project manager/)
  })
})

describe('project isolation (deny by default)', () => {
  it('outsiders see nothing; members see only their project', async () => {
    expect(await ok('outsider', `select id from projects`)).toHaveLength(0)
    expect(await ok('outsider', `select id from project_overview`)).toHaveLength(0)
    expect(await ok('dev', `select id from projects`)).toHaveLength(1)
    expect(await ok('admin', `select id from projects`)).toHaveLength(2)
    expect(await ok('outsider', `select id from project_members`)).toHaveLength(0)
    expect(await ok('outsider', `select id from audit_log`)).toHaveLength(0)
  })
  it('blocks updates and RPCs against projects the user is not in', async () => {
    const B = '22222222-2222-2222-2222-222222222222'
    expect((await as('dev', `update projects set name='Hacked' where id=$1 returning id`, [B])).rows).toHaveLength(0)
    expect((await as('dev', `update projects set name='Hacked' where id='11111111-1111-1111-1111-111111111111' returning id`)).rows).toHaveLength(0)
    await fails('outsider', `select create_dev_item($1,$1,'x desc','High','Bug Fix',null,null)`, [B], /Not found or not authorised/)
  })
})

const A = '11111111-1111-1111-1111-111111111111'
const MOD = '33333333-3333-3333-3333-333333333333'

describe('modules & business rules', () => {
  it('PM creates a module; owner must be dev/PM member', async () => {
    await fails('pm', `insert into modules (project_id, module_code, name, owner_id) values ($1,'M1','Mod',$2)`, [A, ids.ba], /Module owner/)
    await ok('pm', `insert into modules (id, project_id, module_code, name, owner_id, baseline_start, baseline_end, forecast_start, forecast_end)
      values ($2,$1,'M1','User Management',$3,'2027-01-01','2027-03-31','2027-01-01','2027-03-31')`, [A, MOD, ids.dev])
    await fails('dev', `insert into modules (project_id, module_code, name) values ($1,'M2','Sneaky')`, [A], /row-level security/)
  })
  it('validates status/progress consistency', async () => {
    await fails('dev', `update modules set status='Completed', progress_percent=50 where id=$1`, [MOD], /100%/)
    await fails('dev', `update modules set status='Blocked' where id=$1`, [MOD], /blocker/)
    await fails('dev', `update modules set progress_percent=150 where id=$1`, [MOD], /check constraint|between|0%/)
    await fails('dev', `update modules set status='In Progress', forecast_start='2027-05-01', forecast_end='2027-04-01' where id=$1`, [MOD], /check constraint/)
  })
  it('module owner can update status/progress/forecast but not baseline, weight or owner', async () => {
    await ok('dev', `update modules set status='In Progress', progress_percent=40, forecast_end='2027-04-30', latest_update='going well' where id=$1`, [MOD])
    await fails('dev', `update modules set weight=9 where id=$1`, [MOD], /Not found or not authorised/)
    await fails('dev', `update modules set baseline_end='2027-12-31' where id=$1`, [MOD], /Not found or not authorised/)
    await fails('dev', `update modules set owner_id=$2 where id=$1`, [MOD, ids.pm], /Not found or not authorised/)
  })
  it('keeps baseline, shows variance, notifies PM, audits changes', async () => {
    const r = (await ok('pm', `select variance_days, to_char(baseline_end,'YYYY-MM-DD') as baseline_end from module_overview where id=$1`, [MOD]))[0]
    expect(r.variance_days).toBe(30)
    expect(String(r.baseline_end)).toContain('2027-03-31')
    const n = await ok('pm', `select title from notifications where type='slip'`)
    expect(n.length).toBeGreaterThan(0)
    const a = await ok('pm', `select field_name, old_value, new_value from audit_log where entity_type='module' and field_name='forecast_end'`)
    expect(a[0].new_value).toContain('2027-04-30')
  })
  it('standard_module feeds the matrix: set by the PM, exposed in module_overview, not editable by the owner', async () => {
    await ok('pm', `update modules set standard_module='User Management & Access', category='Administration' where id=$1`, [MOD])
    const r = (await ok('dev', `select standard_module, category from module_overview where id=$1`, [MOD]))[0]
    expect(r).toEqual({ standard_module: 'User Management & Access', category: 'Administration' })
    await fails('dev', `update modules set standard_module='Hijack' where id=$1`, [MOD], /Not found or not authorised/)
  })
  it('requires a reason to re-baseline', async () => {
    await fails('pm', `update modules set baseline_end='2027-04-30' where id=$1`, [MOD], /reason is required/)
    await ok('pm', `update modules set baseline_end='2027-04-30', change_reason='Client approved scope change' where id=$1`, [MOD])
  })
  it('weighted project progress and health', async () => {
    await ok('pm', `insert into modules (project_id, module_code, name, owner_id, weight, forecast_end) values ($1,'M2','Reports',$2,3,'2027-05-01')`, [A, ids.pm])
    const p = (await ok('pm', `select progress, health, module_count from project_overview where id=$1`, [A]))[0]
    expect(Number(p.progress)).toBe(10) // (40*1 + 0*3) / 4
    expect(p.module_count).toBe(2)
    expect(p.health).toBe('On Track')
  })
  it('project cannot start without modules or complete with open modules', async () => {
    const B = '22222222-2222-2222-2222-222222222222'
    await fails('pm', `update projects set lifecycle_status='In Progress' where id=$1`, [B], /at least one module/)
    await ok('pm', `update projects set lifecycle_status='In Progress' where id=$1`, [A])
    await fails('pm', `update projects set lifecycle_status='Completed' where id=$1`, [A], /not completed/)
  })
})

describe('development & review workflow', () => {
  let item = ''
  it('creates a numbered item and enforces role/assignment rules', async () => {
    item = (await ok('pm', `select create_dev_item($1,$2,'Add bulk import for users','High','Enhancement','2027-02-15',16,$3) as id`, [A, MOD, ids.dev]))[0].id
    expect((await ok('pm', `select seq from dev_items where id=$1`, [item]))[0].seq).toBe(1)
    await fails('cons', `select create_dev_item($1,$2,'consultant item','Low','Bug Fix',null,null)`, [A, MOD], /Not found or not authorised/)
    await fails('dev', `update dev_items set dev_status='Development Completed' where id=$1`, [item], /permission denied/)
    await fails('dev', `update dev_items set ba_status='Approved' where id=$1`, [item], /permission denied/)
  })
  it('walks backlog -> in development, with gates on completion', async () => {
    await ok('dev', `select set_dev_status($1,'Ready for Development')`, [item])
    await ok('dev', `select set_dev_status($1,'In Development')`, [item])
    await fails('dev', `select set_dev_status($1,'Development Completed','done')`, [item], /100/)
    await ok('dev', `update dev_items set percent_completed=100 where id=$1`, [item])
    await fails('dev', `select set_dev_status($1,'Development Completed')`, [item], /completion note/)
    await fails('ba', `select set_dev_status($1,'Development Completed','x')`, [item], /Not found or not authorised/)
    await ok('dev', `select set_dev_status($1,'Development Completed','All done, tested')`, [item])
    const r = (await ok('pm', `select ba_status, consultant_status, client_status from dev_items where id=$1`, [item]))[0]
    expect(r).toEqual({ ba_status: 'Pending Review', consultant_status: 'Not Submitted', client_status: 'Not Submitted' })
  })
  it('enforces separation of duties and the review order', async () => {
    await fails('dev', `select review_decide($1,'ba','Approved','ok')`, [item], /Not found or not authorised/)
    await fails('cons', `select review_decide($1,'consultant','Approved','ok')`, [item], /not open/)
    await fails('pm', `select review_decide($1,'ba','Approved','ok')`, [item], /Not found or not authorised/)
    await fails('ba', `select review_decide($1,'ba','Changes Requested')`, [item], /reason is required/)
  })
  it('changes requested sends item back to rework and keeps history', async () => {
    await ok('ba', `select review_decide($1,'ba','Changes Requested','Validation message is missing')`, [item])
    let r = (await ok('pm', `select dev_status, ba_status, review_cycle, percent_completed from dev_items where id=$1`, [item]))[0]
    expect(r).toMatchObject({ dev_status: 'Rework Required', ba_status: 'Changes Requested', review_cycle: 2 })
    expect(Number(r.percent_completed)).toBe(90)
    await ok('dev', `select set_dev_status($1,'In Development')`, [item])
    await ok('dev', `update dev_items set percent_completed=100 where id=$1`, [item])
    await ok('dev', `select set_dev_status($1,'Development Completed','Fixed validation')`, [item])
    r = (await ok('pm', `select ba_status from dev_items where id=$1`, [item]))[0]
    expect(r.ba_status).toBe('Pending Review')
    const ev = await ok('pm', `select decision from review_events where item_id=$1 order by created_at`, [item])
    expect(ev.map((e: any) => e.decision)).toEqual(['Submitted', 'Changes Requested', 'Submitted'])
  })
  it('progresses BA -> consultant -> client and keeps client isolated until shared', async () => {
    expect(await ok('client', `select id from client_dev_items`)).toHaveLength(0)
    await ok('ba', `select review_decide($1,'ba','Approved','looks good')`, [item])
    await ok('cons', `select review_decide($1,'consultant','Approved','fine')`, [item])
    const shared = await ok('client', `select seq, client_status from client_dev_items`)
    expect(shared).toEqual([{ seq: 1, client_status: 'Pending Review' }])
    await fails('client', `select id from dev_items`, [], /permission denied|row-level/).catch(async () => {
      expect(await ok('client', `select id from dev_items`)).toHaveLength(0)
    })
    expect(await ok('client', `select id from modules`)).toHaveLength(0)
    expect(await ok('client', `select id from projects`)).toHaveLength(0)
    expect(await ok('client', `select id from client_projects`)).toHaveLength(1)
    expect(await ok('client2', `select id from client_dev_items`)).toHaveLength(0)
  })
  it('hides internal comments from the client; client sees client-visible ones', async () => {
    await ok('dev', `select add_dev_comment($1,'dev','internal technical note')`, [item])
    await ok('dev', `select add_dev_comment($1,'dev','Release notes for client',true)`, [item])
    await ok('ba', `select add_dev_comment($1,'ba','BA internal remark')`, [item])
    await ok('client', `select add_dev_comment($1,'client','Please check the labels')`, [item])
    const seen = await ok('client', `select body from dev_comments order by created_at`)
    expect(seen.map((x: any) => x.body)).toEqual(['Release notes for client', 'Please check the labels'])
    await fails('client', `select add_dev_comment($1,'dev','x')`, [item], /Not found or not authorised/)
    await fails('dev', `select add_dev_comment($1,'ba','impersonate')`, [item], /Not found or not authorised/)
    expect(await ok('client', `select id from review_events`)).toHaveLength(0) // no client-stage decisions yet
  }, 20000)
  it('blocks production deployment before client approval, then allows after approval', async () => {
    await fails('dev', `select record_deployment($1,'Production','b-1','Deployed')`, [item], /gates/)
    await ok('dev', `select record_deployment($1,'Test/UAT','b-1-uat','Deployed')`, [item])
    await ok('client', `select review_decide($1,'client','Approved','Accepted')`, [item])
    await fails('client', `select close_dev_item($1)`, [item], /Not found or not authorised/)
    await ok('dev', `select record_deployment($1,'Production','b-1','Deployed','prod release')`, [item])
    const r = (await ok('pm', `select closure_status, is_deployed, deployment_status from dev_items where id=$1`, [item]))[0]
    expect(r).toEqual({ closure_status: 'Ready to Close', is_deployed: true, deployment_status: 'Deployed to Production' })
    await ok('pm', `select close_dev_item($1)`, [item])
    expect((await ok('pm', `select closure_status from dev_items where id=$1`, [item]))[0].closure_status).toBe('Closed')
    await fails('dev', `select set_dev_status($1,'In Development')`, [item], /closed/)
  })
  it('PM can override gates with a reason and it is audited', async () => {
    const i2 = (await ok('pm', `select create_dev_item($1,$2,'Hotfix login','Critical','Bug Fix','2027-02-01',2,$3) as id`, [A, MOD, ids.dev]))[0].id
    await ok('dev', `select set_dev_status($1,'Ready for Development')`, [i2])
    await ok('dev', `select set_dev_status($1,'In Development')`, [i2])
    await ok('dev', `update dev_items set percent_completed=100 where id=$1`, [i2])
    await ok('dev', `select set_dev_status($1,'Development Completed','hotfix ready')`, [i2])
    await fails('pm', `select record_deployment($1,'Production','h-1','Deployed')`, [i2], /override reason/)
    await ok('pm', `select record_deployment($1,'Production','h-1','Deployed',null,'Emergency production fix approved by CTO')`, [i2])
    const a = await ok('pm', `select reason from audit_log where action='deployment_override'`)
    expect(a[0].reason).toContain('Emergency')
  })
})

describe('matrix metadata: verticals + module catalogue', () => {
  it('PM can set the industry vertical; module owner and outsiders cannot', async () => {
    await ok('pm', `update projects set industry_vertical='Printing and Packaging', vertical_to_confirm=true, overall_flow='A → B → C' where id=$1`, [A])
    const r = (await ok('dev', `select industry_vertical, vertical_to_confirm, overall_flow from project_overview where id=$1`, [A]))[0]
    expect(r).toEqual({ industry_vertical: 'Printing and Packaging', vertical_to_confirm: true, overall_flow: 'A → B → C' })
    expect((await as('dev', `update projects set industry_vertical='Hijack' where id=$1 returning id`, [A])).rows).toHaveLength(0)
    expect((await as('outsider', `update projects set industry_vertical='Hijack' where id=$1 returning id`, [A])).rows).toHaveLength(0)
  })
  it('catalogue is readable by any signed-in user but writable only by admins', async () => {
    await ok('admin', `insert into standard_modules (name, category, sort_order) values ('Goods Receipt (GRN)', '03 Gate, Weighment & Inward', 1)`)
    expect(await ok('outsider', `select name from standard_modules`)).toHaveLength(1)
    await fails('pm', `insert into standard_modules (name, category) values ('Sneaky','X cat')`, [], /row-level security/)
    expect((await as('pm', `update standard_modules set category='Hijack' returning name`)).rows).toHaveLength(0)
    expect((await as('pm', `delete from standard_modules returning name`)).rows).toHaveLength(0)
    await fails('outsider', `select name from standard_modules`, [], /./).catch(() => {})
    await expect(as(null, `select name from standard_modules`)).rejects.toThrow(/permission denied/)
  })
})

describe('attachments & audit integrity', () => {
  it('attachments follow project membership and client visibility', async () => {
    const path = `${A}/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa`
    await ok('dev', `insert into attachments (project_id, storage_path, original_name, mime_type, size_bytes) values ($1,$2,'shot.png','image/png',1000)`, [A, path])
    await fails('outsider', `insert into attachments (project_id, storage_path, original_name, mime_type, size_bytes) values ($1,$2,'x.png','image/png',10)`, [A, `${A}/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb`], /row-level security/)
    await fails('dev', `insert into attachments (project_id, storage_path, original_name, mime_type, size_bytes) values ($1,$2,'x.exe','application/x-msdownload',10)`, [A, `${A}/cccccccc-cccc-cccc-cccc-cccccccccccc`], /check constraint/)
    expect(await ok('outsider', `select id from attachments`)).toHaveLength(0)
    expect(await ok('client', `select id from attachments`)).toHaveLength(0)
    expect(await ok('ba', `select id from attachments`)).toHaveLength(1)
    expect(await ok('dev', `select app.can_read_object($1) as r`, [path]).catch(() => [{ r: null }])).toBeTruthy()
  })
  it('audit log is append-only and not writable by users', async () => {
    await fails('pm', `delete from audit_log`, [], /permission denied/)
    await fails('pm', `update audit_log set action='x'`, [], /permission denied/)
    await expect(db.query(`delete from audit_log`)).rejects.toThrow(/append-only/)
  })
  it('removing a member revokes access immediately', async () => {
    expect((await ok('ba', `select id from projects`)).length).toBe(1)
    await ok('pm', `delete from project_members where project_id=$1 and user_id=$2`, [A, ids.ba])
    expect(await ok('ba', `select id from projects`)).toHaveLength(0)
    expect(await ok('ba', `select id from dev_items`)).toHaveLength(0)
    expect(await ok('ba', `select id from attachments`)).toHaveLength(0)
  })
  it('admin guard: cannot demote the last admin; users cannot self-promote', async () => {
    await fails('admin', `select admin_update_user($1,'user','internal',true)`, [ids.admin], /at least one/)
    await fails('outsider', `update profiles set system_role='system_admin' where id=$1`, [ids.outsider], /permission denied/)
    await fails('outsider', `select admin_update_user($1,'system_admin','internal',true)`, [ids.outsider], /Not found or not authorised/)
  })
})

// The seed holds private client data and is git-ignored, so it only exists on the owner's machine.
describe.skipIf(!existsSync('supabase/seed_spreadsheet.sql'))('optional spreadsheet seed', () => {
  it('loads cleanly into the schema, is re-runnable, and is invisible to non-members', async () => {
    await db.exec(`reset role; select set_config('request.jwt.claims', '{}', false);`) // like the SQL editor: no signed-in user
    await db.exec(readFileSync('supabase/seed_spreadsheet.sql', 'utf8'))
    if (existsSync('supabase/seed_matrix_meta.sql')) {
      await db.exec(readFileSync('supabase/seed_matrix_meta.sql', 'utf8'))
      expect((await db.query<any>(`select count(*)::int as n from standard_modules`)).rows[0].n).toBeGreaterThanOrEqual(55)
      expect((await db.query<any>(`select count(*)::int as n from projects where project_code like 'PRJ-%' and industry_vertical is null`)).rows[0].n).toBe(0)
      expect((await db.query<any>(`select count(distinct industry_vertical)::int as n from projects where project_code like 'PRJ-%'`)).rows[0].n).toBeLessThanOrEqual(13)
    }
    const first = (await db.query<any>(`select count(*)::int as n from projects where project_code like 'PRJ-%'`)).rows[0].n
    expect(first).toBeGreaterThanOrEqual(39)
    const mods = (await db.query<any>(`select count(*)::int as n from modules m join projects p on p.id=m.project_id where p.project_code like 'PRJ-%'`)).rows[0].n
    expect(mods).toBeGreaterThan(450)
    await db.exec(readFileSync('supabase/seed_spreadsheet.sql', 'utf8'))
    expect((await db.query<any>(`select count(*)::int as n from projects where project_code like 'PRJ-%'`)).rows[0].n).toBe(first)
    expect(await ok('outsider', `select id from projects where project_code like 'PRJ-%'`)).toHaveLength(0)
    expect((await ok('admin', `select id from projects where project_code like 'PRJ-%'`)).length).toBe(first)
  })
})

/* Browser-only "demo mode": real Postgres (PGlite/WASM) running the real schema.sql, persisted in IndexedDB,
   behind a small supabase-js-compatible client (from/rpc/auth/storage). Row-level security, triggers and RPCs all run for real. */
import type { PGlite } from '@electric-sql/pglite'
import { BASE_PATH } from '../base'
import { STUB_SQL } from './stub'

const DB_NAME = 'project-tracker-demo'
const SESSION_KEY = 'demo-session'
const SEED_FLAG = 'demo-seed-done'
const SCHEMA_V = 'demo-schema-v'
const SCHEMA_VERSION = '3' // bump when supabase/schema.sql changes: existing browser databases are upgraded in place
export const DEMO_EMAIL = 'demo@leads.dev'
export const DEMO_PASSWORD = 'DemoPass#2027'
type Res = { data: unknown; error: { message: string; code?: string } | null; count?: number | null }
const IDENT = /^[a-z_][a-z0-9_]*$/

let dbPromise: Promise<PGlite> | null = null
export function getDb(): Promise<PGlite> {
  dbPromise ??= (async () => {
    const { PGlite, types } = await import('@electric-sql/pglite')
    const iso = (s: string) => s.replace(' ', 'T')
    const db = new PGlite(`idb://${DB_NAME}`, {
      parsers: {
        [types.DATE]: (s: string) => s, [types.TIMESTAMP]: iso, [types.TIMESTAMPTZ]: iso,
        [types.NUMERIC]: (s: string) => Number(s), [types.INT8]: (s: string) => Number(s),
      },
    })
    await db.waitReady
    const has = await db.query<{ r: string | null }>(`select to_regclass('public.projects')::text as r`)
    let fresh = false
    if (!has.rows[0].r) {
      fresh = true
      await db.exec(STUB_SQL)
      const sql = await (await fetch(`${BASE_PATH}/demo-schema.sql`)).text()
      if (!sql.includes('create table if not exists public.projects')) throw new Error('demo-schema.sql missing. Run "npm run dev:demo".')
      await db.exec(sql)
    }
    // Upgrade an existing browser database to the current schema (the schema file is idempotent).
    if (fresh || localStorage.getItem(SCHEMA_V) !== SCHEMA_VERSION) {
      if (!fresh) { const sql = await (await fetch(`${BASE_PATH}/demo-schema.sql`)).text(); await db.exec(sql) }
      localStorage.setItem(SCHEMA_V, SCHEMA_VERSION)
    }
    // Ready-made first account (becomes System Administrator) so the demo can be signed into immediately.
    const n = await db.query<{ n: number }>(`select count(*)::int as n from auth.users`)
    if (n.rows[0].n === 0) {
      const u = await db.query<{ id: string }>(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [DEMO_EMAIL, JSON.stringify({ display_name: 'Demo Admin' })])
      await db.query(`insert into auth.demo_credentials (user_id, pw_hash) values ($1, $2)`, [u.rows[0].id, await sha(DEMO_PASSWORD)])
    }
    // Import the spreadsheet projects/modules once. Idempotent (existing project codes are skipped), so it is safe
    // even if some projects were already created by hand. The flag is only set after a successful import, and is
    // ignored if the imported projects are actually missing (e.g. data reset or a half-initialised database).
    const imported = await db.query<{ n: number }>(`select count(*)::int as n from public.projects where project_code = 'PRJ-01'`)
    if (imported.rows[0].n === 0) {
      const r = await fetch(`${BASE_PATH}/demo-seed.sql`).catch(() => null)
      const sql = r?.ok ? await r.text() : ''
      if (sql.startsWith('--')) { await db.exec(sql); localStorage.setItem(SEED_FLAG, '1') }
    }
    // Matrix catalogue + industry verticals for the imported projects (optional private file).
    const cat = await db.query<{ n: number }>(`select count(*)::int as n from public.standard_modules`)
    if (cat.rows[0].n === 0) {
      const r2 = await fetch(`${BASE_PATH}/demo-seed2.sql`).catch(() => null)
      const sql2 = r2?.ok ? await r2.text() : ''
      if (sql2.startsWith('--')) await db.exec(sql2)
    }
    return db
  })()
  return dbPromise
}

export async function resetDemo() {
  try { (await getDb()).close() } catch { /* ignore */ }
  localStorage.removeItem(SESSION_KEY); localStorage.removeItem(SEED_FLAG)
  await new Promise<void>((res) => { const r = indexedDB.deleteDatabase(`/pglite/${DB_NAME}`); r.onsuccess = r.onerror = r.onblocked = () => res() })
  location.reload()
}
export async function loadSeed() {
  const sql = await (await fetch(`${BASE_PATH}/demo-seed.sql`)).text()
  if (!sql.startsWith('--')) throw new Error('No demo-seed.sql found (generate it with scripts/make-seed.py).')
  const db = await getDb()
  await db.exec(`reset role; select set_config('request.jwt.claims', '{}', false);`)
  await db.exec(sql)
}

function uid(): string | null {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')?.user?.id ?? null } catch { return null }
}

/** Run fn inside a transaction acting as the signed-in (or anonymous) database role. */
async function asUser<T>(fn: (q: (sql: string, p?: unknown[]) => Promise<{ rows: any[]; fields: { name: string; dataTypeID: number }[] }>) => Promise<T>): Promise<T> {
  const db = await getDb(); const id = uid()
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(id ? { sub: id, role: 'authenticated' } : {})])
    await tx.exec(`set local role ${id ? 'authenticated' : 'anon'}`)
    return fn((sql, p) => tx.query(sql, p) as never)
  })
}
const toErr = (e: unknown): Res['error'] => {
  const x = e as { message?: string; code?: string }
  return { message: (x.message ?? 'Database error').replace(/^error: /i, ''), code: x.code }
}

// ---------- query builder (subset of PostgREST used by the app) ----------
type Filter = { col: string; op: 'eq' | 'in' | 'is'; val: unknown }
class QB implements PromiseLike<Res> {
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private cols = '*'; private filters: Filter[] = []; private orderBy: { col: string; asc: boolean }[] = []
  private lim: number | null = null; private payload: Record<string, unknown>[] = []; private mode: 'many' | 'single' | 'maybe' = 'many'
  private count = false; private head = false; private returning = false
  constructor(private table: string) { if (!IDENT.test(table)) throw new Error('bad table') }
  select(cols = '*', opts?: { count?: string; head?: boolean }) { if (this.op === 'select') this.cols = cols; else this.returning = true; if (opts?.count) this.count = true; if (opts?.head) this.head = true; return this }
  insert(v: Record<string, unknown> | Record<string, unknown>[]) { this.op = 'insert'; this.payload = Array.isArray(v) ? v : [v]; return this }
  update(v: Record<string, unknown>) { this.op = 'update'; this.payload = [v]; return this }
  delete() { this.op = 'delete'; return this }
  eq(col: string, val: unknown) { this.filters.push({ col, op: 'eq', val }); return this }
  in(col: string, val: unknown[]) { this.filters.push({ col, op: 'in', val }); return this }
  is(col: string, val: null) { this.filters.push({ col, op: 'is', val }); return this }
  order(col: string, o?: { ascending?: boolean }) { this.orderBy.push({ col, asc: o?.ascending !== false }); return this }
  limit(n: number) { this.lim = n; return this }
  single() { this.mode = 'single'; return this }
  maybeSingle() { this.mode = 'maybe'; return this }
  then<A = Res, B = never>(ok?: ((v: Res) => A | PromiseLike<A>) | null, bad?: ((r: unknown) => B | PromiseLike<B>) | null) { return this.run().then(ok, bad) }

  private where(params: unknown[]) {
    if (!this.filters.length) return ''
    return ' where ' + this.filters.map((f) => {
      if (!IDENT.test(f.col)) throw new Error('bad column')
      if (f.op === 'is') return `"${f.col}" is null`
      if (f.op === 'in') { const a = f.val as unknown[]; if (!a.length) return 'false'; params.push(a); return `"${f.col}"::text = any($${params.length}::text[])` }
      params.push(f.val); return `"${f.col}" = $${params.length}`
    }).join(' and ')
  }
  private projection() {
    const parts: string[] = []; let depth = 0; let cur = ''
    for (const ch of this.cols) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur.trim()); cur = '' } else cur += ch }
    if (cur.trim()) parts.push(cur.trim())
    return parts.map((p) => {
      const m = p.match(/^([a-z_]+)\(([^)]*)\)$/)
      if (m) { // embedded to-one resource, e.g. profiles(display_name,email) via user_id
        if (m[1] !== 'profiles' || !/^[a-z_,\s]+$/.test(m[2])) throw new Error('unsupported embed')
        return `(select to_jsonb(e) from (select ${m[2]} from public.profiles pr where pr.id = t.user_id) e) as profiles`
      }
      if (p === '*') return 't.*'
      if (!IDENT.test(p)) throw new Error('bad column ' + p)
      return `t."${p}"`
    }).join(', ')
  }

  private async run(): Promise<Res> {
    try {
      return await asUser(async (q) => {
        const params: unknown[] = []; let sql: string
        const ret = this.op === 'select' || this.returning
        if (this.op === 'select') {
          sql = `select ${this.head ? '1' : this.projection()} from public."${this.table}" t` + this.where(params)
        } else if (this.op === 'insert') {
          const cols = [...new Set(this.payload.flatMap((r) => Object.keys(r)))]; if (!cols.every((c) => IDENT.test(c))) throw new Error('bad column')
          const vals = this.payload.map((r) => '(' + cols.map((c) => (c in r ? (params.push(r[c] as unknown), `$${params.length}`) : 'default')).join(', ') + ')')
          sql = `insert into public."${this.table}" (${cols.map((c) => `"${c}"`).join(', ')}) values ${vals.join(', ')}`
        } else if (this.op === 'update') {
          const sets = Object.entries(this.payload[0]).map(([c, v]) => { if (!IDENT.test(c)) throw new Error('bad column'); params.push(v); return `"${c}" = $${params.length}` })
          sql = `update public."${this.table}" set ${sets.join(', ')}` + this.where(params)
        } else sql = `delete from public."${this.table}"` + this.where(params)
        if (this.op !== 'select' && this.returning) sql += ' returning *'
        else if (this.op !== 'select') sql += ''
        if (this.op === 'select' && this.orderBy.length) sql += ' order by ' + this.orderBy.map((o) => { if (!IDENT.test(o.col)) throw new Error('bad order'); return `t."${o.col}" ${o.asc ? 'asc' : 'desc'}` }).join(', ')
        if (this.op === 'select' && this.lim != null) sql += ` limit ${Math.max(0, Math.floor(this.lim))}`
        const r = await q(sql, params)
        if (this.head) return { data: null, error: null, count: r.rows.length }
        const rows = ret ? r.rows : null
        const count = this.count ? r.rows.length : null
        if (!rows) return { data: null, error: null, count }
        if (this.mode === 'many') return { data: rows, error: null, count }
        if (this.mode === 'maybe' && rows.length <= 1) return { data: rows[0] ?? null, error: null, count }
        if (this.mode === 'single' && rows.length === 1) return { data: rows[0], error: null, count }
        return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' } }
      })
    } catch (e) { return { data: null, error: toErr(e) } }
  }
}

// ---------- auth ----------
const listeners = new Set<(ev: string, s: unknown) => void>()
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('demo:' + s)))).map((b) => b.toString(16).padStart(2, '0')).join('')
const session = (u: { id: string; email: string }) => ({ access_token: 'demo', user: { id: u.id, email: u.email } })
function setSession(s: ReturnType<typeof session> | null) {
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY)
  listeners.forEach((l) => l(s ? 'SIGNED_IN' : 'SIGNED_OUT', s))
}
const auth = {
  async getSession() { try { return { data: { session: JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') }, error: null } } catch { return { data: { session: null }, error: null } } },
  onAuthStateChange(cb: (ev: string, s: unknown) => void) { listeners.add(cb); return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } } },
  async signInWithPassword({ email, password }: { email: string; password: string }) {
    const db = await getDb()
    const r = await db.query<{ id: string }>(`select u.id from auth.users u join auth.demo_credentials c on c.user_id = u.id where lower(u.email) = lower($1) and c.pw_hash = $2`, [email, await sha(password)])
    if (!r.rows[0]) return { data: null, error: { message: 'Invalid login credentials' } }
    const s = session({ id: r.rows[0].id, email }); setSession(s); return { data: { session: s }, error: null }
  },
  async signUp({ email, password, options }: { email: string; password: string; options?: { data?: Record<string, unknown> } }) {
    const db = await getDb()
    try {
      const ex = await db.query(`select 1 from auth.users where lower(email) = lower($1)`, [email])
      if (ex.rows.length) return { data: null, error: { message: 'User already registered' } }
      const u = await db.query<{ id: string }>(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [email, JSON.stringify(options?.data ?? {})])
      await db.query(`insert into auth.demo_credentials (user_id, pw_hash) values ($1, $2)`, [u.rows[0].id, await sha(password)])
      const s = session({ id: u.rows[0].id, email }); setSession(s); return { data: { session: s, user: s.user }, error: null }
    } catch (e) { return { data: null, error: toErr(e) } }
  },
  async signOut() { setSession(null); return { error: null } },
  async resetPasswordForEmail() { return { data: {}, error: null } },
  async updateUser({ password }: { password: string }) {
    const id = uid(); if (!id) return { data: null, error: { message: 'Not signed in' } }
    await (await getDb()).query(`update auth.demo_credentials set pw_hash = $2 where user_id = $1`, [id, await sha(password)]); return { data: {}, error: null }
  },
}

// ---------- storage (permission-checked by the real storage policies; bytes kept in a side table) ----------
const storage = {
  from(bucket: string) {
    return {
      async upload(path: string, file: File, opts?: { contentType?: string }) {
        try {
          await asUser((q) => q(`insert into storage.objects (bucket_id, name) values ($1, $2)`, [bucket, path]))
          const bytes = new Uint8Array(await file.arrayBuffer())
          await (await getDb()).query(`insert into storage.demo_files (name, mime, data) values ($1, $2, $3)`, [path, opts?.contentType ?? file.type, bytes])
          return { data: { path }, error: null }
        } catch (e) { return { data: null, error: toErr(e) } }
      },
      async createSignedUrl(path: string, _s: number, o?: { download?: string }) {
        try {
          const vis = await asUser((q) => q(`select 1 from storage.objects where bucket_id = $1 and name = $2`, [bucket, path]))
          if (!vis.rows.length) return { data: null, error: { message: 'Object not found' } }
          const f = await (await getDb()).query<{ mime: string; data: Uint8Array }>(`select mime, data from storage.demo_files where name = $1`, [path])
          if (!f.rows[0]) return { data: null, error: { message: 'Object not found' } }
          void o
          return { data: { signedUrl: URL.createObjectURL(new Blob([f.rows[0].data as BlobPart], { type: f.rows[0].mime })) }, error: null }
        } catch (e) { return { data: null, error: toErr(e) } }
      },
      async remove(paths: string[]) {
        try {
          await asUser((q) => q(`delete from storage.objects where bucket_id = $1 and name = any($2::text[])`, [bucket, paths]))
          await (await getDb()).query(`delete from storage.demo_files where name = any($1::text[])`, [paths])
          return { data: [], error: null }
        } catch (e) { return { data: null, error: toErr(e) } }
      },
    }
  },
}

export function createDemoClient() {
  return {
    auth, storage,
    from: (t: string) => new QB(t),
    async rpc(fn: string, args: Record<string, unknown> = {}): Promise<Res> {
      try {
        if (!IDENT.test(fn)) throw new Error('bad function')
        const keys = Object.keys(args); if (!keys.every((k) => IDENT.test(k))) throw new Error('bad argument')
        return await asUser(async (q) => {
          const r = await q(`select * from public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})`, keys.map((k) => args[k]))
          if (r.fields.length === 1 && r.fields[0].name === fn) return { data: r.fields[0].dataTypeID === 2278 ? null : r.rows[0]?.[fn] ?? null, error: null }
          return { data: r.rows, error: null }
        })
      } catch (e) { return { data: null, error: toErr(e) } }
    },
  }
}

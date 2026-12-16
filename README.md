# Project & Module Tracker

A working prototype of the Project & Module Tracking System PRD: portfolio dashboard, projects, modules, Gantt/timeline, a
Development & Review tracker (Dev → BA → Consultant → Client → Deployment → Closure), comments, private attachments,
notifications, audit history, reports/exports, project-scoped team access, and a client reviewer portal.

* **Frontend:** Next.js (static export) + TypeScript + Tailwind, hosted on **GitHub Pages**
* **Backend:** **Supabase** – Postgres, Auth, private Storage. No server code: every rule is enforced in the database
  (row-level security, column grants, triggers, security-definer functions) because a static site cannot be trusted.
* **Live URL:** `https://shashankreddyj.github.io/Project-Tracker-/`

## Two ways to run it
| Mode | When | Data |
|---|---|---|
| **Shared app (Supabase)** | The two Supabase secrets exist | One shared database for everyone; real accounts and per-project access |
| **Self-contained demo** | Secrets are *not* set (the GitHub Pages build falls back to this automatically) | The real `schema.sql` runs as Postgres inside each visitor's browser (PGlite), stored in that browser only. Sign in with `demo@leads.dev` / `DemoPass#2027` or create accounts |

Locally: `npm run dev:demo` (demo) or `npm run dev` (needs `.env.local`). Demo mode is for trying the app; it is not shared between people.
To import your own project list into the demo, generate `supabase/seed_spreadsheet.sql` (below) before `npm run dev:demo`; it is auto-imported once.

## Current deployment
The Pages site is built against the Supabase project `gjogrxckbgukhhjgfmwj` (secrets `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`; the
publishable key is designed to be public - data is protected by row-level security). Anonymous requests are denied on every table and function.

## One-time setup (shared app)

### 1. Supabase
1. Create a project at <https://supabase.com>.
2. **SQL Editor → New query →** paste all of [`supabase/schema.sql`](supabase/schema.sql) → Run. (Safe to re-run.)
3. *Optional:* load your own project list from a spreadsheet: `python scripts/make-seed.py "Project_Master_Repository_Consolidated (3).xlsx"`
   writes `supabase/seed_spreadsheet.sql` (git-ignored on purpose – it contains client names and this repo is public). Run that file in the
   SQL Editor. No dates or owners are invented – add them in the app.
4. **Authentication → URL Configuration:** set **Site URL** to `https://shashankreddyj.github.io/Project-Tracker-/` and add the
   same URL (plus `http://localhost:3000/**` for local work) to **Redirect URLs**.
5. **Authentication → Providers → Email:** keep email sign-in on. Turn "Confirm email" on for production.
6. Copy **Project URL** and the **anon public key** (Settings → API). The anon key is designed to be public; security comes from RLS.
   Never put the `service_role` key anywhere in this repo.

### 2. GitHub
1. Repo **Settings → Secrets and variables → Actions → New repository secret**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
2. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` – the workflow type-checks, runs the database tests, audits dependencies, builds for the
   `/Project-Tracker-/` sub-path, smoke-tests the built site in a browser, then deploys.

### 3. First sign-in
**The first account that registers becomes System Administrator** – register yourself immediately after step 1.
Everyone else registers on the sign-in page and has *no access* until added to a project.

## How access works
| Role (per project) | Can |
|---|---|
| Project Manager | Edit project/modules/milestones, manage team, assign & close items, deploy, override gates (audited) |
| Developer / Module owner | Update own modules' status/progress/forecast; work assigned items; record deployments for them |
| Business Analyst / Consultant | Review stage decisions + comments (cannot review items assigned to themselves) |
| Leadership Viewer / General Viewer | Read-only |
| Client Reviewer (external users only) | Sees only client-facing item fields, client-visible comments/files; approves or requests changes |

* Deny-by-default: no membership → no data (dashboards, search, exports, files).
* System Administrators manage users, see all projects, and act as project managers everywhere.
* Removing a member revokes access immediately; file links are 60-second signed URLs re-checked against project access.

## Development
```bash
cp .env.example .env.local   # fill in the two Supabase values
npm install
npm run dev                  # http://localhost:3000
npm test                     # 25 database tests in embedded Postgres (PGlite)
npm run build && npm run test:e2e   # sub-path smoke tests (needs: npx playwright install chromium)
```
Set `NEXT_PUBLIC_BASE_PATH=/Project-Tracker-` to preview the Pages sub-path build; `npm run serve:pages` serves `out/` the way GitHub Pages does.

## Prototype scope – what is intentionally not here
This is a prototype, not the full production programme in PRD §22–23. Not implemented: MFA enforcement, break-glass admin access,
tamper-evident (hash-chained) audit log, rate limiting, server-side malware scanning / file-signature verification (signature is checked
in the browser; Supabase enforces bucket size and MIME allow-list), email/Teams notifications, status snapshots/trend charts, module
dependencies, PDF reports (use *Print / PDF*), and automated backups (use Supabase's backups; run `pg_dump` for your own). Notifications are
in-app and event-driven. GitHub Pages cannot set HTTP response headers, so the Content-Security-Policy is delivered via `<meta>`.

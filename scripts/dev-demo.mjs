// Local demo: real schema in browser Postgres (PGlite). Data lives in this browser only.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
mkdirSync('public', { recursive: true })
copyFileSync('supabase/schema.sql', 'public/demo-schema.sql')
if (existsSync('supabase/seed_spreadsheet.sql')) copyFileSync('supabase/seed_spreadsheet.sql', 'public/demo-seed.sql')
if (existsSync('supabase/seed_matrix_meta.sql')) copyFileSync('supabase/seed_matrix_meta.sql', 'public/demo-seed2.sql')
const port = process.env.PORT ?? '3000'
spawn('npx', ['next', 'dev', '-p', port], { stdio: 'inherit', shell: true, env: { ...process.env, NEXT_PUBLIC_DEMO: '1' } })

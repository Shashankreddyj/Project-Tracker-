// Minimal stand-ins for the Supabase-managed `auth` and `storage` schemas so supabase/schema.sql runs unchanged in the browser.
export const STUB_SQL = `
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create schema storage;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
create table auth.demo_credentials (user_id uuid primary key references auth.users(id) on delete cascade, pw_hash text not null);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
create table storage.demo_files (name text primary key, mime text, data bytea);
alter table storage.objects enable row level security;
grant usage on schema auth, storage, public to anon, authenticated;
grant all on storage.objects to authenticated;
`

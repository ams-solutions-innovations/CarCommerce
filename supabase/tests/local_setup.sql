-- Fills in what the hosted Auth and Storage services add to the base image.
-- Disposable local database only.
alter table auth.users add column if not exists email_confirmed_at timestamptz,
  add column if not exists is_anonymous boolean not null default false,
  add column if not exists phone text,
  add column if not exists banned_until timestamptz,
  add column if not exists deleted_at timestamptz;
create table if not exists auth.sessions(
  id uuid primary key, user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz, updated_at timestamptz, aal text, not_after timestamptz);
create table if not exists storage.buckets(id text primary key, name text, public boolean);
create table if not exists storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.buckets owner to postgres;
alter table storage.objects owner to postgres;
create or replace function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create or replace function auth.uid() returns uuid language sql stable as
  $$ select (auth.jwt()->>'sub')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant all on schema auth, storage to postgres;
grant all on all tables in schema auth to postgres;

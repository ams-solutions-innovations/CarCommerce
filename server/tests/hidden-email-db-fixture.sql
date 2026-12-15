-- Disposable schema for privacy-trigger tests, not a hosted Supabase project.
create schema auth;
create schema private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table public.profiles(id uuid primary key, prefs jsonb not null default '{}'::jsonb);
create table public.listings(id uuid primary key, owner_id uuid not null references public.profiles(id), platform text not null, status text not null default 'active', data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger trg_listings_updated before update on public.listings for each row execute function public.set_updated_at();
alter table public.profiles enable row level security;
alter table public.listings enable row level security;
create policy profiles_read on public.profiles for select using (auth.uid() = id);
create policy profiles_update on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
create policy listings_read on public.listings for select using (status = 'active' or auth.uid() = owner_id);
create policy listings_insert on public.listings for insert with check (auth.uid() = owner_id);
create policy listings_update on public.listings for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
grant usage on schema public to anon, authenticated;
grant select on public.listings to anon, authenticated;
grant insert,update on public.listings to authenticated;
grant select,update on public.profiles to authenticated;
insert into public.profiles(id,prefs) values
 ('11111111-1111-4111-8111-111111111111','{"hideEmail":true}'),
 ('22222222-2222-4222-8222-222222222222','{"hideEmail":false}');
insert into public.listings(id,owner_id,platform,data,updated_at) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','avto',
  '{"contact":{"name":"Seller","email":"old@example.invalid"},"dealerDetails":{"email":"dealer@example.invalid"},"email":"top@example.invalid","sellerEmail":"seller@example.invalid"}', '2020-01-01T00:00:00Z'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','navtika',
  '{"contact":{"name":"Public Seller","email":"public@example.invalid"}}', '2020-01-01T00:00:00Z');

-- Disposable test fixture: never run against an existing project database.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;
create table public.profiles(id uuid primary key, is_admin boolean not null default false);
create table public.auctions (
  id uuid primary key,
  seller_id uuid not null references public.profiles(id),
  starting_bid numeric not null default 0,
  current_bid numeric not null default 0,
  current_bidder uuid references public.profiles(id),
  status text not null default 'open',
  ends_at timestamptz not null,
  auction_type text not null default 'live',
  current_phase text,
  anti_snip_extensions integer not null default 0,
  updated_at timestamptz not null default now()
);
create table public.bids (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references public.auctions(id),
  bidder_id uuid not null references public.profiles(id),
  amount numeric not null,
  is_proxy boolean not null default false
);
alter table public.auctions enable row level security;
alter table public.bids enable row level security;
create policy auctions_public_read on public.auctions for select using (true);
create policy bids_read on public.bids for select using (true);
create policy bids_insert on public.bids for insert with check (auth.uid() = bidder_id);
grant usage on schema public to anon, authenticated, service_role;
grant all on public.auctions, public.bids to anon, authenticated, service_role;
create function public.rls_auto_enable() returns event_trigger language plpgsql security definer as $$ begin return; end $$;
insert into public.profiles values
 ('11111111-1111-4111-8111-111111111111', false),
 ('22222222-2222-4222-8222-222222222222', false),
 ('33333333-3333-4333-8333-333333333333', false),
 ('44444444-4444-4444-8444-444444444444', true);
insert into public.auctions(id, seller_id, starting_bid, current_bid, ends_at, status) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111',100,100,now()+interval '1 hour','active'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111',100,100,now()+interval '1 hour','active'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111',100,100,now()+interval '1 hour','ended'),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','11111111-1111-4111-8111-111111111111',100,100,now()-interval '1 hour','active');

-- Tables the admin panel writes to, and the rules behind public business
-- profiles: verified businesses, bookings, free slots and reviews.

-- ── Admin content ────────────────────────────────────────────────────────────
-- Changes an administrator makes to the bundled vehicle and brand lists. Portals
-- merge them in: a hidden row removes a bundled entry, any other row adds or
-- replaces one.
create table public.vehicle_catalog (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('avto','moto','gospodarska','prosti_cas','plovila','izvenkrmni','izpuhi','oprema','oprema_navtika','linije')),
  brand text not null check (length(brand) between 1 and 80),
  model text not null default '' check (length(model) <= 120),
  variant text not null default '' check (length(variant) <= 160),
  specs jsonb not null default '{}'::jsonb check (octet_length(specs::text) <= 4000),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (category, brand, model, variant),
  check (model <> '' or variant = '')
);

create table public.seo_pages (
  slug text primary key check (slug ~ '^/[^?#\s]*$' and length(slug) <= 200),
  meta_title text not null default '' check (length(meta_title) <= 200),
  meta_description text not null default '' check (length(meta_description) <= 500),
  updated_at timestamptz not null default now()
);

create table public.scraping_sources (
  id uuid primary key default gen_random_uuid(),
  domain text not null unique check (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$' and length(domain) <= 200),
  name text not null default '' check (length(name) <= 200),
  base_url text not null default '' check (length(base_url) <= 500),
  category text not null default 'oboje' check (category in ('oboje','deli','gume')),
  permission_note text not null default '' check (length(permission_note) <= 2000),
  approved boolean not null default false,
  status text not null default 'active' check (status in ('active','paused')),
  last_scraped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.parts_catalog (
  id uuid primary key default gen_random_uuid(),
  item_type text not null default 'part' check (item_type in ('part','tire')),
  vehicle_category text not null default 'avto',
  title text not null check (length(title) between 1 and 200),
  brand text not null default '' check (length(brand) <= 80),
  image_url text not null default '' check (image_url = '' or image_url ~ '^https://'),
  attributes jsonb not null default '{}'::jsonb,
  offers jsonb not null default '[]'::jsonb check (jsonb_typeof(offers) = 'array'),
  lowest_price numeric check (lowest_price >= 0),
  offer_count integer not null default 0,
  status text not null default 'active' check (status in ('active','hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['vehicle_catalog','seo_pages','scraping_sources','parts_catalog'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t || '_admin', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', 'trg_' || t || '_updated', t);
  end loop;
end $$;
grant select on public.vehicle_catalog, public.seo_pages, public.parts_catalog to anon;
create policy vehicle_catalog_read on public.vehicle_catalog for select to anon, authenticated using (true);
create policy seo_pages_read on public.seo_pages for select to anon, authenticated using (true);
create policy parts_catalog_read on public.parts_catalog for select to anon, authenticated using (status = 'active');

-- One value, so an import of any size is returned whole.
create function public.vehicle_catalog_entries(p_category text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(brand, model, variant, specs, hidden) order by brand, model, variant), '[]'::jsonb)
  from public.vehicle_catalog where category = p_category;
$$;
revoke all on function public.vehicle_catalog_entries(text) from public;
grant execute on function public.vehicle_catalog_entries(text) to anon, authenticated;

-- ── Taxonomy proposals ───────────────────────────────────────────────────────
alter policy taxonomy_create on public.taxonomy_proposals
  with check ((select auth.uid()) = author_id and status = 'pending' and octet_length(payload::text) <= 2000);
create policy taxonomy_approved_read on public.taxonomy_proposals for select to anon, authenticated
  using (status = 'approved');

-- ── Businesses ───────────────────────────────────────────────────────────────
create unique index businesses_owner_key on public.businesses(owner_id);

-- The administrator verified one company. A different name or tax number must
-- be verified again.
create or replace function private.protect_business_tier() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if current_user in ('anon', 'authenticated') and not coalesce(public.is_admin(), false) then
    if tg_op = 'INSERT' then
      new.tier := 'unverified';
    elsif new.tier is distinct from old.tier then
      raise insufficient_privilege using message = 'Only an administrator can verify a business';
    elsif btrim(new.name) is distinct from btrim(old.name)
       or coalesce(new.data->>'taxId', '') is distinct from coalesce(old.data->>'taxId', '') then
      new.tier := 'unverified';
    end if;
  end if;
  return new;
end;
$$;

create function private.is_verified_provider(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.businesses where owner_id = p_owner and tier = 'verified');
$$;
revoke all on function private.is_verified_provider(uuid) from public, anon, authenticated;

-- ── Bookings ─────────────────────────────────────────────────────────────────
-- Customers and providers write the same rows, so each may only change its part.
create function private.guard_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  slot jsonb;
  today date := (now() at time zone 'Europe/Ljubljana')::date;
begin
  -- Trusted server code has no user in its token.
  if me is null then return new; end if;

  if tg_op = 'INSERT' then
    if me = new.provider_id then
      if new.customer_id is not null or new.status <> 'blocked' or new.date is null then
        raise check_violation using message = 'Podjetje lahko doda samo blokiran termin.';
      end if;
      return new;
    end if;
    if not private.is_verified_provider(new.provider_id) then
      raise check_violation using message = 'Spletno naročanje pri izbranem podjetju trenutno ni na voljo.';
    end if;
    if octet_length(new.data::text) > 20000 or length(coalesce(new.notes, '')) > 2000 then
      raise check_violation using message = 'Rezervacija je predolga.';
    end if;
    if jsonb_typeof(new.data->'proposedSlots') is distinct from 'array'
       or jsonb_array_length(new.data->'proposedSlots') not between 1 and 10 then
      raise check_violation using message = 'Predlagajte od 1 do 10 terminov.';
    end if;
    for slot in select value from jsonb_array_elements(new.data->'proposedSlots') loop
      if coalesce(slot->>'date', '') !~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
         or coalesce(slot->>'time', '') !~ '^(([01]\d|2[0-3]):[0-5]\d|dopoldan|popoldan)$'
         or slot->>'date' < today::text then
        raise check_violation using message = 'Predlagani termin ni veljaven.';
      end if;
    end loop;
    perform pg_advisory_xact_lock(hashtextextended('booking:' || me::text, 0));
    if (select count(*) from public.bookings where customer_id = me and status = 'pending') >= 10 then
      raise check_violation using message = 'Imate že 10 nepotrjenih rezervacij.';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id or new.provider_id is distinct from old.provider_id
     or new.customer_id is distinct from old.customer_id or new.created_at is distinct from old.created_at then
    raise check_violation using message = 'Podatkov rezervacije ni mogoče spremeniti.';
  end if;
  if me = old.customer_id and me <> old.provider_id then
    if old.status not in ('pending', 'confirmed') or new.status <> 'cancelled'
       or (new.date, new.time, new.notes, new.data, new.total_price)
          is distinct from (old.date, old.time, old.notes, old.data, old.total_price) then
      raise check_violation using message = 'Rezervacijo lahko samo prekličete.';
    end if;
  else
    if new.data is distinct from old.data or new.notes is distinct from old.notes
       or new.total_price is distinct from old.total_price then
      raise check_violation using message = 'Podatkov stranke ni mogoče spremeniti.';
    end if;
    if new.status is distinct from old.status and (old.status, new.status) not in
       (('pending','confirmed'), ('pending','cancelled'), ('confirmed','completed'),
        ('confirmed','cancelled'), ('blocked','cancelled')) then
      raise check_violation using message = 'Te spremembe stanja ni mogoče narediti.';
    end if;
    if new.status = 'confirmed' and (new.date is null or new.time is null) then
      raise check_violation using message = 'Izberite termin.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_booking() from public, anon, authenticated;
create trigger guard_booking before insert or update on public.bookings
for each row execute function private.guard_booking();

-- Times a customer cannot propose. Says nothing about who booked them.
create function public.business_busy_slots(p_business uuid, p_from date, p_to date)
returns table (day date, slot text)
language sql stable security definer set search_path = '' as $$
  select distinct k.date, case when k.time ~ '^(\d{2}:\d{2}|dopoldan|popoldan)' then left(k.time, 8) end
  from public.bookings k join public.businesses b on b.owner_id = k.provider_id
  where b.id = p_business and b.tier = 'verified' and k.status in ('confirmed', 'blocked')
    and k.date between p_from and least(p_to, p_from + 400);
$$;
revoke all on function public.business_busy_slots(uuid, date, date) from public;
grant execute on function public.business_busy_slots(uuid, date, date) to anon, authenticated;

-- ── Reviews ──────────────────────────────────────────────────────────────────
-- Only a customer whose booking was completed may review, once per business.
create unique index reviews_once on public.reviews(target_type, target_id, author_id);
alter table public.reviews add constraint reviews_comment_length check (length(comment) <= 2000) not valid;
alter policy reviews_create on public.reviews
  with check ((select auth.uid()) = author_id and target_type = 'business' and exists (
    select 1 from public.businesses b join public.bookings k on k.provider_id = b.owner_id
    where b.id = target_id and b.owner_id <> (select auth.uid())
      and k.customer_id = (select auth.uid()) and k.status = 'completed'));

create function public.business_ratings() returns table (business_id uuid, rating numeric, reviews bigint)
language sql stable security invoker set search_path = '' as $$
  select target_id, round(avg(rating), 1), count(*) from public.reviews
  where target_type = 'business' group by target_id;
$$;
revoke all on function public.business_ratings() from public;
grant execute on function public.business_ratings() to anon, authenticated;

-- ── Tire orders ──────────────────────────────────────────────────────────────
create function private.guard_tire_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if new.status <> 'pending_confirmation' or new.confirmed_at is not null or new.booking_url is not null
     or new.vulcanizer_id = new.buyer_id or octet_length(new.tire_data::text) > 4000
     or not private.is_verified_provider(new.vulcanizer_id) then
    raise check_violation using message = 'Naročila gum ni mogoče oddati.';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_tire_order() from public, anon, authenticated;
create trigger guard_tire_order before insert on public.tire_orders
for each row execute function private.guard_tire_order();

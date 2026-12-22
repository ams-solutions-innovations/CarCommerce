-- Pilot integrity: audit trail, honest view counts, business verification,
-- service history authorship and listing dates.
-- The private schema stays unexposed. Trusted callers use narrow functions.

-- ── Audit trail ──────────────────────────────────────────────────────────────
-- PostgREST cannot reach private.audit_log, so the API writes through this.
create function public.write_audit(
  p_actor uuid, p_action text, p_target_type text default null,
  p_target_id uuid default null, p_metadata jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = '' as $$
  insert into private.audit_log(actor_id, action, target_type, target_id, metadata)
  values (p_actor, p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb));
$$;
revoke all on function public.write_audit(uuid, text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.write_audit(uuid, text, text, uuid, jsonb) to service_role;

-- Actions taken directly in the admin panel. The actor is always the caller.
create function public.log_admin_action(p_action text, p_target text, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise insufficient_privilege using message = 'Admin only';
  end if;
  if length(p_action) not between 1 and 80 or octet_length(coalesce(p_details, '{}'::jsonb)::text) > 20000 then
    raise check_violation using message = 'Invalid audit entry';
  end if;
  insert into private.audit_log(actor_id, action, target_type, metadata)
  values (auth.uid(), p_action, 'admin',
    jsonb_build_object('target', left(p_target, 300), 'details', coalesce(p_details, '{}'::jsonb)));
end;
$$;
revoke all on function public.log_admin_action(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.log_admin_action(text, text, jsonb) to authenticated;

-- ── Listing views ────────────────────────────────────────────────────────────
-- Only daily totals are kept; nothing here identifies a visitor.
create table private.listing_views (
  listing_id uuid not null references public.listings(id) on delete cascade,
  day date not null,
  views integer not null default 0 check (views >= 0),
  primary key (listing_id, day)
);
alter table private.listing_views enable row level security;
revoke all on private.listing_views from public, anon, authenticated;

-- The API decides whether this is a new visitor. The owner is never counted.
-- Returns null when the listing is not public.
create function public.record_listing_view(p_listing uuid, p_viewer uuid, p_new boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Ljubljana')::date;
  owner uuid;
  result jsonb;
begin
  select owner_id into owner from public.listings where id = p_listing and status = 'active';
  if not found then return null; end if;
  if p_new and p_viewer is distinct from owner then
    insert into private.listing_views as v (listing_id, day, views) values (p_listing, today, 1)
    on conflict (listing_id, day) do update set views = v.views + 1;
  end if;
  select jsonb_build_object(
    'today', coalesce(sum(views) filter (where day = today), 0),
    'week', coalesce(sum(views) filter (where day > today - 7), 0),
    'total', coalesce(sum(views), 0))
  into result from private.listing_views where listing_id = p_listing;
  return result;
end;
$$;
revoke all on function public.record_listing_view(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.record_listing_view(uuid, uuid, boolean) to service_role;

-- One row per listing owned by the caller, for the seller dashboard.
create function public.my_listing_views()
returns table (listing_id uuid, total bigint, daily jsonb)
language sql stable security definer set search_path = '' as $$
  select l.id, coalesce(sum(v.views), 0),
    coalesce(jsonb_object_agg(v.day, v.views)
      filter (where v.day > (now() at time zone 'Europe/Ljubljana')::date - 30), '{}'::jsonb)
  from public.listings l left join private.listing_views v on v.listing_id = l.id
  where l.owner_id = auth.uid()
  group by l.id;
$$;
revoke all on function public.my_listing_views() from public, anon, authenticated;
grant execute on function public.my_listing_views() to authenticated;

-- ── Business verification ────────────────────────────────────────────────────
-- Owners may edit their profile, but only an administrator grants the tier.
create function private.protect_business_tier() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if current_user in ('anon', 'authenticated') and not coalesce(public.is_admin(), false) then
    if tg_op = 'INSERT' then
      new.tier := 'unverified';
    elsif new.tier is distinct from old.tier then
      raise insufficient_privilege using message = 'Only an administrator can verify a business';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.protect_business_tier() from public, anon, authenticated;
create trigger protect_business_tier before insert or update on public.businesses
for each row execute function private.protect_business_tier();

-- ── Service history ──────────────────────────────────────────────────────────
-- Listings show these entries as verified, so the author must be a verified business.
alter policy service_records_mechanic_insert on public.service_records
  with check (((select auth.uid()) = mechanic_id) and exists (
    select 1 from public.businesses b
    where b.owner_id = (select auth.uid()) and b.tier = 'verified'));
alter policy service_records_mechanic_update on public.service_records
  using (((select auth.uid()) = mechanic_id) or public.is_admin())
  with check ((((select auth.uid()) = mechanic_id) and exists (
    select 1 from public.businesses b
    where b.owner_id = (select auth.uid()) and b.tier = 'verified')) or public.is_admin());

-- ── Listing dates ────────────────────────────────────────────────────────────
-- Results are sorted by created_at, so a client must not choose it.
create function private.protect_listing_dates() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.created_at := now();
      new.updated_at := now();
    else
      new.created_at := old.created_at;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.protect_listing_dates() from public, anon, authenticated;
create trigger protect_listing_dates before insert or update on public.listings
for each row execute function private.protect_listing_dates();

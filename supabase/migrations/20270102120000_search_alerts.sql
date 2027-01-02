-- E-mail alerts for listings that match a saved search. The API decides what
-- matches, with the portal's own rules. The database keeps the searches, notes
-- which listings changed and allows one message per alert and listing.

create table private.search_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform public.platform_t not null,
  name text not null check (length(name) between 1 and 80),
  -- The address of the search on the results page.
  query text not null check (length(query) between 1 and 4000),
  active boolean not null default true,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index search_alerts_user on private.search_alerts(user_id, platform);

-- Listings still to be compared with the alerts. One that changes again meanwhile
-- gets a new mark and is compared once more.
create sequence private.search_alert_mark;
create table private.search_alert_queue (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  mark bigint not null default nextval('private.search_alert_mark')
);

-- One row per alert and listing, which is what stops a second message.
-- status: seen (it matched before the alert was set, so it is never sent)
--         pending -> sending -> sent
--         sending -> pending (the provider refused it) -> failed after 5 attempts
--         sending -> uncertain (no answer; it may have been delivered, so no retry)
--         skipped (no longer for sale, alert stopped or recipient not on the test list)
create table private.search_alert_matches (
  alert_id uuid not null references private.search_alerts(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  status text not null default 'pending',
  attempts integer not null default 0,
  ticket uuid,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (alert_id, listing_id)
);
create index search_alert_matches_queue on private.search_alert_matches(next_attempt_at) where status in ('pending', 'sending');
create index search_alert_matches_ticket on private.search_alert_matches(ticket) where ticket is not null;
create index search_alert_matches_listing on private.search_alert_matches(listing_id);

do $$
declare t text;
begin
  foreach t in array array['search_alerts', 'search_alert_queue', 'search_alert_matches'] loop
    execute format('alter table private.%I enable row level security', t);
    execute format('revoke all on private.%I from public, anon, authenticated', t);
  end loop;
end $$;
revoke all on sequence private.search_alert_mark from public, anon, authenticated;

-- ── What changed ─────────────────────────────────────────────────────────────
create function private.queue_alert_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'active' and new.item_type = 'vehicle' and new.platform = 'avto' then
    insert into private.search_alert_queue(listing_id) values (new.id)
      on conflict (listing_id) do update set mark = nextval('private.search_alert_mark');
  end if;
  return null;
end;
$$;
revoke all on function private.queue_alert_listing() from public, anon, authenticated;
create trigger queue_alert_listing_insert after insert on public.listings
  for each row execute function private.queue_alert_listing();
create trigger queue_alert_listing_update after update on public.listings for each row
  when ((new.status, new.title, new.brand, new.model, new.year, new.price, new.data)
    is distinct from (old.status, old.title, old.brand, old.model, old.year, old.price, old.data))
  execute function private.queue_alert_listing();

-- ── The searches ─────────────────────────────────────────────────────────────
-- The confirmed address of an account that may get mail; null otherwise.
create function private.search_alert_address(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select u.email::text from auth.users u where u.id = p_user and u.email_confirmed_at is not null and u.deleted_at is null
    and not coalesce(u.is_anonymous, false) and coalesce(u.banned_until, '-infinity') <= clock_timestamp();
$$;
revoke all on function private.search_alert_address(uuid) from public, anon, authenticated;

create function private.search_alert_json(a private.search_alerts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'name', a.name, 'query', a.query, 'active', a.active, 'created_at', a.created_at);
$$;
revoke all on function private.search_alert_json(private.search_alerts) from public, anon, authenticated;

create function public.list_search_alerts(p_user uuid, p_platform public.platform_t) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.search_alert_json(a) order by a.created_at, a.id), '[]'::jsonb)
    from private.search_alerts a where a.user_id = p_user and a.platform = p_platform;
$$;

-- Creates (p_id null) or changes an alert; a null argument keeps the value.
-- p_seen lists the listings that match right now: they are not news.
create function public.save_search_alert(p_user uuid, p_platform public.platform_t, p_id uuid,
  p_name text, p_query text, p_active boolean, p_seen uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a private.search_alerts; previous text;
begin
  if private.search_alert_address(p_user) is null then
    raise sqlstate 'PT403' using message = 'Najprej potrdite svoj e-poštni naslov.';
  end if;
  if p_id is null then
    perform pg_advisory_xact_lock(hashtextextended('search_alert:' || p_user::text, 0));
    if (select count(*) from private.search_alerts s where s.user_id = p_user and s.platform = p_platform) >= 10 then
      raise sqlstate 'PT409' using message = 'Imate lahko največ 10 obvestil. Eno najprej izbrišite.';
    end if;
    insert into private.search_alerts(user_id, platform, name, query, active)
      values (p_user, p_platform, p_name, p_query, coalesce(p_active, true)) returning * into a;
  else
    select * into a from private.search_alerts s where s.id = p_id and s.user_id = p_user and s.platform = p_platform for update;
    if not found then raise sqlstate 'PT404' using message = 'Obvestilo ne obstaja več.'; end if;
    previous := a.query;
    update private.search_alerts s set name = coalesce(p_name, s.name), query = coalesce(p_query, s.query),
        active = coalesce(p_active, s.active), updated_at = now()
      where s.id = a.id returning * into a;
    -- What was found for the old filters, or before a pause, is not sent any more.
    if a.query <> previous or not a.active then
      update private.search_alert_matches m set status = 'skipped', finished_at = clock_timestamp()
        where m.alert_id = a.id and m.status = 'pending';
    end if;
  end if;
  if p_seen is not null then
    insert into private.search_alert_matches(alert_id, listing_id, status, finished_at)
      select a.id, l.id, 'seen', clock_timestamp() from public.listings l where l.id = any(p_seen)
      on conflict (alert_id, listing_id) do nothing;
  end if;
  return private.search_alert_json(a);
end;
$$;

create function public.delete_search_alert(p_user uuid, p_id uuid) returns boolean
language sql security definer set search_path = '' as $$
  with gone as (delete from private.search_alerts a where a.id = p_id and a.user_id = p_user returning 1)
  select exists (select from gone);
$$;

-- The link in the mail: the search stays and can be switched on again.
create function public.stop_search_alert(p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare stopped uuid;
begin
  update private.search_alerts a set active = false, updated_at = now() where a.token = p_token returning a.id into stopped;
  if stopped is null then return false; end if;
  update private.search_alert_matches m set status = 'skipped', finished_at = clock_timestamp()
    where m.alert_id = stopped and m.status = 'pending';
  return true;
end;
$$;

-- ── Comparing ────────────────────────────────────────────────────────────────
create function public.pending_alert_listings(p_limit integer default 100) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('mark', q.mark, 'listing', jsonb_build_object(
      'id', l.id, 'owner_id', l.owner_id, 'platform', l.platform, 'item_type', l.item_type, 'status', l.status,
      'title', l.title, 'description', l.description, 'brand', l.brand, 'model', l.model, 'year', l.year,
      'price', l.price, 'data', l.data, 'created_at', l.created_at, 'updated_at', l.updated_at)) order by q.mark), '[]'::jsonb)
  from (select * from private.search_alert_queue order by mark limit least(greatest(p_limit, 1), 500)) q
  join public.listings l on l.id = q.listing_id;
$$;

create function public.active_search_alerts(p_platform public.platform_t, p_after uuid default null, p_limit integer default 500) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'query', a.query) order by a.id), '[]'::jsonb)
  from (select * from private.search_alerts s where s.platform = p_platform and s.active and (p_after is null or s.id > p_after)
    order by s.id limit least(greatest(p_limit, 1), 1000)) a;
$$;

-- p_listings: [{id, mark}] that were compared. p_matches: [{alert_id, listing_id}].
create function public.finish_alert_listings(p_listings jsonb, p_matches jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare added integer;
begin
  insert into private.search_alert_matches(alert_id, listing_id)
    select m.alert_id, m.listing_id from jsonb_to_recordset(p_matches) as m(alert_id uuid, listing_id uuid)
    join private.search_alerts a on a.id = m.alert_id and a.active
    join public.listings l on l.id = m.listing_id and l.status = 'active' and l.owner_id <> a.user_id
    on conflict (alert_id, listing_id) do nothing;
  get diagnostics added = row_count;
  delete from private.search_alert_queue q using jsonb_to_recordset(p_listings) as d(id uuid, mark bigint)
    where q.listing_id = d.id and q.mark = d.mark;
  return added;
end;
$$;

-- ── E-mail ───────────────────────────────────────────────────────────────────
-- One message per person with everything waiting, at most every 15 minutes.
create function public.claim_alert_mail(p_limit integer default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare person record; claim uuid; result jsonb := '[]'::jsonb;
begin
  -- No answer after ten minutes: it may have been delivered, so do not repeat it.
  update private.search_alert_matches set status = 'uncertain', finished_at = clock_timestamp()
    where status = 'sending' and next_attempt_at <= clock_timestamp();
  -- Sold or hidden while it waited.
  update private.search_alert_matches m set status = 'skipped', finished_at = clock_timestamp() from public.listings l
    where l.id = m.listing_id and m.status = 'pending' and l.status <> 'active';

  for person in
    select a.user_id, a.platform from private.search_alert_matches m
    join private.search_alerts a on a.id = m.alert_id and a.active
    where m.status = 'pending' and m.next_attempt_at <= clock_timestamp()
      and not exists (select from private.search_alert_matches s join private.search_alerts b on b.id = s.alert_id
        where b.user_id = a.user_id and b.platform = a.platform and (s.status = 'sending'
          or (s.status in ('sent', 'uncertain') and s.finished_at > clock_timestamp() - interval '15 minutes')))
    group by a.user_id, a.platform order by min(m.created_at) limit least(greatest(p_limit, 1), 50)
  loop
    continue when not pg_try_advisory_xact_lock(hashtextextended('search_alert_mail:' || person.user_id::text, 0));
    claim := gen_random_uuid();
    update private.search_alert_matches m set status = 'sending', attempts = m.attempts + 1, ticket = claim,
        next_attempt_at = clock_timestamp() + interval '10 minutes'
      from private.search_alerts a where a.id = m.alert_id and a.user_id = person.user_id and a.platform = person.platform
        and a.active and m.status = 'pending' and m.next_attempt_at <= clock_timestamp();
    continue when not found;
    result := result || jsonb_build_object('ticket', claim, 'platform', person.platform,
      'recipient', private.search_alert_address(person.user_id),
      'alerts', (select jsonb_agg(jsonb_build_object('name', g.name, 'query', g.query, 'token', g.token, 'items', g.items)
          order by g.created_at, g.id)
        from (select a.id, a.name, a.query, a.token, a.created_at, jsonb_agg(jsonb_build_object(
              'id', l.id, 'title', l.title, 'year', l.year, 'price', l.price, 'sale_price', l.data->>'salePriceEur',
              'call_for_price', l.data->>'callForPrice', 'mileage', coalesce(l.data->>'mileageKm', l.data->>'mileage'))
            order by l.created_at desc, l.id) as items
          from private.search_alert_matches m join private.search_alerts a on a.id = m.alert_id
          join public.listings l on l.id = m.listing_id
          where m.ticket = claim group by a.id) g));
  end loop;
  return result;
end;
$$;

-- p_result: sent | skipped | uncertain | retry
create function public.finish_alert_mail(p_ticket uuid, p_result text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_result not in ('sent', 'skipped', 'uncertain', 'retry') then raise exception 'Invalid result'; end if;
  update private.search_alert_matches set
    status = case when p_result <> 'retry' then p_result when attempts >= 5 then 'failed' else 'pending' end,
    next_attempt_at = clock_timestamp() + make_interval(mins => power(3, attempts)::integer),
    finished_at = case when p_result <> 'retry' or attempts >= 5 then clock_timestamp() end, ticket = null
    where ticket = p_ticket and status = 'sending';
  return found;
end;
$$;

-- ── Who can call what ────────────────────────────────────────────────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as signature from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('list_search_alerts', 'save_search_alert',
      'delete_search_alert', 'stop_search_alert', 'pending_alert_listings', 'active_search_alerts',
      'finish_alert_listings', 'claim_alert_mail', 'finish_alert_mail')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
  end loop;
end $$;

-- ── Personal data export ─────────────────────────────────────────────────────
-- The searches a person set are theirs; the token in the mail links is not shown.
alter function public.my_data_export() rename to my_data_export_without_alerts;
alter function public.my_data_export_without_alerts() set schema private;
revoke all on function private.my_data_export_without_alerts() from public, anon, authenticated;

create function public.my_data_export() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.my_data_export_without_alerts() || jsonb_build_object('searchAlerts',
      coalesce((select jsonb_agg(x order by x.created_at) from (
        select s.platform, s.name, s.query, s.active, s.created_at from private.search_alerts s where s.user_id = me.id) x), '[]'::jsonb))
  from (select auth.uid() as id) me where me.id is not null;
$$;
revoke all on function public.my_data_export() from public, anon, authenticated;
grant execute on function public.my_data_export() to authenticated;

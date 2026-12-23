-- Auctions end to end: listing fee, bidding, closing, buyer premium and e-mail.
-- The platform charges its own fees only. It never holds the vehicle price.
-- Everything here is reached through the API (service_role), which refuses these
-- calls while AUCTIONS_ENABLED is off. Only the admin functions are open to a
-- signed-in administrator with a second factor.
--
-- auctions.status: awaiting_payment -> active -> ended
--                  awaiting_payment -> expired (fee not paid; can be retried)
--                  any unfinished    -> cancelled
-- 'open' is the older name for 'active'.

-- ── Columns ──────────────────────────────────────────────────────────────────
alter table public.auctions
  add column starts_at timestamptz,
  add column payment_due_at timestamptz,
  add column is_test boolean not null default false,
  add column cancel_reason text check (length(cancel_reason) <= 500);

-- buyer_id is the payer. price_amount is the listing fee for 'listing_fee' and
-- 0 for 'premium_only'; the vehicle price is never stored as received money.
-- status: pending | paid | test (nothing was charged) | cancelled | refunded
alter table public.auction_payments alter column flow set default 'premium_only';
alter table public.auction_payments
  add column checkout_attempt integer not null default 0,
  add column checkout_started_at timestamptz,
  add column checkout_session_id text unique,
  add column checkout_url text;
create unique index auction_payments_one_per_flow on public.auction_payments(auction_id, flow);
create index bids_ranking on public.bids(auction_id, amount desc, created_at);
create index auctions_due on public.auctions(ends_at) where status in ('active', 'open');

-- The best sealed bid is read from bids at the end; it is not kept on the row.
update public.auctions set current_bid = starting_bid, current_bidder = null
  where auction_type = 'silent' and status in ('active', 'open');

-- The first bidding function kept the best sealed bid on the auction row and
-- skipped the contract and account checks. place_auction_bid replaces it.
drop function public.place_bid(uuid, numeric);

-- ── Who can read what ────────────────────────────────────────────────────────
-- Realtime applies the same column and row rules.
drop policy auctions_public_read on public.auctions;
create policy auctions_public_read on public.auctions for select using (
  status in ('active', 'open', 'ended') or (select auth.uid()) = seller_id or (select public.is_admin()));
revoke all on public.auctions from public, anon, authenticated;
grant select (id, listing_id, seller_id, platform, auction_type, current_phase, starting_bid, current_bid,
  status, starts_at, ends_at, prebid_ends_at, ended_at, sold, binding_contract, cash_allowed, signature_required,
  buyer_premium_percent, duration_days, anti_snip_extensions, is_test, created_at, updated_at)
  on public.auctions to anon, authenticated;

drop policy bids_read on public.bids;
create policy bids_own_read on public.bids for select to authenticated
  using ((select auth.uid()) = bidder_id or (select public.is_admin()));
revoke all on public.bids from public, anon, authenticated;
grant select on public.bids to authenticated;

revoke all on public.auction_payments from public, anon, authenticated;
grant select (id, auction_id, buyer_id, seller_id, flow, price_amount, premium_amount, currency, payment_intent_id,
  status, paid_at, created_at, updated_at) on public.auction_payments to authenticated;

do $$ begin
  if exists (select from pg_catalog.pg_publication where pubname = 'supabase_realtime' and not puballtables)
     and not exists (select from pg_catalog.pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'auctions') then
    alter publication supabase_realtime add table public.auctions;
  end if;
end $$;

-- ── Private data ─────────────────────────────────────────────────────────────
-- alias is the number shown to other people; null for someone who only watches.
create table private.auction_participants (
  auction_id uuid not null references public.auctions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  alias integer,
  accepted_at timestamptz,
  notify_outbid boolean not null default true,
  notify_ending boolean not null default true,
  threshold numeric(12,2) check (threshold > 0),
  created_at timestamptz not null default clock_timestamp(),
  primary key (auction_id, user_id),
  unique (auction_id, alias)
);
create index auction_participants_user on private.auction_participants(user_id);

-- The image is removed when the auction ends; the type and time stay.
create table private.auction_signatures (
  auction_id uuid not null references public.auctions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('drawn', 'typed', 'confirmed')),
  image text check (length(image) <= 200000),
  signed_at timestamptz not null default clock_timestamp(),
  primary key (auction_id, user_id)
);

create table private.auction_seller_contacts (
  auction_id uuid primary key references public.auctions(id) on delete cascade,
  name text,
  phone text
);

create table private.stripe_events (
  id text primary key,
  type text not null,
  payment_id uuid,
  intent text,
  amount_cents bigint,
  -- paid | duplicate | unknown | mismatch | second_payment | late_payment | refunded
  result text not null,
  refunded_at timestamptz,
  received_at timestamptz not null default now()
);

create table private.auction_alerts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform public.platform_t not null,
  interest text not null default '' check (length(interest) <= 40),
  token uuid not null unique default gen_random_uuid(),
  last_digest_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, platform)
);

-- One row per message. dedupe_key is what stops a second copy.
-- status: pending -> sending -> sent
--         sending -> pending (the provider refused it) -> failed after 5 attempts
--         sending -> uncertain (no answer; it may have been delivered, so no retry)
--         expired | skipped (recipient not on the test allowlist)
create table private.auction_outbox (
  id bigint generated always as identity primary key,
  dedupe_key text not null unique,
  kind text not null,
  auction_id uuid references public.auctions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform public.platform_t not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  attempts integer not null default 0,
  ticket uuid,
  next_attempt_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index auction_outbox_queue on private.auction_outbox(next_attempt_at) where status in ('pending', 'sending');

do $$
declare t text;
begin
  foreach t in array array['auction_participants','auction_signatures','auction_seller_contacts','stripe_events','auction_alerts','auction_outbox'] loop
    execute format('alter table private.%I enable row level security', t);
    execute format('revoke all on private.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ── Helpers ──────────────────────────────────────────────────────────────────
-- Why this account may not sell or bid; null when it may.
create function private.auction_user_problem(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when u.id is null or u.deleted_at is not null or coalesce(u.is_anonymous, false) then 'Prijava je obvezna.'
    when u.email_confirmed_at is null then 'Najprej potrdite svoj e-poštni naslov.'
    when u.banned_until > clock_timestamp() or exists (
      select from private.publication_holds h where h.seller_id = p_user and h.expires_at > clock_timestamp())
      then 'Vaš račun trenutno ne more sodelovati v dražbah.'
  end from (select p_user as wanted) w left join auth.users u on u.id = w.wanted;
$$;

create function private.queue_auction_mail(p_key text, p_kind text, p_auction public.auctions, p_user uuid,
  p_payload jsonb default '{}'::jsonb, p_lifetime interval default interval '7 days') returns void
language sql security definer set search_path = '' as $$
  insert into private.auction_outbox(dedupe_key, kind, auction_id, user_id, platform, payload, expires_at)
  select p_key, p_kind, p_auction.id, p_user, p_auction.platform, p_payload, clock_timestamp() + p_lifetime
  where p_user is not null
  on conflict (dedupe_key) do nothing;
$$;

create function private.auction_phase(a public.auctions) returns text
language sql stable set search_path = '' as $$
  select case when a.auction_type = 'prebid' then
    case when clock_timestamp() >= a.prebid_ends_at then 'live' else 'prebid' end end;
$$;

-- What one person may see. Sealed bids, the reserve and identities never leave
-- through here; contacts only between the winner and the seller after a sale.
create function private.auction_json(a public.auctions, p_viewer uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  seller boolean := a.seller_id = p_viewer;
  winner boolean := a.status = 'ended' and coalesce(a.sold, false) and a.winner_id = p_viewer;
  party boolean;
  finished boolean := a.status = 'ended';
  sealed boolean := a.auction_type = 'silent';
  me private.auction_participants;
  own_bid numeric;
  pay public.auction_payments;
  result jsonb;
  contact jsonb;
begin
  seller := coalesce(seller, false);
  winner := coalesce(winner, false);
  if a.status in ('awaiting_payment', 'expired') and not seller then return null; end if;
  if p_viewer is not null then
    select * into me from private.auction_participants where auction_id = a.id and user_id = p_viewer;
    select max(amount) into own_bid from public.bids where auction_id = a.id and bidder_id = p_viewer;
  end if;
  party := seller or own_bid is not null;
  if a.status = 'cancelled' and not party then return null; end if;

  result := jsonb_build_object(
    'id', a.id, 'listing_id', a.listing_id, 'seller_id', a.seller_id, 'platform', a.platform,
    'auction_type', a.auction_type, 'current_phase', private.auction_phase(a),
    'starting_bid', a.starting_bid, 'status', case a.status when 'open' then 'active' else a.status end,
    'starts_at', a.starts_at, 'ends_at', a.ends_at, 'prebid_ends_at', a.prebid_ends_at, 'ended_at', a.ended_at,
    'binding_contract', a.binding_contract, 'cash_allowed', a.cash_allowed, 'signature_required', a.signature_required,
    'buyer_premium_percent', a.buyer_premium_percent, 'duration_days', a.duration_days,
    'anti_snip_extensions', a.anti_snip_extensions, 'sold', a.sold, 'is_test', a.is_test,
    'created_at', a.created_at, 'updated_at', a.updated_at, 'sealed', sealed,
    'server_time', clock_timestamp());

  if not sealed then
    result := result || jsonb_build_object(
      'current_bid', a.current_bid,
      'has_bids', a.current_bidder is not null,
      'minimum_bid', case when a.current_bidder is null then a.starting_bid else a.current_bid + 50 end,
      'bid_count', (select count(*) from public.bids where auction_id = a.id),
      'final_price', case when finished and a.sold then a.final_price end,
      'bids', (select coalesce(jsonb_agg(jsonb_build_object('amount', b.amount, 'created_at', b.created_at,
          'label', 'Ponudnik ' || coalesce(p.alias::text, '–'), 'is_mine', b.bidder_id = p_viewer)
          order by b.amount desc, b.created_at), '[]'::jsonb)
        from (select * from public.bids where auction_id = a.id order by amount desc, created_at limit 20) b
        left join private.auction_participants p on p.auction_id = a.id and p.user_id = b.bidder_id));
  else
    result := result || jsonb_build_object('current_bid', null, 'minimum_bid', a.starting_bid, 'bid_count', null,
      'bids', '[]'::jsonb, 'final_price', case when finished and a.sold and (seller or winner) then a.final_price end);
  end if;

  if party or a.status in ('active', 'open') or a.ended_at > clock_timestamp() - interval '30 days' then
    result := result || jsonb_build_object('listing', (
      select to_jsonb(l) - array['paid_amount', 'payment_ref', 'promotion'] from public.listings l
      where l.id = a.listing_id and (l.status <> 'removed' or seller)));
  end if;

  if p_viewer is null then return result; end if;

  if seller or winner then
    select * into pay from public.auction_payments
      where auction_id = a.id and flow = case when seller then 'listing_fee' else 'premium_only' end;
  end if;
  if finished and a.sold and seller then
    select jsonb_build_object('name', coalesce(p.display_name, ''), 'email', u.email, 'phone', p.phone) into contact
      from public.profiles p join auth.users u on u.id = p.id where p.id = a.winner_id;
  elsif winner then
    select jsonb_build_object('name', coalesce(c.name, p.display_name, ''), 'email', u.email, 'phone', coalesce(c.phone, p.phone)) into contact
      from public.profiles p join auth.users u on u.id = p.id
      left join private.auction_seller_contacts c on c.auction_id = a.id where p.id = a.seller_id;
  end if;
  return result || jsonb_build_object('viewer', jsonb_build_object(
    'is_seller', seller, 'is_winner', winner,
    'is_leading', case when sealed then null else coalesce(a.current_bidder = p_viewer, false) end,
    'own_bid', own_bid,
    'accepted_at', me.accepted_at, 'notify_outbid', coalesce(me.notify_outbid, true),
    'notify_ending', coalesce(me.notify_ending, false), 'threshold', me.threshold,
    'payment', case when pay.id is not null then jsonb_build_object('flow', pay.flow, 'status', pay.status,
      'amount', pay.price_amount + pay.premium_amount, 'currency', pay.currency, 'paid_at', pay.paid_at) end,
    'contact', contact)
    || case when seller then jsonb_build_object('reserve_price', a.reserve_price, 'payment_due_at', a.payment_due_at,
      'cancel_reason', a.cancel_reason, 'bid_count', (select count(*) from public.bids where auction_id = a.id))
      when a.status = 'cancelled' then jsonb_build_object('cancel_reason', a.cancel_reason) else '{}'::jsonb end);
end;
$$;

-- ── Reading ──────────────────────────────────────────────────────────────────
create function public.auction_view(p_auction uuid, p_viewer uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.auction_json(a, p_viewer) from public.auctions a where a.id = p_auction;
$$;

create function public.list_auctions(p_platform public.platform_t, p_limit integer default 60, p_offset integer default 0)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(private.auction_json(a, null) order by a.ends_at, a.id) from (
      select a.* from public.auctions a join public.listings l on l.id = a.listing_id and l.status = 'active'
      where a.platform = p_platform and a.status in ('active', 'open') and a.ends_at > clock_timestamp()
      order by a.ends_at, a.id limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) a), '[]'::jsonb),
    'total', (select count(*) from public.auctions a join public.listings l on l.id = a.listing_id and l.status = 'active'
      where a.platform = p_platform and a.status in ('active', 'open') and a.ends_at > clock_timestamp()));
$$;

create function public.my_auctions(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'selling', coalesce((select jsonb_agg(private.auction_json(a, p_user) order by a.created_at desc) from (
      select * from public.auctions where seller_id = p_user order by created_at desc limit 50) a), '[]'::jsonb),
    'bidding', coalesce((select jsonb_agg(private.auction_json(a, p_user) order by a.ends_at desc) from (
      select * from public.auctions x where exists (select from public.bids b where b.auction_id = x.id and b.bidder_id = p_user)
      order by ends_at desc limit 50) a), '[]'::jsonb));
$$;

-- ── Creating and starting ────────────────────────────────────────────────────
-- The listing stays a draft until the fee is confirmed. The same request ID
-- returns the auction that was already created.
create function public.create_auction(p_user uuid, p_id uuid, p_listing jsonb, p_auction jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.auctions;
  problem text := private.auction_user_problem(p_user);
  kind text := p_auction->>'type';
  start_price numeric := (p_auction->>'startPrice')::numeric;
  reserve numeric := (p_auction->>'reservePrice')::numeric;
  days integer := (p_auction->>'durationDays')::integer;
  fee numeric := (p_auction->>'fee')::numeric;
  details jsonb := coalesce(p_listing->'data', '{}'::jsonb);
begin
  if problem is not null then raise sqlstate 'PT403' using message = problem; end if;
  perform pg_advisory_xact_lock(hashtextextended('auction-seller:' || p_user::text, 0));
  select * into a from public.auctions where id = p_id;
  if found then
    if a.seller_id <> p_user then raise sqlstate 'PT409' using message = 'Zahteve ni mogoče ponoviti.'; end if;
    return private.auction_json(a, p_user);
  end if;
  if exists (select from public.listings where id = p_id) then
    raise sqlstate 'PT409' using message = 'Zahteve ni mogoče ponoviti.';
  end if;
  if kind not in ('silent', 'prebid', 'live') or days not in (7, 10) or fee is null or fee <= 0
     or start_price is null or start_price < 50 or start_price > 100000000 then
    raise exception 'Preverite nastavitve dražbe.';
  end if;
  if reserve is not null and (kind <> 'silent' or reserve <= start_price) then
    raise exception 'Minimalna prodajna cena mora biti višja od izklicne.';
  end if;
  if (select count(*) from public.auctions where seller_id = p_user and status = 'awaiting_payment') >= 5 then
    raise sqlstate 'PT409' using message = 'Imate že 5 dražb, ki čakajo na plačilo.';
  end if;

  insert into public.listings(id, owner_id, platform, item_type, title, description, brand, model, year, price, images, data, status)
  values (p_id, p_user, (p_listing->>'platform')::public.platform_t, 'vehicle', p_listing->>'title', p_listing->>'description',
    p_listing->>'brand', p_listing->>'model', (p_listing->>'year')::integer, start_price, coalesce(p_listing->'images', '[]'::jsonb),
    -- Contacts are exchanged after a sale, so the public listing has none.
    details || jsonb_build_object('entryType', 'auction', 'auctionType', kind, 'contact',
      (case when jsonb_typeof(details->'contact') = 'object' then details->'contact' else '{}'::jsonb end - array['phone', 'email'])
        || '{"showPhone":false,"showEmail":false}'::jsonb),
    'draft');

  insert into public.auctions(id, listing_id, seller_id, platform, auction_type, current_phase, starting_bid, current_bid,
    reserve_price, binding_contract, cash_allowed, signature_required, buyer_premium_percent, listing_fee, listing_fee_paid,
    duration_days, status, ends_at, payment_due_at)
  values (p_id, p_id, p_user, (p_listing->>'platform')::public.platform_t, kind, case when kind = 'prebid' then 'prebid' end,
    start_price, start_price, reserve, true, coalesce((p_auction->>'cashAllowed')::boolean, false), true, 3, fee, false,
    days, 'awaiting_payment', clock_timestamp() + make_interval(days => days), clock_timestamp() + interval '24 hours')
  returning * into a;

  insert into public.auction_payments(auction_id, buyer_id, seller_id, flow, price_amount)
    values (p_id, p_user, p_user, 'listing_fee', fee);
  insert into private.auction_signatures(auction_id, user_id, type, image)
    values (p_id, p_user, coalesce(p_auction #>> '{signature,type}', 'confirmed'), p_auction #>> '{signature,image}');
  insert into private.auction_seller_contacts(auction_id, name, phone)
    values (p_id, details #>> '{contact,name}', details #>> '{contact,phone}');
  perform public.write_audit(p_user, 'auction.create', 'auction', p_id, jsonb_build_object('type', kind, 'days', days));
  return private.auction_json(a, p_user);
end;
$$;

-- The caller holds the auction row lock. False when publishing is on hold.
create function private.start_auction(p_auction uuid, p_test boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  a public.auctions;
  start_at timestamptz := clock_timestamp();
begin
  select * into a from public.auctions where id = p_auction;
  if a.status not in ('awaiting_payment', 'expired') then return false; end if;
  begin
    update public.auctions set status = 'active', starts_at = start_at, listing_fee_paid = not p_test, is_test = p_test,
      current_phase = case when auction_type = 'prebid' then 'prebid' end,
      prebid_ends_at = case when auction_type = 'prebid' then start_at + make_interval(days => duration_days) end,
      ends_at = start_at + make_interval(days => duration_days)
        + case when auction_type = 'prebid' then interval '2 hours' else interval '0' end
      where id = p_auction returning * into a;
    update public.listings set status = 'active',
      data = data || jsonb_build_object('endsAt', a.ends_at) where id = a.listing_id;
  exception when sqlstate 'PT403' then
    -- run_auction_jobs tries again when the hold is over.
    update public.auctions set status = 'awaiting_payment' where id = p_auction;
    return false;
  end;
  perform private.queue_auction_mail('fee:' || a.id, 'listing_fee', a, a.seller_id,
    jsonb_build_object('amount', a.listing_fee, 'test', p_test, 'ends_at', a.ends_at));
  return true;
end;
$$;

-- ── Fees ─────────────────────────────────────────────────────────────────────
-- Returns the open checkout page, or the attempt number that must be used as the
-- idempotency key, so two clicks can never create two payable pages.
create function public.begin_auction_checkout(p_user uuid, p_auction uuid, p_flow text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.auctions;
  pay public.auction_payments;
  moment timestamptz;
begin
  select * into a from public.auctions where id = p_auction for update;
  if not found then raise sqlstate 'PT404' using message = 'Dražba ne obstaja.'; end if;
  moment := clock_timestamp();
  select * into pay from public.auction_payments where auction_id = p_auction and flow = p_flow and buyer_id = p_user for update;
  if not found then raise sqlstate 'PT404' using message = 'Plačilo ne obstaja.'; end if;
  if pay.status <> 'pending' then raise sqlstate 'PT409' using message = 'To plačilo je že zaključeno.'; end if;
  if p_flow = 'listing_fee' then
    if a.status not in ('awaiting_payment', 'expired') then raise sqlstate 'PT409' using message = 'Dražba ne čaka na plačilo.'; end if;
    if private.auction_user_problem(p_user) is not null then
      raise sqlstate 'PT403' using message = private.auction_user_problem(p_user);
    end if;
    update public.auctions set status = 'awaiting_payment', payment_due_at = moment + interval '24 hours'
      where id = p_auction returning * into a;
  end if;
  if pay.checkout_url is null or pay.checkout_started_at < moment - interval '55 minutes' then
    if pay.checkout_url is not null or pay.checkout_started_at is null or pay.checkout_started_at < moment - interval '5 minutes' then
      update public.auction_payments set checkout_attempt = checkout_attempt + 1, checkout_started_at = moment,
        checkout_url = null, checkout_session_id = null where id = pay.id returning * into pay;
    end if;
  end if;
  return jsonb_build_object('payment_id', pay.id, 'attempt', pay.checkout_attempt, 'url', pay.checkout_url,
    'started_at', pay.checkout_started_at, 'amount', pay.price_amount + pay.premium_amount, 'currency', pay.currency,
    'platform', a.platform, 'title', (select title from public.listings where id = a.listing_id));
end;
$$;

create function public.save_auction_checkout(p_payment uuid, p_attempt integer, p_session text, p_url text) returns boolean
language sql security definer set search_path = '' as $$
  with saved as (update public.auction_payments set checkout_session_id = p_session, checkout_url = p_url
    where id = p_payment and checkout_attempt = p_attempt and status = 'pending' returning 1)
  select exists (select from saved);
$$;

create function private.settle_auction_payment(p_payment uuid, p_status text, p_event text, p_intent text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.auctions;
  pay public.auction_payments;
  is_started boolean;
begin
  update public.auction_payments set status = p_status, paid_at = clock_timestamp(), stripe_event_id = p_event,
    payment_intent_id = p_intent, checkout_url = null where id = p_payment returning * into pay;
  if pay.flow = 'listing_fee' then
    update public.auctions set listing_fee_paid = p_status = 'paid' where id = pay.auction_id;
    is_started := private.start_auction(pay.auction_id, p_status = 'test');
  else
    select * into a from public.auctions where id = pay.auction_id;
    perform private.queue_auction_mail('premium:' || pay.id, 'premium_paid', a, pay.buyer_id,
      jsonb_build_object('amount', pay.premium_amount, 'test', p_status = 'test'));
  end if;
  perform public.write_audit(null, 'auction.payment', 'auction', pay.auction_id,
    jsonb_build_object('flow', pay.flow, 'status', p_status, 'payment', pay.id, 'started', is_started));
end;
$$;

-- Only for environments without a payment provider. The API refuses to call it
-- in production.
create function public.test_auction_payment(p_user uuid, p_auction uuid, p_flow text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare started jsonb := public.begin_auction_checkout(p_user, p_auction, p_flow);
begin
  perform private.settle_auction_payment((started->>'payment_id')::uuid, 'test', null, null);
  return public.auction_view(p_auction, p_user);
end;
$$;

-- Called for a signed event that says the checkout page was paid.
-- Returns paid | duplicate, or a problem: money was taken but it settles nothing
-- and has to be refunded by hand in Stripe:
--   unknown | mismatch (amount or currency) | second_payment (already paid)
--   late_payment (cancelled, refunded or started as a test in the meantime)
create function public.confirm_auction_payment(p_event text, p_type text, p_payment uuid, p_session text, p_intent text,
  p_amount_cents bigint, p_currency text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  a public.auctions;
  pay public.auction_payments;
  outcome text := 'paid';
begin
  insert into private.stripe_events(id, type, payment_id, intent, amount_cents, result)
    values (p_event, p_type, p_payment, p_intent, p_amount_cents, 'received')
    on conflict (id) do nothing;
  if not found then return 'duplicate'; end if;
  select * into a from public.auctions
    where id = (select auction_id from public.auction_payments where id = p_payment) for update;
  select * into pay from public.auction_payments where id = p_payment for update;
  if pay.id is null then outcome := 'unknown';
  elsif pay.payment_intent_id = p_intent or exists (select from private.stripe_events
      where intent = p_intent and payment_id = p_payment and id <> p_event and result in ('second_payment', 'late_payment'))
    then outcome := 'duplicate';
  elsif p_amount_cents is distinct from round((pay.price_amount + pay.premium_amount) * 100)::bigint
     or lower(p_currency) is distinct from lower(pay.currency) then outcome := 'mismatch';
  elsif pay.status = 'paid' then outcome := 'second_payment';
  elsif pay.status <> 'pending'
     or (case pay.flow when 'listing_fee' then a.status not in ('awaiting_payment', 'expired') else a.sold is not true end)
    then outcome := 'late_payment';
  end if;
  if outcome = 'paid' then
    perform private.settle_auction_payment(p_payment, 'paid', p_event, p_intent);
  elsif outcome <> 'duplicate' then
    perform public.write_audit(null, 'auction.payment_problem', 'auction', a.id,
      jsonb_build_object('event', p_event, 'result', outcome, 'intent', p_intent, 'amount_cents', p_amount_cents,
        'currency', p_currency, 'needs_refund', true));
  end if;
  update private.stripe_events set result = outcome where id = p_event;
  return outcome;
end;
$$;

create function public.release_auction_checkout(p_session text) returns void
language sql security definer set search_path = '' as $$
  update public.auction_payments set checkout_url = null, checkout_session_id = null, checkout_started_at = null
  where checkout_session_id = p_session and status = 'pending';
$$;

create function public.refund_auction_payment(p_event text, p_intent text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_auction uuid;
begin
  insert into private.stripe_events(id, type, result) values (p_event, 'charge.refunded', 'refunded') on conflict (id) do nothing;
  if not found then return; end if;
  update public.auction_payments set status = 'refunded' where payment_intent_id = p_intent and status = 'paid'
    returning auction_id into v_auction;
  if v_auction is null then
    -- A payment that never counted; it leaves the administrator's list.
    with returned as (update private.stripe_events set refunded_at = clock_timestamp()
      where intent = p_intent and refunded_at is null and result in ('mismatch', 'second_payment', 'late_payment') returning payment_id)
    select p.auction_id into v_auction from returned r join public.auction_payments p on p.id = r.payment_id limit 1;
  end if;
  if v_auction is not null then
    perform public.write_audit(null, 'auction.refund', 'auction', v_auction, jsonb_build_object('intent', p_intent));
  end if;
end;
$$;

-- ── Bidding ──────────────────────────────────────────────────────────────────
create function public.place_auction_bid(p_user uuid, p_auction uuid, p_amount numeric, p_accepted boolean,
  p_signature jsonb default null, p_notify_outbid boolean default null, p_threshold numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.auctions;
  problem text := private.auction_user_problem(p_user);
  v_now timestamptz;
  minimum numeric;
  live boolean;
  snipe boolean;
  previous uuid;
  watcher record;
begin
  if problem is not null then raise sqlstate 'PT403' using message = problem; end if;
  if p_accepted is not true then raise exception 'Potrdite zavezujočo pogodbo.'; end if;
  if p_amount is null or p_amount::text in ('NaN', 'Infinity', '-Infinity') or p_amount <= 0 or p_amount > 100000000
     or p_amount <> round(p_amount, 2) then
    raise exception 'Neveljaven znesek.';
  end if;

  select * into a from public.auctions where id = p_auction for update;
  if not found or a.status in ('awaiting_payment', 'expired') then
    raise sqlstate 'PT404' using message = 'Dražba ne obstaja.';
  end if;
  -- Measured after the lock: a bid that waited must not use an earlier time.
  v_now := clock_timestamp();
  if a.seller_id = p_user then raise sqlstate 'PT403' using message = 'Prodajalec ne more ponujati na svoji dražbi.'; end if;
  if a.status not in ('active', 'open') or a.ends_at <= v_now then
    raise sqlstate 'PT409' using message = 'Dražba je zaključena.';
  end if;

  minimum := case when a.auction_type = 'silent' or a.current_bidder is null then a.starting_bid else a.current_bid + 50 end;
  if p_amount < minimum then
    raise sqlstate 'PT409' using message = format('Ponudba mora biti vsaj %s €.', to_char(minimum, 'FM999999990.00'));
  end if;

  insert into private.auction_participants as p (auction_id, user_id, alias, accepted_at, notify_outbid, threshold)
  values (p_auction, p_user, (select coalesce(max(alias), 0) + 1 from private.auction_participants where auction_id = p_auction),
    v_now, coalesce(p_notify_outbid, true), p_threshold)
  on conflict (auction_id, user_id) do update set alias = coalesce(p.alias, excluded.alias), accepted_at = v_now,
    notify_outbid = coalesce(p_notify_outbid, p.notify_outbid), threshold = coalesce(p_threshold, p.threshold);
  if p_signature is not null then
    insert into private.auction_signatures(auction_id, user_id, type, image, signed_at)
    values (p_auction, p_user, p_signature->>'type', p_signature->>'image', v_now)
    on conflict (auction_id, user_id) do update set type = excluded.type, image = excluded.image, signed_at = excluded.signed_at;
  end if;

  if a.auction_type <> 'silent' and a.current_bidder is distinct from p_user then
    select b.id into previous from public.bids b join private.auction_participants p on p.auction_id = b.auction_id and p.user_id = b.bidder_id
      where b.auction_id = p_auction and b.bidder_id = a.current_bidder and p.notify_outbid order by b.amount desc limit 1;
  end if;
  insert into public.bids(auction_id, bidder_id, amount, is_proxy, created_at) values (p_auction, p_user, p_amount, false, v_now);
  if a.auction_type = 'silent' then return private.auction_json(a, p_user); end if;

  if previous is not null then
    -- One message per bid that was beaten.
    perform private.queue_auction_mail('outbid:' || previous, 'outbid', a, a.current_bidder,
      jsonb_build_object('amount', p_amount, 'ends_at', a.ends_at), least(a.ends_at - v_now, interval '6 hours'));
  end if;
  for watcher in select user_id, threshold from private.auction_participants
      where auction_id = p_auction and user_id <> p_user and threshold <= p_amount loop
    perform private.queue_auction_mail(format('threshold:%s:%s:%s', p_auction, watcher.user_id, watcher.threshold), 'threshold', a,
      watcher.user_id, jsonb_build_object('amount', p_amount, 'threshold', watcher.threshold, 'ends_at', a.ends_at), a.ends_at - v_now);
  end loop;

  live := a.auction_type = 'live' or v_now >= a.prebid_ends_at;
  snipe := coalesce(live, false) and a.ends_at - v_now < interval '2 minutes';
  update public.auctions set current_bid = p_amount, current_bidder = p_user, current_phase = private.auction_phase(a),
    ends_at = ends_at + case when snipe then interval '2 minutes' else interval '0' end,
    anti_snip_extensions = anti_snip_extensions + snipe::integer
    where id = p_auction returning * into a;
  return private.auction_json(a, p_user);
end;
$$;

create function public.set_auction_notifications(p_user uuid, p_auction uuid, p_outbid boolean, p_ending boolean, p_threshold numeric)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.auctions;
begin
  if private.auction_user_problem(p_user) is not null then
    raise sqlstate 'PT403' using message = private.auction_user_problem(p_user);
  end if;
  select * into a from public.auctions where id = p_auction and status in ('active', 'open');
  if not found then raise sqlstate 'PT404' using message = 'Dražba ni aktivna.'; end if;
  insert into private.auction_participants(auction_id, user_id, notify_outbid, notify_ending, threshold)
    values (p_auction, p_user, p_outbid, p_ending, p_threshold)
    on conflict (auction_id, user_id) do update set notify_outbid = excluded.notify_outbid,
      notify_ending = excluded.notify_ending, threshold = excluded.threshold;
  return private.auction_json(a, p_user);
end;
$$;

-- ── Ending ───────────────────────────────────────────────────────────────────
-- The caller holds the auction row lock, so a bid is either counted or refused.
create function private.close_auction(p_auction uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.auctions;
  best public.bids;
  is_sold boolean;
begin
  select * into a from public.auctions where id = p_auction;
  if a.status not in ('active', 'open') then return; end if;
  select * into best from public.bids where auction_id = p_auction order by amount desc, created_at, id limit 1;
  is_sold := best.id is not null and (a.reserve_price is null or best.amount >= a.reserve_price);
  update public.auctions set status = 'ended', sold = is_sold, ended_at = clock_timestamp(),
    current_phase = case when auction_type = 'prebid' then 'live' end,
    winner_id = case when is_sold then best.bidder_id end,
    final_price = case when is_sold then best.amount end,
    buyer_premium = case when is_sold then round(best.amount * buyer_premium_percent / 100, 2) end
    where id = p_auction returning * into a;
  update public.listings set status = case when is_sold then 'sold' else 'expired' end::public.listing_status_t,
    data = case when is_sold then data || jsonb_build_object('soldAt', a.ended_at) else data end
    where id = a.listing_id and status = 'active';
  update private.auction_signatures set image = null where auction_id = p_auction and image is not null;
  if is_sold then
    insert into public.auction_payments(auction_id, buyer_id, seller_id, flow, premium_amount)
      values (p_auction, a.winner_id, a.seller_id, 'premium_only', a.buyer_premium) on conflict (auction_id, flow) do nothing;
    perform private.queue_auction_mail('winner:' || p_auction, 'winner', a, a.winner_id,
      jsonb_build_object('amount', a.final_price, 'premium', a.buyer_premium), interval '14 days');
    perform private.queue_auction_mail('sold:' || p_auction, 'sold', a, a.seller_id,
      jsonb_build_object('amount', a.final_price), interval '14 days');
  else
    perform private.queue_auction_mail('unsold:' || p_auction, 'unsold', a, a.seller_id,
      jsonb_build_object('had_bids', best.id is not null), interval '14 days');
  end if;
end;
$$;

create function private.stop_auction(p_auction uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.auctions;
  person uuid;
begin
  update public.auctions set status = 'cancelled', cancel_reason = p_reason, ended_at = clock_timestamp()
    where id = p_auction and status in ('active', 'open', 'awaiting_payment', 'expired') returning * into a;
  if not found then return; end if;
  update public.listings set status = 'expired' where id = a.listing_id and status = 'active';
  update public.auction_payments set status = 'cancelled', checkout_url = null where auction_id = p_auction and status = 'pending';
  update private.auction_signatures set image = null where auction_id = p_auction and image is not null;
  for person in select distinct bidder_id from public.bids where auction_id = p_auction loop
    perform private.queue_auction_mail(format('cancelled:%s:%s', p_auction, person), 'cancelled', a, person);
  end loop;
end;
$$;

-- Sellers: only while nobody has bid.
create function public.cancel_auction(p_user uuid, p_auction uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.auctions; session text;
begin
  select * into a from public.auctions where id = p_auction and seller_id = p_user for update;
  if not found then raise sqlstate 'PT404' using message = 'Dražba ne obstaja.'; end if;
  if a.status not in ('active', 'open', 'awaiting_payment', 'expired') or a.status in ('active', 'open') and a.ends_at <= clock_timestamp() then
    raise sqlstate 'PT409' using message = 'Dražba je že zaključena.';
  end if;
  if exists (select from public.bids where auction_id = p_auction) then
    raise sqlstate 'PT409' using message = 'Dražbe s ponudbami ni mogoče preklicati.';
  end if;
  select checkout_session_id into session from public.auction_payments
    where auction_id = p_auction and flow = 'listing_fee' and status = 'pending';
  perform private.stop_auction(p_auction, 'Preklical prodajalec');
  perform public.write_audit(p_user, 'auction.cancel', 'auction', p_auction);
  return jsonb_build_object('auction', public.auction_view(p_auction, p_user), 'session', session);
end;
$$;

-- Runs often and on several servers at once. A row that someone else is working
-- on is left for the next run; one bad row does not stop the others.
create function public.run_auction_jobs() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  item record;
  moment timestamptz := clock_timestamp();
  closed integer := 0;
  started integer := 0;
  expired integer := 0;
  failed integer := 0;
begin
  for item in select a.id from public.auctions a where a.status in ('active', 'open') and a.ends_at <= clock_timestamp()
      order by a.ends_at limit 50 for update skip locked loop
    begin
      perform private.close_auction(item.id);
      closed := closed + 1;
    exception when others then
      failed := failed + 1;
      raise warning 'Auction % was not closed: %', item.id, sqlerrm;
    end;
  end loop;

  -- Paid, but publishing was on hold at that moment.
  for item in select a.id, p.status from public.auctions a join public.auction_payments p
      on p.auction_id = a.id and p.flow = 'listing_fee' and p.status in ('paid', 'test')
      where a.status = 'awaiting_payment' limit 50 for update of a skip locked loop
    if private.start_auction(item.id, item.status = 'test') then started := started + 1; end if;
  end loop;

  with overdue as (select a.id from public.auctions a where a.status = 'awaiting_payment' and a.payment_due_at <= moment
      and not exists (select from public.auction_payments p where p.auction_id = a.id and p.flow = 'listing_fee' and p.status <> 'pending')
      limit 200 for update skip locked)
  update public.auctions a set status = 'expired' from overdue where a.id = overdue.id;
  get diagnostics expired = row_count;

  with turning as (select a.id from public.auctions a where a.status in ('active', 'open') and a.auction_type = 'prebid'
      and a.current_phase is distinct from 'live' and a.prebid_ends_at <= moment limit 200 for update skip locked)
  update public.auctions a set current_phase = 'live' from turning where a.id = turning.id;

  -- People who joined after the reminder time do not need it.
  insert into private.auction_outbox(dedupe_key, kind, auction_id, user_id, platform, payload, expires_at)
  select format('ending%s:%s:%s', h.hours, a.id, p.user_id), 'ending', a.id, p.user_id, a.platform,
    jsonb_build_object('hours', h.hours, 'ends_at', a.ends_at, 'amount', case when a.auction_type <> 'silent' then a.current_bid end),
    a.ends_at - make_interval(mins => h.hours * 5)
  from (values (24), (1)) h(hours)
  join public.auctions a on a.status in ('active', 'open') and a.ends_at > moment + make_interval(mins => h.hours * 5)
    and a.ends_at <= moment + make_interval(hours => h.hours) and (h.hours = 1 or a.ends_at > moment + interval '2 hours')
  join private.auction_participants p on p.auction_id = a.id and p.notify_ending
    and p.created_at <= a.ends_at - make_interval(hours => h.hours)
  on conflict (dedupe_key) do nothing;

  -- New auctions, at most once a day.
  for item in select l.user_id, l.platform, l.interest, l.last_digest_at from private.auction_alerts l
      where l.last_digest_at <= moment - interval '1 day' limit 200 for update skip locked loop
    insert into private.auction_outbox(dedupe_key, kind, user_id, platform, payload, expires_at)
    select format('digest:%s:%s:%s', item.user_id, item.platform, (moment at time zone 'Europe/Ljubljana')::date), 'digest',
      item.user_id, item.platform, jsonb_build_object('items', jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'price', n.starting_bid))),
      moment + interval '1 day'
    from (select a.id, l.title, a.starting_bid from public.auctions a join public.listings l on l.id = a.listing_id and l.status = 'active'
      where a.platform = item.platform and a.status = 'active' and a.starts_at > item.last_digest_at and a.seller_id <> item.user_id
        and (item.interest = '' or coalesce(l.data->>'category', l.data->>'vehicleType', '') = item.interest)
      order by a.starts_at desc limit 10) n
    having count(*) > 0
    on conflict (dedupe_key) do nothing;
    update private.auction_alerts set last_digest_at = moment where user_id = item.user_id and platform = item.platform;
  end loop;

  delete from private.auction_outbox where created_at < moment - interval '180 days';
  return jsonb_build_object('closed', closed, 'started', started, 'expired', expired, 'failed', failed);
end;
$$;

-- ── E-mail queue ─────────────────────────────────────────────────────────────
create function public.claim_auction_mail(p_limit integer default 20, p_platforms text[] default array['avto','navtika']) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  -- No answer after ten minutes: it may have been delivered, so do not repeat it.
  update private.auction_outbox set status = 'uncertain', finished_at = clock_timestamp()
    where status = 'sending' and next_attempt_at <= clock_timestamp();
  update private.auction_outbox set status = 'expired', finished_at = clock_timestamp()
    where status = 'pending' and expires_at <= clock_timestamp();
  with picked as (select id from private.auction_outbox where status = 'pending' and next_attempt_at <= clock_timestamp()
      and platform::text = any(p_platforms) order by id limit least(greatest(p_limit, 1), 50) for update skip locked),
  taken as (update private.auction_outbox o set status = 'sending', attempts = attempts + 1, ticket = gen_random_uuid(),
      next_attempt_at = clock_timestamp() + interval '10 minutes' from picked where o.id = picked.id returning o.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'ticket', t.ticket, 'kind', t.kind, 'platform', t.platform,
      'auction_id', t.auction_id, 'payload', t.payload, 'title', l.title,
      'recipient', case when private.auction_user_problem(t.user_id) is distinct from 'Prijava je obvezna.' and u.email_confirmed_at is not null then u.email end,
      'unsubscribe', case when t.kind = 'digest' then s.token end) order by t.id), '[]'::jsonb) into result
  from taken t left join auth.users u on u.id = t.user_id
  left join public.auctions a on a.id = t.auction_id left join public.listings l on l.id = a.listing_id
  left join private.auction_alerts s on t.kind = 'digest' and s.user_id = t.user_id and s.platform = t.platform;
  return result;
end;
$$;

-- p_result: sent | skipped | uncertain | retry
create function public.finish_auction_mail(p_id bigint, p_ticket uuid, p_result text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_result not in ('sent', 'skipped', 'uncertain', 'retry') then raise exception 'Invalid result'; end if;
  update private.auction_outbox set
    status = case when p_result <> 'retry' then p_result when attempts >= 5 then 'failed' else 'pending' end,
    next_attempt_at = clock_timestamp() + make_interval(mins => power(3, attempts)::integer),
    finished_at = case when p_result <> 'retry' or attempts >= 5 then clock_timestamp() end, ticket = null
    where id = p_id and ticket = p_ticket and status = 'sending';
  return found;
end;
$$;

-- ── Alerts about new auctions ────────────────────────────────────────────────
create function public.set_auction_alert(p_user uuid, p_platform public.platform_t, p_active boolean, p_interest text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if private.auction_user_problem(p_user) is not null then
    raise sqlstate 'PT403' using message = private.auction_user_problem(p_user);
  end if;
  if p_active then
    insert into private.auction_alerts(user_id, platform, interest) values (p_user, p_platform, coalesce(p_interest, ''))
      on conflict (user_id, platform) do update set interest = excluded.interest;
  else
    delete from private.auction_alerts where user_id = p_user and platform = p_platform;
  end if;
  return jsonb_build_object('active', p_active, 'interest', case when p_active then coalesce(p_interest, '') end);
end;
$$;

create function public.get_auction_alert(p_user uuid, p_platform public.platform_t) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('active', true, 'interest', interest) from private.auction_alerts
    where user_id = p_user and platform = p_platform), '{"active":false}'::jsonb);
$$;

create function public.stop_auction_alert(p_token uuid) returns boolean
language sql security definer set search_path = '' as $$
  with gone as (delete from private.auction_alerts where token = p_token returning 1) select exists (select from gone);
$$;

-- ── Administration ───────────────────────────────────────────────────────────
create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise insufficient_privilege using message = 'Admin only'; end if;
end;
$$;

create function public.admin_auctions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'listing_id', a.listing_id, 'title', l.title, 'platform', a.platform,
      'auction_type', a.auction_type, 'status', a.status, 'starting_bid', a.starting_bid, 'reserve_price', a.reserve_price,
      'highest_bid', b.top, 'bid_count', b.n, 'ends_at', a.ends_at, 'sold', a.sold, 'final_price', a.final_price, 'is_test', a.is_test,
      'fee_status', f.status, 'premium_status', p.status, 'premium_amount', p.premium_amount, 'cancel_reason', a.cancel_reason,
      'refunds_due', (select coalesce(jsonb_agg(jsonb_build_object('intent', d.intent, 'amount', d.cents / 100.0, 'reason', d.result)), '[]'::jsonb)
        from (select distinct on (e.intent) e.intent, e.amount_cents as cents, e.result from private.stripe_events e
          join public.auction_payments x on x.id = e.payment_id where x.auction_id = a.id and e.refunded_at is null
            and e.result in ('mismatch', 'second_payment', 'late_payment') order by e.intent, e.received_at) d),
      'failed_mail', (select count(*) from private.auction_outbox o where o.auction_id = a.id and o.status in ('failed', 'uncertain')))
      order by a.created_at desc), '[]'::jsonb)
    from (select * from public.auctions order by created_at desc limit 200) a
    left join public.listings l on l.id = a.listing_id
    left join public.auction_payments f on f.auction_id = a.id and f.flow = 'listing_fee'
    left join public.auction_payments p on p.auction_id = a.id and p.flow = 'premium_only'
    left join lateral (select max(amount) as top, count(*) as n from public.bids where auction_id = a.id) b on true);
end;
$$;

create function public.admin_cancel_auction(p_auction uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.auctions;
begin
  perform private.require_admin();
  if length(btrim(coalesce(p_reason, ''))) not between 5 and 500 then raise exception 'Vpišite razlog (vsaj 5 znakov).'; end if;
  select * into a from public.auctions where id = p_auction for update;
  if not found or a.status not in ('active', 'open', 'awaiting_payment', 'expired') then raise exception 'Dražba ni več odprta.'; end if;
  perform private.stop_auction(p_auction, btrim(p_reason));
  perform public.write_audit(auth.uid(), 'auction.admin_cancel', 'auction', p_auction, jsonb_build_object('reason', btrim(p_reason)));
end;
$$;

-- Ends the auction now with the bids received so far.
create function public.admin_close_auction(p_auction uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.auctions;
begin
  perform private.require_admin();
  select * into a from public.auctions where id = p_auction for update;
  if not found or a.status not in ('active', 'open') then raise exception 'Dražba ni več odprta.'; end if;
  update public.auctions set ends_at = least(ends_at, clock_timestamp()) where id = p_auction;
  perform private.close_auction(p_auction);
  perform public.write_audit(auth.uid(), 'auction.admin_close', 'auction', p_auction, jsonb_build_object('planned_end', a.ends_at));
end;
$$;

-- ── Listings that belong to an auction ───────────────────────────────────────
-- An owner cannot publish without the fee, change what people are bidding on or
-- delete bids together with the listing.
create function private.guard_auction_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.auctions;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select * into a from public.auctions where listing_id = old.id;
  if not found then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if a.status in ('active', 'open') or exists (select from public.bids where auction_id = a.id)
       or exists (select from public.auction_payments where auction_id = a.id and status in ('paid', 'refunded')) then
      raise check_violation using message = 'Oglasa z dražbo ni mogoče izbrisati.';
    end if;
    return old;
  end if;
  if coalesce(public.is_admin(), false) then return new; end if;
  if new.status = 'active' and old.status <> 'active' then
    raise check_violation using message = 'Dražba se objavi po plačilu objave.';
  end if;
  if a.status in ('active', 'open') and (new.status, new.title, new.description, new.brand, new.model, new.year, new.price, new.images, new.data)
     is distinct from (old.status, old.title, old.description, old.brand, old.model, old.year, old.price, old.images, old.data) then
    raise check_violation using message = 'Med dražbo oglasa ni mogoče spreminjati.';
  end if;
  return new;
end;
$$;
create trigger guard_auction_listing before update or delete on public.listings
  for each row execute function private.guard_auction_listing();

-- Clients still cannot create auction listings. An administrator can now hide one.
create or replace function private.guard_pilot_listing() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if current_user in ('authenticated', 'anon') then
    if (new.item_type = 'auction' or new.data->>'entryType' = 'auction' or new.data->>'auctionType' is not null)
       and not (tg_op = 'UPDATE' and coalesce(public.is_admin(), false)) then
      raise insufficient_privilege using message = 'Auction publishing is disabled';
    end if;
    if new.promotion is distinct from old.promotion
       or new.paid_amount is distinct from old.paid_amount
       or new.payment_ref is distinct from old.payment_ref
       or new.data->'promotion' is distinct from old.data->'promotion'
       or new.data->'isPremium' is distinct from old.data->'isPremium' then
      raise insufficient_privilege using message = 'Only trusted payment processing may change promotion fields';
    end if;
  end if;
  return new;
end;
$$;

-- A listing removed by moderation cannot keep collecting bids.
create function private.stop_removed_auction() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'removed' and old.status is distinct from 'removed' then
    perform private.stop_auction(id, 'Oglas je bil odstranjen') from public.auctions
      where listing_id = new.id and status in ('active', 'open', 'awaiting_payment', 'expired');
  end if;
  return null;
end;
$$;
create trigger stop_removed_auction after update of status on public.listings
  for each row execute function private.stop_removed_auction();

-- ── Who can call what ────────────────────────────────────────────────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as signature, n.nspname as schema_name, p.proname as name
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname in ('auction_user_problem', 'queue_auction_mail', 'auction_phase', 'auction_json',
        'start_auction', 'settle_auction_payment', 'close_auction', 'stop_auction', 'require_admin', 'guard_auction_listing', 'stop_removed_auction'))
      or (n.nspname = 'public' and p.proname in ('auction_view', 'list_auctions', 'my_auctions', 'create_auction', 'begin_auction_checkout',
        'save_auction_checkout', 'test_auction_payment', 'confirm_auction_payment', 'release_auction_checkout', 'refund_auction_payment',
        'place_auction_bid', 'set_auction_notifications', 'cancel_auction', 'run_auction_jobs', 'claim_auction_mail', 'finish_auction_mail',
        'set_auction_alert', 'get_auction_alert', 'stop_auction_alert', 'admin_auctions', 'admin_cancel_auction', 'admin_close_auction'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
    if f.schema_name = 'public' then
      execute format('grant execute on function %s to %I', f.signature,
        case when f.name like 'admin\_%' then 'authenticated' else 'service_role' end);
    end if;
  end loop;
end $$;

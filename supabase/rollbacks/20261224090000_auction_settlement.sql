-- Restores the previous read-only auctions. Alerts, signatures, bidder settings
-- and queued e-mail are lost. Auctions, bids and payments stay.
drop trigger stop_removed_auction on public.listings;
drop trigger guard_auction_listing on public.listings;

create or replace function private.guard_pilot_listing() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.item_type = 'auction' or new.data->>'entryType' = 'auction'
       or new.data->>'auctionType' is not null then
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

drop function public.admin_close_auction(uuid), public.admin_cancel_auction(uuid, text), public.admin_auctions(),
  public.stop_auction_alert(uuid), public.get_auction_alert(uuid, public.platform_t),
  public.set_auction_alert(uuid, public.platform_t, boolean, text),
  public.finish_auction_mail(bigint, uuid, text), public.claim_auction_mail(integer, text[]),
  public.run_auction_jobs(), public.cancel_auction(uuid, uuid),
  public.set_auction_notifications(uuid, uuid, boolean, boolean, numeric),
  public.place_auction_bid(uuid, uuid, numeric, boolean, jsonb, boolean, numeric),
  public.refund_auction_payment(text, text), public.release_auction_checkout(text),
  public.confirm_auction_payment(text, text, uuid, text, text, bigint, text),
  public.test_auction_payment(uuid, uuid, text), public.save_auction_checkout(uuid, integer, text, text),
  public.begin_auction_checkout(uuid, uuid, text), public.create_auction(uuid, uuid, jsonb, jsonb),
  public.my_auctions(uuid), public.list_auctions(public.platform_t, integer, integer), public.auction_view(uuid, uuid);
drop function private.stop_removed_auction(), private.guard_auction_listing(), private.require_admin(),
  private.stop_auction(uuid, text), private.close_auction(uuid),
  private.settle_auction_payment(uuid, text, text, text), private.start_auction(uuid, boolean),
  private.auction_json(public.auctions, uuid), private.auction_phase(public.auctions),
  private.queue_auction_mail(text, text, public.auctions, uuid, jsonb, interval), private.auction_user_problem(uuid);
drop table private.auction_outbox, private.auction_alerts, private.stripe_events, private.auction_seller_contacts,
  private.auction_signatures, private.auction_participants;

revoke select (id, auction_id, buyer_id, seller_id, flow, price_amount, premium_amount, currency, payment_intent_id,
  status, paid_at, created_at, updated_at) on public.auction_payments from authenticated;
grant select on public.auction_payments to authenticated;

drop policy bids_own_read on public.bids;
create policy bids_read on public.bids for select using (true);
grant select on public.bids to anon, authenticated;

drop policy auctions_public_read on public.auctions;
create policy auctions_public_read on public.auctions for select using (true);
revoke select (id, listing_id, seller_id, platform, auction_type, current_phase, starting_bid, current_bid,
  status, starts_at, ends_at, prebid_ends_at, ended_at, sold, binding_contract, cash_allowed, signature_required,
  buyer_premium_percent, duration_days, anti_snip_extensions, is_test, created_at, updated_at)
  on public.auctions from anon, authenticated;
grant select on public.auctions to anon, authenticated;

drop index public.auctions_due, public.bids_ranking;
drop index public.auction_payments_one_per_flow;
alter table public.auction_payments drop column checkout_attempt, drop column checkout_started_at,
  drop column checkout_session_id, drop column checkout_url;
alter table public.auction_payments alter column flow set default 'escrow';
alter table public.auctions drop column starts_at, drop column payment_due_at, drop column is_test, drop column cancel_reason;

-- As it was: present, but closed to clients since the pilot.
create function public.place_bid(p_auction uuid, p_amount numeric)
returns public.auctions
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.auctions;
  v_uid uuid := auth.uid();
  v_min numeric;
  v_live boolean;
  v_now timestamptz;
  v_snipe boolean;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'Prijava je obvezna' using errcode = '28000';
  end if;
  if p_amount is null or p_amount::text in ('NaN', 'Infinity', '-Infinity')
      or p_amount <= 0 or p_amount > 100000000 then
    raise exception 'Neveljaven znesek';
  end if;

  select * into a from public.auctions where id = p_auction for update;
  if not found then raise exception 'Dražba ne obstaja' using errcode = 'P0002'; end if;
  -- Measure expiry after acquiring the lock: a bid waiting behind another
  -- transaction must not use a timestamp from before the auction closed.
  v_now := clock_timestamp();
  if a.seller_id = v_uid then raise exception 'Prodajalec ne more ponujati'; end if;
  if a.status not in ('active', 'open') or a.ends_at <= v_now then raise exception 'Dražba je zaprta'; end if;

  v_live := (a.auction_type = 'live') or (a.auction_type = 'prebid' and a.current_phase = 'live');
  if a.auction_type = 'silent' then
    if p_amount < a.starting_bid then raise exception 'Ponudba mora biti vsaj % EUR', a.starting_bid; end if;
    insert into public.bids(auction_id, bidder_id, amount, is_proxy) values (p_auction, v_uid, p_amount, false);
    if p_amount > coalesce(a.current_bid, 0) then
      update public.auctions set current_bid = p_amount, current_bidder = v_uid, updated_at = v_now
      where id = p_auction returning * into a;
    end if;
    return a;
  end if;

  -- current_bid is initialized to starting_bid, so bidder identity, not its
  -- numeric value, tells us whether an actual first bid has been placed.
  if a.current_bidder is null then v_min := a.starting_bid;
  else v_min := coalesce(a.current_bid, a.starting_bid) + 50; end if;
  if p_amount < v_min then raise exception 'Ponudba mora biti vsaj % EUR', v_min; end if;

  insert into public.bids(auction_id, bidder_id, amount, is_proxy) values (p_auction, v_uid, p_amount, false);
  v_snipe := v_live and (a.ends_at - v_now) < interval '2 minutes';
  update public.auctions
     set current_bid = p_amount,
         current_bidder = v_uid,
         ends_at = case when v_snipe then a.ends_at + interval '2 minutes' else a.ends_at end,
         anti_snip_extensions = anti_snip_extensions + (case when v_snipe then 1 else 0 end),
         updated_at = v_now
   where id = p_auction returning * into a;
  return a;
end;
$$;
revoke all on function public.place_bid(uuid, numeric) from public, anon, authenticated;

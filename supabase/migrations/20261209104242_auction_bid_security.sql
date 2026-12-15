-- Keep bidding atomic: clients cannot insert rows without going through place_bid.
-- service_role and the function owner retain their existing rights.
drop policy if exists bids_insert on public.bids;
revoke insert, truncate, references, trigger on public.bids from public, anon, authenticated;

-- This event-trigger helper is not an application RPC. Revoking EXECUTE does
-- not disable the existing event trigger, which PostgreSQL invokes itself.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

create or replace function public.place_bid(p_auction uuid, p_amount numeric)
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

revoke all on function public.place_bid(uuid, numeric) from public, anon;
grant execute on function public.place_bid(uuid, numeric) to authenticated;

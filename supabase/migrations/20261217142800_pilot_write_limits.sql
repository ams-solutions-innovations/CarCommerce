-- Pilot: retain read access and trusted processing, close customer auction writes.
revoke execute on function public.place_bid(uuid, numeric) from public, anon, authenticated;
revoke insert, update, delete on public.auctions, public.bids from public, anon, authenticated;

-- The REST API can also be called directly. Protect both typed columns and
-- legacy display flags without overwriting existing grants on unrelated edits.
create function private.guard_pilot_listing() returns trigger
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
revoke all on function private.guard_pilot_listing() from public, anon, authenticated;
create trigger guard_pilot_listing before insert or update on public.listings
for each row execute function private.guard_pilot_listing();

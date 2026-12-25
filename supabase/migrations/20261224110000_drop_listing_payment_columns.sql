-- Active listings are readable by everyone with all their columns, so payment
-- details must not be kept there. Nothing has ever written these two columns.
-- Paid promotion gets its own protected table, as auctions already have one.
do $$ begin
  if exists (select from public.listings where paid_amount is not null or payment_ref is not null) then
    raise exception 'Move the payment details of listings to a protected table first';
  end if;
end $$;

create or replace function private.guard_pilot_listing() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if current_user in ('authenticated', 'anon') then
    if (new.item_type = 'auction' or new.data->>'entryType' = 'auction' or new.data->>'auctionType' is not null)
       and not (tg_op = 'UPDATE' and coalesce(public.is_admin(), false)) then
      raise insufficient_privilege using message = 'Auction publishing is disabled';
    end if;
    if new.promotion is distinct from old.promotion
       or new.data->'promotion' is distinct from old.data->'promotion'
       or new.data->'isPremium' is distinct from old.data->'isPremium' then
      raise insufficient_privilege using message = 'Only trusted payment processing may change promotion fields';
    end if;
  end if;
  return new;
end;
$$;

alter table public.listings drop column paid_amount, drop column payment_ref;

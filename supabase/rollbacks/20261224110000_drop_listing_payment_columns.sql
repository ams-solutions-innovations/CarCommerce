-- Restores the two empty columns and their protection.
alter table public.listings add column paid_amount numeric(12,2), add column payment_ref text;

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

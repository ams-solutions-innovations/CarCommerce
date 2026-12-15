-- Service-only transactional CarCommerce account deletion. Account identity and
-- session are rechecked here; related writes roll back if deleting auth fails.
create or replace function public.carcommerce_delete_account(p_user_id uuid, p_session_id uuid)
returns text
language plpgsql security definer
set search_path = pg_catalog, public, auth, storage, private
as $$
begin
  perform 1 from auth.users where id = p_user_id for update;
  if not found or not public.carcommerce_recent_session(p_user_id, p_session_id) then return 'session'; end if;
  if exists (select 1 from public.listings where owner_id=p_user_id and platform <> 'avto')
     or exists (select 1 from public.businesses where owner_id=p_user_id and platform <> 'avto')
     or exists (select 1 from public.auctions where platform <> 'avto' and (seller_id=p_user_id or current_bidder=p_user_id or winner_id=p_user_id))
     or exists (select 1 from public.leads l join public.businesses b on b.owner_id=l.provider_id where l.from_user=p_user_id and b.platform <> 'avto')
     or exists (select 1 from public.bookings k join public.businesses b on b.owner_id=k.provider_id where k.customer_id=p_user_id and b.platform <> 'avto') then
    return 'other_platform';
  end if;
  -- Open/settled payments and auction obligations must not be silently erased.
  if exists (select 1 from public.auctions where seller_id=p_user_id or current_bidder=p_user_id or winner_id=p_user_id)
     or exists (select 1 from public.bids where bidder_id=p_user_id)
     or exists (select 1 from public.auction_payments where buyer_id=p_user_id or seller_id=p_user_id)
     or exists (select 1 from public.wallet_ledger where owner_id=p_user_id)
     or exists (select 1 from public.wallets where owner_id=p_user_id and balance <> 0)
     or exists (select 1 from public.tire_orders where buyer_id=p_user_id or vulcanizer_id=p_user_id) then
    return 'transactions';
  end if;
  if exists (select 1 from storage.objects where owner_id=p_user_id::text) then return 'storage'; end if;
  delete from public.leads where from_user=p_user_id;
  delete from public.bookings where customer_id=p_user_id;
  delete from public.reports where reporter_id=p_user_id;
  delete from public.taxonomy_proposals where author_id=p_user_id;
  update private.audit_log set actor_id=null, metadata='{}'::jsonb where actor_id=p_user_id;
  delete from auth.users where id=p_user_id;
  if not found then raise exception 'account disappeared during deletion'; end if;
  return 'deleted';
end;
$$;
revoke all on function public.carcommerce_delete_account(uuid, uuid) from public, anon, authenticated;
grant execute on function public.carcommerce_delete_account(uuid, uuid) to service_role;

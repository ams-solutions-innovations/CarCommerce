-- ═══════════════════════════════════════════════════════════════════════════
-- Security advisor hardening & explicit Data API table grants
-- Ensures identical privileges & RLS behavior across dev and prod projects.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Pin search_path on set_updated_at() trigger helper (lint 0011)
create or replace function public.set_updated_at() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Prevent direct RPC invocation of auth.users trigger function (lints 0028/0029)
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 3. Explicit RLS + read policy on public.auction_payments (lint 0008)
alter table public.auction_payments enable row level security;

drop policy if exists auction_payments_party_read on public.auction_payments;
create policy auction_payments_party_read on public.auction_payments
  for select to authenticated
  using ((select auth.uid()) in (buyer_id, seller_id) or public.is_admin());

-- 4. Explicit Data API grants on public schema tables (RLS still enforces row access)
grant usage on schema public to anon, authenticated;

grant select on
  public.listings,
  public.businesses,
  public.auctions,
  public.bids,
  public.reviews,
  public.services,
  public.service_records,
  public.site_config
to anon, authenticated;

grant select, insert, update, delete on
  public.profiles,
  public.businesses,
  public.listings,
  public.auctions,
  public.bids,
  public.inventory,
  public.leads,
  public.bookings,
  public.tire_storage,
  public.tire_orders,
  public.reviews,
  public.reports,
  public.taxonomy_proposals,
  public.site_config,
  public.services,
  public.service_records
to authenticated;

grant select on
  public.wallets,
  public.wallet_ledger,
  public.b2b_api_keys,
  public.auction_payments
to authenticated;

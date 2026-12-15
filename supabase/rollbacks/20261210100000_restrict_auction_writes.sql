-- Emergency rollback: this restores unsafe direct seller writes, including
-- the ability to forge auction state. Restrict access before running it.
alter policy auctions_seller_write on public.auctions
  using (((select auth.uid()) = seller_id) or public.is_admin())
  with check (((select auth.uid()) = seller_id) or public.is_admin());

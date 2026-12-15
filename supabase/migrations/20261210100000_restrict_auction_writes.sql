-- STAGED: deploy the compatible API first; older APIs insert as the seller.
-- Protect bid, settlement and fee fields from direct seller manipulation.
do $$
declare p record;
begin
  select cmd, roles, qual, with_check into p from pg_policies
  where schemaname = 'public' and tablename = 'auctions' and policyname = 'auctions_seller_write';
  if not found or p.cmd <> 'ALL' or p.roles <> '{public}'::name[]
     or p.qual <> '((( SELECT auth.uid() AS uid) = seller_id) OR is_admin())'
     or p.with_check <> '((( SELECT auth.uid() AS uid) = seller_id) OR is_admin())' then
    raise exception 'Unexpected auction policy; review it before applying this migration';
  end if;
end $$;

alter policy auctions_seller_write on public.auctions
  using (public.is_admin()) with check (public.is_admin());
revoke truncate, references, trigger on public.auctions from public, anon, authenticated;

-- Abort on schema drift before changing any policy.
do $$
declare expected record; actual record;
begin
  for expected in select * from (values
    ('auctions', 'auctions_seller_write', 'ALL', '{public}', '((auth.uid() = seller_id) OR is_admin())', '((auth.uid() = seller_id) OR is_admin())'),
    ('b2b_api_keys', 'b2b_keys_owner_read', 'SELECT', '{public}', '((auth.uid() = owner_id) OR is_admin())', NULL),
    ('bookings', 'bookings_create', 'INSERT', '{public}', NULL, '(((auth.uid() = customer_id) AND (status = ''pending''::text)) OR (auth.uid() = provider_id))'),
    ('bookings', 'bookings_customer_cancel', 'UPDATE', '{public}', '(auth.uid() = customer_id)', '((auth.uid() = customer_id) AND (status = ''cancelled''::text))'),
    ('bookings', 'bookings_party_read', 'SELECT', '{public}', '((auth.uid() = provider_id) OR (auth.uid() = customer_id) OR is_admin())', NULL),
    ('bookings', 'bookings_provider_update', 'UPDATE', '{public}', '((auth.uid() = provider_id) OR is_admin())', NULL),
    ('businesses', 'businesses_owner_write', 'ALL', '{public}', '((auth.uid() = owner_id) OR is_admin())', '((auth.uid() = owner_id) OR is_admin())'),
    ('inventory', 'inventory_owner', 'ALL', '{public}', '((auth.uid() = provider_id) OR is_admin())', '((auth.uid() = provider_id) OR is_admin())'),
    ('leads', 'leads_create', 'INSERT', '{public}', NULL, '(auth.uid() = from_user)'),
    ('leads', 'leads_provider_read', 'SELECT', '{public}', '((auth.uid() = provider_id) OR is_admin())', NULL),
    ('leads', 'leads_provider_update', 'UPDATE', '{public}', '((auth.uid() = provider_id) OR is_admin())', NULL),
    ('listings', 'listings_owner_delete', 'DELETE', '{public}', '((auth.uid() = owner_id) OR is_admin())', NULL),
    ('listings', 'listings_owner_insert', 'INSERT', '{public}', NULL, '(auth.uid() = owner_id)'),
    ('listings', 'listings_owner_update', 'UPDATE', '{public}', '((auth.uid() = owner_id) OR is_admin())', NULL),
    ('listings', 'listings_public_read', 'SELECT', '{public}', '((status = ''active''::listing_status_t) OR (auth.uid() = owner_id) OR is_admin())', NULL),
    ('profiles', 'profiles_self_read', 'SELECT', '{public}', '((auth.uid() = id) OR is_admin())', NULL),
    ('profiles', 'profiles_self_update', 'UPDATE', '{public}', '(auth.uid() = id)', NULL),
    ('reports', 'reports_create', 'INSERT', '{public}', NULL, '(auth.uid() IS NOT NULL)'),
    ('reviews', 'reviews_create', 'INSERT', '{public}', NULL, '(auth.uid() = author_id)'),
    ('reviews', 'reviews_delete', 'DELETE', '{public}', '((auth.uid() = author_id) OR is_admin())', NULL),
    ('service_records', 'service_records_mechanic_delete', 'DELETE', '{public}', '((auth.uid() = mechanic_id) OR is_admin())', NULL),
    ('service_records', 'service_records_mechanic_insert', 'INSERT', '{public}', NULL, '(auth.uid() = mechanic_id)'),
    ('service_records', 'service_records_mechanic_update', 'UPDATE', '{public}', '((auth.uid() = mechanic_id) OR is_admin())', '((auth.uid() = mechanic_id) OR is_admin())'),
    ('services', 'services_owner_write', 'ALL', '{public}', '((auth.uid() = provider_id) OR is_admin())', '((auth.uid() = provider_id) OR is_admin())'),
    ('taxonomy_proposals', 'taxonomy_create', 'INSERT', '{public}', NULL, '(auth.uid() IS NOT NULL)'),
    ('tire_orders', 'tire_orders_buyer_create', 'INSERT', '{public}', NULL, '(auth.uid() = buyer_id)'),
    ('tire_orders', 'tire_orders_party_read', 'SELECT', '{public}', '((auth.uid() = buyer_id) OR (auth.uid() = vulcanizer_id) OR is_admin())', NULL),
    ('tire_orders', 'tire_orders_vulcanizer_update', 'UPDATE', '{public}', '((auth.uid() = vulcanizer_id) OR is_admin())', NULL),
    ('tire_storage', 'tire_storage_owner', 'ALL', '{public}', '((auth.uid() = provider_id) OR is_admin())', '((auth.uid() = provider_id) OR is_admin())'),
    ('wallet_ledger', 'ledger_owner_read', 'SELECT', '{public}', '((auth.uid() = owner_id) OR is_admin())', NULL),
    ('wallets', 'wallets_owner_read', 'SELECT', '{public}', '((auth.uid() = owner_id) OR is_admin())', NULL)
  ) as v(tablename, policyname, cmd, roles, qual, with_check)
  loop
    select p.cmd, p.roles::text as roles, p.qual, p.with_check into actual
      from pg_policies p where p.schemaname = 'public' and p.tablename = expected.tablename and p.policyname = expected.policyname;
    if not found or actual.cmd is distinct from expected.cmd or actual.roles is distinct from expected.roles
      or actual.qual is distinct from expected.qual or actual.with_check is distinct from expected.with_check then
      raise exception 'RLS policy changed since review: %.%', expected.tablename, expected.policyname;
    end if;
  end loop;
end;
$$;

alter policy "auctions_seller_write" on public."auctions" using ((((select auth.uid()) = seller_id) OR is_admin())) with check ((((select auth.uid()) = seller_id) OR is_admin()));
alter policy "b2b_keys_owner_read" on public."b2b_api_keys" using ((((select auth.uid()) = owner_id) OR is_admin()));
alter policy "bookings_create" on public."bookings" with check (((((select auth.uid()) = customer_id) AND (status = 'pending'::text)) OR ((select auth.uid()) = provider_id)));
alter policy "bookings_customer_cancel" on public."bookings" using (((select auth.uid()) = customer_id)) with check ((((select auth.uid()) = customer_id) AND (status = 'cancelled'::text)));
alter policy "bookings_party_read" on public."bookings" using ((((select auth.uid()) = provider_id) OR ((select auth.uid()) = customer_id) OR is_admin()));
alter policy "bookings_provider_update" on public."bookings" using ((((select auth.uid()) = provider_id) OR is_admin()));
alter policy "businesses_owner_write" on public."businesses" using ((((select auth.uid()) = owner_id) OR is_admin())) with check ((((select auth.uid()) = owner_id) OR is_admin()));
alter policy "inventory_owner" on public."inventory" using ((((select auth.uid()) = provider_id) OR is_admin())) with check ((((select auth.uid()) = provider_id) OR is_admin()));
alter policy "leads_create" on public."leads" with check (((select auth.uid()) = from_user));
alter policy "leads_provider_read" on public."leads" using ((((select auth.uid()) = provider_id) OR is_admin()));
alter policy "leads_provider_update" on public."leads" using ((((select auth.uid()) = provider_id) OR is_admin()));
alter policy "listings_owner_delete" on public."listings" using ((((select auth.uid()) = owner_id) OR is_admin()));
alter policy "listings_owner_insert" on public."listings" with check (((select auth.uid()) = owner_id));
alter policy "listings_owner_update" on public."listings" using ((((select auth.uid()) = owner_id) OR is_admin()));
alter policy "listings_public_read" on public."listings" using (((status = 'active'::listing_status_t) OR ((select auth.uid()) = owner_id) OR is_admin()));
alter policy "profiles_self_read" on public."profiles" using ((((select auth.uid()) = id) OR is_admin()));
alter policy "profiles_self_update" on public."profiles" using (((select auth.uid()) = id));
alter policy "reports_create" on public."reports" with check (((select auth.uid()) IS NOT NULL));
alter policy "reviews_create" on public."reviews" with check (((select auth.uid()) = author_id));
alter policy "reviews_delete" on public."reviews" using ((((select auth.uid()) = author_id) OR is_admin()));
alter policy "service_records_mechanic_delete" on public."service_records" using ((((select auth.uid()) = mechanic_id) OR is_admin()));
alter policy "service_records_mechanic_insert" on public."service_records" with check (((select auth.uid()) = mechanic_id));
alter policy "service_records_mechanic_update" on public."service_records" using ((((select auth.uid()) = mechanic_id) OR is_admin())) with check ((((select auth.uid()) = mechanic_id) OR is_admin()));
alter policy "services_owner_write" on public."services" using ((((select auth.uid()) = provider_id) OR is_admin())) with check ((((select auth.uid()) = provider_id) OR is_admin()));
alter policy "taxonomy_create" on public."taxonomy_proposals" with check (((select auth.uid()) IS NOT NULL));
alter policy "tire_orders_buyer_create" on public."tire_orders" with check (((select auth.uid()) = buyer_id));
alter policy "tire_orders_party_read" on public."tire_orders" using ((((select auth.uid()) = buyer_id) OR ((select auth.uid()) = vulcanizer_id) OR is_admin()));
alter policy "tire_orders_vulcanizer_update" on public."tire_orders" using ((((select auth.uid()) = vulcanizer_id) OR is_admin()));
alter policy "tire_storage_owner" on public."tire_storage" using ((((select auth.uid()) = provider_id) OR is_admin())) with check ((((select auth.uid()) = provider_id) OR is_admin()));
alter policy "ledger_owner_read" on public."wallet_ledger" using ((((select auth.uid()) = owner_id) OR is_admin()));
alter policy "wallets_owner_read" on public."wallets" using ((((select auth.uid()) = owner_id) OR is_admin()));

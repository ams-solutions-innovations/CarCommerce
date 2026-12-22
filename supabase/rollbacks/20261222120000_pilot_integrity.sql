-- Restores the previous behaviour. Collected view counts are lost.
drop trigger protect_listing_dates on public.listings;
drop function private.protect_listing_dates();

alter policy service_records_mechanic_insert on public.service_records
  with check ((select auth.uid()) = mechanic_id);
alter policy service_records_mechanic_update on public.service_records
  using (((select auth.uid()) = mechanic_id) or public.is_admin())
  with check (((select auth.uid()) = mechanic_id) or public.is_admin());

drop trigger protect_business_tier on public.businesses;
drop function private.protect_business_tier();

drop function public.my_listing_views();
drop function public.record_listing_view(uuid, uuid, boolean);
drop table private.listing_views;

drop function public.log_admin_action(text, text, jsonb);
drop function public.write_audit(uuid, text, text, uuid, jsonb);

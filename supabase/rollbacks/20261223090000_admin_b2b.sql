-- Restores the previous behaviour. Admin content in the new tables is lost.
drop trigger guard_tire_order on public.tire_orders;
drop function private.guard_tire_order();

drop function public.business_ratings();
alter policy reviews_create on public.reviews with check ((select auth.uid()) = author_id);
alter table public.reviews drop constraint reviews_comment_length;
drop index public.reviews_once;

drop function public.business_busy_slots(uuid, date, date);
drop trigger guard_booking on public.bookings;
drop function private.guard_booking();
drop function private.is_verified_provider(uuid);

create or replace function private.protect_business_tier() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if current_user in ('anon', 'authenticated') and not coalesce(public.is_admin(), false) then
    if tg_op = 'INSERT' then
      new.tier := 'unverified';
    elsif new.tier is distinct from old.tier then
      raise insufficient_privilege using message = 'Only an administrator can verify a business';
    end if;
  end if;
  return new;
end;
$$;
drop index public.businesses_owner_key;

drop policy taxonomy_approved_read on public.taxonomy_proposals;
alter policy taxonomy_create on public.taxonomy_proposals with check ((select auth.uid()) is not null);

drop function public.vehicle_catalog_entries(text);
drop table public.parts_catalog;
drop table public.scraping_sources;
drop table public.seo_pages;
drop table public.vehicle_catalog;

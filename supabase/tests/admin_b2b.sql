-- Behaviour of 20261223090000_admin_b2b.sql. Rolls everything back.
begin;
select set_config('qa.' || x, gen_random_uuid()::text, true) from unnest(array['buyer','shop','other','admin']) x;
insert into auth.users(id, email)
  select current_setting('qa.' || x)::uuid, gen_random_uuid()::text || '@example.invalid'
  from unnest(array['buyer','shop','other','admin']) x;
update public.profiles set is_admin = true where id = current_setting('qa.admin')::uuid;

create function pg_temp.act(who text, aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', current_setting('qa.' || who),
    'role', 'authenticated', 'aal', aal)::text, true),
    set_config('request.jwt.claim.sub', current_setting('qa.' || who), true);
$$;
create function pg_temp.denied(statement text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when insufficient_privilege or check_violation or unique_violation then return; end;
  raise exception 'Expected a denial: %', statement;
end $$;
grant execute on function pg_temp.act(text, text), pg_temp.denied(text) to authenticated, anon;
create function pg_temp.book(slots text, provider text default 'shop') returns text language sql as $$
  select format('insert into public.bookings(provider_id, customer_id, status, total_price, data) values (%L, auth.uid(), ''pending'', 40, %L)',
    current_setting('qa.' || provider), jsonb_build_object('proposedSlots', slots::jsonb));
$$;
grant execute on function pg_temp.book(text, text) to authenticated;

-- Only an administrator with the second factor writes admin content.
select pg_temp.act('admin');
set local role authenticated;
select pg_temp.denied('insert into public.vehicle_catalog(category, brand) values (''avto'', ''QA'')');
select pg_temp.denied('insert into public.seo_pages(slug) values (''/qa'')');
select pg_temp.denied('insert into public.scraping_sources(domain) values (''qa.si'')');
select pg_temp.denied('insert into public.parts_catalog(title) values (''QA'')');
select pg_temp.act('admin', 'aal2');
insert into public.vehicle_catalog(category, brand, model, variant, specs) values ('avto', 'QA', 'One', 'Base', '{"trim":"Base"}');
insert into public.seo_pages(slug, meta_title) values ('/qa', 'QA');
insert into public.scraping_sources(domain) values ('qa.si');
insert into public.parts_catalog(title, status) values ('QA visible', 'active'), ('QA hidden', 'hidden');
select pg_temp.denied('insert into public.parts_catalog(title, image_url) values (''QA'', ''javascript:alert(1)'')');

reset role;
select set_config('request.jwt.claims', '{}', true), set_config('request.jwt.claim.sub', '', true);
set local role anon;
do $$ begin
  if public.vehicle_catalog_entries('avto') @> '[["QA","One","Base",false]]' is not true then raise exception 'catalog'; end if;
  if (select count(*) from public.parts_catalog where title like 'QA %') <> 1 then raise exception 'hidden part'; end if;
  if not exists (select from public.seo_pages where slug = '/qa') then raise exception 'seo'; end if;
end $$;
select pg_temp.denied('select * from public.scraping_sources');
select pg_temp.denied('delete from public.seo_pages');
reset role;

-- Bookings need a verified business and valid slots.
select pg_temp.act('shop');
set local role authenticated;
insert into public.businesses(id, owner_id, platform, name, data)
  values (auth.uid(), auth.uid(), 'avto', 'QA shop', '{"taxId":"12345678"}');
select pg_temp.denied('insert into public.businesses(owner_id, platform, name) values (auth.uid(), ''avto'', ''Second'')');
select pg_temp.act('buyer');
select pg_temp.denied(pg_temp.book('[{"date":"2099-01-05","time":"09:00"}]'));
select pg_temp.act('admin', 'aal2');
update public.businesses set tier = 'verified' where owner_id = current_setting('qa.shop')::uuid;
select pg_temp.act('buyer');
select pg_temp.denied(pg_temp.book('[]'));
select pg_temp.denied(pg_temp.book('[{"date":"2020-01-05","time":"09:00"}]'));
select pg_temp.denied(pg_temp.book('[{"date":"2099-01-05","time":"\"><img src=x>"}]'));
select pg_temp.denied(pg_temp.book('[{"date":"2099-01-05","time":"09:00"}]', 'other'));
do $$ begin execute pg_temp.book('[{"date":"2099-01-05","time":"09:00"}]'); end $$;
select pg_temp.denied('insert into public.reviews(target_type, target_id, author_id, rating) values (''business'', current_setting(''qa.shop'')::uuid, auth.uid(), 5)');
select pg_temp.denied('update public.bookings set status = ''cancelled'', total_price = 1 where customer_id = auth.uid()');

-- The provider confirms, completes and blocks, but cannot rewrite the request.
select pg_temp.act('shop');
select pg_temp.denied('update public.bookings set total_price = 900 where provider_id = auth.uid()');
select pg_temp.denied('update public.bookings set status = ''completed'' where provider_id = auth.uid()');
update public.bookings set status = 'confirmed', date = '2099-01-05', time = '09:00' where provider_id = auth.uid();
insert into public.bookings(provider_id, status, date) values (auth.uid(), 'blocked', '2099-01-06');
select pg_temp.denied('insert into public.bookings(provider_id, status, date) values (auth.uid(), ''completed'', ''2099-01-06'')');
do $$ begin
  if (select string_agg(day || '=' || coalesce(slot, 'all'), ',' order by day)
      from public.business_busy_slots(auth.uid(), '2099-01-01', '2099-02-01')) <> '2099-01-05=09:00,2099-01-06=all'
  then raise exception 'busy slots'; end if;
end $$;
update public.bookings set status = 'completed' where provider_id = auth.uid() and status = 'confirmed';

-- One review, from the customer only.
select pg_temp.act('other');
select pg_temp.denied('insert into public.reviews(target_type, target_id, author_id, rating) values (''business'', current_setting(''qa.shop'')::uuid, auth.uid(), 1)');
select pg_temp.act('buyer');
insert into public.reviews(target_type, target_id, author_id, rating) values ('business', current_setting('qa.shop')::uuid, auth.uid(), 4);
select pg_temp.denied('insert into public.reviews(target_type, target_id, author_id, rating) values (''business'', current_setting(''qa.shop'')::uuid, auth.uid(), 5)');
do $$ begin
  if (select rating from public.business_ratings() where business_id = current_setting('qa.shop')::uuid) <> 4 then raise exception 'rating'; end if;
end $$;

-- Proposals start unapproved.
select pg_temp.denied('insert into public.taxonomy_proposals(author_id, status) values (auth.uid(), ''approved'')');
insert into public.taxonomy_proposals(author_id) values (auth.uid());

-- Editing keeps the verification, a different company loses it.
select pg_temp.act('shop');
update public.businesses set data = data || '{"tagline":"QA"}' where owner_id = auth.uid();
do $$ begin
  if (select tier::text from public.businesses where owner_id = auth.uid()) <> 'verified' then raise exception 'tier lost'; end if;
end $$;
update public.businesses set data = data || '{"taxId":"87654321"}' where owner_id = auth.uid();
do $$ begin
  if (select tier::text from public.businesses where owner_id = auth.uid()) <> 'unverified' then raise exception 'tier kept'; end if;
end $$;
reset role;
rollback;
select 'admin b2b ok';

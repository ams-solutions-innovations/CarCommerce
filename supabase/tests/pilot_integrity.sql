-- Behaviour of 20261222120000_pilot_integrity.sql. Rolls everything back.
begin;
select set_config('qa.seller', gen_random_uuid()::text, true), set_config('qa.shop', gen_random_uuid()::text, true),
  set_config('qa.admin', gen_random_uuid()::text, true), set_config('qa.listing', gen_random_uuid()::text, true);
insert into auth.users(id, email)
  select current_setting('qa.' || x)::uuid, gen_random_uuid()::text || '@example.invalid'
  from unnest(array['seller','shop','admin']) x;
update public.profiles set is_admin = true where id = current_setting('qa.admin')::uuid;

create function pg_temp.act(who text, aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', current_setting('qa.' || who),
    'role', 'authenticated', 'aal', aal)::text, true),
    set_config('request.jwt.claim.sub', current_setting('qa.' || who), true);
$$;
grant execute on function pg_temp.act(text, text) to authenticated;
create function pg_temp.denied(statement text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when insufficient_privilege then return; end;
  raise exception 'Expected a denial: %', statement;
end $$;
grant execute on function pg_temp.denied(text) to authenticated, anon;

-- A client cannot choose the publication date.
select pg_temp.act('seller');
set local role authenticated;
insert into public.listings(id, owner_id, platform, title, description, brand, model, year, price, images, created_at)
values (current_setting('qa.listing')::uuid, current_setting('qa.seller')::uuid, 'avto', 'QA test listing',
  'Description long enough for the publication guard.', 'QA', 'Model', 2020, 100, '[]', '2099-01-01');
update public.listings set created_at = '2098-01-01', price = 101 where id = current_setting('qa.listing')::uuid;
do $$ begin
  if (select created_at > now() + interval '1 minute' or price <> 101 from public.listings
      where id = current_setting('qa.listing')::uuid) then raise exception 'listing date'; end if;
end $$;

-- Everyone can read an active listing with all its columns, so none of them holds payment details.
set local role anon;
do $$ begin
  if (select to_jsonb(l) ?| array['paid_amount','payment_ref'] from public.listings l where id = current_setting('qa.listing')::uuid) is not false then
    raise exception 'payment details in a public row';
  end if;
end $$;
set local role authenticated;
create function pg_temp.promote(change text) returns text language sql as $$
  select format('update public.listings set %s where id = %L', change, current_setting('qa.listing')) $$;
select pg_temp.denied(pg_temp.promote(change)) from unnest(array['promotion = ''{"tier":"sponsored"}''',
  'data = data || ''{"promotion":{"tier":"sponsored"}}''', 'data = data || ''{"isPremium":true}''']) change;

-- Clients cannot call the trusted functions.
select pg_temp.denied('select public.write_audit(null, ''x'')');
select pg_temp.denied('select public.record_listing_view(gen_random_uuid(), null, true)');
select pg_temp.denied('select public.log_admin_action(''x'', ''y'')');
select pg_temp.denied('select * from private.listing_views');

-- A business cannot verify itself or write service history before verification.
select pg_temp.act('shop');
insert into public.businesses(owner_id, platform, name, tier)
  values (current_setting('qa.shop')::uuid, 'avto', 'QA shop', 'verified');
do $$ begin
  if (select tier::text from public.businesses where owner_id = auth.uid()) <> 'unverified' then raise exception 'self verified'; end if;
end $$;
select pg_temp.denied('update public.businesses set tier = ''verified'' where owner_id = auth.uid()');
update public.businesses set name = 'QA renamed' where owner_id = auth.uid();
select pg_temp.denied('insert into public.service_records(vin, mechanic_id) values (''QA000000000000001'', auth.uid())');

-- An administrator needs the second factor.
select pg_temp.act('admin');
select pg_temp.denied('select public.log_admin_action(''x'', ''y'')');
select pg_temp.act('admin', 'aal2');
update public.businesses set tier = 'verified' where owner_id = current_setting('qa.shop')::uuid;
select public.log_admin_action('BUSINESS_VERIFY', 'QA renamed');

select pg_temp.act('shop');
insert into public.service_records(vin, mechanic_id) values ('QA000000000000001', auth.uid());
update public.businesses set data = data || '{"tagline":"QA"}' where owner_id = auth.uid();
do $$ begin
  if (select tier::text from public.businesses where owner_id = auth.uid()) <> 'verified' then raise exception 'tier lost'; end if;
end $$;

-- The API records views and audit entries.
reset role;
set local role service_role;
select public.write_audit(current_setting('qa.seller')::uuid, 'listing.update', 'listing', current_setting('qa.listing')::uuid);
do $$
declare l uuid := current_setting('qa.listing'); r jsonb;
begin
  r := public.record_listing_view(l, current_setting('qa.seller')::uuid, true);
  if r->>'total' <> '0' then raise exception 'owner counted %', r; end if;
  perform public.record_listing_view(l, null, true);
  perform public.record_listing_view(l, current_setting('qa.shop')::uuid, true);
  r := public.record_listing_view(l, null, false);
  if r <> '{"today":2,"week":2,"total":2}'::jsonb then raise exception 'views %', r; end if;
  if public.record_listing_view(gen_random_uuid(), null, true) is not null then raise exception 'unknown listing'; end if;
end $$;
reset role;
insert into private.listing_views values (current_setting('qa.listing')::uuid, current_date - 60, 5);
do $$ begin
  if (select count(*) from private.audit_log where actor_id in (current_setting('qa.seller')::uuid, current_setting('qa.admin')::uuid)
      and action in ('listing.update','BUSINESS_VERIFY')) <> 2 then raise exception 'audit'; end if;
end $$;

select pg_temp.act('seller');
set local role authenticated;
do $$
declare r record;
begin
  select * into strict r from public.my_listing_views();
  if r.total <> 7 or (select count(*) from jsonb_object_keys(r.daily)) <> 1 then raise exception 'dashboard %', r; end if;
end $$;
select pg_temp.act('shop');
do $$ begin if exists (select from public.my_listing_views()) then raise exception 'foreign views'; end if; end $$;
reset role;
update public.listings set status = 'sold' where id = current_setting('qa.listing')::uuid;
do $$ begin
  if public.record_listing_view(current_setting('qa.listing')::uuid, null, true) is not null then raise exception 'inactive listing'; end if;
end $$;
rollback;
select 'pilot integrity ok';

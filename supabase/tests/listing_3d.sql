-- Behaviour of 20261227120000_listing_3d.sql. Rolls everything back.
begin;
select set_config('qa.' || x, gen_random_uuid()::text, true) from unnest(array['ana','bor','ad','hidden']) x;
insert into auth.users(id, email, email_confirmed_at)
  select current_setting('qa.' || x)::uuid, x || '-' || gen_random_uuid()::text || '@example.invalid', now() from unnest(array['ana','bor']) x;
create function pg_temp.id(name text) returns uuid language sql as $$ select current_setting('qa.' || name)::uuid $$;
create function pg_temp.act(who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', current_setting('qa.' || who), 'role', 'authenticated', 'aal', 'aal1')::text, true),
    set_config('request.jwt.claim.sub', current_setting('qa.' || who), true);
$$;
create function pg_temp.ok(condition boolean, label text) returns void language plpgsql as $$
begin if condition is not true then raise exception 'Failed: %', label; end if; end $$;
create function pg_temp.fails(statement text, expected text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if sqlstate <> expected then raise exception 'Expected %, got % %', expected, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception 'Expected a failure: %', statement;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

insert into public.listings(id, owner_id, platform, title, description, brand, model, year, price, images, data)
select pg_temp.id(x), pg_temp.id('ana'), 'avto', 'QA 3D listing ' || x, 'Description long enough for the publication guard.', 'QA', 'Model', 2020, 100, '[]', '{}'
  from unnest(array['ad','hidden']) x;

-- Only the API writes.
set local role service_role;
insert into public.listing_3d(listing_id, exterior) select pg_temp.id(x), '{"frames":["https://a.example/1.webp"]}' from unnest(array['ad','hidden']) x;
select pg_temp.fails($q$update public.listing_3d set exterior = null$q$, '23514');
reset role;
select pg_temp.act('ana');
set local role authenticated;
select pg_temp.fails(format('insert into public.listing_3d(listing_id, exterior) values (%L, ''{}'')', pg_temp.id('ad')), '42501');
select pg_temp.fails($q$update public.listing_3d set exterior = '{}'$q$, '42501');
select pg_temp.fails($q$delete from public.listing_3d$q$, '42501');
select pg_temp.ok((select count(*) = 2 from public.listing_3d), 'the seller sees both');
reset role;

-- It is hidden together with its listing.
update public.listings set status = 'removed' where id = pg_temp.id('hidden');
select pg_temp.act('ana');
set local role authenticated;
select pg_temp.ok((select count(*) = 2 from public.listing_3d), 'the seller keeps seeing it');
select pg_temp.act('bor');
select pg_temp.ok((select array_agg(listing_id) = array[pg_temp.id('ad')] from public.listing_3d), 'a buyer sees the active one');
reset role;
select set_config('request.jwt.claims', '{}', true), set_config('request.jwt.claim.sub', '', true);
set local role anon;
select pg_temp.ok((select array_agg(listing_id) = array[pg_temp.id('ad')] from public.listing_3d), 'a visitor sees the active one');
select pg_temp.fails($q$delete from public.listing_3d$q$, '42501');
reset role;

-- It goes with the listing.
delete from public.listings where id = pg_temp.id('ad');
select pg_temp.ok((select count(*) = 0 from public.listing_3d where listing_id = pg_temp.id('ad')), 'deleted with the listing');
rollback;
select 'listing 3d ok';

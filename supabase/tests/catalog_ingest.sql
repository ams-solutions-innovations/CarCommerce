-- Behaviour of 20261224100000_catalog_ingest.sql. Rolls everything back.
begin;
select set_config('qa.admin', gen_random_uuid()::text, true), set_config('qa.user', gen_random_uuid()::text, true);
insert into auth.users(id, email) select current_setting('qa.' || x)::uuid, gen_random_uuid()::text || '@example.invalid' from unnest(array['admin','user']) x;
update public.profiles set is_admin = true where id = current_setting('qa.admin')::uuid;
create function pg_temp.act(who text) returns void language sql as $$
  select set_config('request.jwt.claims', case when who is null then '{}' else json_build_object('sub', current_setting('qa.' || who),
    'role', 'authenticated', 'aal', 'aal2')::text end, true);
$$;
create function pg_temp.fails(statement text, expected text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if strpos(sqlerrm, expected) = 0 and sqlstate <> expected then raise exception 'Expected %, got % %', expected, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception 'Expected a failure: %', statement;
end $$;
create function pg_temp.is(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception '%: expected %, got %', label, expected, actual; end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create function pg_temp.src(d text) returns uuid language sql as $$ select id from public.scraping_sources where domain = d $$;
create function pg_temp.item(ext text, title text, brand text, price numeric, attrs jsonb, host text default 'a.example', type text default 'tire', stock boolean default true)
returns jsonb language sql as $$
  select jsonb_build_object('externalId', ext, 'title', title, 'brand', brand, 'price', price, 'attributes', attrs, 'url', 'https://' || host || '/p/' || ext,
    'itemType', type, 'vehicleCategory', 'avto', 'inStock', stock, 'imageUrl', '');
$$;
create function pg_temp.start(d text) returns uuid language sql as $$ select (public.catalog_start_run(pg_temp.src(d), 'manual')->>'runId')::uuid $$;
create function pg_temp.start_source(d text) returns void language sql as $$
  insert into public.scraping_sources(domain, name, source_url, permission_note, approved) values (d, 'Shop ' || d, 'https://feed.' || d || '/f.xml', 'Pisno dovoljenje', true);
$$;

-- Number and key rules.
select pg_temp.is(private.catalog_gtin('4006381333931'), '04006381333931', 'gtin');
select pg_temp.is(private.catalog_gtin(x), null, 'bad gtin ' || x) from unnest(array['4006381333932','0000000000000','2000000000008','123','abc']) x;
select pg_temp.is(private.catalog_match_key('tire', 'Michelin', 'Letna guma Michelin Primacy 4 205/55 R16 91V', '{"season":"letne"}'),
  private.catalog_match_key('tire', 'MICHELIN', 'MICHELIN PRIMACY-4 205/55R16 91 V TL', '{"season":"letne","size":"205/55 R16"}'), 'same tyre');
select pg_temp.is(private.catalog_match_key('tire', 'Michelin', x, '{}'), null, 'uncertain tyre ' || x)
  from unnest(array['Michelin 205/55 R16 91V','Michelin Primacy 4 205/55 R16','Michelin Primacy 4 91V']) x;
do $$ begin
  if private.catalog_match_key('tire', 'Michelin', 'Primacy 4 205/55 R16 91V', '{}') = private.catalog_match_key('tire', 'Michelin', 'Primacy 4 XL 205/55 R16 91V', '{}')
    or private.catalog_match_key('tire', 'Michelin', 'Agilis 225/65 R16 112R', '{}') = private.catalog_match_key('tire', 'Michelin', 'Agilis 225/65 R16C 112R', '{}')
  then raise exception 'different tyres share a key'; end if;
end $$;

-- Approval rules.
select pg_temp.act('admin');
set local role authenticated;
select pg_temp.fails($q$insert into public.scraping_sources(domain, approved) values ('a.example', true)$q$, 'Za odobritev');
select pg_temp.fails(format('insert into public.scraping_sources(domain, source_url) values (''a.example'', %L)', x), '23514')
  from unnest(array['http://a.example/f','https://evil.example/f','https://a.example.evil.example/','https://xa.example/f','https://a.example:8443/f','https://u@a.example/f','https://a.example@evil.example/f']) x;
insert into public.scraping_sources(domain, name, source_url, permission_note) values ('a.example', 'Trgovina A', 'https://www.a.example/feed.xml', 'Pisno dovoljenje');
select pg_temp.fails($q$select public.catalog_start_run(id, 'manual') from public.scraping_sources$q$, '42501');
select pg_temp.fails($q$insert into public.scraping_runs(domain, kind, source_url, trigger) values ('a','feed','x','manual')$q$, '42501');
update public.scraping_sources set approved = true, last_run_status = 'ok' where domain = 'a.example';
select pg_temp.is((select approved and approved_at is not null and last_run_status is null from public.scraping_sources where domain = 'a.example'), true, 'approved');
update public.scraping_sources set source_url = 'https://a.example/other.xml', approved = true where domain = 'a.example';
select pg_temp.is((select approved from public.scraping_sources where domain = 'a.example'), false, 'new address ends approval');
update public.scraping_sources set approved = true where domain = 'a.example';
update public.scraping_sources set permission_note = ' ' where domain = 'a.example';
select pg_temp.is((select approved from public.scraping_sources where domain = 'a.example'), false, 'no note ends approval');
insert into public.parts_catalog(title, brand, item_type, attributes, offers, lowest_price, offer_count) values
  ('Ročni izdelek', 'Bosch', 'part', '{"oemNumber":"0 986 494 104"}', '[{"shop":"Ročno","price":60,"url":"https://m.example/1"},{"shop":"X","price":1,"url":"http://m.example/1"},{"shop":"S","price":2,"sourceId":"fake"}]', 0, 99),
  ('Skrita guma', 'Nokian', 'tire', '{"gtin":"4006381333931"}', '[]', null, 0);
update public.parts_catalog set status = 'hidden' where title = 'Skrita guma';
select pg_temp.is((select lowest_price || '/' || offer_count || ingest_source from public.parts_catalog where title = 'Ročni izdelek'), '60/2manual', 'computed by the database');
reset role;
select pg_temp.act(null);
select pg_temp.fails($q$select public.catalog_start_run(pg_temp.src('a.example'), 'manual')$q$, 'catalog:not_approved');
update public.scraping_sources set permission_note = 'Pisno dovoljenje', approved = true where domain = 'a.example';
select pg_temp.start_source('b.example');
select set_config('qa.a', pg_temp.src('a.example')::text, true);

-- The browser roles reach nothing; the API role reaches only the functions.
select pg_temp.act('user');
set local role authenticated;
select pg_temp.fails(format('select public.manage_scraping_source(%L, ''revoke'')', current_setting('qa.a')), '42501');
select pg_temp.is((select count(*) from public.scraping_runs), 0::bigint, 'runs are private');
reset role;
select pg_temp.act(null);
set local role service_role;
select pg_temp.fails('select * from private.catalog_offers', '42501');
select set_config('qa.run', public.catalog_start_run((select id from public.scraping_sources where domain = 'a.example'), 'manual')->>'runId', true);
reset role;

-- One run at a time; a preview writes nothing.
select pg_temp.fails($q$select pg_temp.start('a.example')$q$, 'catalog:running');
select pg_temp.fails($q$select public.catalog_start_run(pg_temp.src('a.example'), 'preview')$q$, 'catalog:running');
select pg_temp.is(public.catalog_start_run(pg_temp.src('b.example'), 'preview')->>'runId', null, 'preview');
select pg_temp.is((select count(*) from public.scraping_runs), 1::bigint, 'preview has no run');

-- First import: a manual and a hidden product receive offers but keep their data.
select public.catalog_ingest_batch(current_setting('qa.run')::uuid, jsonb_build_array(
  pg_temp.item('t1', 'Michelin Primacy 4 205/55 R16 91V', 'Michelin', 89.90, '{"season":"letne"}'),
  pg_temp.item('t1', 'Michelin Primacy 4 205/55 R16 91V', 'Michelin', 88.90, '{"season":"letne"}'),
  pg_temp.item('t2', 'Neznana guma 205/55 R16', '', 50, '{}'),
  pg_temp.item('t3', 'Nokian Hakka 4006381333931', 'Nokian', 70, '{"gtin":"4006381333931"}'),
  pg_temp.item('p1', 'Zavorne ploščice', 'BOSCH', 45, '{"oemNumber":"0986494104","partGroup":"zavore"}', type => 'part')));
select pg_temp.is((select title || lowest_price || offer_count || (attributes ? 'partGroup')::text from public.parts_catalog where brand = 'Bosch'), 'Ročni izdelek45.003false', 'manual product kept');
select pg_temp.is((select title || status || offer_count from public.parts_catalog where brand = 'Nokian'), 'Skrita gumahidden1', 'hidden product kept');
select pg_temp.is((select count(*) from public.parts_catalog where ingest_source = 'import'), 2::bigint, 'created');
select pg_temp.is((select lowest_price from public.parts_catalog where title like 'Michelin%'), 88.90, 'one offer per item');
select pg_temp.fails(format('select public.catalog_ingest_batch(%L, %L)', current_setting('qa.run'), jsonb_build_array(pg_temp.item('x', 'X', 'X', 5, '{}', host => 'evil.example'))), 'catalog:bad_url');
select pg_temp.is(public.catalog_finish_run(current_setting('qa.run')::uuid, 'ok')->>'status', 'ok', 'finished');
select pg_temp.is(public.catalog_run_heartbeat(current_setting('qa.run')::uuid), 'closed', 'closed run');

-- A second shop joins the certain product; the uncertain one stays separate.
select set_config('qa.run', pg_temp.start('b.example')::text, true);
select public.catalog_ingest_batch(current_setting('qa.run')::uuid, jsonb_build_array(
  pg_temp.item('1', 'Pnevmatika Michelin Primacy 4 205/55R16 91V', 'MICHELIN', 85, '{"season":"letne"}', 'b.example'),
  pg_temp.item('2', 'Neznana guma 205/55 R16', '', 49, '{}', 'b.example'),
  pg_temp.item('3', 'Michelin Primacy 4 205/55 R16 91V razprodano', 'Michelin', 20, '{"season":"letne"}', 'b.example', stock => false)));
select public.catalog_finish_run(current_setting('qa.run')::uuid, 'ok');
select pg_temp.is((select title || '|' || lowest_price || '|' || offer_count from public.parts_catalog where title = 'Michelin Primacy 4 205/55 R16 91V'), 'Michelin Primacy 4 205/55 R16 91V|85.00|2', 'joined');
select pg_temp.is((select count(*) from public.parts_catalog where title = 'Neznana guma 205/55 R16'), 2::bigint, 'uncertain is separate');

-- An interrupted, failed or shrunken run removes nothing. A complete run does.
select set_config('qa.run', pg_temp.start('a.example')::text, true);
select public.catalog_ingest_batch(current_setting('qa.run')::uuid, jsonb_build_array(pg_temp.item('t1', 'Michelin Primacy 4 205/55 R16 91V', 'Michelin', 80, '{"season":"letne"}')));
select public.catalog_finish_run(current_setting('qa.run')::uuid, 'partial', 'Napaka');
select pg_temp.is((select count(*) from private.catalog_offers where source_id = pg_temp.src('a.example') and removed_at is null), 4::bigint, 'partial keeps offers');
select set_config('qa.run', pg_temp.start('a.example')::text, true);
select pg_temp.is(public.catalog_finish_run(current_setting('qa.run')::uuid, 'ok')->>'status', 'failed', 'empty result is a failure');
select pg_temp.is((select count(*) from private.catalog_offers where source_id = pg_temp.src('a.example') and removed_at is null), 4::bigint, 'failure keeps offers');
insert into private.catalog_offers(source_id, external_id, product_id, identity, url, price, last_run)
  select source_id, 'bulk' || n, product_id, 'x', url, price, gen_random_uuid() from private.catalog_offers, generate_series(1, 12) n where source_id = pg_temp.src('a.example') and external_id = 't2';
select set_config('qa.run', pg_temp.start('a.example')::text, true);
select public.catalog_ingest_batch(current_setting('qa.run')::uuid, jsonb_build_array(pg_temp.item('t1', 'Michelin Primacy 4 205/55 R16 91V', 'Michelin', 80, '{"season":"letne"}')));
select pg_temp.is(public.catalog_finish_run(current_setting('qa.run')::uuid, 'ok')->>'status', 'partial', 'shrunken result');
delete from private.catalog_offers where external_id like 'bulk%';
select set_config('qa.run', pg_temp.start('a.example')::text, true);
select public.catalog_ingest_batch(current_setting('qa.run')::uuid, jsonb_build_array(pg_temp.item('t1', 'Michelin Primacy 4 205/55 R16 91V', 'Michelin', 80, '{"season":"letne"}'),
  pg_temp.item('t2', 'Neznana guma 205/55 R16', '', 50, '{}')));
select pg_temp.is(public.catalog_finish_run(current_setting('qa.run')::uuid, 'ok')->>'removed', '2', 'complete run removes');
select pg_temp.is((select lowest_price || '/' || offer_count from public.parts_catalog where brand = 'Bosch'), '60/2', 'manual offers stay');

-- The approval is checked again while the run works.
select set_config('qa.run', pg_temp.start('a.example')::text, true);
select pg_temp.is(public.catalog_run_heartbeat(current_setting('qa.run')::uuid), null, 'alive');
update public.scraping_sources set approved = false where domain = 'a.example';
select pg_temp.is(public.catalog_run_heartbeat(current_setting('qa.run')::uuid), 'not_approved', 'withdrawn');
select pg_temp.fails(format('select public.catalog_ingest_batch(%L, ''[]'')', current_setting('qa.run')), 'catalog:not_approved');
select pg_temp.is(public.catalog_finish_run(current_setting('qa.run')::uuid, 'ok')->>'status', 'stopped', 'withdrawn run');
select pg_temp.is((select offer_count from public.parts_catalog where title = 'Michelin Primacy 4 205/55 R16 91V'), 1, 'a shop without approval is not shown');
update public.scraping_sources set approved = true where domain = 'a.example';
select pg_temp.is((select lowest_price from public.parts_catalog where title = 'Michelin Primacy 4 205/55 R16 91V'), 80.00, 'shown again');

-- A correction by an administrator survives the next import.
select pg_temp.act('admin');
set local role authenticated;
update public.parts_catalog set title = 'Popravljen naziv' where title = 'Michelin Primacy 4 205/55 R16 91V';
reset role;
select pg_temp.act(null);
select set_config('qa.run', pg_temp.start('a.example')::text, true);
select public.catalog_ingest_batch(current_setting('qa.run')::uuid, jsonb_build_array(pg_temp.item('t1', 'Michelin Primacy 4 205/55 R16 91V', 'Michelin', 79, '{"season":"letne"}')));
select pg_temp.is((select title || lowest_price from public.parts_catalog where locked and ingest_source = 'import'), 'Popravljen naziv79.00', 'correction kept');

-- Crash recovery, daily schedule and Retry-After.
select pg_temp.is((select count(*) from public.catalog_due_sources()), 0::bigint, 'nothing due');
update public.scraping_runs set heartbeat_at = now() - interval '20 minutes', started_at = now() - interval '3 hours' where status = 'running';
update public.scraping_runs set started_at = now() - interval '2 days' where status <> 'running';
select pg_temp.is((select count(*) from public.catalog_due_sources()), 2::bigint, 'interrupted and old runs are due');
select pg_temp.is((select status from public.scraping_runs where id = current_setting('qa.run')::uuid), 'interrupted', 'abandoned run closed');
select set_config('qa.run', public.catalog_start_run(pg_temp.src('a.example'), 'schedule')->>'runId', true);
select public.catalog_finish_run(current_setting('qa.run')::uuid, 'stopped', '429', '{}', now() + interval '1 hour');
select pg_temp.fails($q$select pg_temp.start('a.example')$q$, 'catalog:retry_later');
select pg_temp.fails($q$select public.catalog_start_run(pg_temp.src('b.example'), 'schedule'), public.catalog_finish_run((select id from public.scraping_runs where status = 'running'), 'failed'), public.catalog_start_run(pg_temp.src('b.example'), 'schedule')$q$, 'catalog:');

-- Old offers disappear, leftovers are cleaned, public browsing hides them.
update private.catalog_offers set last_seen_at = now() - interval '8 days';
select public.catalog_expire_offers();
select pg_temp.is((select count(*) from public.parts_catalog where offers::text like '%sourceId%'), 0::bigint, 'expired');
set local role anon;
select pg_temp.is(public.catalog_facets('avto')->>'maxPrice', '60', 'facets');
select pg_temp.is(jsonb_array_length(public.catalog_facets('avto')->'counts'), 1, 'only products with offers');
reset role;
select pg_temp.act('admin');
set local role authenticated;
select public.manage_scraping_source(current_setting('qa.a')::uuid, 'revoke');
select public.manage_scraping_source(current_setting('qa.a')::uuid, 'delete');
reset role;
select pg_temp.is((select count(*) from public.scraping_sources where domain = 'a.example'), 0::bigint, 'deleted');
select pg_temp.is((select count(*) from private.catalog_offers o where not exists (select from public.scraping_sources s where s.id = o.source_id)), 0::bigint, 'source removed');
rollback;
select 'catalog ingest ok';

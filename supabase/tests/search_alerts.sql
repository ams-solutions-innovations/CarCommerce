-- Behaviour of 20270102120000_search_alerts.sql. Rolls everything back.
begin;
select set_config('qa.' || x, gen_random_uuid()::text, true) from unnest(array['ana','bor','cene','old','new','own','second']) x;
insert into auth.users(id, email, email_confirmed_at)
  select current_setting('qa.' || x)::uuid, x || '-' || current_setting('qa.' || x) || '@example.invalid',
    case when x <> 'cene' then now() end from unnest(array['ana','bor','cene']) x;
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
create function pg_temp.listing(name text, seller text, price numeric default 100) returns void language sql as $$
  insert into public.listings(id, owner_id, platform, title, description, brand, model, year, price, images, data)
  values (pg_temp.id(name), pg_temp.id(seller), 'avto', 'QA alert listing ' || name, 'Description long enough for the publication guard.',
    'QA', 'Model', 2020, price, '[]', '{"category":"avto","mileageKm":5000}');
$$;
create function pg_temp.queued(name text) returns boolean language sql as $$
  select exists (select from jsonb_array_elements(public.pending_alert_listings(500)) q where q #>> '{listing,id}' = current_setting('qa.' || name))
$$;
-- Compares everything waiting and reports the given pairs as matches.
create function pg_temp.compare(alert uuid, variadic names text[]) returns integer language sql as $$
  select public.finish_alert_listings(
    (select coalesce(jsonb_agg(jsonb_build_object('id', q #>> '{listing,id}', 'mark', (q->>'mark')::bigint)), '[]'::jsonb)
      from jsonb_array_elements(public.pending_alert_listings(500)) q),
    (select jsonb_agg(jsonb_build_object('alert_id', alert, 'listing_id', pg_temp.id(n))) from unnest(names) n));
$$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- Only the API may call these.
select pg_temp.act('bor');
set local role authenticated;
select pg_temp.fails(format('select public.save_search_alert(%L, ''avto'', null, ''QA'', ''make=QA'', true, null)', pg_temp.id('bor')), '42501');
select pg_temp.fails($q$select public.claim_alert_mail()$q$, '42501');
select pg_temp.fails($q$select public.stop_search_alert(gen_random_uuid())$q$, '42501');
reset role;
set local role anon;
select pg_temp.fails($q$select public.active_search_alerts('avto')$q$, '42501');
reset role;
select set_config('request.jwt.claims', '{}', true), set_config('request.jwt.claim.sub', '', true);

select pg_temp.listing('old', 'ana');
delete from private.search_alert_queue;

set local role service_role;
select pg_temp.fails(format('select public.save_search_alert(%L, ''avto'', null, ''QA'', ''make=QA'', true, null)', pg_temp.id('cene')), 'PT403');
select set_config('qa.alert', public.save_search_alert(pg_temp.id('bor'), 'avto', null, 'QA alert', 'cat=avto&make=QA', null, array[pg_temp.id('old')]) ->> 'id', true);
select pg_temp.ok(public.list_search_alerts(pg_temp.id('bor'), 'avto') #>> '{0,name}' = 'QA alert'
  and not (public.list_search_alerts(pg_temp.id('bor'), 'avto') -> 0) ? 'token', 'listed without its secret');
select pg_temp.ok(public.active_search_alerts('avto') #>> '{0,user_id}' = current_setting('qa.bor'), 'active for comparing');
reset role;

-- A new listing waits to be compared; one that matched before the alert is never news.
select pg_temp.listing('new', 'ana');
select pg_temp.ok(pg_temp.queued('new'), 'a new listing is queued');
update public.listings set price = 90 where id = pg_temp.id('old');
select pg_temp.ok(pg_temp.queued('old'), 'a price change is queued');
select pg_temp.ok(pg_temp.compare(pg_temp.id('alert'), 'new', 'old') = 1, 'only the new listing is a match');
select pg_temp.ok(public.pending_alert_listings() = '[]'::jsonb, 'the queue is empty');

-- Pictures alone are not a change; a later price change is compared, but not sent twice.
update public.listings set images = '["https://a.example/1.webp"]' where id = pg_temp.id('new');
select pg_temp.ok(not pg_temp.queued('new'), 'pictures alone');
update public.listings set price = 80 where id = pg_temp.id('new');
select pg_temp.ok(pg_temp.compare(pg_temp.id('alert'), 'new') = 0, 'one match per alert and listing');

-- A change between reading and finishing is compared again.
update public.listings set price = 70 where id = pg_temp.id('new');
select set_config('qa.read', public.pending_alert_listings()::text, true);
update public.listings set price = 60 where id = pg_temp.id('new');
select public.finish_alert_listings((select jsonb_agg(jsonb_build_object('id', q #>> '{listing,id}', 'mark', q->'mark'))
  from jsonb_array_elements(current_setting('qa.read')::jsonb) q), '[]');
select pg_temp.ok(pg_temp.queued('new'), 'changed meanwhile');
delete from private.search_alert_queue;

-- Own listings are not news.
select pg_temp.listing('own', 'bor');
select pg_temp.ok(pg_temp.compare(pg_temp.id('alert'), 'own') = 0, 'own listing');

-- One message, then quiet for 15 minutes.
select set_config('qa.mail', public.claim_alert_mail()::text, true);
select pg_temp.ok(jsonb_array_length(current_setting('qa.mail')::jsonb) = 1
  and current_setting('qa.mail')::jsonb #>> '{0,recipient}' = 'bor-' || current_setting('qa.bor') || '@example.invalid'
  and current_setting('qa.mail')::jsonb #>> '{0,alerts,0,items,0,id}' = current_setting('qa.new')
  and jsonb_array_length(current_setting('qa.mail')::jsonb #> '{0,alerts,0,items}') = 1
  and current_setting('qa.mail')::jsonb #>> '{0,alerts,0,items,0,mileage}' = '5000'
  and current_setting('qa.mail')::jsonb #>> '{0,alerts,0,token}' is not null, 'the message');
select pg_temp.ok(public.claim_alert_mail() = '[]'::jsonb, 'claimed once');
select pg_temp.ok(public.finish_alert_mail((current_setting('qa.mail')::jsonb #>> '{0,ticket}')::uuid, 'sent'), 'sent');
select pg_temp.ok(not public.finish_alert_mail((current_setting('qa.mail')::jsonb #>> '{0,ticket}')::uuid, 'sent'), 'a ticket works once');
select pg_temp.listing('second', 'ana');
select pg_temp.ok(pg_temp.compare(pg_temp.id('alert'), 'second') = 1, 'second match');
select pg_temp.ok(public.claim_alert_mail() = '[]'::jsonb, 'too soon for another message');
update private.search_alert_matches set finished_at = finished_at - interval '16 minutes' where status = 'sent';
select set_config('qa.mail', public.claim_alert_mail()::text, true);
select pg_temp.ok(current_setting('qa.mail')::jsonb #>> '{0,alerts,0,items,0,id}' = current_setting('qa.second'), 'after 15 minutes');

-- A refused message is tried again, five times.
select public.finish_alert_mail((current_setting('qa.mail')::jsonb #>> '{0,ticket}')::uuid, 'retry');
select pg_temp.ok((select status = 'pending' and next_attempt_at > clock_timestamp() from private.search_alert_matches
  where listing_id = pg_temp.id('second')), 'waits before the next attempt');
update private.search_alert_matches set next_attempt_at = now(), attempts = 4 where listing_id = pg_temp.id('second');
select set_config('qa.mail', public.claim_alert_mail()::text, true);
select public.finish_alert_mail((current_setting('qa.mail')::jsonb #>> '{0,ticket}')::uuid, 'retry');
select pg_temp.ok((select status = 'failed' from private.search_alert_matches where listing_id = pg_temp.id('second')), 'gives up');

-- A listing sold while it waited is not sent.
update private.search_alert_matches set status = 'pending', next_attempt_at = now() where listing_id = pg_temp.id('second');
update public.listings set status = 'sold' where id = pg_temp.id('second');
select pg_temp.ok(public.claim_alert_mail() = '[]'::jsonb, 'nothing for a sold listing');
select pg_temp.ok((select status = 'skipped' from private.search_alert_matches where listing_id = pg_temp.id('second')), 'marked');

-- The link in the mail switches the alert off and drops what waited.
update private.search_alert_matches set status = 'pending' where listing_id = pg_temp.id('new');
select pg_temp.ok(not public.stop_search_alert(gen_random_uuid()), 'unknown link');
select pg_temp.ok(public.stop_search_alert((select token from private.search_alerts where id = pg_temp.id('alert'))), 'stopped');
select pg_temp.ok((select not active from private.search_alerts where id = pg_temp.id('alert'))
  and (select status = 'skipped' from private.search_alert_matches where listing_id = pg_temp.id('new')), 'nothing left to send');
select pg_temp.ok(public.active_search_alerts('avto') = '[]'::jsonb, 'not compared any more');

-- Only its owner changes an alert, and one person keeps at most ten.
select pg_temp.fails(format('select public.save_search_alert(%L, ''avto'', %L, ''QA'', null, null, null)', pg_temp.id('ana'), pg_temp.id('alert')), 'PT404');
select pg_temp.ok(not public.delete_search_alert(pg_temp.id('ana'), pg_temp.id('alert')), 'a stranger deletes nothing');
select pg_temp.ok(public.save_search_alert(pg_temp.id('bor'), 'avto', pg_temp.id('alert'), 'QA renamed', null, true, null) ->> 'name' = 'QA renamed', 'renamed');
select public.save_search_alert(pg_temp.id('bor'), 'avto', null, 'QA ' || n, 'make=QA', true, null) from generate_series(2, 10) n;
select pg_temp.fails(format('select public.save_search_alert(%L, ''avto'', null, ''QA 11'', ''make=QA'', true, null)', pg_temp.id('bor')), 'PT409');

-- The export holds the searches without their secrets.
select pg_temp.act('bor');
set local role authenticated;
select pg_temp.ok(jsonb_array_length(public.my_data_export() -> 'searchAlerts') = 10
  and not (public.my_data_export() #> '{searchAlerts,0}') ? 'token' and public.my_data_export() ? 'auctionAlerts', 'export');
reset role;
select set_config('request.jwt.claims', '{}', true), set_config('request.jwt.claim.sub', '', true);

select pg_temp.ok(public.delete_search_alert(pg_temp.id('bor'), pg_temp.id('alert')), 'deleted by its owner');
delete from auth.users where id = pg_temp.id('bor');
select pg_temp.ok((select count(*) = 0 from private.search_alerts where user_id = pg_temp.id('bor')), 'gone with the account');
rollback;
select 'search alerts ok';

-- Behaviour of 20261224090000_auction_settlement.sql. Rolls everything back.
begin;
select set_config('qa.' || x, gen_random_uuid()::text, true)
  from unnest(array['seller','anna','boris','fresh','held','admin','live','silent','prebid','unsold','unpaid','removed','late','tested']) x;
insert into auth.users(id, email, email_confirmed_at)
  select current_setting('qa.' || x)::uuid, x || '-' || gen_random_uuid()::text || '@example.invalid', case when x <> 'fresh' then now() end
  from unnest(array['seller','anna','boris','fresh','held','admin']) x;
update public.profiles set is_admin = true where id = current_setting('qa.admin')::uuid;
update public.profiles set display_name = 'Anna Kupec', phone = '+38640111222' where id = current_setting('qa.anna')::uuid;
update public.profiles set display_name = 'Boris Tajni' where id = current_setting('qa.boris')::uuid;
insert into private.publication_holds values (current_setting('qa.held')::uuid, now() + interval '1 day');

create function pg_temp.id(name text) returns uuid language sql as $$ select current_setting('qa.' || name)::uuid $$;
create function pg_temp.act(who text, aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', current_setting('qa.' || who), 'role', 'authenticated', 'aal', aal)::text, true);
$$;
create function pg_temp.fails(statement text, expected text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if sqlerrm like expected or sqlstate = expected then return; end if;
    raise exception 'Expected "%" but got % "%": %', expected, sqlstate, sqlerrm, statement;
  end;
  raise exception 'Expected a failure: %', statement;
end $$;
create function pg_temp.ok(condition boolean, label text) returns void language plpgsql as $$
begin if condition is not true then raise exception 'Failed: %', label; end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create function pg_temp.make(name text, kind text, reserve numeric default null, who text default 'seller', days int default 7) returns jsonb language sql as $$
  select public.create_auction(pg_temp.id(who), pg_temp.id(name),
    jsonb_build_object('platform', 'avto', 'title', 'QA auction ' || name, 'description', 'Description long enough for the guard.',
      'brand', 'QA', 'model', 'Model', 'year', 2020, 'images', '[]'::jsonb,
      'data', jsonb_build_object('category', 'avto', 'contact', jsonb_build_object('name', 'Seller QA', 'phone', '+38640999888', 'showPhone', true))),
    jsonb_build_object('type', kind, 'startPrice', 1000, 'reservePrice', reserve, 'durationDays', days, 'cashAllowed', true,
      'fee', case days when 10 then 54.98 else 49.99 end, 'signature', '{"type":"drawn","image":"data:image/png;base64,AAAA"}'::jsonb));
$$;
create function pg_temp.pay(name text, cents bigint default 4999, event text default null, currency text default 'eur', flow text default 'listing_fee', intent text default null)
returns text language sql as $$
  select public.confirm_auction_payment(coalesce(event, 'evt_' || name || flow), 'checkout.session.completed',
    (select id from public.auction_payments where auction_id = pg_temp.id(name) and auction_payments.flow = pay.flow), 'cs_' || name,
    coalesce(intent, 'pi_' || name || flow), cents, currency);
$$;
create function pg_temp.bid(who text, name text, amount numeric, threshold numeric default null) returns jsonb language sql as $$
  select public.place_auction_bid(pg_temp.id(who), pg_temp.id(name), amount, true, '{"type":"drawn","image":"data:image/png;base64,AAAA"}', true, threshold);
$$;
create function pg_temp.state(name text) returns text language sql as $$ select status from public.auctions where id = pg_temp.id(name) $$;
create function pg_temp.mails(wanted text, who text default null) returns bigint language sql as $$
  select count(*) from private.auction_outbox where kind = wanted and (who is null or user_id = pg_temp.id(who)) $$;

select pg_temp.ok(to_regprocedure('public.place_bid(uuid,numeric)') is null, 'the old bidding function is gone');

-- ── Only the API may call these ──────────────────────────────────────────────
select pg_temp.act('anna');
set local role authenticated;
select pg_temp.fails(format('select public.%s', call), '42501') from unnest(array[
  'auction_view(gen_random_uuid(), null)', 'run_auction_jobs()', 'claim_auction_mail()', 'my_auctions(gen_random_uuid())',
  'create_auction(gen_random_uuid(), gen_random_uuid(), ''{}'', ''{}'')', 'place_auction_bid(gen_random_uuid(), gen_random_uuid(), 1, true)',
  'test_auction_payment(gen_random_uuid(), gen_random_uuid(), ''listing_fee'')',
  'confirm_auction_payment(''e'', ''t'', gen_random_uuid(), ''s'', ''i'', 1, ''eur'')', 'admin_auctions()',
  'admin_close_auction(gen_random_uuid())', 'admin_cancel_auction(gen_random_uuid(), ''reason'')']) call;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── Creating ─────────────────────────────────────────────────────────────────
select pg_temp.fails('select pg_temp.make(''unsold'', ''live'', null, ''fresh'')', 'Najprej potrdite%');
select pg_temp.fails('select pg_temp.make(''unsold'', ''live'', null, ''held'')', 'Vaš račun%');
select pg_temp.fails('select pg_temp.make(''unsold'', ''live'', 2000)', 'Minimalna prodajna cena%');
select pg_temp.fails('select pg_temp.make(''unsold'', ''silent'', 1000)', 'Minimalna prodajna cena%');
select pg_temp.make('live', 'live'), pg_temp.make('live', 'live');
select pg_temp.make('silent', 'silent', 5000);
select pg_temp.ok(pg_temp.state('live') = 'awaiting_payment', 'waits for the fee');
select pg_temp.ok((select status = 'draft' and data #>> '{contact,phone}' is null and data->>'entryType' = 'auction' from public.listings where id = pg_temp.id('live')), 'draft listing');
select pg_temp.ok(not exists (select from public.listing_contact_vault where listing_id = pg_temp.id('live')), 'no public contact');
select pg_temp.ok(public.auction_view(pg_temp.id('live')) is null, 'unpaid is hidden');
select pg_temp.fails('select pg_temp.bid(''anna'', ''live'', 1000)', 'Dražba ne obstaja.');

-- The seller cannot publish around the fee.
select pg_temp.act('seller');
set local role authenticated;
select pg_temp.fails('update public.listings set status = ''active'' where id = pg_temp.id(''live'')', '%');
select pg_temp.fails('insert into public.auctions(id) values (gen_random_uuid())', '42501');
reset role;
select set_config('request.jwt.claims', '', true);

-- ── Paying ───────────────────────────────────────────────────────────────────
select pg_temp.fails('select public.begin_auction_checkout(pg_temp.id(''anna''), pg_temp.id(''live''), ''listing_fee'')', 'Plačilo ne obstaja.');
do $$
declare one jsonb; two jsonb;
begin
  one := public.begin_auction_checkout(pg_temp.id('seller'), pg_temp.id('live'), 'listing_fee');
  two := public.begin_auction_checkout(pg_temp.id('seller'), pg_temp.id('live'), 'listing_fee');
  perform pg_temp.ok(one->>'attempt' = '1' and two->>'attempt' = '1' and one->>'amount' = '49.99', 'one attempt for two clicks');
  perform public.save_auction_checkout((one->>'payment_id')::uuid, 1, 'cs_live', 'https://checkout.example.test/1');
  two := public.begin_auction_checkout(pg_temp.id('seller'), pg_temp.id('live'), 'listing_fee');
  perform pg_temp.ok(two->>'url' = 'https://checkout.example.test/1', 'open page is reused');
  perform public.release_auction_checkout('cs_live');
  two := public.begin_auction_checkout(pg_temp.id('seller'), pg_temp.id('live'), 'listing_fee');
  perform pg_temp.ok(two->>'attempt' = '2' and two->>'url' is null, 'an expired page starts a new attempt');
end $$;
select pg_temp.ok(pg_temp.pay('live', 4998, 'evt_low') = 'mismatch', 'wrong amount');
select pg_temp.ok(pg_temp.pay('live', 4999, 'evt_usd', 'usd') = 'mismatch', 'wrong currency');
select pg_temp.ok(pg_temp.pay('live', 4998, 'evt_low') = 'duplicate', 'replayed event');
select pg_temp.ok(public.confirm_auction_payment('evt_x', 't', gen_random_uuid(), 's', 'i', 4999, 'eur') = 'unknown', 'unknown payment');
select pg_temp.ok(pg_temp.state('live') = 'awaiting_payment', 'nothing started without the right payment');
select pg_temp.ok(pg_temp.pay('live') = 'paid', 'paid');
select pg_temp.ok(pg_temp.pay('live') = 'duplicate', 'same event twice');
select pg_temp.ok(pg_temp.pay('live', 4999, 'evt_second', 'eur', 'listing_fee', 'pi_other') = 'second_payment', 'a second payment is reported');
select pg_temp.ok(pg_temp.pay('live', 4999, 'evt_second_async', 'eur', 'listing_fee', 'pi_other') = 'duplicate', 'reported once per payment');
select pg_temp.ok((select payment_intent_id = 'pi_livelisting_fee' and status = 'paid' from public.auction_payments
  where auction_id = pg_temp.id('live') and flow = 'listing_fee'), 'the first payment stays');
select pg_temp.ok((select status = 'active' and listing_fee_paid and not is_test and starts_at is not null
  and ends_at = starts_at + interval '7 days' from public.auctions where id = pg_temp.id('live')), 'starts at payment');
select pg_temp.ok((select status::text = 'active' from public.listings where id = pg_temp.id('live')), 'published');
select pg_temp.ok(pg_temp.mails('listing_fee') = 1, 'one receipt');
select public.test_auction_payment(pg_temp.id('seller'), pg_temp.id('silent'), 'listing_fee');
select pg_temp.ok((select status = 'active' and is_test and not listing_fee_paid from public.auctions where id = pg_temp.id('silent')), 'test auction');

-- Unpaid auctions expire, can be retried and a late payment still counts.
select pg_temp.make('unpaid', 'prebid', null, 'seller', 10);
update public.auctions set payment_due_at = now() - interval '1 minute' where id = pg_temp.id('unpaid');
select public.run_auction_jobs();
select pg_temp.ok(pg_temp.state('unpaid') = 'expired', 'unpaid expires');
select public.begin_auction_checkout(pg_temp.id('seller'), pg_temp.id('unpaid'), 'listing_fee');
select pg_temp.ok(pg_temp.state('unpaid') = 'awaiting_payment', 'retry');
update public.auctions set payment_due_at = now() - interval '1 minute' where id = pg_temp.id('unpaid');
select public.run_auction_jobs();
insert into private.publication_holds values (pg_temp.id('seller'), now() + interval '1 day');
select pg_temp.ok(pg_temp.pay('unpaid', 5498) = 'paid', 'late payment is recorded');
select pg_temp.ok(pg_temp.state('unpaid') = 'awaiting_payment', 'publishing on hold');
select public.run_auction_jobs();
select pg_temp.ok(pg_temp.state('unpaid') = 'awaiting_payment', 'paid does not expire');
delete from private.publication_holds where seller_id = pg_temp.id('seller');
select public.run_auction_jobs();
select pg_temp.ok((select status = 'active' and current_phase = 'prebid' and prebid_ends_at = starts_at + interval '10 days'
  and ends_at = prebid_ends_at + interval '2 hours' from public.auctions where id = pg_temp.id('unpaid')), 'starts after the hold');

-- ── Bidding ──────────────────────────────────────────────────────────────────
select pg_temp.fails('select pg_temp.bid(''seller'', ''live'', 1000)', 'Prodajalec%');
select pg_temp.fails('select pg_temp.bid(''fresh'', ''live'', 1000)', 'Najprej potrdite%');
select pg_temp.fails('select pg_temp.bid(''held'', ''live'', 1000)', 'Vaš račun%');
select pg_temp.fails('select public.place_auction_bid(pg_temp.id(''anna''), pg_temp.id(''live''), 1000, false)', 'Potrdite%');
select pg_temp.fails('select pg_temp.bid(''anna'', ''live'', 999.99)', 'Ponudba mora biti vsaj 1000.00 €.');
select pg_temp.bid('anna', 'live', 1000, 1200);
select pg_temp.fails('select pg_temp.bid(''boris'', ''live'', 1049.99)', 'Ponudba mora biti vsaj 1050.00 €.');
select pg_temp.bid('boris', 'live', 1050), pg_temp.bid('boris', 'live', 1300);
select pg_temp.ok(pg_temp.mails('outbid') = 1 and pg_temp.mails('outbid', 'anna') = 1, 'one outbid message');
select pg_temp.ok(pg_temp.mails('threshold', 'anna') = 1 and pg_temp.mails('threshold') = 1, 'one threshold message');
do $$
declare v jsonb := public.auction_view(pg_temp.id('live'), pg_temp.id('anna')); other jsonb := public.auction_view(pg_temp.id('live'));
begin
  perform pg_temp.ok(v #>> '{viewer,is_leading}' = 'false' and v #>> '{viewer,own_bid}' = '1000.00' and v->>'bid_count' = '3', 'own state');
  perform pg_temp.ok(v #>> '{viewer,contact}' is null and other->'viewer' is null, 'no contact before the end');
  perform pg_temp.ok(other #>> '{bids,0,label}' = 'Ponudnik 2' and other->>'minimum_bid' = '1350.00', 'public history');
  perform pg_temp.ok(position(current_setting('qa.boris') in other::text) = 0 and position(current_setting('qa.boris') in v::text) = 0
    and position('Tajni' in v::text) = 0 and position('reserve' in other::text) = 0 and position('winner_id' in other::text) = 0, 'no identities');
end $$;

-- A bid in the last two minutes extends the auction.
update public.auctions set ends_at = clock_timestamp() + interval '1 minute' where id = pg_temp.id('live');
select pg_temp.bid('anna', 'live', 1350);
select pg_temp.ok((select anti_snip_extensions = 1 and ends_at > clock_timestamp() + interval '2 minutes' from public.auctions where id = pg_temp.id('live')), 'extended');

-- Sealed bids: the page never says how high or how many.
select pg_temp.bid('anna', 'silent', 4000), pg_temp.bid('boris', 'silent', 6000), pg_temp.bid('anna', 'silent', 6000);
do $$
declare v jsonb := public.auction_view(pg_temp.id('silent'), pg_temp.id('anna')); s jsonb := public.auction_view(pg_temp.id('silent'), pg_temp.id('seller'));
begin
  perform pg_temp.ok(v->>'current_bid' is null and v->>'bid_count' is null and v->'bids' = '[]' and v #>> '{viewer,is_leading}' is null
    and v #>> '{viewer,own_bid}' = '6000.00' and v::text not like '%5000%', 'sealed for bidders');
  perform pg_temp.ok(s #>> '{viewer,bid_count}' = '3' and s #>> '{viewer,reserve_price}' = '5000.00' and s::text not like '%6000%', 'sealed for the seller');
end $$;
select pg_temp.ok((select current_bid = 1000 and current_bidder is null from public.auctions where id = pg_temp.id('silent')), 'nothing on the row');
select pg_temp.ok(pg_temp.mails('outbid') = 2, 'sealed bids do not announce themselves');

-- What a visitor and another user can read from the tables.
set local role anon;
select pg_temp.fails(format('select %s from public.auctions', c), '42501') from unnest(array['*', 'reserve_price', 'current_bidder', 'winner_id', 'final_price', 'buyer_premium', 'listing_fee', 'payment_due_at']) c;
select pg_temp.fails('select id from public.bids', '42501');
select pg_temp.fails('select id from public.auction_payments', '42501');
select pg_temp.ok((select count(*) from public.auctions where id in (pg_temp.id('live'), pg_temp.id('silent'))) = 2, 'public rows');
reset role;
select pg_temp.act('anna');
set local role authenticated;
select pg_temp.fails('select reserve_price from public.auctions', '42501');
select pg_temp.fails('select checkout_url from public.auction_payments', '42501');
select pg_temp.fails('select * from private.auction_signatures', '42501');
select pg_temp.ok((select count(*) = 4 and bool_and(bidder_id = auth.uid()) from public.bids), 'own bids only');
select pg_temp.ok((select count(*) from public.auction_payments) = 0, 'no foreign payments');
reset role;

-- The seller cannot change or delete a running auction.
select pg_temp.act('seller');
set local role authenticated;
select pg_temp.fails('update public.listings set title = ''Something else now'' where id = pg_temp.id(''live'')', '%');
select pg_temp.fails('update public.listings set status = ''sold'' where id = pg_temp.id(''live'')', '%');
select pg_temp.fails('delete from public.listings where id = pg_temp.id(''live'')', 'Oglasa z dražbo%');
reset role;
select set_config('request.jwt.claims', '', true);
select pg_temp.fails('select public.cancel_auction(pg_temp.id(''seller''), pg_temp.id(''live''))', 'Dražbe s ponudbami%');
select pg_temp.fails('select public.cancel_auction(pg_temp.id(''anna''), pg_temp.id(''live''))', 'Dražba ne obstaja.');

-- ── Reminders ────────────────────────────────────────────────────────────────
update private.auction_participants set created_at = now() - interval '3 days';
update public.auctions set ends_at = clock_timestamp() + interval '20 hours' where id = pg_temp.id('live');
select public.run_auction_jobs(), public.run_auction_jobs();
select pg_temp.ok(pg_temp.mails('ending') = 2, '24 hours once each');
update public.auctions set ends_at = clock_timestamp() + interval '50 minutes' where id = pg_temp.id('live');
select public.run_auction_jobs(), public.run_auction_jobs();
select pg_temp.ok(pg_temp.mails('ending') = 4, '1 hour once each');

-- ── Ending ───────────────────────────────────────────────────────────────────
update public.auctions set ends_at = clock_timestamp() where id in (pg_temp.id('live'), pg_temp.id('silent'));
select pg_temp.fails('select pg_temp.bid(''boris'', ''live'', 9000)', 'Dražba je zaključena.');
select pg_temp.ok(public.run_auction_jobs() @> '{"closed":2,"failed":0}', 'closed two');
select pg_temp.ok(public.run_auction_jobs() @> '{"closed":0}', 'closed once');
select pg_temp.ok((select sold and final_price = 1350 and winner_id = pg_temp.id('anna') and buyer_premium = 40.5 from public.auctions where id = pg_temp.id('live')), 'winner');
select pg_temp.ok((select sold and final_price = 6000 and winner_id = pg_temp.id('boris') from public.auctions where id = pg_temp.id('silent')), 'the earlier of two equal sealed bids wins');
select pg_temp.ok((select bool_and(status = 'sold') from public.listings where id in (pg_temp.id('live'), pg_temp.id('silent'))), 'listings sold');
select pg_temp.ok((select count(*) = 6 and bool_and(image is null) from private.auction_signatures where auction_id in (pg_temp.id('live'), pg_temp.id('silent'))), 'signature images removed');
select pg_temp.ok(pg_temp.mails('winner') = 2 and pg_temp.mails('sold') = 2 and pg_temp.mails('unsold') = 0, 'result messages');
do $$
declare w jsonb := public.auction_view(pg_temp.id('live'), pg_temp.id('anna')); s jsonb := public.auction_view(pg_temp.id('live'), pg_temp.id('seller'));
  l jsonb := public.auction_view(pg_temp.id('live'), pg_temp.id('boris')); hidden jsonb := public.auction_view(pg_temp.id('silent'), pg_temp.id('anna'));
begin
  perform pg_temp.ok(w #>> '{viewer,contact,phone}' = '+38640999888' and w #>> '{viewer,payment,amount}' = '40.50' and w #>> '{viewer,payment,status}' = 'pending', 'winner view');
  perform pg_temp.ok(s #>> '{viewer,contact,name}' = 'Anna Kupec' and s #>> '{viewer,contact,phone}' = '+38640111222', 'seller view');
  perform pg_temp.ok(l #>> '{viewer,contact}' is null and l::text not like '%40111222%' and l::text not like '%40999888%' and l::text not like '%Anna%', 'others get no contact');
  perform pg_temp.ok(hidden->>'final_price' is null and hidden->>'sold' = 'true', 'sealed price stays private');
end $$;
select pg_temp.fails('select public.begin_auction_checkout(pg_temp.id(''boris''), pg_temp.id(''live''), ''premium_only'')', 'Plačilo ne obstaja.');
select pg_temp.ok(pg_temp.pay('live', 135000, 'evt_price', 'eur', 'premium_only') = 'mismatch', 'the vehicle price is never accepted');
select pg_temp.ok(pg_temp.pay('live', 4050, 'evt_premium', 'eur', 'premium_only') = 'paid', 'premium');
select pg_temp.fails('select public.begin_auction_checkout(pg_temp.id(''anna''), pg_temp.id(''live''), ''premium_only'')', 'To plačilo je že zaključeno.');
select public.refund_auction_payment('evt_refund', 'pi_livepremium_only');
select pg_temp.ok((select status = 'refunded' from public.auction_payments where auction_id = pg_temp.id('live') and flow = 'premium_only'), 'refund');
select pg_temp.ok(pg_temp.pay('live', 4050, 'evt_premium_async', 'eur', 'premium_only') = 'duplicate', 'a refunded payment is not taken again');
select pg_temp.ok(pg_temp.pay('live', 4050, 'evt_premium_late', 'eur', 'premium_only', 'pi_premium_late') = 'late_payment', 'paid after the refund');

-- Money that arrives when there is nothing left to pay for.
select pg_temp.make('late', 'live'), pg_temp.make('tested', 'live');
select public.begin_auction_checkout(pg_temp.id('seller'), pg_temp.id('late'), 'listing_fee');
select public.cancel_auction(pg_temp.id('seller'), pg_temp.id('late'));
select public.test_auction_payment(pg_temp.id('seller'), pg_temp.id('tested'), 'listing_fee');
select pg_temp.ok(pg_temp.pay('late') = 'late_payment' and pg_temp.pay('tested') = 'late_payment', 'late payments');
select pg_temp.ok(pg_temp.pay('late', 4999, 'evt_late_async') = 'duplicate', 'a late payment is reported once');
select pg_temp.ok(pg_temp.state('late') = 'cancelled' and pg_temp.state('tested') = 'active'
  and (select status::text <> 'active' from public.listings where id = pg_temp.id('late')), 'nothing starts or changes');
select pg_temp.ok((select bool_and(payment_intent_id is null) and array_agg(status order by status) = array['cancelled','test']
  from public.auction_payments where auction_id in (pg_temp.id('late'), pg_temp.id('tested'))), 'not recorded as paid');
select pg_temp.ok(not exists (select from private.auction_outbox where auction_id = pg_temp.id('late') and kind = 'listing_fee'), 'no receipt');
select pg_temp.ok((select count(*) = 1 from private.audit_log where action = 'auction.payment_problem' and target_id = pg_temp.id('late')
  and metadata @> '{"result":"late_payment","intent":"pi_latelisting_fee","amount_cents":4999,"needs_refund":true}'), 'late payment audited');

-- Reserve not reached.
select pg_temp.make('unsold', 'silent', 9000);
select public.test_auction_payment(pg_temp.id('seller'), pg_temp.id('unsold'), 'listing_fee'), pg_temp.bid('anna', 'unsold', 8999);
update public.auctions set ends_at = clock_timestamp() where id = pg_temp.id('unsold');
select public.run_auction_jobs();
select pg_temp.ok((select status = 'ended' and sold = false and winner_id is null and final_price is null from public.auctions where id = pg_temp.id('unsold')), 'below reserve');
select pg_temp.ok((select status::text = 'expired' from public.listings where id = pg_temp.id('unsold')) and pg_temp.mails('unsold') = 1, 'unsold listing');
select pg_temp.ok(not exists (select from public.auction_payments where auction_id = pg_temp.id('unsold') and flow = 'premium_only'), 'no premium');

-- Pre-bidding turns live by the clock, even if the job is late.
select pg_temp.bid('anna', 'unpaid', 1000);
update public.auctions set prebid_ends_at = clock_timestamp() - interval '119 minutes', ends_at = clock_timestamp() + interval '1 minute' where id = pg_temp.id('unpaid');
select pg_temp.ok(pg_temp.bid('boris', 'unpaid', 1050) @> '{"current_phase":"live","anti_snip_extensions":1}', 'live phase');

-- ── E-mail queue ─────────────────────────────────────────────────────────────
update private.auction_outbox set status = 'sent' where kind <> 'winner';
do $$
declare first jsonb := public.claim_auction_mail(10); item jsonb := first->0; n integer;
begin
  perform pg_temp.ok(jsonb_array_length(first) = 2 and first->0->>'recipient' like '%@example.invalid', 'claimed');
  perform pg_temp.ok(public.claim_auction_mail(10) = '[]', 'not claimed twice');
  perform pg_temp.ok(not public.finish_auction_mail((item->>'id')::bigint, gen_random_uuid(), 'sent'), 'foreign ticket');
  perform pg_temp.ok(public.finish_auction_mail((item->>'id')::bigint, (item->>'ticket')::uuid, 'sent'), 'finished');
  -- The other one gets no answer.
  update private.auction_outbox set next_attempt_at = now() - interval '1 second' where status = 'sending';
  perform pg_temp.ok(public.claim_auction_mail(10) = '[]', 'unclear is not repeated');
  perform pg_temp.ok(exists (select from private.auction_outbox where status = 'uncertain'), 'unclear is marked');
  update private.auction_outbox set status = 'pending', attempts = 0, next_attempt_at = now() where status = 'uncertain';
  for n in 1..5 loop
    item := public.claim_auction_mail(10)->0;
    perform public.finish_auction_mail((item->>'id')::bigint, (item->>'ticket')::uuid, 'retry');
    update private.auction_outbox set next_attempt_at = now() where status = 'pending';
  end loop;
  perform pg_temp.ok(public.claim_auction_mail(10) = '[]' and exists (select from private.auction_outbox where status = 'failed' and attempts = 5), 'five attempts');
end $$;

-- ── Alerts ───────────────────────────────────────────────────────────────────
select pg_temp.fails('select public.set_auction_alert(pg_temp.id(''fresh''), ''avto'', true)', 'Najprej potrdite%');
select public.set_auction_alert(pg_temp.id('anna'), 'avto', true, 'avto'), public.set_auction_alert(pg_temp.id('boris'), 'avto', true, 'moto');
update private.auction_alerts set last_digest_at = now() - interval '2 days';
select public.run_auction_jobs(), public.run_auction_jobs();
select pg_temp.ok(pg_temp.mails('digest') = 1 and pg_temp.mails('digest', 'anna') = 1, 'daily digest');
select pg_temp.ok((public.claim_auction_mail(10) @> '[{"kind":"digest"}]'), 'digest can be sent');
select pg_temp.ok(public.stop_auction_alert((select token from private.auction_alerts where user_id = pg_temp.id('anna'))), 'unsubscribe');
select pg_temp.ok(public.get_auction_alert(pg_temp.id('anna'), 'avto') = '{"active":false}', 'unsubscribed');

-- ── Administration ───────────────────────────────────────────────────────────
select pg_temp.make('removed', 'live');
select public.test_auction_payment(pg_temp.id('seller'), pg_temp.id('removed'), 'listing_fee'), pg_temp.bid('anna', 'removed', 1000);
select pg_temp.act('admin');
set local role authenticated;
select pg_temp.fails('select public.admin_auctions()', '42501');
select pg_temp.fails('select public.admin_close_auction(pg_temp.id(''unpaid''))', '42501');
select pg_temp.act('admin', 'aal2');
select pg_temp.ok(jsonb_array_length(public.admin_auctions()) >= 5, 'admin list');
select pg_temp.ok((select jsonb_object_agg(x->>'id', x->'refunds_due') @> jsonb_build_object(
    pg_temp.id('late'), '[{"intent":"pi_latelisting_fee","amount":49.99,"reason":"late_payment"}]'::jsonb,
    pg_temp.id('live'), '[{"intent":"pi_other","reason":"second_payment"},{"intent":"pi_premium_late","amount":40.5}]'::jsonb,
    pg_temp.id('unsold'), '[]'::jsonb) from jsonb_array_elements(public.admin_auctions()) x), 'administrators see what to refund');
select pg_temp.fails('select public.admin_cancel_auction(pg_temp.id(''unpaid''), ''x'')', 'Vpišite razlog%');
select public.admin_close_auction(pg_temp.id('unpaid'));
update public.listings set status = 'removed' where id = pg_temp.id('removed');
reset role;
select set_config('request.jwt.claims', '', true);
select pg_temp.ok((select status = 'ended' and winner_id = pg_temp.id('boris') from public.auctions where id = pg_temp.id('unpaid')), 'closed by an administrator');
select pg_temp.ok(pg_temp.state('removed') = 'cancelled' and pg_temp.mails('cancelled', 'anna') = 1, 'removed listing stops the auction');
select pg_temp.ok((select status::text = 'removed' from public.listings where id = pg_temp.id('removed')), 'listing stays removed');
select pg_temp.ok(exists (select from private.audit_log where action = 'auction.admin_close' and actor_id = pg_temp.id('admin')), 'audited');
-- Refunding it in Stripe clears the note and leaves the real payment alone.
select public.refund_auction_payment('evt_refund_other', 'pi_other');
select pg_temp.ok((select status = 'paid' from public.auction_payments where auction_id = pg_temp.id('live') and flow = 'listing_fee')
  and (select refunded_at is not null from private.stripe_events where id = 'evt_second'), 'the extra payment was returned');
rollback;
select 'auction settlement ok';

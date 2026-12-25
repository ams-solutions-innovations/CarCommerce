-- Behaviour of 20261224120000_personal_data_export.sql. Rolls everything back.
begin;
select set_config('qa.' || x, gen_random_uuid()::text, true) from unnest(array['ana','bor','cene','auction','ad']) x;
insert into auth.users(id, email, email_confirmed_at)
  select current_setting('qa.' || x)::uuid, x || '-' || gen_random_uuid()::text || '@example.invalid', now() from unnest(array['ana','bor','cene']) x;

create function pg_temp.id(name text) returns uuid language sql as $$ select current_setting('qa.' || name)::uuid $$;
create function pg_temp.act(who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', current_setting('qa.' || who), 'role', 'authenticated', 'aal', 'aal1')::text, true),
    set_config('request.jwt.claim.sub', current_setting('qa.' || who), true);
$$;
create function pg_temp.ok(condition boolean, label text) returns void language plpgsql as $$
begin if condition is not true then raise exception 'Failed: %', label; end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Ana sells at a sealed-bid auction, Bor bids above her hidden minimum price, wins and owes the premium.
select public.create_auction(pg_temp.id('ana'), pg_temp.id('auction'),
  jsonb_build_object('platform', 'avto', 'title', 'QA auction export', 'description', 'Description long enough for the guard.',
    'brand', 'QA', 'model', 'Model', 'year', 2020, 'images', '[]'::jsonb,
    'data', '{"category":"avto","contact":{"name":"Ana Skrita","phone":"+38640999888","showPhone":true}}'::jsonb),
  '{"type":"silent","startPrice":1000,"reservePrice":1200,"durationDays":7,"cashAllowed":true,"fee":49.99,"signature":{"type":"drawn","image":"data:image/png;base64,QU5B"}}');
select public.confirm_auction_payment('evt_export', 'checkout.session.completed',
  (select id from public.auction_payments where auction_id = pg_temp.id('auction')), 'cs_export', 'pi_export', 4999, 'eur');
select public.place_auction_bid(pg_temp.id('bor'), pg_temp.id('auction'), 1300, true, '{"type":"drawn","image":"data:image/png;base64,Qk9S"}', true, null);
-- The image of a signature is deleted when the auction ends.
select pg_temp.act('bor');
select pg_temp.ok(public.my_data_export() #>> '{auctionSignatures,0,image}' = 'data:image/png;base64,Qk9S', 'own signature image');
update public.auctions set ends_at = clock_timestamp() - interval '1 second' where id = pg_temp.id('auction');
select public.run_auction_jobs();

-- An ordinary listing with a visible telephone, a report, a rating and the smaller records.
insert into public.listings(id, owner_id, platform, title, description, brand, model, year, price, images, data)
values (pg_temp.id('ad'), pg_temp.id('ana'), 'avto', 'QA export listing', 'Description long enough for the publication guard.', 'QA', 'Model', 2020, 100, '[]',
  '{"contact":{"name":"Ana","phone":"+38631222333","showPhone":true}}');
insert into private.contacts(buyer, seller) values (pg_temp.id('bor'), pg_temp.id('ana'));
insert into private.seller_scores(buyer, seller, stars, appeal, appealed_at) values (pg_temp.id('bor'), pg_temp.id('ana'), 2, 'Ocena ni poštena.', now());
insert into public.service_records(vin, mechanic_id, data) values ('QA000000000000001', pg_temp.id('ana'), '{"mileage":1000}');
insert into public.taxonomy_proposals(author_id, payload) values (pg_temp.id('ana'), '{"type":"make","value":"QA"}');
insert into private.publication_holds values (pg_temp.id('ana'), now() + interval '1 day');
insert into private.auction_alerts(user_id, platform, interest) values (pg_temp.id('bor'), 'avto', 'QA');
select pg_temp.act('bor');
set local role authenticated;
insert into public.reports(reporter_id, target_type, target_id, reason, status, note)
  values (auth.uid(), 'listing', pg_temp.id('ad'), 'spam', 'open', 'Opomba prijavitelja');

-- The buyer sees the auction they won, but nothing private about the seller.
do $$ declare mine jsonb := public.my_data_export(); begin
  perform pg_temp.ok(jsonb_array_length(mine->'auctions') = 1 and mine #>> '{auctions,0,role}' = 'winner'
    and mine #>> '{auctions,0,final_price}' = '1300.00' and mine #> '{auctions,0,reserve_price}' = 'null'::jsonb, 'won auction');
  perform pg_temp.ok(jsonb_array_length(mine->'bids') = 1 and mine #>> '{bids,0,amount}' = '1300.00', 'own bid');
  perform pg_temp.ok(jsonb_array_length(mine->'auctionPayments') = 1 and mine #>> '{auctionPayments,0,flow}' = 'premium_only', 'own payment');
  perform pg_temp.ok(jsonb_array_length(mine->'auctionSignatures') = 1 and mine #>> '{auctionSignatures,0,type}' = 'drawn'
    and mine #>> '{auctionSignatures,0,signed_at}' is not null, 'own signature');
  perform pg_temp.ok(mine #>> '{auctionParticipation,0,bidder_number}' = '1', 'bidder number');
  perform pg_temp.ok(mine #>> '{auctionAlerts,0,interest}' = 'QA' and not (mine #> '{auctionAlerts,0}') ? 'token', 'alert without its secret');
  perform pg_temp.ok(mine #>> '{reports,0,note}' = 'Opomba prijavitelja' and not (mine #> '{reports,0}') ?| array['decided_by', 'seller_id', 'signals'], 'own report');
  perform pg_temp.ok(mine #>> '{sellerRatings,0,direction}' = 'given' and mine #> '{sellerRatings,0,appeal}' = 'null'::jsonb, 'given rating');
  perform pg_temp.ok(mine #>> '{contactedSellers,0,seller_id}' = current_setting('qa.ana'), 'contacted seller');
  perform pg_temp.ok(mine::text !~ 'Ana Skrita|40999888|31222333|QU5B|Ocena ni|1200.00', 'nothing private about the seller');
end $$;

select pg_temp.act('ana');
do $$ declare mine jsonb := public.my_data_export(); begin
  perform pg_temp.ok(mine #>> '{auctions,0,role}' = 'seller' and mine #>> '{auctions,0,contact_phone}' = '+38640999888'
    and mine #>> '{auctions,0,reserve_price}' = '1200.00', 'own auction');
  perform pg_temp.ok(jsonb_array_length(mine->'auctionPayments') = 1 and mine #>> '{auctionPayments,0,flow}' = 'listing_fee', 'own fee');
  perform pg_temp.ok(mine->'listingContacts' @> '[{"shown_to_buyers":true,"contact":{"phone":"+38631222333"}}]', 'listing contact');
  perform pg_temp.ok(mine #>> '{serviceRecords,0,vin}' = 'QA000000000000001' and mine #>> '{catalogProposals,0,payload,value}' = 'QA', 'own entries');
  perform pg_temp.ok(mine #>> '{sellerRatings,0,direction}' = 'received' and mine #>> '{sellerRatings,0,appeal}' = 'Ocena ni poštena.'
    and mine #> '{sellerRatings,0,seller_id}' = 'null'::jsonb, 'received rating');
  perform pg_temp.ok(mine #>> '{sellerStatus,publishing_paused_until}' is not null, 'publishing limit');
  perform pg_temp.ok(mine->'bids' = '[]' and mine->'reports' = '[]' and mine->'contactedSellers' = '[]', 'no records of the buyer');
  perform pg_temp.ok(mine::text !~ (current_setting('qa.bor') || '|Qk9S|Opomba'), 'nothing about the buyer');
end $$;

-- Someone without any of this gets empty lists; a visitor gets nothing.
select pg_temp.act('cene');
do $$ declare mine jsonb := public.my_data_export(); begin
  perform pg_temp.ok((select bool_and(value = '[]') from jsonb_each(mine - 'sellerStatus')) and mine #> '{sellerStatus,identity_verified_at}' = 'null'::jsonb, 'empty export');
end $$;
reset role;
select set_config('request.jwt.claims', '{}', true), set_config('request.jwt.claim.sub', '', true);
select pg_temp.ok(public.my_data_export() is null, 'nobody signed in');
set local role anon;
do $$ begin
  begin perform public.my_data_export(); exception when insufficient_privilege then return; end;
  raise exception 'Failed: visitors cannot call the export';
end $$;
reset role;
rollback;
select 'personal data export ok';

-- Run ONLY against the explicitly identified development project, via a
-- privileged connection. All test users and rows exist only in this transaction.
begin;
select set_config('test.owner', gen_random_uuid()::text, true),
       set_config('test.buyer', gen_random_uuid()::text, true),
       set_config('test.admin', gen_random_uuid()::text, true),
       set_config('test.auction', gen_random_uuid()::text, true);
insert into auth.users(id, email)
select value::uuid, value || '@example.invalid'
from unnest(array[current_setting('test.owner'), current_setting('test.buyer'), current_setting('test.admin')]) as value;
update public.profiles set is_admin = true where id = current_setting('test.admin')::uuid;
insert into public.auctions(id, seller_id, platform, starting_bid, current_bid, status, ends_at, auction_type)
values (current_setting('test.auction')::uuid, current_setting('test.owner')::uuid, 'avto', 100, 100, 'active', clock_timestamp() + interval '1 hour', 'live');

set local role authenticated;
do $$
declare
  a uuid := current_setting('test.auction')::uuid;
  owner_id uuid := current_setting('test.owner')::uuid;
  buyer_id uuid := current_setting('test.buyer')::uuid;
  admin_id uuid := current_setting('test.admin')::uuid;
  denied boolean;
  affected integer;
  result public.auctions;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', buyer_id, 'role', 'authenticated')::text, true);
  denied := false;
  begin
    insert into public.bids(auction_id,bidder_id,amount) values(a,buyer_id,100);
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'Direct bid insert unexpectedly allowed'; end if;

  denied := false;
  begin
    update public.profiles set is_admin = true where id = buyer_id;
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'Profile admin field unexpectedly writable'; end if;

  update public.profiles set display_name = 'Unauthorized change' where id = owner_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Another user profile was writable'; end if;

  update public.profiles set display_name = 'Own test profile' where id = buyer_id;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Own profile was not writable'; end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', owner_id, 'role', 'authenticated')::text, true);
  denied := false;
  begin
    perform public.place_bid(a, 100);
  exception when others then denied := true;
  end;
  if not denied then raise exception 'Seller unexpectedly bid on own auction'; end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', buyer_id, 'role', 'authenticated')::text, true);
  result := public.place_bid(a, 100);
  if result.current_bid <> 100 or result.current_bidder <> buyer_id then raise exception 'First bid not recorded correctly'; end if;
  denied := false;
  begin
    perform public.place_bid(a, 149);
  exception when others then denied := true;
  end;
  if not denied then raise exception 'Low bid unexpectedly accepted'; end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  if not public.is_admin() then raise exception 'Admin check failed'; end if;
  select count(*) into affected from public.profiles where id = owner_id;
  if affected <> 1 then raise exception 'Admin cannot read other profiles'; end if;
end;
$$;
reset role;
rollback;

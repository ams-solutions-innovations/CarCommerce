begin;
select set_config('test.seller', gen_random_uuid()::text, true);
insert into auth.users(id,email) values (current_setting('test.seller')::uuid,current_setting('test.seller') || '@example.invalid');
set local role authenticated;
do $$
declare seller uuid := current_setting('test.seller')::uuid; ad uuid := gen_random_uuid();
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub',seller,'role','authenticated')::text,true);
  if has_function_privilege('authenticated','public.place_bid(uuid,numeric)','EXECUTE')
    or has_table_privilege('authenticated','public.auctions','INSERT')
    or has_table_privilege('authenticated','public.bids','INSERT') then raise exception 'auction privilege'; end if;
  insert into public.listings(id,owner_id,platform,title,description,brand,model)
  values(ad,seller,'avto','TEST standard','Synthetic standard listing for the pilot limits test.','Test','Roadster');
  update public.listings set price=12500 where id=ad;
  if not found then raise exception 'normal edit failed'; end if;
  begin
    update public.listings set promotion='{"tier":"sponsored"}' where id=ad;
    raise exception 'promotion not blocked';
  exception when insufficient_privilege then null; end;
  begin
    update public.listings set data='{"isPremium":true}' where id=ad;
    raise exception 'legacy promotion not blocked';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.listings(owner_id,platform,title,description,brand,model,data)
    values(seller,'navtika','TEST blocked','Synthetic auction listing for the pilot limits test.','Test','Roadster','{"entryType":"auction"}');
    raise exception 'auction listing not blocked';
  exception when insufficient_privilege then null; end;
end; $$;
rollback;

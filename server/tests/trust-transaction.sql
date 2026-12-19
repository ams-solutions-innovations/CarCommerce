-- Run in an isolated development database. The fixture never commits.
begin;
select set_config('qa.seller',gen_random_uuid()::text,true),
 set_config('qa.buyer',gen_random_uuid()::text,true),
 set_config('qa.mod',gen_random_uuid()::text,true),
 set_config('qa.admin',gen_random_uuid()::text,true),
 set_config('qa.avto',gen_random_uuid()::text,true),
 set_config('qa.navtika',gen_random_uuid()::text,true);
insert into auth.users(id,email)
 select current_setting('qa.'||x)::uuid,gen_random_uuid()::text||'@example.invalid'
 from unnest(array['seller','buyer','mod','admin']) x;
update public.profiles set is_admin=true where id=current_setting('qa.admin')::uuid;
update public.profiles set prefs='{"role":"moderator"}' where id=current_setting('qa.mod')::uuid;
update auth.users set email_confirmed_at=now() where id in (current_setting('qa.seller')::uuid,current_setting('qa.buyer')::uuid,current_setting('qa.admin')::uuid);
do $$
declare s uuid:=current_setting('qa.seller'); b uuid:=current_setting('qa.buyer');
 a uuid:=current_setting('qa.admin'); l uuid:=current_setting('qa.avto'); peer uuid; k uuid;
begin
 insert into public.listings(id,owner_id,platform,title,brand,model,year,price,images)
 values(l,s,'avto','QA listing','QA',l::text,2020,100,'["https://example.invalid/a.webp"]');
 for i in 1..5 loop
   peer:=gen_random_uuid();
   insert into auth.users(id,email) values(peer,peer::text||'@example.invalid');
   insert into public.listings(owner_id,platform,title,brand,model,year,price,images)
   values(peer,'avto','QA peer','QA',l::text,2020,10000,'["https://example.invalid/a.webp"]');
   update public.listings set price=101+i where id=l;
   if (i=5) is distinct from exists(select from public.reports where listing_id=l and signals::text like '%Nizka cena%')
   then raise exception 'price sample %',i; end if;
 end loop;
 if not exists(select from public.reports where listing_id=l and 'duplicate_photo'=any(signals)) then raise exception 'duplicate'; end if;
 if not exists(select from public.claim_digest()) or exists(select from public.claim_digest()) then raise exception 'digest'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 begin
  perform public.rate_seller(l,5);
  raise exception 'unearned';
 exception when insufficient_privilege then null; end;
 perform public.record_contact(b,s);
 perform public.rate_seller(l,3);
 begin
  perform public.rate_seller(l,4);
  raise exception 'duplicate';
 exception when unique_violation then null; end;
 perform set_config('request.jwt.claim.sub',s::text,true);
 select case_id into strict k from public.score_cases();
 perform public.score_action(k,'QA appeal reason');
 perform set_config('request.jwt.claim.sub',a::text,true);
 if public.is_admin() then raise exception 'aal1'; end if;
 begin
  perform public.verify_seller(s,true,'QA identity check');
  raise exception 'aal1 grant';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 perform public.verify_seller(s,true,'QA identity check');
 if not (public.seller_summary(l)->>'identity')::boolean then raise exception 'badge'; end if;
 perform public.verify_seller(s,false,'QA revoke check');
 perform public.score_action(k,'QA decision rationale',true);
 if public.seller_summary(l)->>'count'<>'0' or public.seller_summary(l)->>'identity'<>'false' then raise exception 'summary'; end if;
end $$;
select 'trust passed' as result;
rollback;

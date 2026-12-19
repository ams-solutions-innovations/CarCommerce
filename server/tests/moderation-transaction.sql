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
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.seller'),true);
insert into public.listings(id,owner_id,platform,title,description) values
 (current_setting('qa.avto')::uuid,auth.uid(),'avto','QA avtomobil','Ohranjen avtomobil, ogled po dogovoru v Ljubljani.'),
 (current_setting('qa.navtika')::uuid,auth.uid(),'navtika','QA plovilo','Plačilo vnaprej preko Western Union, pošlji SMS kodo.');
do $$ begin
  if exists(select from public.reports) then raise exception 'seller sees cases'; end if;
  begin
    insert into public.reports(reporter_id,target_type,target_id,reason)
    values(auth.uid(),'user',current_setting('qa.avto')::uuid,'scam');
    raise exception 'self report';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('qa.buyer'),true);
insert into public.reports(reporter_id,target_type,target_id,reason,note) values
 (auth.uid(),'listing',current_setting('qa.avto')::uuid,'spam','Napačni podatki v oglasu.'),
 (auth.uid(),'user',current_setting('qa.navtika')::uuid,'scam','Zahteva nakazilo vnaprej.');
do $$ begin
 if exists(select from public.reports) then raise exception 'buyer sees cases'; end if;
 update public.reports set status='resolved' where status='open';
 if found then raise exception 'buyer decided'; end if;
 begin
   insert into public.reports(reporter_id,target_type,target_id,reason)
   values(auth.uid(),'user',current_setting('qa.avto')::uuid,'scam');
   raise exception 'duplicate seller';
 exception when unique_violation then null; end;
 begin
   insert into public.reports(reporter_id,target_type,target_id,reason,automatic)
   values(auth.uid(),'listing',current_setting('qa.avto')::uuid,'risk',true);
   raise exception 'forged signal';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('qa.mod'),true);
do $$ begin
 if exists(select from public.reports) then raise exception 'aal1 staff sees cases'; end if;
end $$;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
do $$ begin
 if (select count(*) from public.reports where seller_id=current_setting('qa.seller')::uuid)<>3
 or not exists(select from public.reports where listing_id=current_setting('qa.navtika')::uuid
   and automatic and signals @> array['advance','payment','credentials']) then raise exception 'queue wrong'; end if;
 begin
   update public.reports set status='resolved' where target_id=current_setting('qa.seller')::uuid;
   raise exception 'moderator restricted seller';
 exception when insufficient_privilege then null; end;
 update public.reports set status='resolved' where target_id=current_setting('qa.avto')::uuid;
 if not found then raise exception 'removal missing'; end if;
 update public.reports set status='dismissed' where target_id=current_setting('qa.navtika')::uuid;
 if not found then raise exception 'dismissal missing'; end if;
end $$;
select set_config('request.jwt.claim.sub',current_setting('qa.admin'),true);
update public.reports set status='resolved' where target_id=current_setting('qa.seller')::uuid returning status,decided_by;
select set_config('request.jwt.claim.sub',current_setting('qa.seller'),true);
do $$ declare p public.platform_t; begin
 if not exists(select from public.listings where id=current_setting('qa.avto')::uuid and status='removed')
 or not exists(select from public.listings where id=current_setting('qa.navtika')::uuid and status='active') then raise exception 'listing decision'; end if;
 foreach p in array array['avto','navtika']::public.platform_t[] loop
   begin
     insert into public.listings(owner_id,platform,title,description) values(auth.uid(),p,'Začasni test','Primer opisa oglasa za preverjanje začasne omejitve.');
     raise exception 'seller can publish';
   exception when sqlstate 'PT403' then null; end;
 end loop;
end $$;
reset role;
do $$ begin
 if (select count(*) from private.audit_log where actor_id in (current_setting('qa.mod')::uuid,current_setting('qa.admin')::uuid))<>3 then raise exception 'audit missing'; end if;
end $$;
insert into private.staff_invitations
select id,email,now()+interval '1 day' from auth.users where id=current_setting('qa.buyer')::uuid;
update auth.users set invited_at=now() where id=current_setting('qa.buyer')::uuid;
set local role authenticated;
do $$ begin
  if public.accept_staff_invitation() then raise exception 'wrong actor'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('qa.buyer'),true);
  if public.accept_staff_invitation() then raise exception 'unconfirmed'; end if;
end $$;
reset role;
update auth.users set email_confirmed_at=now() where id=current_setting('qa.buyer')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.buyer'),true);
do $$ begin
  if not public.accept_staff_invitation() then raise exception 'invite failed'; end if;
  if public.accept_staff_invitation() then raise exception 'invite reused'; end if;
  if not public.is_admin() then raise exception 'admin missing'; end if;
end $$;
reset role;
select 'moderation passed' as result;
rollback;

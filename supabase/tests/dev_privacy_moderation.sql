-- Development only. No account, report or decision survives this transaction.
begin;
select set_config('test.seller', gen_random_uuid()::text, true),
       set_config('test.buyer', gen_random_uuid()::text, true),
       set_config('test.mod', gen_random_uuid()::text, true),
       set_config('test.ad', gen_random_uuid()::text, true),
       set_config('test.other', gen_random_uuid()::text, true);
insert into auth.users(id,email)
select v::uuid, v || '@example.invalid'
from unnest(array[current_setting('test.seller'),current_setting('test.buyer'),current_setting('test.mod')]) as v;
update public.profiles set prefs='{"role":"moderator"}' where id=current_setting('test.mod')::uuid;

set local role authenticated;
do $$
declare
  seller uuid := current_setting('test.seller')::uuid;
  buyer uuid := current_setting('test.buyer')::uuid;
  moderator uuid := current_setting('test.mod')::uuid;
  ad uuid := current_setting('test.ad')::uuid;
  other_ad uuid := current_setting('test.other')::uuid;
  payload jsonb;
  stamp timestamptz;
  failed boolean := false;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',seller,'role','authenticated')::text,true);
  insert into public.listings(id,owner_id,platform,title,status,data) values
    (ad,seller,'avto','TEST active','active','{"contact":{"name":"Test","showPhone":true,"showEmail":true,"phone":"123","email":"a@example.invalid"},"dealerDetails":{"phone":"123"},"sellerEmail":"a@example.invalid"}'),
    (other_ad,seller,'navtika','TEST no consent','active','{"contact":{"phone":"123","email":"a@example.invalid"},"phone":"123","seller":{"email":"a@example.invalid"}}');
  select data, updated_at into payload,stamp from public.listings where id=ad;
  if payload #>> '{contact,phone}' is distinct from '123' then raise exception 'missing consented phone'; end if;
  update public.profiles set prefs='{"hidePhone":true,"hideEmail":true}' where id=seller;
  if (select updated_at from public.listings where id=ad) is distinct from stamp then raise exception 'privacy changed listing date'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',buyer,'role','authenticated')::text,true);
  if exists(select from public.listings where id in (ad,other_ad) and data::text ~ '123|example.invalid') then
    raise exception 'private contact visible';
  end if;
  begin
    perform count(*) from private.listing_hidden_phone_fields;
    raise exception 'phone archive readable';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.reports(reporter_id,target_type,target_id,reason) values(seller,'listing',ad,'spam');
    raise exception 'forged reporter';
  exception when insufficient_privilege then null;
  end;
  insert into public.reports(reporter_id,target_type,target_id,reason) values
    (buyer,'listing',ad,'spam'),(buyer,'listing',other_ad,'ostalo');
  update public.reports set status='resolved' where target_id=ad;
  if found then raise exception 'buyer moderated a report'; end if;
  if exists(select from public.reports where target_id=ad) then raise exception 'buyer read reports'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',seller,'role','authenticated')::text,true);
  update public.listings set data=jsonb_set(data,'{contact,phone}','"456"') where id=ad;
  if exists(select from public.listings where id=ad and data::text like '%456%') then raise exception 'hidden edit leaked'; end if;
  update public.profiles set prefs='{"hidePhone":false,"hideEmail":false}' where id=seller;
  select data into payload from public.listings where id=ad;
  if payload #>> '{contact,phone}' is distinct from '456' or payload #>> '{contact,email}' is distinct from 'a@example.invalid' then
    raise exception 'consented contact failed to restore';
  end if;
  update public.profiles set prefs='{"hidePhone":true,"hideEmail":true}' where id=seller;
  update public.listings set data='{"contact":{"showPhone":false,"showEmail":false}}' where id=ad;
  update public.profiles set prefs='{}' where id=seller;
  if exists(select from public.listings where id=ad and data::text ~ '123|456|example.invalid') then raise exception 'opt-out lost'; end if;
  update public.listings set status='sold' where id=other_ad;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator,'role','authenticated')::text,true);
  begin
    update public.reports set status='resolved' where target_id=other_ad;
  exception when raise_exception then
    if sqlerrm <> 'Listing was not removed' then raise; end if;
    failed := true;
  end;
  if not failed or not exists(select from public.reports where target_id=other_ad and status='open' and decided_at is null) then
    raise exception 'failed removal closed case';
  end if;
  update public.reports set status='dismissed' where target_id=other_ad;
  update public.reports set status='resolved' where target_id=ad;
  if not found or not exists(select from public.reports where target_id=ad and decided_by=moderator and decided_at is not null) then
    raise exception 'decision missing';
  end if;
  update public.reports set status='dismissed' where target_id=ad;
  if found then raise exception 'closed case was changed'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',seller,'role','authenticated')::text,true);
  update public.listings set status='active' where id=ad;
  if found then raise exception 'seller reopened removed ad'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from private.audit_log where actor_id=current_setting('test.mod')::uuid and action in ('report.remove','report.dismiss')) <> 2
     or not exists(select from private.audit_log a join public.reports r on r.id::text=a.metadata->>'report_id'
          where a.target_id=current_setting('test.ad')::uuid and a.action='report.remove' and r.status='resolved')
     or not exists(select from public.listings where id=current_setting('test.ad')::uuid and status='removed')
     or not exists(select from public.listings where id=current_setting('test.other')::uuid and status='sold') then
    raise exception 'invalid audit trail or listing state';
  end if;
end $$;
select 'privacy and moderation passed' as result;
rollback;

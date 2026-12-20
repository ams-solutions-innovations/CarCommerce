-- Development-only privacy check. All synthetic accounts and rows roll back.
begin;
select set_config('test.seller', gen_random_uuid()::text, true),
       set_config('test.other', gen_random_uuid()::text, true),
       set_config('test.listing', gen_random_uuid()::text, true);
insert into auth.users(id,email)
select value::uuid, value || '@example.invalid'
from unnest(array[current_setting('test.seller'),current_setting('test.other')]) as value;
update public.profiles set prefs = coalesce(prefs,'{}'::jsonb) || '{"hideEmail":true}'::jsonb
where id = current_setting('test.seller')::uuid;
insert into public.listings(id,owner_id,platform,title,status,data,updated_at)
values (current_setting('test.listing')::uuid,current_setting('test.seller')::uuid,'avto','Privacy test','active',
        '{"contact":{"name":"Test","showEmail":true,"email":"hidden@example.invalid"},"contactEmail":"other@example.invalid"}'::jsonb,'2020-01-01T00:00:00Z');

set local role anon;
do $$
declare payload jsonb;
begin
  select data into payload from public.listings where id=current_setting('test.listing')::uuid;
  if payload is null or payload #> '{contact,email}' is not null or payload ? 'contactEmail' then
    raise exception 'Anonymous listing read exposed a hidden email';
  end if;
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  seller_id uuid := current_setting('test.seller')::uuid;
  listing_id uuid := current_setting('test.listing')::uuid;
  payload jsonb;
  stamp timestamptz;
  denied boolean := false;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub',seller_id,'role','authenticated')::text, true);
  begin
    perform count(*) from private.listing_hidden_email_fields;
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'Hidden email backup is accessible to authenticated users'; end if;
  select updated_at into stamp from public.listings where id=listing_id;

  update public.profiles set prefs = prefs || '{"hideEmail":false}'::jsonb where id=seller_id;
  select data into payload from public.listings where id=listing_id;
  if payload is null or payload::text like '%@example.invalid%' then
    raise exception 'Unhiding exposed a contact in listing JSON';
  end if;
  if (select updated_at from public.listings where id=listing_id) is distinct from stamp then
    raise exception 'Privacy-only update modified listing timestamp';
  end if;
  if has_table_privilege('authenticated','public.listing_contact_vault','SELECT')
     or has_table_privilege('anon','public.listing_contact_vault','SELECT') then
    raise exception 'Contact vault accessible to a public client';
  end if;
end;
$$;
reset role;
do $$
begin
  if not exists (select from public.listing_contact_vault
                 where listing_id=current_setting('test.listing')::uuid
                   and owner_id=current_setting('test.seller')::uuid and email='hidden@example.invalid') then
    raise exception 'Opted-in email missing from contact vault';
  end if;
end;
$$;
set local role authenticated;
do $$
declare
  seller_id uuid := current_setting('test.seller')::uuid;
  listing_id uuid := current_setting('test.listing')::uuid;
  payload jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub',seller_id,'role','authenticated')::text, true);
  update public.profiles set prefs = prefs || '{"hideEmail":true}'::jsonb where id=seller_id;
  update public.listings set data = jsonb_set(data,'{contact,email}','"new@example.invalid"'::jsonb,true) where id=listing_id;
  select data into payload from public.listings where id=listing_id;
  if payload #> '{contact,email}' is not null or payload ? 'contactEmail' then raise exception 'Updated hidden email leaked'; end if;
  update public.profiles set prefs = prefs || '{"hideEmail":false}'::jsonb where id=seller_id;
  select data into payload from public.listings where id=listing_id;
  if payload is null or payload::text like '%@example.invalid%' then raise exception 'Updated email exposed'; end if;
end;
$$;
reset role;
do $$
begin
  if not exists (select from public.listing_contact_vault
                 where listing_id=current_setting('test.listing')::uuid
                   and owner_id=current_setting('test.seller')::uuid and email='new@example.invalid') then
    raise exception 'Latest preserved email not restored to contact vault';
  end if;
end;
$$;
rollback;

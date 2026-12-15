-- Development-only comparison of each reviewed policy expression against its
-- auth.uid() InitPlan variant. Synthetic records and users are rolled back.
begin;
select set_config('test.owner', gen_random_uuid()::text, true),
       set_config('test.other', gen_random_uuid()::text, true),
       set_config('test.admin', gen_random_uuid()::text, true);
insert into auth.users(id,email)
select value::uuid, value || '@example.invalid'
from unnest(array[current_setting('test.owner'),current_setting('test.other'),current_setting('test.admin')]) as value;
update public.profiles set is_admin = true where id = current_setting('test.admin')::uuid;
do $$
declare
  policy record;
  expression text;
  principal text;
  row_owner text;
  row_status text;
  fixture jsonb;
  different boolean;
  checked integer := 0;
begin
  for policy in
    select * from pg_policies where schemaname = 'public' and tablename <> 'auction_payments'
      and (qual like '%auth.uid()%' or with_check like '%auth.uid()%')
  loop
    foreach expression in array array[policy.qual, policy.with_check] loop
      if expression is null or expression not like '%auth.uid()%' then continue; end if;
      foreach principal in array array['', current_setting('test.owner'), current_setting('test.other'), current_setting('test.admin')] loop
        perform set_config('request.jwt.claim.sub', principal, true);
        perform set_config('request.jwt.claims', jsonb_build_object('sub', nullif(principal,''), 'role', case when principal='' then 'anon' else 'authenticated' end)::text, true);
        foreach row_owner in array array[current_setting('test.owner'), current_setting('test.other'), null::text] loop
          foreach row_status in array (case when policy.tablename = 'listings' then array['active','sold'] else array['pending','cancelled'] end) loop
            fixture := jsonb_build_object('id',row_owner,'owner_id',row_owner,'seller_id',row_owner,'customer_id',row_owner,
              'provider_id',row_owner,'buyer_id',row_owner,'vulcanizer_id',row_owner,'author_id',row_owner,
              'from_user',row_owner,'mechanic_id',row_owner,'status',row_status);
            execute format('select ((%s) is distinct from (%s)) from jsonb_populate_record(null::%I.%I, $1) as sample',
              expression, replace(expression,'auth.uid()','(select auth.uid())'), policy.schemaname, policy.tablename)
              into different using fixture;
            if different then raise exception 'RLS expression differs: %.%', policy.tablename, policy.policyname; end if;
            checked := checked + 1;
          end loop;
        end loop;
      end loop;
    end loop;
  end loop;
  if checked < 31 * 24 then raise exception 'Too few RLS expression cases checked: %', checked; end if;
  raise notice 'RLS expression cases checked: %', checked;
end;
$$;
rollback;

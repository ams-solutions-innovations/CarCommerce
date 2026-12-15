-- Listing JSON is publicly readable. Preserve hidden structured email fields
-- in a private table, and remove them before public rows are written.
create table if not exists private.listing_hidden_email_fields (
  listing_id uuid not null references public.listings(id) on delete cascade deferrable initially deferred,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  fields jsonb not null,
  primary key (listing_id, owner_id)
);
alter table private.listing_hidden_email_fields enable row level security;
revoke all on private.listing_hidden_email_fields from public, anon, authenticated;

create or replace function private.restore_listing_email_fields(payload jsonb, saved jsonb)
returns jsonb language plpgsql immutable set search_path = pg_catalog as $$
declare
  result jsonb := payload;
  item record;
  path text[];
begin
  if jsonb_typeof(result) <> 'object' then return result; end if;
  for item in select key, value from jsonb_each(saved) loop
    path := string_to_array(item.key, '.');
    if cardinality(path) = 2 then
      if not (result ? path[1]) then
        result := jsonb_set(result, array[path[1]], '{}'::jsonb, true);
      elsif jsonb_typeof(result -> path[1]) <> 'object' then
        continue;
      end if;
    end if;
    -- Never overwrite a value that was explicitly changed since it was saved.
    if result #> path is null then result := jsonb_set(result, path, item.value, true); end if;
  end loop;
  return result;
end;
$$;
revoke all on function private.restore_listing_email_fields(jsonb,jsonb) from public, anon, authenticated;

create function private.redact_listing_hidden_email()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  hide_email boolean;
  saved jsonb;
begin
  -- Serialize against changes to the owner's privacy preference. A concurrent
  -- conflicting update may be retried after PostgreSQL detects a deadlock.
  select coalesce(p.prefs->>'hideEmail' = 'true', false) into hide_email
    from public.profiles p where p.id = new.owner_id for share;
  if (hide_email is distinct from false or new.data #>> '{contact,showEmail}' = 'false') and jsonb_typeof(new.data) = 'object' then
    select coalesce(jsonb_object_agg(v.key, v.value), '{}'::jsonb) into saved
    from (values
      ('contact.email', new.data #> '{contact,email}'),
      ('dealerDetails.email', new.data #> '{dealerDetails,email}'),
      ('seller.email', new.data #> '{seller,email}'),
      ('email', new.data -> 'email'),
      ('contactEmail', new.data -> 'contactEmail'),
      ('sellerEmail', new.data -> 'sellerEmail')
    ) as v(key, value) where v.value is not null;
    if saved <> '{}'::jsonb then
      insert into private.listing_hidden_email_fields(listing_id, owner_id, fields)
      values (new.id, new.owner_id, saved)
      on conflict (listing_id, owner_id) do update
      set fields = private.listing_hidden_email_fields.fields || excluded.fields;
      new.data := (((((new.data #- '{contact,email}') #- '{dealerDetails,email}') #- '{seller,email}') - 'email'::text) - 'contactEmail'::text) - 'sellerEmail'::text;
    end if;
  end if;
  -- A privacy-only sync should not reorder an existing listing.
  if tg_op = 'UPDATE' and current_setting('app.contact_privacy_sync', true) = 'on' then
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;
revoke all on function private.redact_listing_hidden_email() from public, anon, authenticated;
create trigger zz_redact_listing_hidden_email before insert or update of data, owner_id, platform
on public.listings for each row execute function private.redact_listing_hidden_email();

create function private.sync_listing_email_privacy()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  was_hidden boolean := coalesce(old.prefs->>'hideEmail' = 'true', false);
  now_hidden boolean := coalesce(new.prefs->>'hideEmail' = 'true', false);
begin
  if was_hidden = now_hidden then return new; end if;
  perform set_config('app.contact_privacy_sync', 'on', true);
  if now_hidden then
    update public.listings set data = data where owner_id = new.id;
  else
    update public.listings l set data = private.restore_listing_email_fields(l.data, s.fields)
      from private.listing_hidden_email_fields s
      where s.listing_id = l.id and s.owner_id = new.id and l.owner_id = new.id;
  end if;
  perform set_config('app.contact_privacy_sync', 'off', true);
  return new;
end;
$$;
revoke all on function private.sync_listing_email_privacy() from public, anon, authenticated;
create trigger sync_listing_email_privacy after update of prefs on public.profiles
for each row execute function private.sync_listing_email_privacy();

-- Backfill sellers who already opted out while preserving listing timestamps.
do $$ begin
  perform set_config('app.contact_privacy_sync', 'on', true);
  update public.listings l set data = l.data
  where exists (select 1 from public.profiles p where p.id = l.owner_id and p.prefs->>'hideEmail' = 'true')
     or l.data #>> '{contact,showEmail}' = 'false';
  perform set_config('app.contact_privacy_sync', 'off', true);
end $$;

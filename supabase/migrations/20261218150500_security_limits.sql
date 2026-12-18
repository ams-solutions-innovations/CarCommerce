-- Keep contact values out of all listing reads, including direct PostgREST and search.
create table public.listing_contact_vault (
  listing_id uuid primary key references public.listings(id) on delete cascade deferrable initially deferred,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  phone text, email text
);
alter table public.listing_contact_vault enable row level security;
revoke all on public.listing_contact_vault from public, anon, authenticated;
grant select on public.listing_contact_vault to service_role;
create index listing_contact_vault_owner on public.listing_contact_vault(owner_id);

create function private.store_listing_contacts() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare
  p text;
  e text;
begin
  if tg_op='INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.id::text,910));
    if exists(select from public.listings where id=new.id) then
      raise unique_violation using message='Duplicate listing ID';
    end if;
  elsif new.id<>old.id or new.owner_id<>old.owner_id then
    raise check_violation using message='Immutable listing identity';
  end if;
  if new.data #> '{contact,showPhone}' = 'true'::jsonb then
    p := coalesce(new.data #>> '{contact,phone}',new.data #>> '{dealerDetails,phone}',new.data->>'phone');
  end if;
  if new.data #> '{contact,showEmail}' = 'true'::jsonb then
    e := new.data #>> '{contact,email}';
  end if;
  if tg_op='UPDATE' and old.owner_id=new.owner_id then
    if new.data #> '{contact,showPhone}' = 'true'::jsonb and p is null then
      select phone into p from public.listing_contact_vault where listing_id=new.id and owner_id=new.owner_id;
    end if;
    if new.data #> '{contact,showEmail}' = 'true'::jsonb and e is null then
      select email into e from public.listing_contact_vault where listing_id=new.id and owner_id=new.owner_id;
    end if;
  end if;
  if p is null and e is null then
    delete from public.listing_contact_vault where listing_id=new.id;
  else
    insert into public.listing_contact_vault values (new.id,new.owner_id,p,e)
      on conflict (listing_id) do update set owner_id=excluded.owner_id,phone=excluded.phone,email=excluded.email;
  end if;
  new.data := (new.data #- '{contact,phone}' #- '{dealerDetails,phone}' #- '{seller,phone}'
    #- '{contact,email}' #- '{dealerDetails,email}' #- '{seller,email}')
    - array['phone','contactPhone','sellerPhone','email','contactEmail','sellerEmail'];
  return new;
end $$;
revoke all on function private.store_listing_contacts() from public, anon, authenticated;
create trigger zzz_private_contacts before insert or update of data,owner_id,id on public.listings
for each row execute function private.store_listing_contacts();

update public.listings set data=data where data ?| array['phone','contactPhone','sellerPhone','email','contactEmail','sellerEmail']
  or (data->'contact') ?| array['phone','email'] or (data->'dealerDetails') ?| array['phone','email']
  or (data->'seller') ?| array['phone','email'];

-- The ledger survives deletions. Serialize per account, including concurrent API and database writes.
create table private.publish_window (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  published_at timestamptz not null default clock_timestamp()
);
alter table private.publish_window enable row level security;
revoke all on private.publish_window from public, anon, authenticated;
create index publish_window_owner on private.publish_window(owner_id,published_at);
create function private.guard_publish() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare
  publishing boolean := new.status='active' and (tg_op='INSERT' or old.status is distinct from new.status);
  phone text := new.data #>> '{contact,phone}';
begin
  if auth.uid() is null then return new; end if;
  if (publishing or new.title is distinct from old.title) and
    (length(btrim(new.title)) not between 10 and 120 or new.title ~ '[[:cntrl:]]') then
    raise check_violation using message='Invalid title';
  end if;
  if (publishing or new.description is distinct from old.description) and
    length(btrim(coalesce(new.description,''),E' \t\n\r')) not between 30 and 5000 then
    raise check_violation using message='Invalid description';
  end if;
  if (publishing or new.data is distinct from old.data or new.images is distinct from old.images) and (
    jsonb_typeof(new.data) <> 'object' or octet_length(new.data::text)>150000 or
    jsonb_typeof(new.images) <> 'array' or jsonb_array_length(new.images)>40 or
    (phone is not null and (phone !~ '^\+?[0-9 ()/-]{1,32}$' or length(regexp_replace(phone,'[^0-9]','','g')) not between 7 and 15))) then
    raise check_violation using message='Invalid details';
  end if;
  if (publishing or new.brand is distinct from old.brand) and length(btrim(new.brand)) not between 1 and 60
     or (publishing or new.model is distinct from old.model) and length(btrim(new.model)) not between 1 and 60 then
    raise check_violation using message='Invalid brand or model';
  end if;
  if new.status='active' and (publishing or new.title is distinct from old.title or new.description is distinct from old.description or new.price is distinct from old.price) then
    perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 909));
    if exists(select from public.listings l where l.owner_id=new.owner_id and l.platform=new.platform and l.status='active' and l.id<>new.id
      and lower(btrim(l.title))=lower(btrim(new.title)) and lower(btrim(l.description))=lower(btrim(new.description))
      and l.price is not distinct from new.price) then
      raise check_violation using message='Duplicate active listing';
    end if;
    if publishing and not exists(select from public.listings where id=new.id and tg_op='INSERT') then
      delete from private.publish_window where owner_id=new.owner_id and published_at <= clock_timestamp()-interval '1 hour';
      if (select count(*) from private.publish_window where owner_id=new.owner_id)>=5 then
        raise sqlstate 'P0429' using message='Publication limit';
      end if;
      insert into private.publish_window(owner_id) values(new.owner_id);
    end if;
  end if;
  return new;
end $$;
revoke all on function private.guard_publish() from public,anon,authenticated;
create trigger guard_publish before insert or update on public.listings
for each row execute function private.guard_publish();

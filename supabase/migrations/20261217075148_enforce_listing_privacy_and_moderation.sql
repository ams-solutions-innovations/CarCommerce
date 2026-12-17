-- Only explicitly published structured contact fields may enter public JSON.
-- Keep opted-in numbers private while the profile overrides their visibility.
create table private.listing_hidden_phone_fields (
  listing_id uuid not null references public.listings(id) on delete cascade deferrable initially deferred,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  fields jsonb not null,
  primary key (listing_id, owner_id)
);
alter table private.listing_hidden_phone_fields enable row level security;
revoke all on private.listing_hidden_phone_fields from public, anon, authenticated;

create or replace function private.redact_listing_hidden_phone()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  hidden boolean;
  saved jsonb;
  consent boolean := new.data #> '{contact,showPhone}' is not distinct from 'true'::jsonb;
begin
  if jsonb_typeof(new.data) is distinct from 'object' then return new; end if;
  select p.prefs->>'hidePhone' = 'true' into hidden
    from public.profiles p where p.id = new.owner_id for share;
  if not consent or coalesce(hidden, false) then
    if consent and hidden then
      select jsonb_object_agg(k,v) into saved from (values
        ('contact.phone',new.data #> '{contact,phone}'),
        ('dealerDetails.phone',new.data #> '{dealerDetails,phone}'),
        ('seller.phone',new.data #> '{seller,phone}'),
        ('phone',new.data->'phone'), ('sellerPhone',new.data->'sellerPhone'),
        ('contactPhone',new.data->'contactPhone')
      ) f(k,v) where v is not null;
      if saved is not null then
        insert into private.listing_hidden_phone_fields(listing_id,owner_id,fields)
        values(new.id,new.owner_id,saved) on conflict (listing_id,owner_id)
        do update set fields = private.listing_hidden_phone_fields.fields || excluded.fields;
      end if;
    elsif not consent then
      delete from private.listing_hidden_phone_fields where listing_id = new.id and owner_id = new.owner_id;
    end if;
    new.data := (new.data #- '{contact,phone}' #- '{dealerDetails,phone}' #- '{seller,phone}')
      - array['phone','contactPhone','sellerPhone'];
  end if;
  if new.data #> '{contact,showEmail}' is distinct from 'true'::jsonb then
    delete from private.listing_hidden_email_fields where listing_id = new.id and owner_id = new.owner_id;
    new.data := (new.data #- '{contact,email}' #- '{dealerDetails,email}' #- '{seller,email}')
      - array['email','contactEmail','sellerEmail'];
  end if;
  return new;
end;
$$;
revoke all on function private.redact_listing_hidden_phone() from public, anon, authenticated;
create or replace trigger zz_redact_listing_hidden_phone before insert or update of data, owner_id, platform
on public.listings for each row execute function private.redact_listing_hidden_phone();

create function private.sync_listing_phone_privacy()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  hidden boolean := coalesce(new.prefs->>'hidePhone' = 'true', false);
begin
  if coalesce(old.prefs->>'hidePhone' = 'true', false) = hidden then return new; end if;
  perform set_config('app.contact_privacy_sync', 'on', true);
  if hidden then
    update public.listings set data = data where owner_id = new.id;
  else
    -- The existing restore helper applies dotted paths without overwriting later edits.
    update public.listings l set data = private.restore_listing_email_fields(l.data, s.fields)
      from private.listing_hidden_phone_fields s
      where s.listing_id=l.id and s.owner_id=new.id and l.owner_id=new.id
        and l.data #> '{contact,showPhone}' = 'true'::jsonb;
    delete from private.listing_hidden_phone_fields where owner_id=new.id;
  end if;
  perform set_config('app.contact_privacy_sync', 'off', true);
  return new;
end;
$$;
revoke all on function private.sync_listing_phone_privacy() from public, anon, authenticated;
create trigger sync_listing_phone_privacy after update of prefs on public.profiles
for each row execute function private.sync_listing_phone_privacy();

do $$ begin
  perform set_config('app.contact_privacy_sync', 'on', true);
  update public.listings set data = data where
    data ?| array['phone','contactPhone','sellerPhone','email','contactEmail','sellerEmail']
    or (data->'contact') ?| array['phone','email']
    or (data->'dealerDetails') ?| array['phone','email']
    or (data->'seller') ?| array['phone','email'];
  perform set_config('app.contact_privacy_sync', 'off', true);
end $$;

-- The client can submit a report or decide an open case. All decision
-- metadata comes from the signed-in actor and the database clock.
alter table public.reports add column decided_by uuid references public.profiles(id) on delete set null,
  add column decided_at timestamptz;
revoke insert, update on public.reports from public, anon, authenticated;
grant insert (reporter_id,target_type,target_id,reason,status) on public.reports to authenticated;
grant update (status) on public.reports to authenticated;
alter policy reports_create on public.reports with check (
  reporter_id = (select auth.uid()) and status='open'
  and target_type='listing' and reason in ('spam','napacna_cena','ze_prodano','neprimerno','ostalo')
  and exists (select 1 from public.listings l where l.id = target_id and l.status = 'active')
);
-- The profile-role trigger reserves moderator assignment for trusted roles.
alter policy reports_admin on public.reports using (
  (select public.is_admin()) or exists (
    select 1 from public.profiles p where p.id=(select auth.uid()) and p.prefs->>'role'='moderator'
  )
);
alter policy reports_admin_update on public.reports using (
  status='open' and ((select public.is_admin()) or exists (
    select 1 from public.profiles p where p.id=(select auth.uid()) and p.prefs->>'role'='moderator'
  ))
) with check (status in ('resolved','dismissed'));

create function private.apply_report_decision()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not exists (
    select 1 from public.profiles p where p.id=actor and (p.is_admin or p.prefs->>'role'='moderator')
  ) then raise insufficient_privilege; end if;
  if old.status <> 'open' or new.status not in ('resolved','dismissed') then
    raise exception 'Invalid report transition';
  end if;
  if new.status='resolved' then
    if old.target_type <> 'listing' then raise exception 'Not a listing report'; end if;
    update public.listings set status='removed' where id=old.target_id and status='active';
    if not found then raise exception 'Listing was not removed'; end if;
  end if;
  new.decided_by := actor;
  new.decided_at := statement_timestamp();
  insert into private.audit_log(actor_id,action,target_type,target_id,metadata,created_at)
  values(actor,case when new.status='resolved' then 'report.remove' else 'report.dismiss' end,
    old.target_type,old.target_id,jsonb_build_object('report_id',old.id,'status',new.status),new.decided_at);
  return new;
end;
$$;
revoke all on function private.apply_report_decision() from public, anon, authenticated;
create trigger apply_report_decision before update of status on public.reports
for each row execute function private.apply_report_decision();

-- A seller cannot republish a listing taken down by moderation.
create policy listings_removed_guard on public.listings as restrictive for update to authenticated
  using (status <> 'removed' or (select public.is_admin()))
  with check (status <> 'removed' or (select public.is_admin()));

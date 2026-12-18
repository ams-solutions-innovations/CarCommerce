-- Only staff may see a case. Public writers submit a listing ID for either
-- kind of report. Resolve seller, platform and signals inside the database.
alter table public.reports
  add column listing_id uuid,
  add column seller_id uuid,
  add column platform public.platform_t,
  add column signals text[] not null default '{}',
  add column automatic boolean not null default false,
  add column note text;
revoke delete, truncate, references, trigger on public.reports from public, anon, authenticated;
grant insert(note) on public.reports to authenticated;
create index reports_queue on public.reports(status,platform,created_at desc);
create index reports_by_author on public.reports(reporter_id,created_at desc);
create index reports_by_seller on public.reports(seller_id,status);
update public.reports r set listing_id=l.id, seller_id=l.owner_id, platform=l.platform
from public.listings l where r.target_type='listing' and r.target_id=l.id;

create function private.review_signals(body text) returns text[]
language sql immutable set search_path=pg_catalog as $$
 select array_remove(array[
   case when body ~* '(nakazilo vnaprej|plačilo vnaprej|predplačil|plačaj.{0,15}aro\M|deposit before|pay in advance|upfront payment)' then 'advance' end,
   case when body ~* '(western union|moneygram|bitcoin|usdt\M|gift card|dariln.{1,4} kartic)' then 'payment' end,
   case when body ~* '(t\.me/|wa\.me/|bit\.ly/|tinyurl\.com/|telegram\.me/)' then 'redirect' end,
   case when body ~* '(številk.{1,3} kartice|cvv\M|pošlji.{0,20}(geslo|sms kodo)|verification code|card number)' then 'credentials' end
 ], null)
$$;
revoke all on function private.review_signals(text) from public,anon,authenticated;

create function private.prepare_report() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare
  l public.listings;
begin
  if new.automatic then return new; end if;
  if new.reporter_id is null or new.reporter_id is distinct from auth.uid()
     or new.target_type not in ('listing','user') or new.status <> 'open' then
    raise insufficient_privilege;
  end if;
  new.note := nullif(btrim(new.note),'');
  if new.note is not null and length(new.note) not between 10 and 500 then
    raise check_violation using message='Invalid report note';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.reporter_id::text,1010));
  if (select count(*) from public.reports where reporter_id=new.reporter_id
      and created_at > clock_timestamp()-interval '1 hour') >= 5 then
    raise exception using errcode='PT429', message='Report limit reached';
  end if;
  select * into l from public.listings where id=new.target_id and status='active' for share;
  if not found or l.owner_id=new.reporter_id then raise insufficient_privilege; end if;
  new.listing_id := l.id;
  new.seller_id := l.owner_id;
  new.platform := l.platform;
  if new.target_type='user' then new.target_id := l.owner_id; end if;
  if exists(select from public.reports r where r.reporter_id=new.reporter_id
    and r.target_type=new.target_type and r.target_id=new.target_id and r.status='open') then
    raise unique_violation using message='Already reported';
  end if;
  return new;
end $$;
revoke all on function private.prepare_report() from public,anon,authenticated;
create trigger prepare_report before insert on public.reports
for each row execute function private.prepare_report();
alter policy reports_create on public.reports with check (
  reporter_id=(select auth.uid()) and status='open' and not automatic
  and ((target_type='listing' and reason in ('spam','napacna_cena','ze_prodano','neprimerno','ostalo'))
    or (target_type='user' and reason in ('scam','impersonation','harassment','ostalo')))
);

-- An automatic signal opens a review, never a sanction.
create unique index reports_single_signal on public.reports(listing_id)
  where automatic and status='open';
create function private.screen_listing() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare flags text[];
begin
  if new.status<>'active' then return new; end if;
  if tg_op='UPDATE' and old.status='active' and new.title=old.title
    and new.description is not distinct from old.description then return new; end if;
  flags := private.review_signals(concat_ws(' ',new.title,new.description));
  if cardinality(flags)>0 then
    insert into public.reports(target_type,target_id,reason,listing_id,seller_id,platform,automatic,signals)
    values('listing',new.id,'risk',new.id,new.owner_id,new.platform,true,flags)
    on conflict (listing_id) where automatic and status='open' do nothing;
  end if;
  return new;
end $$;
revoke all on function private.screen_listing() from public,anon,authenticated;
create trigger screen_listing after insert or update of title,description,status on public.listings
for each row execute function private.screen_listing();
insert into public.reports(target_type,target_id,reason,listing_id,seller_id,platform,automatic,signals)
select 'listing',id,'risk',id,owner_id,platform,true,flags from public.listings,
lateral (select private.review_signals(concat_ws(' ',title,description)) as flags) s
where status='active' and cardinality(flags)>0;

-- A confirmed seller report pauses new publications on both portals for 24h.
-- Keep it independent of the reporter's account lifecycle.
create table private.publication_holds(
  seller_id uuid primary key references public.profiles(id) on delete cascade,
  expires_at timestamptz not null
);
alter table private.publication_holds enable row level security;
revoke all on private.publication_holds from public,anon,authenticated;
create function private.check_publication_hold() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if new.status='active' and (tg_op='INSERT' or old.status<>'active') then
    perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text,1011));
    if exists(select from private.publication_holds where seller_id=new.owner_id and expires_at>clock_timestamp()) then
      raise exception using errcode='PT403', message='Publication temporarily restricted';
    end if;
  end if;
  return new;
end $$;
revoke all on function private.check_publication_hold() from public,anon,authenticated;
create trigger check_publication_hold before insert or update of status on public.listings
for each row execute function private.check_publication_hold();

create or replace function private.apply_report_decision()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid := auth.uid();
  decision text := 'report.dismiss';
begin
  if actor is null or actor=old.seller_id or actor=old.reporter_id or not exists (
    select from public.profiles p where p.id=actor and (p.is_admin or p.prefs->>'role'='moderator')
  ) then raise insufficient_privilege; end if;
  if old.status<>'open' or new.status not in ('resolved','dismissed') then
    raise exception 'Invalid report transition';
  end if;
  new.decided_by := actor;
  new.decided_at := statement_timestamp();
  if new.status='resolved' then
    if old.target_type='user' then
      if not exists(select from public.profiles where id=actor and is_admin)
        or old.seller_id is distinct from old.target_id then raise insufficient_privilege; end if;
      perform pg_advisory_xact_lock(hashtextextended(old.seller_id::text,1011));
      insert into private.publication_holds values(old.seller_id,new.decided_at+interval '24 hours')
      on conflict(seller_id) do update set expires_at=excluded.expires_at;
      decision := 'report.pause24h';
    elsif old.target_type='listing' then
      update public.listings set status='removed' where id=old.listing_id and owner_id=old.seller_id and status='active';
      if not found then raise exception 'Listing was not removed'; end if;
      decision := 'report.remove';
    else raise insufficient_privilege;
    end if;
  end if;
  insert into private.audit_log(actor_id,action,target_type,target_id,metadata,created_at)
  values(actor,decision,old.target_type,old.target_id,
    jsonb_build_object('report_id',old.id,'status',new.status,'platform',old.platform,'listing_id',old.listing_id),new.decided_at);
  return new;
end $$;
-- Capture direct manual removals and restorations, including those outside the queue.
create function private.log_listing_moderation() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if old.status is distinct from new.status and (old.status='removed' or new.status='removed')
    and exists(select from public.profiles where id=auth.uid() and is_admin) then
    insert into private.audit_log(actor_id,action,target_type,target_id,metadata)
    values(auth.uid(),'listing.status','listing',new.id,
      jsonb_build_object('previous',old.status,'status',new.status,'platform',new.platform));
  end if;
  return new;
end $$;
revoke all on function private.log_listing_moderation() from public,anon,authenticated;
create trigger log_listing_moderation after update of status on public.listings
for each row execute function private.log_listing_moderation();

-- Provisioning requires a trusted operator. Redeeming a single-use invitation
-- requires the same confirmed Auth identity and original email address.
create table private.staff_invitations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  expires_at timestamptz not null
);
alter table private.staff_invitations enable row level security;
revoke all on private.staff_invitations from public,anon,authenticated;
create function public.accept_staff_invitation() returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid := auth.uid();
begin
  delete from private.staff_invitations i using auth.users u
  where i.user_id=actor and u.id=i.user_id and i.expires_at>clock_timestamp()
    and lower(u.email)=lower(i.email) and u.email_confirmed_at is not null
    and u.invited_at is not null and u.deleted_at is null and not u.is_anonymous
    and coalesce(u.banned_until,'-infinity')<clock_timestamp();
  if not found then return false; end if;
  update public.profiles set is_admin=true where id=actor;
  if not found then raise exception 'Profile missing'; end if;
  insert into private.audit_log(actor_id,action,target_type,target_id)
  values(actor,'staff.accept','user',actor);
  return true;
end $$;
revoke all on function public.accept_staff_invitation() from public,anon,authenticated;
grant execute on function public.accept_staff_invitation() to authenticated;

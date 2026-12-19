create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path=pg_catalog as $$
 select (auth.jwt()->>'aal') is not distinct from 'aal2'
 and exists(select from public.profiles where id=auth.uid() and is_admin)
$$;
create policy reports_mfa on public.reports as restrictive for select to authenticated
 using ((select auth.jwt()->>'aal')='aal2');
create policy reports_write_mfa on public.reports as restrictive for update to authenticated
 using ((select auth.jwt()->>'aal')='aal2');

create table private.seller_checks(
 seller uuid primary key references public.profiles on delete cascade,
 verified_at timestamptz not null default now()
);
create table private.contacts(
 buyer uuid references public.profiles on delete cascade,
 seller uuid references public.profiles on delete cascade,
 contacted timestamptz not null default now(),
 primary key(buyer,seller),check(buyer<>seller)
);
create table private.seller_scores(
 id uuid primary key default gen_random_uuid(),
 buyer uuid not null references public.profiles on delete cascade,
 seller uuid not null references public.profiles on delete cascade,
 stars int not null check(stars between 1 and 5),
 created timestamptz not null default now(),
 appeal text check(length(appeal) between 10 and 500),
 appealed_at timestamptz,
 removed boolean,
 decision text check(length(decision) between 10 and 500),
 unique(buyer,seller),check(buyer<>seller)
);
create index scores_by_seller on private.seller_scores(seller);
revoke all on private.seller_checks,private.contacts,private.seller_scores from public,anon,authenticated;

create function public.record_contact(b uuid,s uuid) returns void
language sql security definer set search_path=pg_catalog as $$
 insert into private.contacts values(b,s,now())
 on conflict(buyer,seller) do update set contacted=now()
$$;
revoke all on function public.record_contact(uuid,uuid) from public,anon,authenticated;
grant execute on function public.record_contact(uuid,uuid) to service_role;

create function public.seller_summary(listing uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('email',u.email_confirmed_at is not null,
 'identity',exists(select from private.seller_checks where seller=u.id),
 'count',count(r.id),'average',round(avg(r.stars),1),
 'eligible',exists(select from private.contacts where buyer=auth.uid() and seller=u.id and contacted>now()-interval '90 days')
 and not exists(select from private.seller_scores where buyer=auth.uid() and seller=u.id))
 from public.listings l join auth.users u on u.id=l.owner_id
 left join private.seller_scores r on r.seller=u.id and r.removed is not true
 where l.id=listing and l.status='active' group by u.id,u.email_confirmed_at
$$;
grant execute on function public.seller_summary(uuid) to anon,authenticated;

create function public.rate_seller(listing uuid, score int) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid();
begin
 perform pg_advisory_xact_lock(hashtextextended(actor::text,1101));
 if (select count(*) from private.seller_scores where buyer=actor and created>now()-interval '1 day')>=5
 then raise insufficient_privilege; end if;
 insert into private.seller_scores(buyer,seller,stars)
 select actor,l.owner_id,score from public.listings l join private.contacts c on c.seller=l.owner_id
 join auth.users u on u.id=c.buyer
 where l.id=listing and l.status='active' and c.buyer=actor and u.email_confirmed_at is not null
 and c.contacted>now()-interval '90 days' and actor<>l.owner_id;
 if not found then raise insufficient_privilege; end if;
end $$;

create function public.score_cases(staff boolean default false) returns table(
 case_id uuid, stars int, created timestamptz, appeal text, decision text, removed boolean)
language sql stable security definer set search_path=pg_catalog as $$
 select id,r.stars,r.created,r.appeal,r.decision,r.removed from private.seller_scores r
 where (not staff and seller=auth.uid()) or (staff and public.is_admin() and auth.uid() not in (buyer,seller)
 and r.appeal is not null and r.removed is null)
 order by r.created desc
$$;

create function public.score_action(case_id uuid, reason text, remove_score boolean default null) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid(); action_name text;
begin
 if reason is null or length(trim(reason)) not between 10 and 500 then raise insufficient_privilege; end if;
 if remove_score is null then
   action_name:='score.appeal';
   update private.seller_scores set appeal=trim(reason),appealed_at=now()
   where seller=actor and id=case_id and appeal is null;
 else
   if not public.is_admin() then raise insufficient_privilege; end if;
   action_name:=case when remove_score then 'score.remove' else 'score.keep' end;
   update private.seller_scores set removed=remove_score,decision=trim(reason)
   where id=case_id and actor not in (buyer,seller) and appeal is not null and removed is null;
 end if;
 if not found then raise insufficient_privilege; end if;
 insert into private.audit_log(actor_id,action,target_type,target_id,metadata)
 values(actor,action_name,'score',case_id,'{}');
end $$;

create function public.verify_seller(account uuid, verified boolean, reason text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not public.is_admin() or auth.uid()=account or verified is null or reason is null
 or length(trim(reason)) not between 10 and 200 then raise insufficient_privilege; end if;
 if verified then
   insert into private.seller_checks(seller) select id from auth.users where id=account and email_confirmed_at is not null;
 else
   delete from private.seller_checks where seller=account;
 end if;
 if not found then raise insufficient_privilege; end if;
 insert into private.audit_log(actor_id,action,target_type,target_id,metadata)
 values(auth.uid(),case when verified then 'identity.grant' else 'identity.revoke' end,
 'user',account,jsonb_build_object('reason',trim(reason)));
end $$;
revoke all on function public.rate_seller(uuid,int),public.score_cases(boolean),
 public.score_action(uuid,text,boolean),public.verify_seller(uuid,boolean,text) from public,anon;
grant execute on function public.rate_seller(uuid,int),public.score_cases(boolean),
 public.score_action(uuid,text,boolean),public.verify_seller(uuid,boolean,text) to authenticated;

-- A new upload carries the digest of the sanitized WebP. Legacy URLs
-- still match when reused. Never fetch user-provided URLs.
create function private.photo_keys(pictures jsonb) returns text[]
language sql immutable set search_path=pg_catalog as $$
 select coalesce(array_agg(distinct coalesce(substring(url from '-([0-9a-f]{64})[.]webp$'),url)),'{}')
 from (select split_part(split_part(value,'?',1),'#',1) url
 from jsonb_array_elements_text(case when jsonb_typeof(pictures)='array' then pictures else '[]' end)) f
 where url like 'https://%' and length(url)<=1500
$$;
create index listing_photo_match on public.listings using gin(private.photo_keys(images)) where status='active';
create index listing_price_sample on public.listings(platform,item_type,lower(brand),lower(model),year) where status='active';
create or replace function private.screen_listing() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare flags text[]; sample_size int; typical numeric;
begin
 if new.status<>'active' then return new; end if;
 flags:=private.review_signals(concat_ws(' ',new.title,new.description));
 if new.price>0 and trim(new.brand)<>'' and trim(new.model)<>'' and new.year between 1900 and 2200
 and coalesce(new.data->>'listingType','sale')='sale' and new.data->>'isRental' is distinct from 'true' then
   select count(*),percentile_disc(0.5) within group(order by price) into sample_size,typical from (
     select distinct on (owner_id) price from public.listings
     where status='active' and platform=new.platform and item_type=new.item_type
       and owner_id<>new.owner_id and id<>new.id and price>0
       and lower(brand)=lower(new.brand) and lower(model)=lower(new.model)
       and year between new.year-1 and new.year+1
       and coalesce(data->>'listingType','sale')='sale' and data->>'isRental' is distinct from 'true'
     order by owner_id,created_at desc,id
   ) peers;
   if sample_size>=5 and new.price<typical*0.45 then
     flags:=array_append(flags,format('Nizka cena (<45 %% mediane %s €, %s prodajalcev, letnik ±1)',typical,sample_size));
   end if;
 end if;
 if exists(select from public.listings where status='active' and id<>new.id
 and private.photo_keys(images) && private.photo_keys(new.images)) then
   flags:=array_append(flags,'duplicate_photo');
 end if;
 if cardinality(flags)>0 then
   insert into public.reports as r(target_type,target_id,reason,listing_id,seller_id,platform,automatic,signals)
   values('listing',new.id,'risk',new.id,new.owner_id,new.platform,true,flags)
   on conflict(listing_id) where automatic and status='open' do update set signals=excluded.signals;
 end if;
 return new;
end $$;
drop trigger screen_listing on public.listings;
create trigger screen_listing after insert or update of title,description,status,images,brand,model,year,price,data,item_type
on public.listings for each row execute function private.screen_listing();

-- One generic digest across both portals, even with multiple API replicas.
create table private.review_digest(
 singleton boolean primary key check(singleton), pending boolean default false,
 available timestamptz default now(), lease uuid
);
insert into private.review_digest(singleton) values(true);
revoke all on private.review_digest from public,anon,authenticated;
create function private.queue_digest() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 update private.review_digest set pending=true where not pending;
 return new;
end $$;
create trigger alert_report after insert on public.reports for each row execute function private.queue_digest();
create trigger alert_appeal after update of appeal on private.seller_scores for each row execute function private.queue_digest();

create function public.claim_digest() returns table(ticket uuid,recipient text)
language plpgsql security definer set search_path=pg_catalog as $$
begin
 select u.email into recipient from auth.users u join public.profiles p on p.id=u.id
 where p.is_admin and u.email_confirmed_at is not null and u.email is not null order by u.created_at limit 1;
 if recipient is null then return; end if;
 update private.review_digest set lease=gen_random_uuid(),pending=false,available=now()+interval '10 minutes'
 where available<=now() and (pending or lease is not null) returning lease into ticket;
 if found then return next; end if;
end $$;
create function public.finish_digest(ticket uuid) returns void language sql security definer set search_path=pg_catalog as $$
 update private.review_digest set lease=null,available=now()+interval '1 hour' where lease=ticket
$$;
revoke all on function public.claim_digest(),public.finish_digest(uuid) from public,anon,authenticated;
grant execute on function public.claim_digest(),public.finish_digest(uuid) to service_role;

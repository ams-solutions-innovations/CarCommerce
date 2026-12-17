-- Disposable local PostgreSQL only. No Supabase connection or customer data.
create role anon;
create role authenticated;
create type platform_t as enum ('avto','navtika');
create table listings(
 id uuid primary key default gen_random_uuid(), owner_id uuid, platform platform_t,
 status text default 'active', item_type text default 'vehicle', title text,
 brand text, model text, price numeric, year int, data jsonb default '{}',
 images jsonb default '[]', promotion jsonb, created_at timestamptz default now(),
 updated_at timestamptz default now(), payment_ref text default 'never-return'
);
alter table listings enable row level security;
create policy public_active on listings for select using(status='active');
grant select on listings to anon,authenticated;
create function seed(n int) returns void language plpgsql as $$
begin
 truncate listings;
 insert into listings (id,platform,brand,model,title,price,year,data,created_at)
 select md5(p::text||i::text)::uuid,p,
   case when p='avto' then 'Volkswagen' else 'Bavaria' end,
   case when i%2=0 then 'Other' when p='avto' then 'Golf' else 'Cruiser 34' end,
   'Test '||i,10000+(i%10)*1000,2020+i%4,
   jsonb_build_object('category',case when p='avto' then 'avto' else 'jadrnice' end,
    'lengthM',9+i%3,'mileageKm',24000,'powerKw',80),
   '2026-01-01'::timestamptz + (i%30)*interval '1 day'
 from generate_series(1,n) i cross join unnest(enum_range(null::platform_t)) p;
 insert into listings(platform,status,item_type) values ('avto','sold','vehicle'),('avto','active','parts'),('navtika','removed','vehicle');
end $$;

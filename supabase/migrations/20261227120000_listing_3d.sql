-- 3D view of a CarCommerce listing: photos taken around the vehicle and one
-- panorama of the interior. Only the API writes it, after checking the owner
-- and that the files are the owner's own. Whoever sees the listing sees it.
create table public.listing_3d (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  exterior jsonb, -- {"frames": ["https://…", …]}
  interior jsonb, -- {"url": "https://…", "lowest": -74, "highest": 74}, degrees without gaps
  updated_at timestamptz not null default now(),
  constraint listing_3d_not_empty check (exterior is not null or interior is not null)
);
alter table public.listing_3d enable row level security;
revoke all on public.listing_3d from public, anon, authenticated;
grant select on public.listing_3d to anon, authenticated;
grant select, insert, update, delete on public.listing_3d to service_role;
create policy listing_3d_read on public.listing_3d for select to anon, authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id));

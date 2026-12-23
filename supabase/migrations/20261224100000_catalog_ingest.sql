-- Automatic price collection for the parts and tyres catalog. Prices are only
-- collected from shops an administrator approved with a written permission.
-- The API writes through the service_role functions below, never directly.

-- ── Approved sources ─────────────────────────────────────────────────────────
-- Nobody has approved a feed or sitemap address yet, so every source starts over.
update public.scraping_sources set approved = false where approved;

alter table public.scraping_sources
  add column kind text not null default 'feed' check (kind in ('feed','sitemap')),
  add column source_url text not null default '' check (length(source_url) <= 500),
  add column url_contains text not null default '' check (length(url_contains) <= 100),
  add column vehicle_category text not null default 'avto' check (vehicle_category in ('avto','moto','gospodarska','prosti-cas','colni')),
  add column use_images boolean not null default false,
  add column max_items integer not null default 5000 check (max_items between 1 and 20000),
  add column max_pages integer not null default 500 check (max_pages between 1 and 5000),
  add column delay_ms integer not null default 2000 check (delay_ms between 1000 and 60000),
  add column approved_at timestamptz,
  add column last_success_at timestamptz,
  add column last_run_status text,
  add column last_error text,
  add column last_counts jsonb not null default '{}'::jsonb,
  add column next_allowed_at timestamptz,
  add constraint scraping_sources_url_host check (source_url = '' or (
    source_url ~ '^https://[a-z0-9.-]+([/?][^[:space:]#]*)?$'
    and (substring(source_url from '^https://([a-z0-9.-]+)') = domain
      or right(substring(source_url from '^https://([a-z0-9.-]+)'), length(domain) + 1) = '.' || domain)));

-- ── Run history ──────────────────────────────────────────────────────────────
create table public.scraping_runs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.scraping_sources(id) on delete set null,
  domain text not null,
  kind text not null,
  source_url text not null,
  trigger text not null check (trigger in ('manual','schedule')),
  actor_id uuid,
  status text not null default 'running' check (status in ('running','ok','partial','failed','stopped','interrupted')),
  error text,
  counters jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  heartbeat_at timestamptz not null default now(),
  finished_at timestamptz
);
-- The lock: a source can have one running row.
create unique index scraping_runs_one_running on public.scraping_runs(source_id) where status = 'running';
create index scraping_runs_source on public.scraping_runs(source_id, started_at desc);
create index scraping_runs_recent on public.scraping_runs(started_at desc);
alter table public.scraping_runs enable row level security;
revoke all on public.scraping_runs from public, anon, authenticated;
grant select on public.scraping_runs to authenticated;
grant select on public.scraping_runs to service_role;
create policy scraping_runs_admin on public.scraping_runs for select to authenticated using ((select public.is_admin()));

-- ── Products and offers ──────────────────────────────────────────────────────
alter table public.parts_catalog
  add column ingest_source text not null default 'manual' check (ingest_source in ('manual','import')),
  add column locked boolean not null default false,
  add column gtin text,
  add column match_key text,
  add column search_text text not null default '',
  add column tire_width numeric,
  add column tire_aspect numeric,
  add column tire_rim numeric;
create index parts_catalog_gtin on public.parts_catalog(gtin) where gtin is not null;
create index parts_catalog_match_key on public.parts_catalog(match_key) where match_key is not null;
create index parts_catalog_browse on public.parts_catalog(vehicle_category, item_type, lowest_price);

-- Every collected offer. parts_catalog.offers holds the current public copy.
create table private.catalog_offers (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.scraping_sources(id) on delete cascade,
  external_id text not null check (length(external_id) between 1 and 200),
  product_id uuid not null references public.parts_catalog(id) on delete cascade,
  identity text not null,
  url text not null check (url ~ '^https://' and length(url) <= 1000),
  price numeric(10,2) not null check (price > 0 and price <= 100000),
  in_stock boolean,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_run uuid not null,
  removed_at timestamptz,
  unique (source_id, external_id)
);
create index catalog_offers_product on private.catalog_offers(product_id);
create index catalog_offers_seen on private.catalog_offers(last_seen_at) where removed_at is null;
alter table private.catalog_offers enable row level security;
revoke all on private.catalog_offers from public, anon, authenticated;

create function private.catalog_max_age() returns interval language sql immutable as $$ select interval '7 days' $$;

-- Only built-in functions, so these small helpers can be inlined.
create function private.catalog_norm(p text) returns text language sql immutable as $$
  select translate(lower(coalesce(p, '')), 'čćšžđäöüßáéíóúàèìòùâêîôûëïñ', 'ccszdaousaeiouaeiouaeiouein');
$$;

-- A valid worldwide product number padded to 14 digits. Numbers a shop assigns
-- for its own use would join unrelated products, so they do not count.
create function private.catalog_gtin(p text) returns text language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p, ''), '[\s-]', '', 'g'); total integer;
begin
  if d !~ '^(\d{8}|\d{12,14})$' or d ~ '^0+$' then return null; end if;
  if (length(d) = 13 and d ~ '^(2|02|04)') or (length(d) = 12 and d ~ '^[24]') or (length(d) = 8 and d ~ '^[02]') then return null; end if;
  d := lpad(d, 14, '0');
  select sum(substr(d, i, 1)::integer * case when i % 2 = 1 then 3 else 1 end) into total from generate_series(1, 13) i;
  if (10 - total % 10) % 10 <> right(d, 1)::integer then return null; end if;
  return d;
end;
$$;

-- width, aspect, rim, 'c' for a commercial size
create function private.catalog_tire_size(p_title text, a jsonb) returns text[] language sql immutable as $$
  select coalesce(
    regexp_match(private.catalog_norm(a->>'size'), '(?<!\d)(\d{3})\s*/\s*(\d{2})\s*(?:z?r|b|-)?\s*f?\s*(\d{2}(?:[.,]\d)?)(?!\d)\s*(c\M)?'),
    regexp_match(private.catalog_norm(p_title), '(?<!\d)(\d{3})\s*/\s*(\d{2})\s*(?:z?r|b|-)?\s*f?\s*(\d{2}(?:[.,]\d)?)(?!\d)\s*(c\M)?'));
$$;

-- What identifies a product when no worldwide number is available. Null means
-- the data is not certain enough to join it with another product.
create function private.catalog_match_key(p_type text, p_brand text, p_title text, a jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare
  brand text := regexp_replace(private.catalog_norm(p_brand), '[^a-z0-9]+', '', 'g');
  s text := private.catalog_norm(p_title);
  size text[]; idx text[]; code text; flags text := '';
begin
  if brand = '' then return null; end if;
  if p_type = 'part' then
    code := regexp_replace(private.catalog_norm(a->>'oemNumber'), '[^a-z0-9]+', '', 'g');
    return case when length(code) >= 5 then 'part:' || brand || ':' || code end;
  end if;
  size := private.catalog_tire_size(p_title, a);
  if size is null then return null; end if;
  s := regexp_replace(s, '(?<!\d)(\d{3})\s*/\s*(\d{2})\s*(?:z?r|b|-)?\s*f?\s*(\d{2}(?:[.,]\d)?)(?!\d)\s*(c\M)?', ' ', 'g');
  idx := regexp_match(s, '\m(\d{2,3}(?:/\d{2,3})?)\s?([a-z])\M');
  if coalesce(a->>'loadIndex', '') <> '' and coalesce(a->>'speedRating', '') <> '' then
    idx := array[lower(a->>'loadIndex'), lower(a->>'speedRating')];
  end if;
  if idx is null then return null; end if;
  s := regexp_replace(s, '\m\d{2,3}(/\d{2,3})?\s?[a-z]\M', ' ', 'g');
  if a->>'xl' = 'true' or s ~ '\m(xl|extra load|reinforced)\M' then flags := flags || 'xl'; end if;
  if a->>'runFlat' = 'true' or s ~ '\m(rft|run ?flat|run-flat|rof|ssr|zp|emt)\M' then flags := flags || 'rf'; end if;
  s := replace(s, private.catalog_norm(btrim(p_brand)), ' ');
  s := regexp_replace(s, '\m(xl|extra load|reinforced|rft|run ?flat|run-flat|rof|ssr|zp|emt|tl|3pmsf|m\+s|(avto)?pnevmatik[aei]?|gum[aeio]?|zimsk[aeio]|letn[aeio]|celoletn[aeio])\M', ' ', 'g');
  s := regexp_replace(s, '[^a-z0-9]+', '', 'g');
  if length(s) < 2 then return null; end if;
  return concat_ws(':', 'tire', brand, size[1] || '/' || size[2] || 'r' || replace(size[3], ',', '.') || coalesce(size[4], ''),
    idx[1] || idx[2], s, coalesce(a->>'season', '') || '+' || flags);
end;
$$;

-- A first import grows the tables faster than their statistics, and a plan kept
-- from the empty tables would scan everything for each item. Functions that look
-- up single products therefore always use the indexes (enable_seqscan = off).

-- The offers of a product: what was entered by hand, then the current offers of
-- approved shops, one per shop. plpgsql keeps the plan between products.
create function private.catalog_all_offers(p_product uuid, p_offers jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' set enable_seqscan = off set plan_cache_mode = force_generic_plan as $$
declare manual jsonb; live jsonb;
begin
  select jsonb_agg(e.o order by e.n) into manual from jsonb_array_elements(p_offers) with ordinality as e(o, n)
  where jsonb_typeof(e.o) = 'object' and not e.o ? 'sourceId';
  select jsonb_agg(x.offer order by x.price, x.shop) into live from (
    select distinct on (s.id) o.price, coalesce(nullif(s.name, ''), s.domain) as shop, jsonb_build_object(
      'shop', coalesce(nullif(s.name, ''), s.domain), 'domain', s.domain, 'price', o.price, 'currency', 'EUR',
      'url', o.url, 'inStock', o.in_stock, 'lastSeenAt', o.last_seen_at, 'sourceId', s.id) as offer
    from private.catalog_offers o join public.scraping_sources s on s.id = o.source_id
    where o.product_id = p_product and o.removed_at is null and s.approved
      and o.last_seen_at > now() - private.catalog_max_age()
    order by s.id, (o.in_stock is false), o.price, o.external_id) x;
  return coalesce(manual, '[]'::jsonb) || coalesce(live, '[]'::jsonb);
end;
$$;

-- The database alone decides the lowest price, the offer count and the keys.
create function private.guard_catalog_product() returns trigger
language plpgsql security definer set search_path = '' as $$
declare size text[];
begin
  -- Trusted server code has no user in its token. What an administrator wrote
  -- or corrected is never replaced by an import.
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.ingest_source := 'manual';
      new.locked := true;
    else
      new.ingest_source := old.ingest_source;
      new.locked := old.locked or (new.title, new.brand, new.image_url, new.item_type, new.vehicle_category, new.attributes)
        is distinct from (old.title, old.brand, old.image_url, old.item_type, old.vehicle_category, old.attributes);
    end if;
  end if;
  new.gtin := private.catalog_gtin(new.attributes->>'gtin');
  new.match_key := private.catalog_match_key(new.item_type, new.brand, new.title, new.attributes);
  size := case when new.item_type = 'tire' then private.catalog_tire_size(new.title, new.attributes) end;
  new.tire_width := size[1]::numeric;
  new.tire_aspect := size[2]::numeric;
  new.tire_rim := replace(size[3], ',', '.')::numeric;
  new.search_text := private.catalog_norm(concat_ws(' ', new.title, new.brand, new.attributes->>'size',
    new.attributes->>'oemNumber', regexp_replace(new.attributes->>'oemNumber', '[^[:alnum:]]', '', 'g'),
    new.attributes->>'partType', new.attributes->>'gtin'));
  new.offers := private.catalog_all_offers(new.id, new.offers);
  new.offer_count := jsonb_array_length(new.offers);
  select min((o->>'price')::numeric) into new.lowest_price from jsonb_array_elements(new.offers) o
  where jsonb_typeof(o->'price') = 'number' and (o->>'price')::numeric > 0
    and coalesce(o->>'inStock', '') <> 'false' and coalesce(o->>'currency', 'EUR') = 'EUR'
    and (coalesce(o->>'url', '') = '' or o->>'url' ~ '^https://');
  return new;
end;
$$;
create trigger guard_catalog_product before insert or update on public.parts_catalog
for each row execute function private.guard_catalog_product();
update public.parts_catalog set locked = true;

create function private.catalog_refresh(p_products uuid[]) returns integer
language plpgsql security definer set search_path = '' set enable_seqscan = off set plan_cache_mode = force_generic_plan as $$
declare n integer;
begin
  update public.parts_catalog p set offers = p.offers from (select distinct unnest(p_products) as id) u
  where p.id = u.id and private.catalog_all_offers(p.id, p.offers) is distinct from p.offers;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- An approval covers one shop and one address. Changing either ends it, and a
-- shop without an approval is not shown.
create function private.guard_scraping_source() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if auth.uid() is not null then
      new.last_scraped_at := old.last_scraped_at; new.last_success_at := old.last_success_at;
      new.last_run_status := old.last_run_status; new.last_error := old.last_error;
      new.last_counts := old.last_counts; new.next_allowed_at := old.next_allowed_at;
    end if;
    if (new.domain, new.kind, new.source_url) is distinct from (old.domain, old.kind, old.source_url) then
      new.approved := false;
      new.next_allowed_at := null;
    end if;
  end if;
  if new.approved and (btrim(new.permission_note) = '' or new.source_url = '') then
    if tg_op = 'UPDATE' and old.approved then
      new.approved := false;
    else
      raise check_violation using message = 'Za odobritev vpišite naslov vira in opombo o pisnem dovoljenju.';
    end if;
  end if;
  new.approved_at := case when not new.approved then null
    when tg_op = 'UPDATE' and old.approved then old.approved_at else now() end;
  return new;
end;
$$;
create trigger guard_scraping_source before insert or update on public.scraping_sources
for each row execute function private.guard_scraping_source();

create function private.scraping_source_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare products uuid[];
begin
  select array_agg(distinct product_id) into products from private.catalog_offers where source_id = old.id and removed_at is null;
  if tg_op = 'DELETE' then
    delete from private.catalog_offers where source_id = old.id;
  elsif new.domain is distinct from old.domain then
    update private.catalog_offers set removed_at = now() where source_id = old.id and removed_at is null;
  end if;
  perform private.catalog_refresh(products);
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger scraping_source_removed before delete on public.scraping_sources
for each row execute function private.scraping_source_changed();
create trigger scraping_source_changed after update on public.scraping_sources
for each row when ((old.domain, old.name, old.approved) is distinct from (new.domain, new.name, new.approved))
execute function private.scraping_source_changed();

-- Withdrawing a large shop changes thousands of products, which takes longer
-- than a browser request normally may. Row security still decides who can do it.
create function public.manage_scraping_source(p_source uuid, p_action text) returns void
language plpgsql security invoker set search_path = '' set statement_timeout = '120s' as $$
begin
  if p_action = 'delete' then delete from public.scraping_sources where id = p_source;
  elsif p_action in ('approve', 'revoke') then update public.scraping_sources set approved = p_action = 'approve' where id = p_source;
  else raise check_violation using message = 'Neznano dejanje.'; end if;
  if not found then raise insufficient_privilege using message = 'Vir ne obstaja več ali ga ni dovoljeno spremeniti.'; end if;
end;
$$;

-- ── Runs ─────────────────────────────────────────────────────────────────────
create function private.catalog_block_reason(s public.scraping_sources) returns text
language sql immutable set search_path = '' as $$
  select case when s.id is null then 'not_found' when not s.approved then 'not_approved'
    when s.status <> 'active' then 'paused' when btrim(s.permission_note) = '' then 'no_permission'
    when s.source_url = '' then 'no_url' end;
$$;

-- Why a run may not continue, or null. The approval must still cover the address
-- the run started with.
create function private.catalog_run_block(r public.scraping_runs) returns text
language plpgsql stable security definer set search_path = '' as $$
declare s public.scraping_sources;
begin
  if r.id is null or r.status <> 'running' then return 'closed'; end if;
  select * into s from public.scraping_sources where id = r.source_id;
  if s.id is not null and (s.domain, s.kind, s.source_url) is distinct from (r.domain, r.kind, r.source_url) then return 'not_approved'; end if;
  return private.catalog_block_reason(s);
end;
$$;

-- A server that stopped leaves its run without a heartbeat.
create function private.catalog_close_abandoned() returns void
language sql security definer set search_path = '' as $$
  with closed as (
    update public.scraping_runs set status = 'interrupted', finished_at = now(), error = 'Zajem je bil prekinjen.'
    where status = 'running' and heartbeat_at < now() - interval '15 minutes' returning source_id)
  update public.scraping_sources set last_run_status = 'interrupted', last_error = 'Zajem je bil prekinjen.'
  where id in (select source_id from closed);
$$;

-- Once a day after 3:00 local time. An interrupted run is repeated after two hours.
create function private.catalog_is_due(p_source uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select from public.scraping_runs where source_id = p_source and (
    started_at > now() - interval '2 hours' or status = 'running' or (status <> 'interrupted' and started_at >=
      ((date_trunc('day', (now() at time zone 'Europe/Ljubljana') - interval '3 hours') + interval '3 hours') at time zone 'Europe/Ljubljana'))));
$$;

create function public.catalog_due_sources() returns setof uuid
language sql security definer set search_path = '' as $$
  select private.catalog_close_abandoned();
  select s.id from public.scraping_sources s
  where private.catalog_block_reason(s) is null and coalesce(s.next_allowed_at, '-infinity') <= now() and private.catalog_is_due(s.id)
  order by s.last_scraped_at nulls first;
$$;

-- p_trigger 'preview' only checks and returns the settings; nothing is written.
create function public.catalog_start_run(p_source uuid, p_trigger text, p_actor uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.scraping_sources; reason text; run uuid;
begin
  if p_trigger <> 'preview' then perform private.catalog_close_abandoned(); end if;
  if p_trigger = 'preview' then select * into s from public.scraping_sources where id = p_source;
  else select * into s from public.scraping_sources where id = p_source for update; end if;
  reason := private.catalog_block_reason(s);
  if reason is null and exists (select from public.scraping_runs where source_id = p_source and status = 'running') then reason := 'running'; end if;
  if reason is null and s.next_allowed_at > now() then reason := 'retry_later'; end if;
  if reason is not null then raise exception 'catalog:%', reason; end if;
  if p_trigger <> 'preview' then
    if p_trigger = 'schedule' and not private.catalog_is_due(p_source) then raise exception 'catalog:not_due'; end if;
    insert into public.scraping_runs(source_id, domain, kind, source_url, trigger, actor_id)
      values (s.id, s.domain, s.kind, s.source_url, p_trigger, p_actor) returning id into run;
  end if;
  return jsonb_build_object('runId', run, 'sourceId', s.id, 'domain', s.domain, 'name', s.name, 'kind', s.kind, 'sourceUrl', s.source_url,
    'urlContains', s.url_contains, 'category', s.category, 'vehicleCategory', s.vehicle_category, 'useImages', s.use_images,
    'maxItems', s.max_items, 'maxPages', s.max_pages, 'delayMs', s.delay_ms);
exception when unique_violation then raise exception 'catalog:running';
end;
$$;

-- Called before every request. Returns null while the run may continue.
create function public.catalog_run_heartbeat(p_run uuid, p_counters jsonb default null) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.scraping_runs; reason text;
begin
  select * into r from public.scraping_runs where id = p_run;
  reason := private.catalog_run_block(r);
  if reason is null then
    update public.scraping_runs set heartbeat_at = now(), counters = coalesce(p_counters, counters) where id = p_run and status = 'running';
  end if;
  return reason;
end;
$$;

create function private.catalog_find_product(p_type text, p_brand text, p_gtin text, p_key text) returns uuid
language plpgsql stable security definer set search_path = '' set enable_seqscan = off set plan_cache_mode = force_generic_plan as $$
declare wanted text := regexp_replace(private.catalog_norm(p_brand), '[^a-z0-9]+', '', 'g'); found_id uuid; candidates integer;
begin
  if p_gtin is not null then
    select p.id into found_id from public.parts_catalog p,
      lateral (select regexp_replace(private.catalog_norm(p.brand), '[^a-z0-9]+', '', 'g') as b) k
    where p.gtin = p_gtin and p.item_type = p_type and (wanted = '' or k.b = '' or strpos(k.b, wanted) > 0 or strpos(wanted, k.b) > 0)
    order by (p.ingest_source = 'manual') desc, p.created_at, p.id limit 1;
    if found_id is not null then return found_id; end if;
  end if;
  if p_key is null then return null; end if;
  select count(*), (array_agg(id))[1] into candidates, found_id from public.parts_catalog
  where match_key = p_key and (p_gtin is null or gtin is null);
  return case when candidates = 1 then found_id end;
end;
$$;

-- Saves up to 200 checked items in one transaction.
create function public.catalog_ingest_batch(p_run uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' set enable_seqscan = off set plan_cache_mode = force_generic_plan set statement_timeout = '60s' as $$
declare
  r public.scraping_runs; reason text; item jsonb; attrs jsonb; ext text; kind text; item_gtin text; item_key text; who text; host text;
  prev private.catalog_offers; pid uuid; touched uuid[] := '{}'; created integer := 0; matched integer := 0; updated integer := 0; shared boolean;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 200 then
    raise check_violation using message = 'catalog:bad_batch';
  end if;
  select * into r from public.scraping_runs where id = p_run for update;
  perform from public.scraping_sources where id = r.source_id for share;
  reason := private.catalog_run_block(r);
  if reason is not null then raise exception 'catalog:%', reason; end if;
  -- Two shops must not create the same product at the same moment.
  perform pg_advisory_xact_lock(hashtextextended('catalog-ingest', 0));

  for item in select value from jsonb_array_elements(p_items) loop
    ext := item->>'externalId';
    kind := item->>'itemType';
    attrs := coalesce(item->'attributes', '{}'::jsonb);
    host := substring(item->>'url' from '^https://([a-z0-9.-]+)([/?#]|$)');
    if host is null or (host <> r.domain and right(host, length(r.domain) + 1) <> '.' || r.domain) then
      raise check_violation using message = 'catalog:bad_url';
    end if;
    item_gtin := private.catalog_gtin(attrs->>'gtin');
    item_key := private.catalog_match_key(kind, item->>'brand', item->>'title', attrs);
    who := concat_ws('|', kind, coalesce(item_gtin, ''), coalesce(item_key, ''));
    select * into prev from private.catalog_offers where source_id = r.source_id and external_id = ext;
    pid := null;
    if prev.id is not null then
      touched := touched || prev.product_id;
      if prev.identity = who then pid := prev.product_id; end if;
    end if;
    if pid is not null then updated := updated + 1;
    else
      pid := private.catalog_find_product(kind, item->>'brand', item_gtin, item_key);
      if pid is not null then matched := matched + 1;
      else
        insert into public.parts_catalog(item_type, vehicle_category, title, brand, image_url, attributes, ingest_source)
        values (kind, item->>'vehicleCategory', item->>'title', coalesce(item->>'brand', ''), coalesce(item->>'imageUrl', ''), attrs, 'import')
        returning id into pid;
        created := created + 1;
      end if;
    end if;
    -- Only products an import created and nobody corrected or hid follow the shop.
    shared := exists (select from private.catalog_offers where product_id = pid and source_id <> r.source_id and removed_at is null);
    update public.parts_catalog p set
      title = case when shared then p.title else item->>'title' end,
      brand = case when shared and p.brand <> '' then p.brand else coalesce(item->>'brand', '') end,
      image_url = case when shared and p.image_url <> '' then p.image_url else coalesce(item->>'imageUrl', '') end,
      attributes = case when shared then attrs || p.attributes else attrs end,
      vehicle_category = case when shared then p.vehicle_category else item->>'vehicleCategory' end
    where p.id = pid and p.ingest_source = 'import' and not p.locked and p.status = 'active'
      and (p.title, p.brand, p.image_url, p.attributes, p.vehicle_category) is distinct from (
        case when shared then p.title else item->>'title' end,
        case when shared and p.brand <> '' then p.brand else coalesce(item->>'brand', '') end,
        case when shared and p.image_url <> '' then p.image_url else coalesce(item->>'imageUrl', '') end,
        case when shared then attrs || p.attributes else attrs end,
        case when shared then p.vehicle_category else item->>'vehicleCategory' end);
    insert into private.catalog_offers(source_id, external_id, product_id, identity, url, price, in_stock, last_run)
    values (r.source_id, ext, pid, who, item->>'url', (item->>'price')::numeric, (item->>'inStock')::boolean, r.id)
    on conflict (source_id, external_id) do update set product_id = excluded.product_id, identity = excluded.identity, url = excluded.url,
      price = excluded.price, in_stock = excluded.in_stock, last_seen_at = now(), last_run = excluded.last_run, removed_at = null;
    touched := touched || pid;
  end loop;
  perform private.catalog_refresh(touched);
  update public.scraping_runs set heartbeat_at = now() where id = r.id;
  return jsonb_build_object('created', created, 'matched', matched, 'updated', updated);
end;
$$;

-- Only a complete run removes offers that are gone. A result that lost more than
-- half of the offers is treated as incomplete; those offers expire on their own.
create function public.catalog_finish_run(p_run uuid, p_status text, p_error text default null, p_counters jsonb default '{}'::jsonb,
  p_retry_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare r public.scraping_runs; reason text; seen integer; gone integer; products uuid[]; removed integer := 0;
begin
  if p_status not in ('ok', 'partial', 'failed', 'stopped', 'interrupted') then raise check_violation using message = 'catalog:bad_status'; end if;
  select * into r from public.scraping_runs where id = p_run for update;
  if r.id is null or r.status <> 'running' then return jsonb_build_object('status', r.status); end if;
  if p_status = 'ok' then
    reason := private.catalog_run_block(r);
    select count(*) filter (where last_run = r.id), count(*) filter (where last_run <> r.id and removed_at is null)
      into seen, gone from private.catalog_offers where source_id = r.source_id;
    if reason is not null then
      p_status := 'stopped'; p_error := 'Vir med zajemom ni bil več odobren ali aktiven.';
    elsif seen = 0 then
      p_status := 'failed'; p_error := 'Vir ni vrnil nobenega uporabnega izdelka.';
    elsif gone > seen and gone >= 10 then
      p_status := 'partial'; p_error := 'Vir je vrnil precej manj izdelkov kot prej. Manjkajoče ponudbe niso bile odstranjene.';
    else
      with u as (update private.catalog_offers set removed_at = now()
        where source_id = r.source_id and last_run <> r.id and removed_at is null returning product_id)
      select array_agg(distinct product_id), count(*) into products, removed from u;
      perform private.catalog_refresh(products);
    end if;
  end if;
  p_counters := coalesce(p_counters, '{}'::jsonb) || jsonb_build_object('removed', removed);
  update public.scraping_runs set status = p_status, error = left(p_error, 500), counters = p_counters, finished_at = now(), heartbeat_at = now() where id = r.id;
  update public.scraping_sources set last_scraped_at = now(), last_run_status = p_status, last_error = left(p_error, 500), last_counts = p_counters,
    last_success_at = case when p_status = 'ok' then now() else last_success_at end, next_allowed_at = p_retry_at
  where id = r.source_id;
  return jsonb_build_object('status', p_status, 'error', p_error, 'removed', removed);
end;
$$;

-- Daily housekeeping: takes expired offers off the pages and drops old leftovers.
create function public.catalog_expire_offers() returns integer
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare products uuid[]; n integer;
begin
  with u as (update private.catalog_offers set removed_at = now()
    where removed_at is null and last_seen_at <= now() - private.catalog_max_age() returning product_id)
  select array_agg(distinct product_id), count(*) into products, n from u;
  perform private.catalog_refresh(products);
  delete from private.catalog_offers where removed_at < now() - interval '90 days';
  delete from public.parts_catalog p where p.ingest_source = 'import' and not p.locked and p.status = 'active' and p.offer_count = 0
    and not exists (select from private.catalog_offers o where o.product_id = p.id);
  delete from public.scraping_runs where started_at < now() - interval '180 days';
  return n;
end;
$$;

-- ── Browsing ─────────────────────────────────────────────────────────────────
-- Counts and filter choices for one kind of vehicle, without loading products.
create function public.catalog_facets(p_category text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with visible as (select item_type, brand, lowest_price, coalesce(attributes->>'partGroup', '') as g, coalesce(attributes->>'partType', '') as t
    from public.parts_catalog where vehicle_category = p_category and status = 'active' and (ingest_source = 'manual' or offer_count > 0))
  select jsonb_build_object(
    'counts', coalesce((select jsonb_agg(jsonb_build_object('itemType', item_type, 'group', g, 'type', t, 'count', n))
      from (select item_type, g, t, count(*) as n from visible group by 1, 2, 3) c), '[]'::jsonb),
    'brands', coalesce((select jsonb_agg(jsonb_build_object('itemType', item_type, 'brand', brand) order by brand)
      from (select distinct item_type, brand from visible where brand <> '') b), '[]'::jsonb),
    'maxPrice', (select max(lowest_price) from visible));
$$;

-- ── Grants ───────────────────────────────────────────────────────────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and (p.proname like 'catalog\_%' or p.proname in ('guard_catalog_product', 'guard_scraping_source', 'scraping_source_changed')))
       or (n.nspname = 'public' and p.proname in ('catalog_due_sources', 'catalog_start_run', 'catalog_run_heartbeat', 'catalog_ingest_batch',
         'catalog_finish_run', 'catalog_expire_offers', 'catalog_facets', 'manage_scraping_source')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.name);
    if f.proname = 'catalog_facets' then execute format('grant execute on function %s to anon, authenticated', f.name);
    elsif f.proname = 'manage_scraping_source' then execute format('grant execute on function %s to authenticated', f.name);
    elsif f.nspname = 'public' then execute format('grant execute on function %s to service_role', f.name); end if;
  end loop;
end $$;

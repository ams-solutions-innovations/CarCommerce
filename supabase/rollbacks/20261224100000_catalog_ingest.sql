-- Removes automatic price collection. Collected products, offers and the run
-- history are lost; products an administrator wrote or corrected stay.
drop trigger scraping_source_changed on public.scraping_sources;
drop trigger scraping_source_removed on public.scraping_sources;
drop trigger guard_scraping_source on public.scraping_sources;
drop trigger guard_catalog_product on public.parts_catalog;

delete from public.parts_catalog where ingest_source = 'import' and not locked;
update public.parts_catalog p set offers = m.offers, offer_count = jsonb_array_length(m.offers), lowest_price = (
    select min((o->>'price')::numeric) from jsonb_array_elements(m.offers) o
    where jsonb_typeof(o->'price') = 'number' and (o->>'price')::numeric > 0)
from (select id, coalesce((select jsonb_agg(o) from jsonb_array_elements(offers) o where not o ? 'sourceId'), '[]'::jsonb) as offers
  from public.parts_catalog) m
where m.id = p.id;

drop function public.catalog_facets(text);
drop function public.catalog_expire_offers();
drop function public.catalog_finish_run(uuid, text, text, jsonb, timestamptz);
drop function public.catalog_ingest_batch(uuid, jsonb);
drop function public.catalog_run_heartbeat(uuid, jsonb);
drop function public.catalog_start_run(uuid, text, uuid);
drop function public.catalog_due_sources();
drop function private.catalog_find_product(text, text, text, text);
drop function private.catalog_is_due(uuid);
drop function private.catalog_close_abandoned();
drop function private.catalog_run_block(public.scraping_runs);
drop function private.catalog_block_reason(public.scraping_sources);
drop function public.manage_scraping_source(uuid, text);
drop function private.scraping_source_changed();
drop function private.guard_scraping_source();
drop function private.catalog_refresh(uuid[]);
drop function private.guard_catalog_product();
drop function private.catalog_all_offers(uuid, jsonb);
drop function private.catalog_match_key(text, text, text, jsonb);
drop function private.catalog_tire_size(text, jsonb);
drop function private.catalog_gtin(text);
drop function private.catalog_norm(text);
drop function private.catalog_max_age();

drop table private.catalog_offers;
drop table public.scraping_runs;
drop index public.parts_catalog_browse;
alter table public.parts_catalog drop column ingest_source, drop column locked, drop column gtin, drop column match_key,
  drop column search_text, drop column tire_width, drop column tire_aspect, drop column tire_rim;
alter table public.scraping_sources drop constraint scraping_sources_url_host;
alter table public.scraping_sources drop column kind, drop column source_url, drop column url_contains, drop column vehicle_category,
  drop column use_images, drop column max_items, drop column max_pages, drop column delay_ms, drop column approved_at,
  drop column last_success_at, drop column last_run_status, drop column last_error, drop column last_counts, drop column next_allowed_at;

-- After loading the fixture and migration into an empty PostgreSQL database.
do $$
declare
  n int;
  portal platform_t;
  after_row jsonb;
  page jsonb;
  cur_id uuid;
  seen int;
  t timestamptz;
begin
 create temp table visited(id uuid primary key);
 foreach n in array array[50,1000,10000] loop
   perform seed(n);
   foreach portal in array enum_range(null::platform_t) loop
     truncate visited;
     after_row := null;
     t := clock_timestamp();
     loop
       page := marketplace_page(portal,'{}',after_row);
       if page->>'total' <> n::text or jsonb_array_length(page->'items') > 24 or page::text like '%never-return%'
         then raise exception 'Unexpected payload'; end if;
       insert into visited select (r->>'id')::uuid from jsonb_array_elements(page->'items') r;
       after_row := page->'next';
       exit when after_row = 'null'::jsonb;
     end loop;
     select count(*) into seen from visited join listings using(id) where platform=portal and status='active' and item_type='vehicle';
     if seen<>n then raise exception 'Wrong count % of %',seen,n; end if;
     raise notice '% % distinct listings in %',portal,seen,clock_timestamp()-t;
   end loop;
   if marketplace_page('avto','{"make":["volkswagen","vw"],"model":["golf"],"priceFrom":12000,"priceTo":16000}',null,0)->>'total' <> (n/5)::text then raise exception 'Wrong price filter'; end if;
   if marketplace_page('navtika','{"lengthFrom":10,"lengthTo":10}',null,0)->>'total' <> ((n+2)/3)::text then raise exception 'Wrong length filter'; end if;
 end loop;
 page := marketplace_page('avto','{"sort":"price-asc"}',null,5);
 cur_id := (page->'next'->>'id')::uuid;
 update listings set status='sold' where id=cur_id;
 page := marketplace_page('avto','{"sort":"price-asc"}',page->'next',5);
 if page->>'total'<>'9999' or (page->'items'->0->>'id')::uuid >= cur_id then raise exception 'Sold cursor'; end if;
end $$;
insert into listings(platform,brand,status,item_type,data) values
 ('avto','Toyota','sold','vehicle','{"category":"avto"}'),
 ('avto','Toyota','active','parts','{"category":"avto"}'),
 ('avto','Toyota','active','vehicle','{"category":"avto","isRental":true}'),
 ('avto','Toyota','active','vehicle','{"category":"avto","entryType":"auction"}'),
 ('avto','Honda','active','vehicle','{"category":"motor"}');
set role anon;
do $$
begin
 if avto_brand_inventory('avto') is distinct from '{"Volkswagen":9999}'::jsonb
    or avto_brand_inventory('moto') is distinct from '{"Honda":1}'::jsonb
    or avto_brand_inventory('unknown') is distinct from '{}'::jsonb
 then raise exception 'Incorrect public brand inventory'; end if;
end $$;
reset role;

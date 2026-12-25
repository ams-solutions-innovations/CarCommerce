-- The database chooses and orders listings by the price the buyer sees, on both portals:
-- a sale price counts, and "price on request" is neither cheap nor within a price range.
-- Commercial vehicles include machinery, because the search offers its types there.
create or replace function public.marketplace_page(
  p_platform public.platform_t, p_filters jsonb default '{}',
  p_cursor jsonb default null, p_size integer default 24
) returns jsonb language plpgsql stable security invoker set search_path = pg_catalog as $$
declare
  marine boolean := p_platform = 'navtika';
  ordering text := coalesce(p_filters->>'sort', '');
  take_n integer := least(48, greatest(0, coalesce(p_size, 24)));
  makes text[] := array(select jsonb_array_elements_text(p_filters->'make'));
  models text[] := array(select jsonb_array_elements_text(p_filters->'model'));
  min_price numeric := (p_filters->>'priceFrom')::numeric;
  max_price numeric := (p_filters->>'priceTo')::numeric;
  category text := p_filters->>'cat';
  result jsonb;
begin
  if p_platform is null or ordering not in ('','price-asc','price-desc','year-desc','length-asc','km-asc','power-desc')
    or jsonb_typeof(p_filters) <> 'object' or pg_column_size(p_filters) > 16384 then
    raise invalid_parameter_value using message = 'Invalid search';
  end if;
  -- The pilot has no paid offers. Preserve the existing promotion rules if enabled later.
  if exists (select from public.listings where platform=p_platform and status='active'
             and promotion->>'tier'='sponsored') then
    return jsonb_build_object('legacy',true);
  end if;
  with inventory as materialized (
    select id, created_at, brand, model, year,
      case when data->>'callForPrice'='true' then 0 else
        coalesce(case when (data->>'salePriceEur') ~ '^[0-9]{1,12}([.][0-9]+)?$'
                      then nullif((data->>'salePriceEur')::numeric,0) end, price, 0) end as amount,
      case when (data->>'lengthM') ~ '^[0-9]{1,6}([.][0-9]+)?$' then (data->>'lengthM')::numeric end as metres,
      case when coalesce(data->>'mileageKm',data->>'mileage') ~ '^[0-9]{1,10}$'
           then coalesce(data->>'mileageKm',data->>'mileage')::numeric end as km,
      case when (data->>'powerKw') ~ '^[0-9]{1,7}([.][0-9]+)?$' then (data->>'powerKw')::numeric end as power,
      data->'location'->>'country' as country, data->>'country' as other_country,
      data->'location'->>'region' as region
    from public.listings
    where platform=p_platform and status='active' and item_type='vehicle'
      and data->>'entryType' is distinct from 'auction'
      and (category is null or data->>'category'=category
        or (not marine and category in ('moto','motor') and data->>'category' in ('moto','motor'))
        or (not marine and category='gospodarska' and data->>'category'='mehanizacija'))
      and case when marine then
          coalesce(data->>'isRental'='true',false) = coalesce((p_filters->>'rental')::boolean,coalesce(data->>'isRental'='true',false))
        else (coalesce(data->>'isRental'='true',false) or coalesce(data->>'listingType'='rental',false))
          = coalesce((p_filters->>'rental')::boolean,false) end
  ), matches as materialized (
    select id, created_at, case ordering
      when 'price-asc' then case when amount=0 then '-Infinity'::numeric else -amount end
      when 'price-desc' then amount
      when 'year-desc' then coalesce(year,0)
      when 'length-asc' then coalesce(-metres,'-Infinity'::numeric)
      when 'km-asc' then coalesce(-km,'-Infinity'::numeric)
      when 'power-desc' then coalesce(power,0) else 0 end as rank_value
    from inventory
    where (cardinality(makes)=0 or (case when marine then brand else lower(trim(brand)) end)=any(makes))
      and (cardinality(models)=0 or (case when marine then model else lower(trim(model)) end)=any(models))
      and case when amount=0 then
          coalesce((p_filters->>'unpriced')::boolean,min_price is null and max_price is null)
        else (min_price is null or amount>=min_price) and (max_price is null or amount<=max_price) end
      and (not (p_filters ? 'yearFrom') or year>=(p_filters->>'yearFrom')::int or (marine and year is null))
      and (not (p_filters ? 'yearTo') or year<=(p_filters->>'yearTo')::int or (marine and year is null))
      and (not (p_filters ? 'lengthFrom') or metres>=(p_filters->>'lengthFrom')::numeric)
      and (not (p_filters ? 'lengthTo') or metres is null or metres<=(p_filters->>'lengthTo')::numeric)
      and (not (p_filters ? 'mileageFrom') or km>=(p_filters->>'mileageFrom')::numeric)
      and (not (p_filters ? 'mileageTo') or km<=(p_filters->>'mileageTo')::numeric)
      and (not (p_filters ? 'country') or country=p_filters->>'country' or other_country=p_filters->>'country')
      and (not (p_filters ? 'region') or region=p_filters->>'region')
  ), window_rows as materialized (
    select * from matches
    where p_cursor is null or (rank_value,created_at,id) <
      ((p_cursor->>'rank')::numeric,(p_cursor->>'created')::timestamptz,(p_cursor->>'id')::uuid)
    order by rank_value desc, created_at desc, id desc limit take_n+1
  ), page as (
    select * from window_rows order by rank_value desc,created_at desc,id desc limit take_n
  ), scale as (
    select ceil(greatest(10000,max(amount))/10000)*10000 as top from inventory
  )
  select jsonb_build_object(
    'total',(select count(*) from matches),
    'available',exists(select from inventory),
    'distribution',case when not marine and p_cursor is null and take_n>0 then
      (select jsonb_build_object('max',top,'bins',(
        select jsonb_object_agg(bucket,n) from (
          select least(23,floor(amount/top*24)) as bucket,count(*) as n
          from inventory where amount>0 group by 1
        ) bins)) from scale) end,
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',l.id,'owner_id',l.owner_id,'platform',l.platform,'item_type',l.item_type,
      'status',l.status,'title',l.title,'brand',l.brand,'model',l.model,'year',l.year,
      'price',l.price,'images',l.images,'data',l.data,'promotion',l.promotion,
      'created_at',l.created_at,'updated_at',l.updated_at
    ) order by p.rank_value desc,p.created_at desc,p.id desc)
      from page p join public.listings l using(id)),'[]'::jsonb),
    'next',case when take_n>0 and (select count(*) from window_rows)>take_n then
      (select jsonb_build_object('rank',rank_value::text,'created',created_at,'id',id)
       from page order by rank_value,created_at,id limit 1) end
  ) into result;
  return result;
end;
$$;

create or replace function public.avto_brand_inventory(p_category text)
returns jsonb language sql stable security invoker set search_path = pg_catalog as $$
    select coalesce(jsonb_object_agg(brand, n), '{}'::jsonb)
    from (
        select brand, count(*) as n
        from public.listings
        where platform = 'avto' and status = 'active' and item_type = 'vehicle'
          and brand is not null and brand <> ''
          and data->>'entryType' is distinct from 'auction'
          and data->>'isRental' is distinct from 'true'
          and data->>'listingType' is distinct from 'rental'
          and (data->>'category' = p_category
            or (p_category in ('moto','motor') and data->>'category' in ('moto','motor'))
            or (p_category = 'gospodarska' and data->>'category' = 'mehanizacija'))
        group by brand
    ) as counts;
$$;

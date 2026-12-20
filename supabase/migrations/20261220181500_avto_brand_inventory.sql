-- Match the public vehicle sale inventory before applying a buyer's filters.
create function public.avto_brand_inventory(p_category text)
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
            or (p_category in ('moto','motor') and data->>'category' in ('moto','motor')))
        group by brand
    ) as counts;
$$;
revoke all on function public.avto_brand_inventory(text) from public;
grant execute on function public.avto_brand_inventory(text) to anon, authenticated;

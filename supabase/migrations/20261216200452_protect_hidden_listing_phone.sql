-- Contact is public JSON. Never store a phone number on a listing when
-- its owner disabled display. Applies to direct RLS writes as well as API writes.
-- Group nested path removals before applying the higher-precedence minus operator.
create or replace function private.redact_listing_hidden_phone()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if new.data #>> '{contact,showPhone}' = 'false' then
    new.data := (new.data #- '{contact,phone}' #- '{dealerDetails,phone}' #- '{seller,phone}')
      - array['phone', 'contactPhone', 'sellerPhone'];
  end if;
  return new;
end;
$$;
revoke all on function private.redact_listing_hidden_phone() from public, anon, authenticated;
create or replace trigger zz_redact_listing_hidden_phone before insert or update of data
on public.listings for each row execute function private.redact_listing_hidden_phone();

do $$ begin
  perform set_config('app.contact_privacy_sync', 'on', true);
  update public.listings set data = data where data #>> '{contact,showPhone}' = 'false'
    and (data #> '{contact,phone}' is not null or data #> '{dealerDetails,phone}' is not null
      or data #> '{seller,phone}' is not null or data ?| array['phone','contactPhone','sellerPhone']);
  perform set_config('app.contact_privacy_sync', 'off', true);
end $$;

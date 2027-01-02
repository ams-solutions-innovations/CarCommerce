-- Removes the e-mail alerts with every saved alert. Listings stay as they are.
drop function if exists public.my_data_export();
alter function private.my_data_export_without_alerts() set schema public;
alter function public.my_data_export_without_alerts() rename to my_data_export;
grant execute on function public.my_data_export() to authenticated;

drop trigger if exists queue_alert_listing_insert on public.listings;
drop trigger if exists queue_alert_listing_update on public.listings;
drop function if exists private.queue_alert_listing();

drop function if exists public.list_search_alerts(uuid, public.platform_t);
drop function if exists public.save_search_alert(uuid, public.platform_t, uuid, text, text, boolean, uuid[]);
drop function if exists public.delete_search_alert(uuid, uuid);
drop function if exists public.stop_search_alert(uuid);
drop function if exists public.pending_alert_listings(integer);
drop function if exists public.active_search_alerts(public.platform_t, uuid, integer);
drop function if exists public.finish_alert_listings(jsonb, jsonb);
drop function if exists public.claim_alert_mail(integer);
drop function if exists public.finish_alert_mail(uuid, text);
drop function if exists private.search_alert_json(private.search_alerts);
drop function if exists private.search_alert_address(uuid);

drop table if exists private.search_alert_matches;
drop table if exists private.search_alert_queue;
drop table if exists private.search_alerts;
drop sequence if exists private.search_alert_mark;

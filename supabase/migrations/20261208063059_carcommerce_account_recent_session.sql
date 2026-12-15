-- Service-only check binds destructive operations to this session, not the
-- account's last sign-in on an unrelated device.
create or replace function public.carcommerce_recent_session(p_user_id uuid, p_session_id uuid)
returns boolean
language sql
security definer
set search_path = pg_catalog, auth
as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = p_session_id and s.user_id = p_user_id
      and s.created_at >= now() - interval '15 minutes'
      and s.created_at <= now() + interval '1 minute'
  );
$$;
revoke all on function public.carcommerce_recent_session(uuid, uuid) from public, anon, authenticated;
grant execute on function public.carcommerce_recent_session(uuid, uuid) to service_role;

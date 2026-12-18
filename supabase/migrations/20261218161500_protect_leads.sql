-- Contact creation goes through the authenticated API with Turnstile and quotas.
revoke insert on public.leads from public, anon, authenticated;
grant insert on public.leads to service_role;

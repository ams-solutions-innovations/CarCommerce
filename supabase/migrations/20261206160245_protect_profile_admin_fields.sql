-- The owner policy limits rows. Column grants limit what an owner can edit.
revoke update on table public.profiles from public, anon, authenticated;
revoke update (is_admin) on table public.profiles from public, anon, authenticated;
grant update (email, display_name, phone, avatar_url, prefs, updated_at)
  on table public.profiles to authenticated;

-- The admin UI also reads the legacy role in prefs. Keep the rest of the
-- preferences editable while reserving role changes for trusted database roles.
create function private.protect_profile_role()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $$
begin
  if current_user in ('anon', 'authenticated')
     and (new.prefs -> 'role') is distinct from (old.prefs -> 'role') then
    raise exception 'Profile role can only be changed by a trusted role'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function private.protect_profile_role()
  from public, anon, authenticated;

create trigger protect_profile_role
before update of prefs on public.profiles
for each row execute function private.protect_profile_role();

# supabase/

Database schema, RLS policies, security hardening, and CLI migrations for both portals (`avto` and `navtika`).

## Environments (Supabase Projects)

| Environment | Project Name | Project Ref | URL |
| :--- | :--- | :--- | :--- |
| **Development** | `carcommerce -dev` | `gakuvazmltztpevmbmih` (`eu-west-1`) | `https://gakuvazmltztpevmbmih.supabase.co` |
| **Production** | `carcommerce-prod` | `zaxfcooxzbgpfkigpfee` (`eu-central-1`) | `https://zaxfcooxzbgpfkigpfee.supabase.co` |

By default, the local repository is linked to **Development** (`gakuvazmltztpevmbmih`).

---

## Migration Workflow (Supabase CLI)

All schema changes are managed as ordered migrations in `supabase/migrations/`:

1. `20261122145454_schema.sql` — Base tables, enums, triggers (`schema.sql`).
2. `20261122145601_policies.sql` — Row Level Security policies (`policies.sql`).
3. `20261122145603_security.sql` — Private schema, audit log, wallets, API keys (`security.sql`).
4. `20261122145605_b2b.sql` — B2B services & digital service book (`b2b.sql`).
5. `20261122145606_auctions_autohub.sql` — AutoHub auction model, escrow & `place_bid` (`auctions_autohub.sql`).
6. `20261122145608_hardening_and_grants.sql` — Advisor hardening (`set_updated_at` search_path, `handle_new_user` revoke, `auction_payments` RLS policy & Data API table grants).

### Creating & Deploying a New Migration

```bash
# 1. Create a new migration file
supabase migration new <descriptive_name>

# 2. Push to Development database (carcommerce -dev)
npm run db:push:dev

# 3. Verify & test in Development, then push to Production (carcommerce-prod)
#    (automatically links prod, pushes migrations, and re-links dev)
npm run db:push:prod

# 4. Check migration sync status
npm run db:status
```

---

## Auth & Dashboard Checklist (Dev vs. Prod)

- **Authentication → URL Configuration**:
  - **Dev (`gakuvazmltztpevmbmih`)**: Site URL = `http://localhost:3000`
  - **Prod (`zaxfcooxzbgpfkigpfee`)**: Site URL = `https://carcommerce.net`, Redirect URLs = `https://carcommerce.net/**`, `https://mojanavtika.si/**`
- **API Settings → Exposed schemas**: Keep `public` only (never expose `private`).
- **Admin users**: `profiles.is_admin = true` (auto-created in `public.profiles` upon sign-up).

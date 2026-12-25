# infra/

Deployment & edge configuration for the backend.

| File                       | What it is                                                     |
| -------------------------- | ------------------------------------------------------------- |
| `cloudflare-notes.md`      | Cloudflare DNS / WAF / CDN / R2 binding configuration.         |
| `typesense-listings.schema.json` | The Typesense `listings` collection schema (also created by `server` `npm run typesense:sync`). |

## Release to dev

`npm run release:dev` publishes the pushed `dev` branch: migrations, then the API on Railway,
then the car portal at https://dev.carcommerce-site.pages.dev. It works from an export of the
commit, so uncommitted files and local `.env` settings stay out, and it stops at the first step
that fails. Supabase lists new migrations and asks before it applies them.

`npm run check:dev` only builds the portal and checks that it uses dev addresses.

Before the first release sign in with `supabase login`, `npx @railway/cli login` and
`npx wrangler login`, and keep the public dev key `VITE_SUPABASE_ANON_KEY` in `.env.development`.
MojaNavtika has no dev portal. Production is released separately, see `portals/README.md`.

## First deploy outline

1. **Supabase**: create project (Pro), run `supabase/schema.sql` then `supabase/policies.sql`.
2. **R2 + Upstash + Typesense + Brevo + Sentry + PostHog**: create resources, collect keys.
3. **Secrets**: store all keys in your host's secret store (keys match `server/.env.example`).
4. **Container**: `docker build -t carcommerce-api ./server` and deploy to your chosen host.
5. **Cloudflare**: point `api.*` at the API host, bind `cdn.*` to R2, enable WAF — see notes.
6. Run `npm run typesense:sync` (from `server/`) to build the search index.

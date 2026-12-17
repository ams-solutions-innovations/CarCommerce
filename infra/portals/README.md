# Standalone storefronts

Each portal serves a Vite build at the origin root. The GitHub Pages build uses
different base paths and remains a separate release.

1. Use the production public Vite variables for Supabase, API, CDN and Turnstile.
   Keep mock data disabled and leave `GITHUB_PAGES_BUILD` unset.
2. Run `npm ci`, `node --test tests/unit/*.test.js` and `npm run build:portals`
   at the repository root. The last step removes the GitHub Pages rewrites
   from the generated output only.
3. Use the Cloudflare account that owns the zone and run
   `npx wrangler@4 deploy --config infra/portals/avto.jsonc` and
   `npx wrangler@4 deploy --config infra/portals/navtika.jsonc`.
4. Verify HTTPS, the www redirect, /registracija, a shared /oglas?id=… link,
   the sibling portal link and a signed R2 upload from both origins. Record
   the version IDs. To restore an earlier published build, run
   `npx wrangler@4 rollback VERSION_ID --config infra/portals/avto.jsonc`
   or use the Navtika config. Check DNS and external allowlists separately.

For a domain change, confirm registration and DNS control first. Add the new
hostname as a custom domain and allow it in Supabase Auth redirects, the
Turnstile widget, API CORS, Turnstile hostname checks and R2 CORS. Verify the
certificate and email sender selection before switching links. Rebuild both
sites with `VITE_NAVTIKA_DOMAIN` set to the new bare hostname. Keep old shared
links and auth callbacks working by preserving paths and queries.

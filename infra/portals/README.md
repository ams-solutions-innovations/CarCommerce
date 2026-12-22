# Standalone storefronts

Each portal serves a Vite build at the origin root. The GitHub Pages build uses
different base paths and remains a separate release.

1. Use the production public Vite variables for Supabase, API, CDN and Turnstile.
   Keep mock data disabled and leave `GITHUB_PAGES_BUILD` unset.
2. From a clean checkout of the public main commit, authenticate GitHub CLI
   and Wrangler for the account owning the zone. Run `npm ci` and
   `npx playwright install chromium`. For a local preview without publishing
   use `npm run build:portals` followed by `npm run test:portals`.
3. Run `npm run release:portals`. This requires a successful main workflow
   for that commit including CI, security and Pages, checks public settings,
   builds and tests both standalone portals, then deploys them sequentially.
   If the second deployment fails, check both versions before retrying or
   rolling back the first deployment.
4. Verify HTTPS, the www redirect, /registracija, a shared /oglas?id=… link,
   the sibling portal link and a signed R2 upload from both origins. Record
   the version IDs. To restore an earlier published build, run
   `npx wrangler@4 rollback VERSION_ID --config infra/portals/avto.jsonc`
   or use the Navtika config. Check DNS and external allowlists separately.

## Support inbox

`/api/support` stores each case in the `CC_SUPPORT` namespace for 30 days and
mails the case number and topic to info@carcommerce.net. The mail contains no
visitor data. Set the key once; without it cases are still saved, but nobody is
told and the Worker logs `support_notification_failed`:

    npx wrangler@4 secret put BREVO_API_KEY --config infra/portals/avto.jsonc

Read a case with its number, then answer from the shared mailbox:

    npx wrangler@4 kv key get CASE_NUMBER --binding CC_SUPPORT --remote --config infra/portals/avto.jsonc

An optional `SUPPORT_NOTIFY_TO` variable changes the recipient.

## Domain changes

For a domain change, confirm registration and DNS control first. Add the new
hostname as a custom domain and allow it in Supabase Auth redirects, the
Turnstile widget, API CORS, Turnstile hostname checks and R2 CORS. Verify the
certificate and email sender selection before switching links. Rebuild both
sites with `VITE_NAVTIKA_DOMAIN` set to the new bare hostname. Keep old shared
links and auth callbacks working by preserving paths and queries.

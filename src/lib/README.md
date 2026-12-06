# src/lib — backend client layer

The frontend's interface to the CarCommerce backend.
All modules are safe no-ops / lazy when their env vars are unset, so the app
keeps running locally before credentials exist.

| Module          | Service        | Use for                                            |
| --------------- | -------------- | -------------------------------------------------- |
| `env.js`        | —              | Reads `VITE_*` config (single source of truth).    |
| `supabase.js`   | Supabase       | DB queries + session/token. |
| `auth.js`       | Supabase Auth  | register / login / Google / password reset / logout. |
| `apiClient.js`  | Fastify API    | `api.get/post/put/del` — auto-attaches the JWT.    |
| `uploads.js`    | R2 (via API)   | `uploadImage()` — presigned direct-to-R2 upload.   |
| `search.js`     | Typesense      | `searchListings()` — instant search/filtering.     |
| `analytics.js`  | PostHog        | `trackEvent`, heatmaps, session replay.            |
| `monitoring.js` | Sentry         | `captureError` + auto error/replay capture.        |

## Bootstrapping (do once at app start, e.g. in `src/main.jsx`)

```js
import { initMonitoring } from './lib/monitoring.js';
import { initAnalytics } from './lib/analytics.js';

initMonitoring(); // Sentry
initAnalytics();  // PostHog
```

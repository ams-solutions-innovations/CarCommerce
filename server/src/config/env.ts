// ─────────────────────────────────────────────────────────────────────────────
// Central, validated environment config. Fail fast at boot if anything required
// is missing. Every external service reads its credentials from here — never
// from process.env directly elsewhere.
// ─────────────────────────────────────────────────────────────────────────────
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Railway's dev container also runs with NODE_ENV=production. Explicitly
  // distinguish it from a production deployment without relaxing runtime mode.
  APP_ENV: z.enum(['development', 'production']).optional(),
  PORT: z.coerce.number().default(8080),
  // Comma-separated list of allowed browser origins (the two portals + localhost).
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000,https://carcommerce.net,https://navtika.carcommerce.net'),

  // ── Supabase (DB + Auth) ──────────────────────────────────────────────
  SUPABASE_URL: z.string().url(),
  // Service-role key: server-only, bypasses RLS. NEVER ship to the browser.
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // Anon/public key — used only to verify user JWTs.
  SUPABASE_ANON_KEY: z.string().min(1),
  // JWT secret from Supabase project settings (for local token verification).
  SUPABASE_JWT_SECRET: z.string().min(1).optional(),

  // ── Upstash Redis (rate limiting) ─────────────────────────────────────
  UPSTASH_REDIS_REST_URL: z.string().url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),

  // ── Cloudflare R2 (public images, S3-compatible) ──────────────────────
  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1),
  // Public CDN base URL fronting the bucket (custom domain via Cloudflare).
  R2_PUBLIC_BASE_URL: z.string().url(),

  // ── Optional Typesense (search / filtering) ────────────────────────────
  TYPESENSE_HOST: z.string().trim().optional(),
  TYPESENSE_PORT: z.coerce.number().default(443),
  TYPESENSE_PROTOCOL: z.enum(['http', 'https']).default('https'),
  TYPESENSE_ADMIN_API_KEY: z.string().trim().optional(),
  // Scoped search-only key handed to the browser (read-only).
  TYPESENSE_SEARCH_ONLY_API_KEY: z.string().trim().optional(),

  // ── Brevo (transactional email, both portals) ─────────────────────────
  BREVO_API_KEY: z.string().trim().optional(),
  BREVO_FROM_EMAIL: z.string().email().default('info@carcommerce.net'),

  // ── Sentry (error tracking) ───────────────────────────────────────────
  SENTRY_DSN: z.string().url().optional(),
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.1),

  // ── PostHog (product analytics, server-side capture) ──────────────────
  POSTHOG_API_KEY: z.string().optional(),
  POSTHOG_HOST: z.string().url().default('https://eu.i.posthog.com'),

  // ── Cloudflare Turnstile (anti-bot) ───────────────────────────────────
  // Secret key for server-side siteverify. Unset → verification disabled (dev).
  TURNSTILE_SECRET_KEY: z.string().trim().optional(),
  TURNSTILE_HOSTNAMES: z.string().trim().optional(),

  // ── Webhook signing secrets ───────────────────────────────────────────
  AUTH_EMAIL_HOOK_SECRET: z.string().trim().regex(/^v1,whsec_[A-Za-z0-9+/]{43}=$/).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),

  // ── Auctions ──────────────────────────────────────────────────────────
  // The only switch. Off: the portals show auctions as unavailable, writes are
  // refused and no scheduled job runs.
  AUCTIONS_ENABLED: z.string().trim().toLowerCase().default('false').transform((v) => v === 'true'),
  // Outside production, auction mail goes only to these comma-separated
  // addresses. Empty: nobody gets any.
  AUCTION_EMAIL_ALLOWLIST: z.string().default(''),
  // Links in auction mail and the return address after payment.
  PORTAL_URL_AVTO: z.string().trim().default('').transform((v) => v || 'https://carcommerce.net').pipe(z.string().url()),
  PORTAL_URL_NAVTIKA: z.string().trim().default('').transform((v) => v || 'https://navtika.carcommerce.net').pipe(z.string().url()),

  // ── E-mail alerts for new listings (CarCommerce) ──────────────────────
  // Off: the portal and the app hide them and nothing is sent. Outside
  // production only AUCTION_EMAIL_ALLOWLIST addresses get mail.
  SEARCH_ALERTS_ENABLED: z.string().trim().toLowerCase().default('false').transform((v) => v === 'true'),

  // ── Stripe (auction listing fee and buyer premium) ────────────────────
  // Production needs a live key and STRIPE_WEBHOOK_SECRET. Elsewhere a live key
  // stops the server, and without a key fees are marked as a test.
  STRIPE_SECRET_KEY: z.string().trim().optional(),

  // ── Internal cron auth ────────────────────────────────────────────────
  // Shared secret the scheduler (EventBridge / Cloudflare cron) sends as
  // `X-Cron-Secret` to POST /internal/cron/*. Unset → those routes 503.
  GATEWAY_SECRET: z.string().min(32).optional(),
  CRON_SECRET: z.string().optional(),

  // ── Automatic price collection ─────────────────────────────────────────
  // Off by default. Only "true" lets the server contact approved shops.
  CATALOG_IMPORT_ENABLED: z.string().trim().optional().transform((value) => value?.toLowerCase() === 'true'),

  // ── Google Gemini AI (server-side listing text extraction) ─────────────
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
});

const inProduction = (e: { NODE_ENV: string; APP_ENV?: string }) =>
  e.APP_ENV === 'production' || (e.NODE_ENV === 'production' && e.APP_ENV !== 'development');

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // eslint-disable-next-line no-console
    console.error(
      '❌ Invalid environment configuration:\n',
      JSON.stringify(parsed.error.flatten().fieldErrors, null, 2),
    );
    process.exit(1);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.APP_ENV !== 'development') {
    const missing: string[] = [];
    const hostnames = (parsed.data.TURNSTILE_HOSTNAMES ?? '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean);
    if (!parsed.data.TURNSTILE_SECRET_KEY || /^[123]x0{20,}/.test(parsed.data.TURNSTILE_SECRET_KEY)) missing.push('TURNSTILE_SECRET_KEY');
    if (!hostnames.length || hostnames.some(h => !/^[a-z0-9.-]+$/.test(h) || h === 'localhost' || h === '127.0.0.1')) missing.push('TURNSTILE_HOSTNAMES');
    if (!parsed.data.GATEWAY_SECRET) missing.push('GATEWAY_SECRET');
    if (!parsed.data.BREVO_API_KEY) missing.push('BREVO_API_KEY');
    if (missing.length) {
      console.error(`Invalid production security configuration: ${missing.join(', ')}`);
      process.exit(1);
    }
  }
  if (!inProduction(parsed.data) && /^[rs]k_live_/.test(parsed.data.STRIPE_SECRET_KEY ?? '')) {
    console.error('A live STRIPE_SECRET_KEY is allowed only in production');
    process.exit(1);
  }
  return parsed.data;
}

export const env = load();
export type Env = z.infer<typeof schema>;

export const isProd = env.NODE_ENV === 'production';
/** The real production deployment. The dev server also runs with NODE_ENV=production. */
export const isProduction = inProduction(env);
export const corsOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);

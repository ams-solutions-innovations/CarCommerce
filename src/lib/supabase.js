// Browser Supabase client for authentication and database access.
// Uses the anon key; Row Level Security (supabase/policies.sql) enforces access.
// The session (JWT) is persisted in localStorage and auto-refreshed.
import { createClient } from '@supabase/supabase-js';
import { ENV } from './env.js';
import { authStorage } from './authStorage.js';

export const supabase = createClient(ENV.supabaseUrl, ENV.supabaseAnonKey, {
  global: { fetch: (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.origin);
    const match = /^\/auth\/v1\/(token|signup|recover|resend|otp)$/.exec(url.pathname);
    if (init?.method === 'POST' && url.origin === new URL(ENV.supabaseUrl).origin &&
        ENV.supabaseUrl !== 'https://placeholder.supabase.co' && match &&
        (match[1] !== 'token' || url.searchParams.get('grant_type') === 'password')) {
      return fetch(ENV.apiBaseUrl + '/api/auth/' + match[1] + url.search, {
        method:'POST', body:init.body, signal:init.signal, redirect:'error', credentials:'omit',
        headers:{'Content-Type':'application/json'}
      });
    }
    return fetch(input,init);
  }},
  auth: {
    persistSession: true,
    storage: authStorage,
    autoRefreshToken: true,
    detectSessionInUrl: true, // OAuth (Google) + email-link redirects
  },
});

/** Current user's access token (for calling the API), or null. */
export async function getAccessToken() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Current user object, or null. */
export async function getCurrentUser() {
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

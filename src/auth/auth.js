// Authentication module — Carcommerce (Supabase)
import { supabase } from '../lib/supabase.js';

// ── Logout ────────────────────────────────────────────────────────────────────
export async function logout() {
    await supabase.auth.signOut();
}

// ── Auth state observer ───────────────────────────────────────────────────────
export function onAuth(callback) {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        callback(session?.user ?? null);
    });
    // Fire immediately with cached session
    supabase.auth.getSession().then(({ data: s }) => callback(s.session?.user ?? null));
    return () => data.subscription.unsubscribe();
}

// ── Get current user profile doc ─────────────────────────────────────────────
export async function getCurrentUserDoc() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data } = await supabase.from('profiles').select('*').eq('id', user.id).single();
    if (!data) return null;
    return {
        id: data.id,
        uid: data.id,
        email: data.email,
        displayName: data.display_name,
        photoURL: data.avatar_url || '',
        ...(data.prefs || {}),
    };
}

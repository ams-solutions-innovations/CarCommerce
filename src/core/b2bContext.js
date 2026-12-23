// b2bContext.js — Global B2B mode detection + role gating
// Single source of truth for "am I a business user?" across the app.

import { supabase } from '../lib/supabase.js';
import { key as lsKey } from '../config/storageKeys.js';

const LS_KEY = lsKey('b2b_profile_cache');

let _profile = null;
let _channel = null;
const _listeners = new Set();

// ── Normalize Supabase profile row to the flat shape the app expects ──────────
// The tier comes from the business record. Preferences are writable by the user.
async function loadProfile(userId) {
    const [{ data: row, error }, { data: business, error: businessError }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', userId).single(),
        supabase.from('businesses').select('tier').eq('owner_id', userId).maybeSingle(),
    ]);
    if (error || businessError) console.warn('[b2b] profile could not be loaded', error || businessError);
    if (!row) return null;
    return { ...row.prefs, uid: userId, id: userId, email: row.email, displayName: row.display_name, businessTier: business?.tier || 'unverified', isStaff: row.is_admin === true || row.prefs?.role === 'moderator' };
}

function remember(profile) {
    _profile = profile;
    try { localStorage.setItem(LS_KEY, JSON.stringify(profile)); } catch { /* Storage is optional. */ }
    window.__currentUserProfile = profile;
}

// ── Public API ────────────────────────────────────────────────────────────────
export function getB2BProfile() { return _profile; }

export function isBusiness() { return _profile?.sellerType === 'business'; }

export function hasRole(role) {
    if (!isBusiness()) return false;
    return (_profile.businessRoles || []).includes(role);
}

export function getRoles() { return _profile?.businessRoles || []; }

export function isVerifiedBusiness() { return isBusiness() && _profile.businessTier === 'verified'; }

export function onB2BChange(cb) {
    _listeners.add(cb);
    cb(_profile);
    return () => _listeners.delete(cb);
}

function _emit() {
    _listeners.forEach(cb => { try { cb(_profile); } catch (e) { console.warn('[b2b] listener error', e); } });
}

// ── Bind to auth ──────────────────────────────────────────────────────────────
export function bindB2BContext(user) {
    if (_channel) { supabase.removeChannel(_channel); _channel = null; }

    if (!user) {
        _profile = null;
        localStorage.removeItem(LS_KEY);
        _emit();
        return;
    }

    // Load cached profile for instant mode switch on page load
    try {
        const cached = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
        if (cached && cached.uid === user.id) { _profile = cached; _emit(); }
    } catch {}

    // Initial fetch
    loadProfile(user.id).then(profile => { remember(profile); _emit(); }).catch(error => console.warn('[b2b]', error));

    // Live subscription — keeps tier/role updates in sync
    _channel = supabase
        .channel(`profile-${user.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${user.id}` },
            async () => { remember(await loadProfile(user.id)); _emit(); })
        .subscribe();
}

// ── One-shot fetch (used during guarded routes) ───────────────────────────────
export async function fetchB2BProfile(user,{force=false}={}) {
    if (!user) return null;
    if (!force && _profile && _profile.uid === user.id) return _profile;
    const profile = await loadProfile(user.id);
    if (!profile) return null;
    remember(profile);
    if (force) _emit();
    return _profile;
}

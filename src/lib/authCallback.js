// Why a Google sign-in or an e-mailed link came back without a session.
// Supabase answers "access_denied" both when the person cancels at Google and
// when an e-mailed link has expired; only error_code tells the two apart.
export function authCallbackReason(search = '', hash = '') {
    const query = new URLSearchParams(search);
    const fragment = new URLSearchParams(hash.replace(/^#/, ''));
    const error = fragment.get('error') || query.get('error');
    if (!error) return '';
    const code = fragment.get('error_code') || query.get('error_code');
    if (error === 'link_expired' || code === 'otp_expired') return 'link_expired';
    return error === 'access_denied' && !code ? 'access_denied' : 'oauth_failed';
}

// The page that explains the reason and lets the person try again.
export function authCallbackPath(search = '', hash = '') {
    const reason = authCallbackReason(search, hash);
    if (!reason) return '';
    const query = new URLSearchParams(search);
    const kind = ['private', 'business'].includes(query.get('kind')) ? query.get('kind') : '';
    const params = new URLSearchParams({ error: reason });
    // Only registration sends "kind": an expired confirmation can be resent,
    // a cancelled Google registration goes back to the same form.
    if (kind) {
        params.set('kind', kind);
        return `${reason === 'link_expired' ? '/potrdi-eposto' : '/registracija'}?${params}`;
    }
    if (query.get('next')) params.set('next', query.get('next'));
    return `/prijava?${params}`;
}

/**
 * Escape user-generated content before inserting into innerHTML or HTML attributes.
 * Covers the five characters that are dangerous in both element content and
 * double-quoted attribute values: & < > " '
 */
export function escHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
}

/** A web address safe to use as a link, or an empty string. */
export function webUrl(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    try {
        const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
        return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.href : '';
    } catch { return ''; }
}

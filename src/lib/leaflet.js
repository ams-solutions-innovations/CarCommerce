// Leaflet is loaded only by pages that show a map.
const BASE = 'https://unpkg.com/leaflet@1.9.4/dist/';
let pending = null;

function load(tag, attributes, place) {
    return new Promise((resolve, reject) => {
        const el = Object.assign(document.createElement(tag), attributes);
        el.onload = resolve;
        el.onerror = () => { el.remove(); reject(new Error('Leaflet is unavailable')); };
        place(el);
    });
}

/** Resolves with Leaflet. A failed load can be retried by calling this again. */
export function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    pending ??= Promise.all([
        // First in <head>, so that our own map styles keep overriding Leaflet's.
        load('link', { rel: 'stylesheet', href: BASE + 'leaflet.css' }, el => document.head.prepend(el)),
        load('script', { src: BASE + 'leaflet.js', crossOrigin: 'anonymous' }, el => document.head.append(el)),
    ]).then(() => window.L).finally(() => { pending = null; });
    return pending;
}

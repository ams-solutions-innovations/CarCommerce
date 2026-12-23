import { escHtml } from './escHtml.js';

/**
 * Photos of a card gallery. Only the first is loaded with the page; browsers
 * fetch lazy images that lie beside the visible one, so a results page would
 * otherwise download several photos for every card. The rest get their address
 * as soon as someone points at, touches, focuses or scrolls the gallery.
 */
export function cardPhotos(images, alt, { numbered = false } = {}) {
    return images.map((src, index) => `<img ${index ? 'data-src' : 'src'}="${escHtml(src)}" alt="${escHtml(alt)}${numbered && index ? ` — ${index + 1}` : ''}" loading="lazy" decoding="async">`).join('');
}

function loadRemaining(event) {
    const gallery = event.target.closest?.('.card-gallery-wrapper');
    gallery?.querySelectorAll('img[data-src]').forEach(img => {
        img.src = img.dataset.src;
        img.removeAttribute('data-src');
    });
}

if (typeof document !== 'undefined') {
    for (const type of ['pointerover', 'pointerdown', 'focusin', 'scroll']) {
        document.addEventListener(type, loadRemaining, { capture: true, passive: true });
    }
}

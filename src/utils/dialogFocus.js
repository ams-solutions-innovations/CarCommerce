// dialogFocus.js — keyboard behaviour shared by the overlays of the workspaces
// (admin and B2B): role, focus on open, Tab stays inside, Escape closes, focus
// returns to where it was. The overlay itself stays the caller's markup.

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const _stack = [];

const visibleItems = (el) => [...el.querySelectorAll(FOCUSABLE)].filter(x => x.getClientRects().length);

/**
 * @param {HTMLElement} el      element that holds the dialog content
 * @param {{ onClose: () => void, label?: string, initial?: HTMLElement|null }} opts
 * @returns {() => void} call it when the dialog closes
 */
export function openDialogFocus(el, { onClose, label, initial } = {}) {
    const origin = document.activeElement;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    if (label) el.setAttribute('aria-label', label);
    if (!el.hasAttribute('tabindex')) el.tabIndex = -1;

    const entry = {};
    _stack.push(entry);

    function onKey(e) {
        // Leaving the page removes the markup without closing the dialog.
        if (!el.isConnected) { release(); return; }
        if (_stack[_stack.length - 1] !== entry) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose?.();
            return;
        }
        if (e.key !== 'Tab') return;
        const items = visibleItems(el);
        if (!items.length) { e.preventDefault(); el.focus(); return; }
        const first = items[0], last = items[items.length - 1];
        const outside = !el.contains(document.activeElement);
        if (e.shiftKey && (outside || document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (outside || document.activeElement === last)) { e.preventDefault(); first.focus(); }
    }

    let released = false;
    function release() {
        if (released) return;
        released = true;
        document.removeEventListener('keydown', onKey, true);
        const i = _stack.indexOf(entry);
        if (i >= 0) _stack.splice(i, 1);
        if (origin?.isConnected) origin.focus?.();
    }

    document.addEventListener('keydown', onKey, true);
    (initial || visibleItems(el)[0] || el).focus();
    return release;
}

/** Show/hide a permanent overlay element (`hidden` attribute) with the behaviour above. */
export function toggleDialog(overlay, { onClose } = {}) {
    let release = null;
    const card = overlay.firstElementChild || overlay;
    const close = () => {
        overlay.hidden = true;
        release?.();
        release = null;
        onClose?.();
    };
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
    return {
        // May be used as a click listener: an event is not a place for the focus.
        open(initial) {
            const start = typeof initial === 'string' ? card.querySelector(initial) : initial instanceof HTMLElement ? initial : null;
            overlay.hidden = false;
            const heading = card.querySelector('h2,h3');
            release?.();
            release = openDialogFocus(card, { onClose: close, label: heading?.textContent.trim(), initial: start });
        },
        close,
    };
}

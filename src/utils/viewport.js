// ═══════════════════════════════════════════════════════════════════════════════
// Viewport helpers — shared mobile/desktop detection & conditional scrolling.
// Mirrors the breakpoint used in src/components/header.js (max-width: 767px).
// Used to suppress automatic auto-scroll on desktop while keeping it on mobile.
// ═══════════════════════════════════════════════════════════════════════════════

// Canonical breakpoints (match css/autohub-mobile.css): phone <=599, tablet <=1023, desktop >=1024.
export const BP_PHONE = 599;
export const BP_TABLET = 1023;
export const isPhone = () => window.matchMedia(`(max-width: ${BP_PHONE}px)`).matches;
export const isTabletDown = () => window.matchMedia(`(max-width: ${BP_TABLET}px)`).matches;

// Legacy helper (767px) kept for booking/create-listing/profile.
export const isMobileViewport = () => window.matchMedia('(max-width: 767px)').matches;

export function scrollToTopOnMobile(opts = { top: 0, behavior: 'smooth' }) {
    if (isMobileViewport()) window.scrollTo(opts);
}

export function scrollIntoViewOnMobile(el, opts) {
    if (el && isMobileViewport()) el.scrollIntoView(opts);
}

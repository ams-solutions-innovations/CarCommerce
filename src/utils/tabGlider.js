// Smooth sliding indicator + panel micro-transition for tab bars & segmented controls.

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const lastGliderRects = new Map();

export function prefersReducedMotion() {
    return typeof window !== 'undefined' && window.matchMedia?.(REDUCED_MOTION_QUERY).matches;
}

/**
 * Attaches a GPU-accelerated gliding indicator behind the active tab button.
 * Keeps DOM buttons intact so CSS transitions & keyboard focus work seamlessly.
 *
 * @param {HTMLElement|null} navEl
 * @param {{
 *   activeSelector?: string,
 *   variant?: 'blue-pill' | 'surface-pill' | 'underline',
 *   signal?: AbortSignal
 * }} opts
 */
export function attachTabGlider(navEl, {
    activeSelector = '[aria-pressed="true"], .active',
    variant = 'blue-pill',
    signal,
    observe = false,
    persistKey,
} = {}) {
    if (!navEl) return { sync() {} };

    navEl.dataset.hasGlider = variant;
    let glider = navEl.querySelector(':scope > .ah-tab-glider');
    if (!glider) {
        glider = document.createElement('span');
        glider.className = `ah-tab-glider ah-tab-glider--${variant}`;
        glider.setAttribute('aria-hidden', 'true');
        navEl.prepend(glider);
    }

    let initialized = false;
    let lastActiveBtn = null;
    let animatingUntil = 0;

    function measure({ immediate = false, scroll = false } = {}) {
        const activeBtn = navEl.querySelector(activeSelector);
        if (!activeBtn || activeBtn.offsetWidth === 0) {
            glider.style.opacity = '0';
            lastActiveBtn = null;
            return;
        }

        let x = activeBtn.offsetLeft;
        let y = activeBtn.offsetTop;
        let w = activeBtn.offsetWidth;
        let h = activeBtn.offsetHeight;
        if (activeBtn.offsetParent !== navEl) {
            const navRect = navEl.getBoundingClientRect();
            const btnRect = activeBtn.getBoundingClientRect();
            x = btnRect.left - navRect.left - navEl.clientLeft + navEl.scrollLeft;
            y = btnRect.top - navRect.top - navEl.clientTop + navEl.scrollTop;
            w = btnRect.width;
            h = btnRect.height;
        }

        const btnChanged = lastActiveBtn && lastActiveBtn !== activeBtn;
        const skipAnim = (immediate && !btnChanged && performance.now() >= animatingUntil) || !initialized || prefersReducedMotion();
        if (skipAnim) {
            glider.style.transition = 'none';
        } else if (btnChanged || !immediate) {
            animatingUntil = performance.now() + 340;
        }

        glider.style.opacity = '1';
        navEl.style.setProperty('--glider-x', `${x}px`);
        navEl.style.setProperty('--glider-y', `${y}px`);
        navEl.style.setProperty('--glider-w', `${w}px`);
        navEl.style.setProperty('--glider-h', `${h}px`);

        lastActiveBtn = activeBtn;
        if (persistKey) {
            lastGliderRects.set(persistKey, { x, y, w, h });
        }

        if (skipAnim) {
            // Commit initial position before enabling smooth transitions.
            void glider.offsetWidth;
            glider.style.transition = '';
            initialized = true;
        }

        if (scroll && navEl.scrollWidth > navEl.clientWidth + 4) {
            const leftEdge = x - 16;
            const rightEdge = x + w + 16;
            if (leftEdge < navEl.scrollLeft) {
                navEl.scrollTo({ left: Math.max(0, leftEdge), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
            } else if (rightEdge > navEl.scrollLeft + navEl.clientWidth) {
                navEl.scrollTo({ left: rightEdge - navEl.clientWidth, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
            }
        }
    }

    const prevRect = persistKey ? lastGliderRects.get(persistKey) : null;
    if (prevRect && !prefersReducedMotion()) {
        glider.style.transition = 'none';
        glider.style.opacity = '1';
        navEl.style.setProperty('--glider-x', `${prevRect.x}px`);
        navEl.style.setProperty('--glider-y', `${prevRect.y}px`);
        navEl.style.setProperty('--glider-w', `${prevRect.w}px`);
        navEl.style.setProperty('--glider-h', `${prevRect.h}px`);
        void glider.offsetWidth;
        glider.style.transition = '';
        initialized = true;
        animatingUntil = performance.now() + 340;
        requestAnimationFrame(() => measure({ immediate: false }));
    } else {
        requestAnimationFrame(() => measure({ immediate: true }));
    }
    if (document.fonts?.ready) {
        document.fonts.ready.then(() => {
            if (!signal?.aborted && performance.now() >= animatingUntil) {
                measure({ immediate: true });
            }
        }).catch(() => {});
    }

    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => {
            const cur = navEl.querySelector(activeSelector);
            const active = performance.now() < animatingUntil || (initialized && cur && lastActiveBtn && cur !== lastActiveBtn);
            measure({ immediate: !active });
        });
        ro.observe(navEl);
        signal?.addEventListener('abort', () => ro.disconnect(), { once: true });
    }

    if (observe && typeof MutationObserver !== 'undefined') {
        const mo = new MutationObserver(() => measure());
        mo.observe(navEl, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-pressed'] });
        signal?.addEventListener('abort', () => mo.disconnect(), { once: true });
    }

    return {
        sync(opts = {}) {
            measure(opts);
        },
    };
}

/**
 * Plays a subtle, non-layout-shifting entrance transition on a tab content container.
 * @param {HTMLElement|null} panelEl
 */
export function animatePanelSwitch(panelEl) {
    if (!panelEl || prefersReducedMotion() || typeof panelEl.animate !== 'function') return;
    panelEl.getAnimations?.().forEach(anim => anim.cancel());
    panelEl.animate(
        [
            { opacity: 0, transform: 'translate3d(0, 6px, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        {
            duration: 210,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }
    );
}

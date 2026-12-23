// b2b-layout.js — Renders the B2B shell (sidebar + topbar) around a page's content.
// Called by every /b2b/* page before it renders into #b2b-main.

import { escHtml as escapeHtml } from '../utils/escHtml.js';
import { getB2BProfile, getRoles, isVerifiedBusiness } from '../core/b2bContext.js';
import { getExtensionsForRoles } from '../core/extensions.js';
import { logout } from '../auth/auth.js';
import { navigateTo } from '../router.js';
import { PLATFORM } from '../config/platform.js';
import { t } from '../core/i18n.js';
import { openDialogFocus } from '../utils/dialogFocus.js';

/**
 * Mounts the B2B shell. Returns the #b2b-main element where the page should render.
 * @param {{ activeRoute: string, title?: string }} opts
 * @returns {HTMLElement|null}
 */
export function mountB2BShell({ activeRoute = '/b2b', title = '' } = {}) {
    const container = document.getElementById('app-container');
    if (!container) return null;

    const profile = getB2BProfile();
    if (!profile || profile.sellerType !== 'business') {
        container.innerHTML = `
            <div style="padding:3rem;text-align:center;">
                <h2>${t('access_denied_title', 'Dostop ni mogoč')}</h2>
                <p>${t('b2b_only_section', 'Ta sekcija je namenjena samo poslovnim uporabnikom.')}</p>
                <a href="/dashboard" class="btn btn-primary">${t('nav_home', 'Domov')}</a>
            </div>`;
        return null;
    }

    const roles = getRoles();
    const extensions = getExtensionsForRoles(roles);
    const verified = isVerifiedBusiness();
    const company = profile.companyDetails || {};
    const isDark = document.body.classList.contains('dark-mode');

    container.innerHTML = `
        <div class="b2b-shell">
            <div class="b2b-sidebar-backdrop" id="b2bSidebarBackdrop" hidden></div>
            <!-- Sidebar -->
            <aside class="b2b-sidebar">
                <div class="b2b-brand">
                    <a href="/" class="b2b-brand-link" title="${t('back_to_marketplace', 'Nazaj na tržnico')}">
                        <span class="b2b-brand-mark">${PLATFORM.brandMark}</span>
                        <span class="b2b-brand-text">${PLATFORM.brandName}<span>${PLATFORM.tld}</span></span>
                    </a>
                    <div class="b2b-brand-tag">B2B</div>
                    <button type="button" class="b2b-sidebar-close" id="b2bSidebarClose" aria-label="${t('close', 'Zapri')}"><i data-lucide="x"></i></button>
                </div>

                <div class="b2b-company">
                    <div class="b2b-company-name" title="${escapeHtml(company.companyName || '')}">${escapeHtml(company.companyName || profile.displayName || t('company', 'Podjetje'))}</div>
                    <div class="b2b-company-tier ${verified ? 'verified' : 'unverified'}">
                        <i data-lucide="${verified ? 'badge-check' : 'clock'}"></i>
                        ${verified ? t('verified_business', 'Verificirano podjetje') : t('pending_verification', 'V preverjanju')}
                    </div>
                </div>

                <nav class="b2b-nav">
                    ${extensions.map(e => `
                        <a href="${e.route}" class="b2b-nav-item ${activeRoute === e.route ? 'active' : ''}" ${activeRoute === e.route ? 'aria-current="page"' : ''} data-route="${e.route}">
                            <i data-lucide="${e.icon}"></i>
                            <span>${escapeHtml(e.name)}</span>
                        </a>
                    `).join('')}
                </nav>

                <div class="b2b-sidebar-footer">
                    <a href="/" class="b2b-nav-item">
                        <i data-lucide="globe"></i> <span>${t('public_marketplace', 'Javni oglasnik')}</span>
                    </a>
                    <a href="/dashboard?view=personal" class="b2b-nav-item b2b-exit">
                        <i data-lucide="user"></i> <span>${t('personal_account', 'Osebni račun')}</span>
                    </a>
                    <button id="b2bLogoutBtn" class="b2b-nav-item b2b-logout">
                        <i data-lucide="log-out"></i> <span>${t('nav_logout', 'Odjava')}</span>
                    </button>
                </div>
            </aside>

            <!-- Topbar + main -->
            <div class="b2b-main-wrap">
                <header class="b2b-topbar">
                    <div class="b2b-topbar-title">
                        <button class="b2b-sidebar-toggle" id="b2bSidebarToggle" aria-expanded="false" aria-label="${t('menu', 'Meni')}"><i data-lucide="menu"></i></button>
                        <h1>${escapeHtml(title)}</h1>
                    </div>
                    <div class="b2b-topbar-actions">
                        ${!verified ? `
                            <div class="b2b-verify-banner">
                                <i data-lucide="info"></i>
                                <span>${t('b2b_unverified_warning', 'Podjetje je v preverjanju — izpolnite profil za hitrejšo potrditev.')}</span>
                                <a href="/b2b/profil" class="b2b-verify-link">${t('complete_profile', 'Uredi profil →')}</a>
                            </div>` : ''}
                        <div class="b2b-role-chips">
                            ${roles.map(r => `<span class="b2b-role-chip b2b-role-${r}">${roleLabel(r)}</span>`).join('')}
                        </div>
                        <button type="button" class="b2b-theme-btn" id="b2bThemeToggle" aria-label="${isDark ? t('theme_light', 'Svetla tema') : t('theme_dark', 'Temna tema')}" title="${isDark ? t('theme_light', 'Svetla tema') : t('theme_dark', 'Temna tema')}">
                            <i data-lucide="${isDark ? 'sun' : 'moon'}"></i>
                        </button>
                    </div>
                </header>

                <div id="b2b-main" class="b2b-main" role="region" aria-label="${escapeHtml(title || 'B2B')}"></div>
            </div>
        </div>
    `;

    // Lucide icons
    if (window.lucide) window.lucide.createIcons();

    const sidebar = container.querySelector('.b2b-sidebar');
    const backdrop = document.getElementById('b2bSidebarBackdrop');
    let releaseFocus = null;
    const setDrawer = (open) => {
        sidebar?.classList.toggle('open', open);
        if (backdrop) backdrop.hidden = !open;
        document.getElementById('b2bSidebarToggle')?.setAttribute('aria-expanded', String(open));
        releaseFocus?.();
        releaseFocus = open && sidebar ? openDialogFocus(sidebar, { onClose: () => setDrawer(false), label: t('menu', 'Meni'), initial: document.getElementById('b2bSidebarClose') }) : null;
        if (!open) { sidebar?.removeAttribute('role'); sidebar?.removeAttribute('aria-modal'); }
    };

    // Sidebar toggle (mobile)
    document.getElementById('b2bSidebarToggle')?.addEventListener('click', () => {
        setDrawer(!sidebar?.classList.contains('open'));
    });
    document.getElementById('b2bSidebarClose')?.addEventListener('click', () => setDrawer(false));
    backdrop?.addEventListener('click', () => setDrawer(false));

    // Theme toggle inside B2B
    document.getElementById('b2bThemeToggle')?.addEventListener('click', () => {
        document.body.classList.toggle('dark-mode');
        const dark = document.body.classList.contains('dark-mode');
        localStorage.setItem('theme', dark ? 'dark' : 'light');
        const btn = document.getElementById('b2bThemeToggle');
        if (btn) {
            btn.innerHTML = `<i data-lucide="${dark ? 'sun' : 'moon'}"></i>`;
            const label = dark ? t('theme_light', 'Svetla tema') : t('theme_dark', 'Temna tema');
            btn.setAttribute('aria-label', label);
            btn.title = label;
            if (window.lucide) window.lucide.createIcons();
        }
        document.dispatchEvent(new CustomEvent('themeChanged', { detail: { dark } }));
    });

    // Logout
    document.getElementById('b2bLogoutBtn')?.addEventListener('click', async () => {
        await logout();
        navigateTo('/');
    });

    return document.getElementById('b2b-main');
}

export function roleLabel(r) {
    // Platform-specific role names (avto: Avtohiša/Servis/Vulkanizer, navtika: vessel roles)
    const roleKeys = {
        dealer: t('role_dealer', 'Avtohiša'),
        mechanic: t('role_mechanic', 'Servis'),
        vulcanizer: t('role_vulcanizer', 'Vulkanizer'),
        tuner: t('role_tuner', 'Tuning center'),
        detailing: t('role_detailing', 'Avto detajling'),
        carwash: t('role_carwash', 'Avtopralnica'),
    };
    return (PLATFORM.b2bRoleLabels && PLATFORM.b2bRoleLabels[r])
        || roleKeys[r]
        || r;
}

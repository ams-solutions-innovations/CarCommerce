import { staffReady } from '../services/staffMfa.js';
import { scoreCases } from '../services/trust.js';
// ═══════════════════════════════════════════════════════════════════════════════
// Admin Panel — Carcommerce
// Modular admin controller: 12 modules, sidebar SPA navigation
// ═══════════════════════════════════════════════════════════════════════════════

import { escHtml } from '../utils/escHtml.js';
import {
    checkAdminRole, getUserRole, getDashboardStats, getRecentListings,
    getAllListings, adminUpdateListingStatus, adminDeleteListing, adminSetFeatured,
    getAllUsers, getBusinessesForReview, setBusinessVerified, getFeaturedListings,
    getAdminCatalog, saveCatalogEntries, removeCatalogEntry, resetCatalog,
    prepareTaxonomyImport, importTaxonomyRows, getReports, resolveReport,
    getSiteSettings, updateSiteSettings, uploadSiteHeroImage,
    getSeoPages, upsertSeoPage, deleteSeoPage,
    getTopBrands, getListingsByDay, getAuditLogs, addAuditLog, getPayments,
    getScrapingSources, getScrapingRuns, getScrapingStatus, createScrapingSource, updateScrapingSource, manageScrapingSource,
    runScrapingSource, previewScrapingSource, scrapingSourceProblem, canonicalDomain,
    getCatalogProductsAdmin, createCatalogProduct, updateCatalogProduct, deleteCatalogProduct,
    getTaxonomyProposals, approveTaxonomyProposal, rejectTaxonomyProposal,
    getAdminAuctions, getAdminAuctionBids, cancelAdminAuction, closeAdminAuction,
} from '../services/adminService.js';
import { PLATFORM } from '../config/platform.js';
import { getPartGroups, getPartTypes } from '../data/partTypes.js';
import { isHttpsUrl } from '../services/catalogService.js';
import { getAuctionConfig } from '../services/auctionService.js';
import { navigateTo } from '../router.js';
import { openDialogFocus } from '../utils/dialogFocus.js';
import { plural } from '../utils/b2bUi.js';


// ── Global admin state ────────────────────────────────────────────────────────
let _adminUser = null;
let _adminRole = null;
let _activeSection = 'dashboard';
const LISTINGS_PAGE = 50;
let _listingsPage = { from: 0, filters: {} };
let _chart = null;

// Only administrators use the charts and spreadsheet tools. A CDN failure
// should still allow access to the rest of the dashboard.
function loadAdminLibrary(name, src) {
    if (window[name]) return Promise.resolve();
    return new Promise(resolve => {
        const script = document.createElement('script');
        script.crossOrigin = 'anonymous';
        script.src = src;
        const timeout = setTimeout(() => { script.remove(); resolve(); }, 6000);
        script.onload = script.onerror = () => { clearTimeout(timeout); resolve(); };
        document.head.appendChild(script);
    });
}

// ── Entry point ───────────────────────────────────────────────────────────────
export async function initAdminPage() {
    const user = window.__currentUser;
    if (!user) { navigateTo('/prijava'); return; }
    const path = location.pathname;

    const isAdmin = await checkAdminRole(user.id);
    if (!isAdmin) {
        document.getElementById('app-container').innerHTML = `
          <div style="text-align:center;padding:6rem 2rem;">
            <div style="font-size:4rem;margin-bottom:1rem;" aria-hidden="true">🔒</div>
            <h2 style="color:#dc2626;margin:0 0 0.5rem;">Dostop zavrnjen</h2>
            <p style="color:#6b7280;">Nimate administratorskih pravic.</p>
            <a href="/" style="color:#2563eb;font-weight:600;">← Nazaj domov</a>
          </div>`;
        return;
    }

    if (!await staffReady(user)) return;
    _adminUser = user;
    _adminRole = await getUserRole(user.id);
    if (!['admin', 'moderator'].includes(_adminRole)) { navigateTo('/'); return; }
    if (_adminRole === 'admin') {
        await Promise.all([
            loadAdminLibrary('Chart', 'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js'),
            loadAdminLibrary('XLSX', 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'),
        ]);
    }
    if (location.pathname !== path || window.__currentUser?.id !== user.id) return;

    // hide the main site navbar while on admin page
    if (!document.getElementById('adm-hide-sitenav')) {
        const s = document.createElement('style');
        s.id = 'adm-hide-sitenav';
        s.textContent = '.sticky-nav, #header, #footer, .ah-bottom-nav { display: none !important; } body.platform-avto { padding-bottom: 0 !important; }';
        document.head.appendChild(s);
    }

    renderShell();
    if (_adminRole === 'moderator') {
        document.querySelectorAll('.adm-nav-group-label, .adm-nav-item:not([data-section="reports"]):not([data-section="audit"])')
            .forEach(element => element.remove());
    }
    attachSidebarNav();
    adminNavTo(_adminRole === 'moderator' ? 'reports' : 'dashboard');
}

// ── Shell layout ──────────────────────────────────────────────────────────────
const NAV_ICONS = {
    dashboard:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`,
    listings:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></svg>`,
    users:      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><path d="M21 21v-2a4 4 0 0 0-3-3.87"/></svg>`,
    businesses: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M2 21h20M16 9h2a2 2 0 0 1 2 2v10"/><path d="m7.5 11 2 2 3.5-4"/></svg>`,
    taxonomy:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h16M4 12h10M4 18h6"/><circle cx="19" cy="17" r="3"/><path d="m21.5 19.5-1.5-1.5"/></svg>`,
    featured:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    reports:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    analytics:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
    seo:        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>`,
    payments:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>`,
    audit:      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`,
    settings:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    vozila:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="1" y="3" width="15" height="13" rx="2"/><path d="M16 8h4l3 5v3h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
    webscraping:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
    catalog:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7v13a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V7"/><path d="m2 7 2.5-4h15L22 7"/><line x1="12" y1="3" x2="12" y2="21"/><line x1="3" y1="7" x2="21" y2="7"/></svg>`,
};

function renderShell() {
    const container = document.getElementById('app-container');
    container.innerHTML = `
    <div class="adm-wrap">
      <!-- Sidebar -->
      <aside class="adm-sidebar" id="adm-sidebar">
        <div class="adm-brand">
          <div class="adm-brand-logo">
            <svg viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="8" fill="${PLATFORM.colors.primaryStart}"/><path d="M6 20h20M9 20l1.5-6h11L23 20M10 17h12" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="11" cy="22" r="1.5" fill="#fff"/><circle cx="21" cy="22" r="1.5" fill="#fff"/></svg>
          </div>
          <div class="adm-brand-text">${PLATFORM.brandName} <span>Admin</span></div>
        </div>

        <nav class="adm-nav">
          <div class="adm-nav-group-label">Pregled</div>
          ${navItem('dashboard',    'dashboard', 'Nadzorna plošča')}

          <div class="adm-nav-group-label">Vsebina</div>
          ${navItem('listings',     'listings',  'Oglasi')}
          ${navItem('drazbe',       'featured',  'Dražbe')}
          ${navItem('users',        'users',     'Uporabniki')}
          ${navItem('businesses',   'businesses', 'Podjetja')}
          ${navItem('featured',     'featured',  'Sponzorirani')}
          ${navItem('reports',      'reports',   'Prijave in tveganja')}

          <div class="adm-nav-group-label">Katalog</div>
          ${navItem('taxonomy',     'taxonomy',  PLATFORM.id === 'navtika' ? 'Taksonomija plovil' : 'Taksonomija vozil')}
          ${navItem('vozila-uvoz',  'vozila',    PLATFORM.id === 'navtika' ? 'Vnos plovil (Excel)' : 'Vnos vozil (Excel)')}

          <div class="adm-nav-group-label">${PLATFORM.id === 'navtika' ? 'Cenik (oprema)' : 'Cenik (Gume in deli)'}</div>
          ${navItem('webscraping',  'webscraping', 'Zajem cen')}
          ${navItem('catalog',      'catalog',     'Katalog izdelkov')}

          <div class="adm-nav-group-label">Sistem</div>
          ${navItem('analytics',    'analytics', 'Analitika')}
          ${navItem('seo',          'seo',       'SEO')}
          ${navItem('payments',     'payments',  'Plačila')}
          ${navItem('audit',        'audit',     'Odločitve o prijavah')}
          ${navItem('settings',     'settings',  'Nastavitve')}
        </nav>

        <div class="adm-sidebar-footer">
          <a href="/" class="adm-logout-btn" aria-label="Na stran" title="Na stran">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="14" height="14"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            <span class="adm-logout-text">Na stran</span>
          </a>
        </div>
      </aside>

      <!-- Topbar -->
      <div class="adm-topbar" id="adm-topbar">
        <div class="adm-topbar-left">
          <button class="adm-toggle-sidebar" id="adm-toggle-sidebar" aria-label="Meni" aria-controls="adm-sidebar" aria-expanded="false">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          </button>
          <div class="adm-breadcrumbs" id="adm-breadcrumbs">
            Pregled <span class="adm-breadcrumbs-sep">/</span> <span>Nadzorna plošča</span>
          </div>
        </div>
        
        <div class="adm-topbar-right">
          <button class="adm-cmd-trigger" id="adm-cmd-trigger">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            Iskanje… <kbd>${/Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
          </button>
          
          <div class="adm-user-badge" style="margin-bottom:0;">
            <span class="adm-user-avatar" title="${escHtml(_adminUser.displayName || _adminUser.email || '')}">${escHtml((_adminUser.displayName || 'A')[0].toUpperCase())}</span>
          </div>
        </div>
      </div>

      <!-- Main content -->
      <div class="adm-main">
        <div class="adm-content" id="adm-content">
          <div class="adm-loading">Nalagam…</div>
        </div>
      </div>
      <div class="adm-sidebar-backdrop" id="adm-sidebar-backdrop"></div>
    </div>`;

    document.getElementById('adm-toggle-sidebar')?.addEventListener('click', () => {
        if (matchMedia('(max-width:900px)').matches) openSidebar();
        else document.getElementById('adm-sidebar').classList.toggle('is-collapsed');
    });
    document.getElementById('adm-sidebar-backdrop').addEventListener('click', closeSidebar);

    document.getElementById('adm-cmd-trigger')?.addEventListener('click', () => {
        openCommandPalette();
    });
}

// On phones and tablets the sidebar is a drawer over the page.
let _releaseSidebar = null;
function openSidebar() {
    const sidebar = document.getElementById('adm-sidebar');
    sidebar.classList.remove('is-collapsed');
    sidebar.classList.add('adm-sidebar--open');
    document.getElementById('adm-toggle-sidebar').setAttribute('aria-expanded', 'true');
    _releaseSidebar = openDialogFocus(sidebar, { onClose: closeSidebar, label: 'Meni', initial: sidebar.querySelector('.adm-nav-item.active') });
}
function closeSidebar() {
    const sidebar = document.getElementById('adm-sidebar');
    if (!sidebar?.classList.contains('adm-sidebar--open')) return;
    sidebar.classList.remove('adm-sidebar--open');
    sidebar.removeAttribute('role');
    sidebar.removeAttribute('aria-modal');
    document.getElementById('adm-toggle-sidebar').setAttribute('aria-expanded', 'false');
    _releaseSidebar?.();
    _releaseSidebar = null;
}

function navItem(id, iconKey, label) {
    return `<button type="button" class="adm-nav-item" data-section="${id}" title="${label}" aria-label="${label}">
      <span class="adm-nav-icon">${NAV_ICONS[iconKey] || ''}</span>
      <span class="adm-nav-label">${label}</span>
    </button>`;
}

// ── Sidebar navigation ────────────────────────────────────────────────────────
function attachSidebarNav() {
    document.querySelectorAll('.adm-nav-item').forEach(btn => {
        btn.addEventListener('click', () => adminNavTo(btn.dataset.section));
    });
}

/** Swaps in an empty copy, so an earlier render that is still loading cannot write over the new one. */
function freshElement(id) {
    const old = document.getElementById(id);
    if (!old) return null;
    const next = old.cloneNode(false);
    old.replaceWith(next);
    return next;
}

function adminNavTo(section) {
    if (_adminRole === 'moderator' && !['reports', 'audit'].includes(section)) return;
    closeSidebar();
    _activeSection = section;
    document.querySelectorAll('.adm-nav-item').forEach(b => {
        b.classList.toggle('active', b.dataset.section === section);
        if (b.dataset.section === section) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
    });

    // Update breadcrumbs
    const activeBtn = document.querySelector(`.adm-nav-item[data-section="${section}"]`);
    if (activeBtn) {
        let group = activeBtn.previousElementSibling;
        while (group && !group.classList.contains('adm-nav-group-label')) group = group.previousElementSibling;
        const groupLabel = group?.textContent || 'Admin';
        const label = activeBtn.querySelector('.adm-nav-label').textContent;
        const breadcrumbs = document.getElementById('adm-breadcrumbs');
        if (breadcrumbs) {
            breadcrumbs.innerHTML = `${groupLabel} <span class="adm-breadcrumbs-sep">/</span> <span>${label}</span>`;
        }
    }

    freshElement('adm-content').innerHTML = '<div class="adm-skeleton-wrap"><div class="adm-skeleton-row"></div><div class="adm-skeleton-row" style="height:200px"></div><div class="adm-skeleton-row" style="height:300px"></div></div>';
    sections[section]?.();
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION RENDERERS
// ══════════════════════════════════════════════════════════════════════════════

const sections = {
    dashboard:    renderDashboard,
    listings:     renderListings,
    drazbe:       renderDrazbe,
    users:        renderUsers,
    businesses:   renderBusinesses,
    taxonomy:     renderTaxonomy,
    'vozila-uvoz': renderVozilaUvoz,
    webscraping:  renderWebscraping,
    catalog:      renderCatalog,
    featured:     renderFeatured,
    reports:      renderReports,
    analytics:    renderAnalytics,
    seo:          renderSeo,
    payments:     renderPayments,
    audit:        renderAudit,
    settings:     renderSettings,
};

// ── 1. DASHBOARD ──────────────────────────────────────────────────────────────
async function renderDashboard() {
    const c = document.getElementById('adm-content');
    try {
        const [stats, recent, topBrands, chartData] = await Promise.all([
            getDashboardStats(), getRecentListings(8),
            getTopBrands(6), getListingsByDay(14),
        ]);

        const security = await import('../lib/apiClient.js').then(m=>m.api.get('/api/admin/security')).catch(()=>null);
        if (_activeSection !== 'dashboard' || !c.isConnected) return;
        c.innerHTML = `
          <div class="adm-card adm-review-heading">
            <div><h2>Pregled obeh portalov</h2><p>Odprte prijave prodajalcev · ${stats.sellers}</p></div>
            <button class="adm-btn adm-btn-green" id="adm-review-link">Prijave in tveganja →</button>
          </div>
          <details class="adm-card adm-security"><summary>Varnost · aktivne omejitve (${security?.blocks?.length ?? 'ni podatkov'})</summary>
          <ul>${(security?.blocks || []).map(b=>`<li>${escHtml(b.reason)} · ${escHtml(b.subject)} · do ${new Date(b.until).toLocaleString('sl-SI')}</li>`).join('') || '<li>Ni aktivnih omejitev.</li>'}</ul></details>
          <div class="adm-kpi-grid">
            ${kpi('Skupaj oglasov', stats.totalListings, '📋', 'blue')}
            ${kpi('Aktivnih',       stats.activeCount,   '✅', 'green')}
            ${kpi('Odprte prijave', stats.pendingCount,  '⏳', 'yellow')}
            ${kpi('Uporabnikov',    stats.totalUsers,    '👥', 'purple')}
            ${kpi('Novih danes',    stats.newToday,      '🆕', 'orange')}
            ${kpi('Opozorila sistema', stats.signals,   '🏷️', 'teal')}
          </div>

          <div class="adm-grid-2">
            <div class="adm-card">
              <div class="adm-card-header">
                <h3>Novi oglasi (14 dni)</h3>
              </div>
              <canvas id="adm-chart-listings" role="img" aria-label="Novi oglasi po dnevih" height="180"></canvas>
            </div>
            <div class="adm-card">
              <div class="adm-card-header">
                <h3>Top znamke (aktivni oglasi)</h3>
              </div>
              <div class="adm-top-brands">
                ${topBrands.map((b, i) => `
                  <div class="adm-brand-row">
                    <span class="adm-brand-rank">#${i + 1}</span>
                    <span class="adm-brand-name">${escHtml(b.name)}</span>
                    <div class="adm-brand-bar-wrap">
                      <div class="adm-brand-bar" style="width:${Math.round((b.count / (topBrands[0]?.count || 1)) * 100)}%"></div>
                    </div>
                    <span class="adm-brand-count">${b.count}</span>
                  </div>`).join('')}
              </div>
            </div>
          </div>

          <div class="adm-card">
            <div class="adm-card-header">
              <h3>Zadnji oglasi</h3>
              <button class="adm-btn adm-btn-sm" onclick="window.__adminNav('listings')">Vsi oglasi →</button>
            </div>
            <div class="adm-table-wrap">
              <table class="adm-table">
                <thead><tr>
                  <th>Oglas</th><th>Status</th><th>Avtor</th><th>Cena</th><th>Datum</th><th>Akcija</th>
                </tr></thead>
                <tbody>
                  ${recent.map(l => `
                    <tr>
                      <td><strong>${escHtml(l.title || l.make || '')}</strong><br><small style="color:#6b7280">${escHtml(l.variant || '')}</small></td>
                      <td>${statusBadge(l.status)}</td>
                      <td style="font-size:.8rem">${escHtml(l.authorName || l.authorId?.slice(0,8) || '—')}</td>
                      <td>${fmtPrice(l.priceEur || l.price)}</td>
                      <td style="font-size:.8rem">${fmtDate(l.createdAt)}</td>
                      <td>
                        <button class="adm-btn adm-btn-xs adm-btn-green" onclick="window.__adminApprove('${l.id}')" title="Odobri" aria-label="Odobri: ${escHtml(l.title || l.make || '')}">✓</button>
                        <button class="adm-btn adm-btn-xs adm-btn-red"   onclick="window.__adminReject('${l.id}')" title="Odstrani iz javnega prikaza" aria-label="Odstrani iz javnega prikaza: ${escHtml(l.title || l.make || '')}">✗</button>
                      </td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>`;

        document.getElementById('adm-review-link').onclick = () => adminNavTo('reports');
        // Chart.js bar chart
        drawListingsChart(chartData);

        window.__adminNav = adminNavTo;
        window.__adminApprove = id => quickStatus(id, 'active');
        window.__adminReject  = id => openRejectModal(id);

    } catch (e) {
        c.innerHTML = errBox(e);
    }
}

/** "2026-12-08" → "8. 12." */
const chartDay = date => `${Number(date.slice(8, 10))}. ${Number(date.slice(5, 7))}.`;

function drawListingsChart(data) {
    if (typeof Chart === 'undefined') return;
    if (_chart) { _chart.destroy(); _chart = null; }
    const canvas = document.getElementById('adm-chart-listings');
    if (!canvas) return;
    _chart = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: data.map(d => chartDay(d.date)),
            datasets: [{ label: 'Oglasi', data: data.map(d => d.count),
                backgroundColor: 'rgba(37,99,235,0.7)', borderRadius: 4 }],
        },
        options: { responsive: true, plugins: { legend: { display: false } },
                   scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
    });
}

// ── 2. LISTINGS ───────────────────────────────────────────────────────────────
async function renderListings() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div class="adm-toolbar">
        <div class="adm-filter-group">
          <select id="lst-filter-status" aria-label="Status oglasa" class="adm-select">
            <option value="">Vsi statusi</option>
            <option value="active">Aktiven</option>
            <option value="draft">Osnutek</option><option value="sold">Prodano</option>
            <option value="removed">Odstranjen</option>
            <option value="expired">Potekel</option>
          </select>
          <select id="lst-filter-cat" aria-label="Portal" class="adm-select">
            <option value="">Oba portala</option>
            <option value="avto">CarCommerce</option><option value="navtika">MojaNavtika</option>
          </select>
          <button class="adm-btn" id="lst-filter-btn">Filtriraj</button>
        </div>
      </div>
      <div class="adm-card">
        <div class="adm-table-wrap" id="lst-table-wrap">
          <div class="adm-skeleton-wrap"><div class="adm-skeleton-row"></div><div class="adm-skeleton-row"></div></div>
        </div>
        <div class="adm-pagination" id="lst-pagination"></div>
      </div>
      
      <!-- New floating bulk actions bar -->
      <div class="adm-bulk-bar" id="lst-bulk-group">
        <div class="adm-bulk-bar-count">Izbrano: <span id="lst-selected-count">0</span></div>
        <div class="adm-bulk-bar-actions">
          <button class="adm-btn" id="lst-bulk-approve">✓ Odobri</button>
          <button class="adm-btn adm-btn-red" id="lst-bulk-reject">✗ Zavrni</button>
          <button class="adm-btn adm-btn-red" id="lst-bulk-delete">🗑 Izbriši</button>
        </div>
      </div>`;

    document.getElementById('lst-filter-btn').addEventListener('click', () => {
        _listingsPage = {
            filters: {
                status: document.getElementById('lst-filter-status').value,
                category: document.getElementById('lst-filter-cat').value,
            },
            from: 0,
        };
        loadListingsTable();
    });

    loadListingsTable();
    setupBulkActions();
}

async function loadListingsTable() {
    const wrap = document.getElementById('lst-table-wrap');
    if (!wrap) return;
    wrap.innerHTML = '<div class="adm-loading"><div class="adm-spinner"></div></div>';

    try {
        const pager = document.getElementById('lst-pagination');
        const { docs } = await getAllListings(_listingsPage.filters, LISTINGS_PAGE, _listingsPage.from);
        if (!wrap.isConnected) return;
        updateBulkBar();
        pager.innerHTML = `
          <button class="adm-btn adm-btn-sm" id="lst-prev" ${_listingsPage.from ? '' : 'disabled'}>← Novejši</button>
          <span class="adm-sub">Stran ${_listingsPage.from / LISTINGS_PAGE + 1}</span>
          <button class="adm-btn adm-btn-sm" id="lst-next" ${docs.length === LISTINGS_PAGE ? '' : 'disabled'}>Starejši →</button>`;
        const turn = step => { _listingsPage.from = Math.max(0, _listingsPage.from + step * LISTINGS_PAGE); loadListingsTable(); };
        document.getElementById('lst-prev').addEventListener('click', () => turn(-1));
        document.getElementById('lst-next').addEventListener('click', () => turn(1));
        if (docs.length === 0) {
            wrap.innerHTML = '<div class="adm-empty"><div style="font-size:3rem;margin-bottom:1rem">📭</div><div style="font-size:1.1rem;font-weight:600;color:#111827">Ni oglasov za prikaz</div><div style="margin-top:0.5rem">Poskusite spremeniti filtre.</div></div>';
            return;
        }

        wrap.innerHTML = `
          <table class="adm-table adm-table--selectable">
            <thead><tr>
              <th><input type="checkbox" id="lst-select-all" aria-label="Izberi vse oglase na strani"></th>
              <th>Oglas</th><th>Portal</th><th>Status</th>
              <th>Avtor</th><th>Cena</th><th>Objavljeno</th><th>Akcije</th>
            </tr></thead>
            <tbody id="lst-tbody">
              ${docs.map(l => `
                <tr data-id="${l.id}">
                  <td><input type="checkbox" class="lst-row-check" value="${l.id}" aria-label="Izberi: ${escHtml(l.title || l.make || '')}"></td>
                  <td>
                    <div class="adm-listing-cell">
                      ${l.image ? `<img src="${escHtml(l.image)}" class="adm-thumb" alt="">` : `<div class="adm-thumb adm-thumb--empty">${PLATFORM.thumbFallback}</div>`}
                      <div>
                        <strong>${escHtml([l.title || l.make, (l.title || '').includes(l.variant || '') ? '' : l.variant].filter(Boolean).join(' '))}</strong>
                        <div class="adm-sub">${[escHtml(l.year || ''), (l.mileageKm || l.mileage) ? fmtMileage(l.mileageKm || l.mileage) : '', escHtml(l.fuel || '')].filter(Boolean).join(' · ')}</div>
                      </div>
                    </div>
                  </td>
                  <td><span class="adm-badge adm-badge-${l.category === 'navtika' ? 'teal' : 'blue'}">${escHtml(portalName(l.category))}</span></td>
                  <td>
                    <select class="adm-inline-select" aria-label="Status: ${escHtml(l.title || l.make || '')}" onchange="window.__lstStatusChange('${l.id}', this.value)">
                      <option value="active" ${l.status === 'active' ? 'selected' : ''}>Aktiven</option>
                      <option value="draft" ${l.status === 'draft' ? 'selected' : ''}>Osnutek</option>
                      <option value="sold" ${l.status === 'sold' ? 'selected' : ''}>Prodano</option>
                      <option value="removed" ${l.status === 'removed' ? 'selected' : ''}>Odstranjen</option>
                      <option value="expired" ${l.status === 'expired' ? 'selected' : ''}>Potekel</option>
                    </select>
                  </td>
                  <td class="adm-sub">${escHtml(l.authorName || l.authorId?.slice(0, 8) || '—')}</td>
                  <td><strong>${fmtPrice(l.priceEur || l.price)}</strong></td>
                  <td class="adm-sub">${fmtDate(l.createdAt)}</td>
                  <td class="adm-actions">
                    <button class="adm-btn adm-btn-xs adm-btn-green" title="Odobri" aria-label="Odobri" onclick="window.__lstApprove('${l.id}')">✓</button>
                    <button class="adm-btn adm-btn-xs adm-btn-yellow" title="Odstrani iz javnega prikaza" aria-label="Odstrani iz javnega prikaza" onclick="window.__lstReject('${l.id}')">✗</button>
                    <button class="adm-btn adm-btn-xs" title="Izpostavi oglas" aria-label="Izpostavi oglas" onclick="window.__lstFeatured('${l.id}')">⭐</button>
                    <button class="adm-btn adm-btn-xs adm-btn-red" title="Izbriši" aria-label="Izbriši" onclick="window.__lstDelete('${l.id}')">🗑</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>`;

        // Select-all toggle
        document.getElementById('lst-select-all').addEventListener('change', e => {
            document.querySelectorAll('.lst-row-check').forEach(cb => cb.checked = e.target.checked);
            updateBulkBar();
        });
        document.querySelectorAll('.lst-row-check').forEach(cb =>
            cb.addEventListener('change', updateBulkBar)
        );

        window.__lstApprove  = id => quickStatus(id, 'active');
        window.__lstReject   = id => openRejectModal(id);
        window.__lstFeatured = id => openFeaturedModal(id);
        window.__lstDelete   = id => confirmAction(`Trajno izbrisati oglas »${docs.find(l => l.id === id)?.title || id}«?`, () => doDeleteListing(id));
        window.__lstStatusChange = (id, st) => quickStatus(id, st);

    } catch (e) {
        wrap.innerHTML = errBox(e);
    }
}

function setupBulkActions() {
    const bulkGroup = document.getElementById('lst-bulk-group');
    if (!bulkGroup) return;

    const run = async (action, label) => {
        const ids = getSelected();
        const failed = [];
        for (const id of ids) {
            try { await action(id); } catch (e) { failed.push(e.message); }
        }
        await loadListingsTable();
        showToast(failed.length ? `${label}: ${ids.length - failed.length} od ${ids.length}. Napaka: ${failed[0]}` : `${label}: ${ids.length}.`, failed.length ? 'error' : 'success');
    };
    document.getElementById('lst-bulk-approve')?.addEventListener('click', () => run(id => adminUpdateListingStatus(id, 'active'), 'Odobreno'));
    document.getElementById('lst-bulk-reject')?.addEventListener('click', () => {
        confirmAction(`Odstranim ${selectedText(getSelected().length)} iz javnega prikaza?`, () => run(id => adminUpdateListingStatus(id, 'removed'), 'Odstranjeno'));
    });
    document.getElementById('lst-bulk-delete')?.addEventListener('click', () => {
        confirmAction(`Trajno izbrišem ${selectedText(getSelected().length)}?`, () => run(async id => {
            await adminDeleteListing(id);
            await addAuditLog(null, null, 'LISTING_DELETE', id);
        }, 'Izbrisano'));
    });
}

const selectedText = n => `${n} ${plural(n, 'izbran oglas', 'izbrana oglasa', 'izbrane oglase', 'izbranih oglasov')}`;
const portalName = id => id === 'navtika' ? 'MojaNavtika' : 'CarCommerce';

function getSelected() {
    return [...document.querySelectorAll('.lst-row-check:checked')].map(cb => cb.value);
}

function updateBulkBar() {
    const sel = getSelected();
    const bulkGroup = document.getElementById('lst-bulk-group');
    const selCount = document.getElementById('lst-selected-count');
    if (!bulkGroup) return;
    
    if (sel.length > 0) {
        bulkGroup.classList.add('is-visible');
    } else {
        bulkGroup.classList.remove('is-visible');
    }
    
    if (selCount) selCount.textContent = sel.length;
}

async function quickStatus(id, status) {
    try {
        await adminUpdateListingStatus(id, status);

        showToast(`Oglas ${status === 'active' ? 'odobren' : 'posodobljen'}.`, 'success');
        if (_activeSection === 'dashboard') renderDashboard();
        else loadListingsTable();
    } catch (e) { showToast('Napaka: ' + e.message, 'error'); }
}

async function doDeleteListing(id) {
    try {
        await adminDeleteListing(id);
        await addAuditLog(null, null, 'LISTING_DELETE', id);
        showToast('Oglas izbrisan.', 'success');
        if (_activeSection === 'dashboard') renderDashboard();
        else loadListingsTable();
    } catch (e) { showToast('Napaka: ' + e.message, 'error'); }
}

// ── 3. USERS ──────────────────────────────────────────────────────────────────
async function renderUsers() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-header">
          <h3>Vsi uporabniki</h3>
          <input class="adm-input adm-input-sm" id="user-search" type="search" aria-label="Išči uporabnika" placeholder="Išči po imenu ali e-pošti…">
        </div>
        <div class="adm-table-wrap" id="usr-table-wrap">
          <div class="adm-loading"><div class="adm-spinner"></div></div>
        </div>
      </div>`;

    const search = document.getElementById('user-search');
    const load = async () => {
        const term = search.value;
        try {
            const users = await getAllUsers(200, term);
            if (search.value === term) renderUsersTable(users);
        } catch (e) {
            const wrap = document.getElementById('usr-table-wrap');
            if (wrap) wrap.innerHTML = errBox(e);
        }
    };
    search.addEventListener('input', debounce(load, 300));
    await load();
}

function renderUsersTable(users) {
    const wrap = document.getElementById('usr-table-wrap');
    if (!wrap) return;
    if (users.length === 0) { wrap.innerHTML = '<div class="adm-empty">Ni uporabnikov.</div>'; return; }
    wrap.innerHTML = `
      <table class="adm-table">
        <thead><tr>
          <th>Uporabnik</th><th>E-pošta</th><th>Vloga</th>
          <th>Registriran</th><th>Akcije</th>
        </tr></thead>
        <tbody>
          ${users.map(u => `
            <tr>
              <td>
                <div class="adm-user-cell">
                  ${u.photoURL ? `<img src="${escHtml(u.photoURL)}" class="adm-avatar" alt="">` : `<div class="adm-avatar adm-avatar--placeholder">${escHtml((u.displayName || u.email || '?')[0].toUpperCase())}</div>`}
                  <strong>${escHtml(u.displayName || '—')}</strong>
                </div>
              </td>
              <td class="adm-sub">${escHtml(u.email || '—')}</td>
              <td>${roleBadge(u.role)}</td>
              <td class="adm-sub">${fmtDate(u.createdAt)}</td>
              <td><button class="adm-btn adm-btn-xs" onclick="window.__adminNav('reports')">Pregled prijav</button></td>
            </tr>`).join('')}
        </tbody>
      </table>`;
}

// ── 3b. BUSINESSES — verification unlocks public listing, bookings and service history
const BUSINESS_ROLES = { dealer: 'Prodajalec vozil', mechanic: 'Servis', vulcanizer: 'Vulkanizer', tuner: 'Tuning', detailing: 'Detajling', carwash: 'Avtopralnica' };

function renderBusinesses() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-header">
          <h3>Potrjevanje podjetij</h3>
          <select class="adm-select" id="biz-filter" aria-label="Stanje podjetij">
            <option value="">Čakajo na potrditev</option>
            <option value="verified">Potrjena</option>
          </select>
        </div>
        <p class="adm-sub" style="margin:0;padding:14px 20px">Pred potrditvijo primerjajte naziv, davčno številko in naslov z uradnim registrom. Potrjeno podjetje je vidno v imeniku in na zemljevidu, sprejema spletne rezervacije in lahko dodaja servisno zgodovino. Če pozneje spremeni naziv ali davčno številko, ga je treba potrditi znova.</p>
        <div class="adm-table-wrap" id="biz-table-wrap"></div>
      </div>`;
    document.getElementById('biz-filter').addEventListener('change', loadBusinessesTable);
    return loadBusinessesTable();
}

async function loadBusinessesTable() {
    const wrap = document.getElementById('biz-table-wrap');
    const filter = document.getElementById('biz-filter');
    if (!wrap || !filter) return;
    const verified = filter.value === 'verified';
    const isCurrent = () => wrap.isConnected && (filter.value === 'verified') === verified;
    wrap.innerHTML = '<div class="adm-loading"><div class="adm-spinner"></div></div>';
    let result;
    try { result = await getBusinessesForReview(verified); }
    catch (e) { if (isCurrent()) wrap.innerHTML = errBox(e); return; }
    if (!isCurrent()) return;
    const { rows, total } = result;
    if (!rows.length) {
        wrap.innerHTML = `<div class="adm-empty">${verified ? 'Ni potrjenih podjetij.' : 'Nobeno podjetje ne čaka na potrditev.'}</div>`;
        return;
    }
    wrap.innerHTML = `
      ${total > rows.length ? `<p class="adm-sub" style="margin:0;padding:0 20px 14px">Prikazanih je najnovejših ${rows.length} od ${total}.</p>` : ''}
      <table class="adm-table">
        <thead><tr><th>Podjetje</th><th>Davčna številka</th><th>Naslov in stik</th><th>Lastnik</th><th>Registrirano</th><th>Akcije</th></tr></thead>
        <tbody>${rows.map(b => `
          <tr data-business="${escHtml(b.id)}">
            <td><strong>${escHtml(b.name)}</strong><div class="adm-sub">${Object.hasOwn(BUSINESS_ROLES, b.role) ? BUSINESS_ROLES[b.role] : escHtml(b.role || '—')} · ${escHtml(portalName(b.platform))}</div></td>
            <td>${escHtml(b.taxId || '—')}</td>
            <td>${escHtml(b.address || '—')}<div class="adm-sub">${escHtml([b.phone, b.website].filter(Boolean).join(' · '))}</div></td>
            <td>${escHtml(b.ownerName || '—')}<div class="adm-sub">${escHtml(b.ownerEmail)}</div></td>
            <td class="adm-sub">${fmtDate(b.createdAt)}</td>
            <td><button class="adm-btn adm-btn-xs ${verified ? '' : 'adm-btn-green'}" data-business-action>${verified ? 'Prekliči potrditev' : 'Potrdi'}</button></td>
          </tr>`).join('')}</tbody>
      </table>`;
    wrap.querySelectorAll('[data-business-action]').forEach((button, i) => button.addEventListener('click', () => {
        const b = rows[i];
        const question = verified
            ? `Prekličem potrditev podjetja »${b.name}«? Izginilo bo iz imenika, ne bo sprejemalo novih rezervacij in servisnih vpisov. Obstoječi ostanejo.`
            : `Potrdim podjetje »${b.name}«${b.taxId ? ` (davčna ${b.taxId})` : ', ki nima vpisane davčne številke'}? Vidno bo v imeniku, sprejemalo bo rezervacije in dodajalo servisno zgodovino.`;
        confirmAction(question, async () => {
            button.disabled = true;
            try {
                const logged = await setBusinessVerified(b, !verified);
                if (logged) showToast(verified ? 'Potrditev je preklicana.' : 'Podjetje je potrjeno.');
                else showToast('Sprememba je shranjena, zapis v revizijsko sled pa ni uspel.', 'error');
            } catch (e) { showToast(e.message, 'error'); }
            await loadBusinessesTable();
        });
    }));
}

// ── 4. TAXONOMY — unified tree view (source: JSON files) ─────────────────────

const TAX_SOURCES_BY_PLATFORM = {
    avto: {
        avto:        { file: 'json/brands_models_global.json',     label: 'Avtomobili' },
        moto:        { file: 'json/brands_models_moto.json',       label: 'Motorji' },
        gospodarska: { file: 'json/brands_models_gospodarska.json', label: 'Gospodarska' },
        prosti_cas:  { file: 'json/brands_models_prosti_cas.json', label: 'Prosti čas' },
    },
    navtika: {
        plovila:    { file: 'json/brands_models_plovila.json',    label: 'Plovila' },
        izvenkrmni: { file: 'json/brands_models_izvenkrmni.json', label: 'Izvenkrmni motorji' },
    },
};
const TAX_SOURCES = TAX_SOURCES_BY_PLATFORM[PLATFORM.id] || TAX_SOURCES_BY_PLATFORM.avto;
const TAX_FIRST_CAT = Object.keys(TAX_SOURCES)[0];
const _taxCache = {};
async function loadTaxJson(cat) {
    return (_taxCache[cat] ||= (await getAdminCatalog(cat)).merged);
}

/** Runs one change to a list and shows the saved result. */
async function changeCatalog(cat, change, message, render, el = null) {
    try {
        await change();
        el?.remove();
        showToast(message, 'success');
    } catch (e) { showToast('Napaka: ' + e.message, 'error'); }
    delete _taxCache[cat];
    if (document.getElementById('tax-tree')) await render();
}

/**
 * Normalizes a variant entry (string or object) to the canonical object shape.
 * Backward compat: string "320d" → { trim: "320d" }
 * Already-object: { trim: "320d", fuel_type: "Diesel", ... } → returned as-is
 */
function normalizeTrimEntry(entry) {
    if (typeof entry === 'string') return { trim: entry };
    if (entry && typeof entry === 'object' && entry.trim) return entry;
    return { trim: String(entry ?? '') };
}

// Parse raw JSON into flat brand list regardless of category format
// avto:        { Brand: { Model: [variants] } }
// moto:        { Brand: { Model: { type, variants[] } } }
// gospodarska: { Brand: { Model: { type, variants[] } } }
function parseTaxData(rawData, cat) {
    return Object.entries(rawData).map(([brandName, modelsObj]) => {
        const models = Object.entries(modelsObj).map(([modelName, val]) => {
            // Array value → simple variants list (avto + navtika plovila/izvenkrmni).
            // Object value → typed model with { type, variants[] } (moto/gospodarska).
            if (Array.isArray(val)) {
                return { name: modelName, type: null, variants: val.map(normalizeTrimEntry) };
            }
            return {
                name:     modelName,
                type:     val.type     || null,
                category: val.category || null,
                variants: Array.isArray(val.variants) ? val.variants.map(normalizeTrimEntry) : [],
            };
        }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
        return { brand: brandName, models };
    }).sort((a, b) => a.brand.localeCompare(b.brand, 'en'));
}

async function renderTaxonomy() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-header" style="flex-wrap:wrap;gap:.75rem">
          <h3 style="margin:0">${PLATFORM.id === 'navtika' ? 'Taksonomija plovil' : 'Taksonomija vozil'}</h3>
          <div class="adm-tax-tools">
            <div class="adm-tabs" style="margin:0;border:none;gap:.25rem">
              ${Object.entries(TAX_SOURCES).map(([k, v]) => `
                <button class="adm-tab${k === TAX_FIRST_CAT ? ' active' : ''}" data-tax-cat="${k}">${v.label}</button>
              `).join('')}
              ${PLATFORM.id === 'navtika'
                ? `<button class="adm-tab" data-tax-cat="oprema">🛟 Oprema za plovila</button>`
                : `<button class="adm-tab" data-tax-cat="izpuhi">🏍 Izpuhi</button>
                   <button class="adm-tab" data-tax-cat="oprema">🛡 Moto oprema</button>
                   <button class="adm-tab" data-tax-cat="linije">🏎 Linije</button>`}
              <button class="adm-tab" data-tax-cat="predlogi" id="tax-tab-predlogi">💡 Predlogi</button>
            </div>
            <select id="tax-type-filter" aria-label="Vrsta" class="adm-select adm-input-sm" style="width:140px;display:none">
              <option value="">Vse vrste</option>
            </select>
            <select id="tax-category-filter" aria-label="Kategorija" class="adm-select adm-input-sm" style="width:160px;display:none">
              <option value="">Vse kategorije</option>
            </select>
            <input id="tax-search" aria-label="Išči po seznamu" class="adm-input adm-input-sm" type="search" placeholder="Išči…" style="width:170px">
            <button class="adm-btn adm-btn-sm" id="tax-reset-btn" title="Razveljavi vse spremembe tega seznama">↺ Izvirni seznam</button>
            <button class="adm-btn adm-btn-sm adm-btn-green" id="tax-export-btn">⬇ Izvozi Excel</button>
            <button class="adm-btn adm-btn-sm adm-btn-primary" id="tax-add-brand-btn">+ Dodaj</button>
          </div>
        </div>
        <div style="padding:.5rem 1rem;border-bottom:1px solid #f1f5f9;font-size:.8rem;color:#6b7280" id="tax-stats"></div>
        <div id="tax-tree"></div>
      </div>`;

    let activeCat = TAX_FIRST_CAT;

    const tabBtns = c.querySelectorAll('[data-tax-cat]');
    tabBtns.forEach(btn => btn.addEventListener('click', () => {
        tabBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeCat = btn.dataset.taxCat;
        document.getElementById('tax-search').value = '';
        document.getElementById('tax-type-filter').value = '';
        document.getElementById('tax-category-filter').value = '';
        _taxPage = 1;
        // Hide the table-only controls for brand-list tabs (izpuhi/oprema/linije).
        // On wide screens this keeps their space, so the tab bar keeps its layout and does not
        // shift when switching tabs.
        const taxControlIds = ['tax-search', 'tax-type-filter', 'tax-category-filter', 'tax-export-btn', 'tax-reset-btn', 'tax-add-brand-btn'];
        const setTaxControls = vis => taxControlIds.forEach(id => {
            const el = document.getElementById(id);
            el?.classList.toggle('adm-tax-off', !vis);
        });

        if (activeCat === 'izpuhi') {
            setTaxControls(false);
            renderBrandListTab('izpuhi', 'znamk izpuhov');
        } else if (activeCat === 'oprema') {
            setTaxControls(false);
            if (PLATFORM.id === 'navtika') renderBrandListTab('oprema_navtika', 'znamk opreme za plovila');
            else renderBrandListTab('oprema', 'znamk motoristične opreme');
        } else if (activeCat === 'linije') {
            setTaxControls(false);
            renderVehicleLinesTab();
        } else if (activeCat === 'predlogi') {
            setTaxControls(false);
            renderTaxonomyProposalsTab();
        } else {
            setTaxControls(true);
            // type filter visibility is managed per-category inside renderTaxTable
            renderTaxTable(activeCat);
        }
    }));

    document.getElementById('tax-search').addEventListener('input', debounce(() => { _taxPage = 1; renderTaxTable(activeCat); }, 200));
    document.getElementById('tax-type-filter').addEventListener('change', () => { _taxPage = 1; renderTaxTable(activeCat); });
    document.getElementById('tax-category-filter').addEventListener('change', () => { _taxPage = 1; renderTaxTable(activeCat); });
    document.getElementById('tax-export-btn').addEventListener('click', () => exportTaxExcel(activeCat));
    document.getElementById('tax-add-brand-btn').addEventListener('click', () => openTaxEntryModal(activeCat));

    document.getElementById('tax-reset-btn').addEventListener('click', () => {
        const cat = activeCat;
        confirmAction(`Razveljavim vse dodane, spremenjene in izbrisane vnose na seznamu »${TAX_SOURCES[cat].label}«?`, () =>
            changeCatalog(cat, () => resetCatalog(cat), 'Seznam je spet izviren.', () => renderTaxTable(cat)));
    });

    renderTaxTable(TAX_FIRST_CAT);
}

// ── Plain brand lists: exhausts, moto gear, boat gear ─────────────────────────
async function renderBrandListTab(cat, label) {
    const wrap = freshElement('tax-tree');
    const stats = document.getElementById('tax-stats');
    if (!wrap) return;
    wrap.innerHTML = '<div class="adm-loading"><div class="adm-spinner"></div> Nalagam…</div>';
    const render = () => renderBrandListTab(cat, label);
    try {
        const brands = await loadTaxJson(cat);
        if (!wrap.isConnected) return;
        if (stats) stats.textContent = `${brands.length} ${label}`;
        wrap.innerHTML = `
          <div style="padding:1rem">
            <div style="display:flex;gap:.5rem;margin-bottom:1rem;align-items:center;flex-wrap:wrap;">
              <input id="brandlist-new" aria-label="Nova znamka" class="adm-input adm-input-sm" style="width:220px" maxlength="80" placeholder="Nova znamka…">
              <button class="adm-btn adm-btn-sm adm-btn-primary" id="brandlist-add">+ Dodaj</button>
              <button class="adm-btn adm-btn-sm adm-btn-green" id="brandlist-export">⬇ Izvozi Excel</button>
              <button class="adm-btn adm-btn-sm" id="brandlist-import">⬆ Uvozi Excel</button>
              <input type="file" id="brandlist-file" accept=".xlsx,.xls,.csv" style="display:none">
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:.5rem">
              ${brands.map((b, i) => `
                <span class="adm-badge adm-badge-gray" style="font-size:.82rem;padding:.35rem .75rem;display:inline-flex;align-items:center;gap:.4rem">
                  ${escHtml(b)}
                  <button data-brandlist-del="${i}" style="background:none;border:none;cursor:pointer;color:#dc2626;font-size:1rem;line-height:1;padding:0 0 0 .25rem" title="Izbriši" aria-label="Izbriši ${escHtml(b)}">×</button>
                </span>`).join('')}
            </div>
          </div>`;

        const known = new Set(brands.map(b => b.toLowerCase()));
        const add = names => changeCatalog(cat, async () => {
            await saveCatalogEntries(cat, names.map(name => [name]));
            await addAuditLog(null, null, 'TAXONOMY_ADD', cat, { count: names.length, first: names[0] });
        }, names.length === 1 ? `"${names[0]}" dodano.` : `Dodano: ${names.length} ${plural(names.length, 'znamka', 'znamki', 'znamke', 'znamk')}.`, render);
        const input = document.getElementById('brandlist-new');
        const submit = () => {
            const name = input.value.trim();
            if (!name) { showToast('Vnesite ime znamke.', 'error'); return; }
            if (known.has(name.toLowerCase())) { showToast('Znamka že obstaja.', 'warn'); return; }
            add([name]);
        };
        document.getElementById('brandlist-add').addEventListener('click', submit);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });

        document.getElementById('brandlist-export').addEventListener('click', () => {
            if (typeof XLSX === 'undefined') { showToast('Knjižnica za Excel ni naložena. Osvežite stran.', 'error'); return; }
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Znamka'], ...brands.map(b => [b])]), 'Znamke');
            XLSX.writeFile(wb, `znamke_${cat}_${new Date().toISOString().slice(0, 10)}.xlsx`);
        });
        const file = document.getElementById('brandlist-file');
        document.getElementById('brandlist-import').addEventListener('click', () => file.click());
        file.addEventListener('change', async () => {
            if (!file.files[0]) return;
            try {
                // The first column holds the name. Skip a header row.
                const names = (await readSheet(file.files[0])).map(row => String(row[0] ?? '').trim())
                    .filter((name, i) => name && name.length <= 80 && !(i === 0 && /^(znamka|brand)/i.test(name)));
                const fresh = [...new Map(names.map(name => [name.toLowerCase(), name])).values()].filter(name => !known.has(name.toLowerCase()));
                if (fresh.length) await add(fresh); else showToast('Ni novih znamk za uvoz.', 'warn');
            } catch (e) { showToast('Napaka pri branju: ' + e.message, 'error'); }
        });

        wrap.querySelectorAll('[data-brandlist-del]').forEach(btn => btn.addEventListener('click', () => {
            const name = brands[Number(btn.dataset.brandlistDel)];
            confirmAction(`Izbrisati "${name}"?`, () => changeCatalog(cat, async () => {
                await removeCatalogEntry(cat, name);
                await addAuditLog(null, null, 'TAXONOMY_DELETE', `${cat}/${name}`);
            }, `"${name}" izbrisano.`, render));
        }));
    } catch (e) { wrap.innerHTML = errBox(e); }
}

/** Rows of the first sheet as arrays. */
async function readSheet(file) {
    if (typeof XLSX === 'undefined') throw new Error('Knjižnica za Excel ni naložena.');
    const bytes = await file.arrayBuffer();
    const wb = file.name.toLowerCase().endsWith('.csv')
        ? XLSX.read(decodeCsv(bytes), { type: 'string' })
        : XLSX.read(bytes, { type: 'array' });
    return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
}

// A CSV carries no encoding: it is UTF-8 or the code page Excel uses for Slovenian.
// Read as Latin text, "Različica" would be stored with broken letters.
function decodeCsv(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { return new TextDecoder('windows-1250').decode(bytes); }
}

// ── Vehicle Lines management ──────────────────────────────────────────────────
async function renderVehicleLinesTab(selectedMake = '') {
    const wrap = freshElement('tax-tree');
    const stats = document.getElementById('tax-stats');
    if (!wrap) return;
    wrap.innerHTML = '<div class="adm-loading"><div class="adm-spinner"></div> Nalagam…</div>';
    try {
        const data = await loadTaxJson('linije');
        if (!wrap.isConnected) return;
        const makes = Object.keys(data).sort((a, b) => a.localeCompare(b, 'sl'));
        const lines = data[selectedMake] || [];
        if (stats) stats.textContent = `${makes.length} ${plural(makes.length, 'znamka', 'znamki', 'znamke', 'znamk')} z linijami`;
        wrap.innerHTML = `
          <div style="padding:1rem">
            <p style="font-size:.82rem;color:#6b7280;margin:0 0 1rem">
              Linije so paketi opreme posamezne znamke (npr. S line, GT-Line). V iskanju se prikažejo kot dodatni filter.
            </p>
            <div style="display:flex;gap:.5rem;margin-bottom:1rem;align-items:flex-end;flex-wrap:wrap">
              <label style="font-size:.78rem;color:#6b7280">Znamka<br>
                <input id="lines-make" class="adm-input adm-input-sm" list="lines-makes" maxlength="80" value="${escHtml(selectedMake)}" placeholder="npr. Audi"></label>
              <datalist id="lines-makes">${makes.map(m => `<option value="${escHtml(m)}">`).join('')}</datalist>
              <label style="font-size:.78rem;color:#6b7280">Nova linija<br>
                <input id="lines-new" class="adm-input adm-input-sm" maxlength="120" placeholder="npr. GT-Line"></label>
              <button class="adm-btn adm-btn-sm adm-btn-primary" id="lines-add">+ Dodaj linijo</button>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:.5rem">
              ${lines.map((l, i) => `
                <span class="adm-badge adm-badge-gray" style="font-size:.82rem;padding:.35rem .75rem;display:inline-flex;align-items:center;gap:.4rem">
                  ${escHtml(l)}
                  <button data-line-del="${i}" style="background:none;border:none;cursor:pointer;color:#dc2626;font-size:1rem;line-height:1;padding:0 0 0 .25rem" title="Izbriši" aria-label="Izbriši ${escHtml(l)}">×</button>
                </span>`).join('') || `<span style="color:#6b7280;font-size:.82rem">${selectedMake ? 'Ni linij.' : 'Izberite znamko.'}</span>`}
            </div>
          </div>`;

        const make = document.getElementById('lines-make');
        const canonical = () => makes.find(m => m.toLowerCase() === make.value.trim().toLowerCase()) || make.value.trim();
        make.addEventListener('change', () => { if (Object.hasOwn(data, canonical())) renderVehicleLinesTab(canonical()); });
        document.getElementById('lines-add').addEventListener('click', () => {
            const brand = canonical();
            const line = document.getElementById('lines-new').value.trim();
            if (!brand || !line) { showToast('Vnesite znamko in linijo.', 'error'); return; }
            if ((data[brand] || []).some(l => l.toLowerCase() === line.toLowerCase())) { showToast('Linija že obstaja.', 'warn'); return; }
            changeCatalog('linije', async () => {
                await saveCatalogEntries('linije', [[brand, line]]);
                await addAuditLog(null, null, 'TAXONOMY_ADD', `linije/${brand}/${line}`);
            }, `Linija "${line}" dodana.`, () => renderVehicleLinesTab(brand));
        });
        wrap.querySelectorAll('[data-line-del]').forEach(btn => btn.addEventListener('click', () => {
            const line = lines[Number(btn.dataset.lineDel)];
            confirmAction(`Izbrisati linijo "${line}"?`, () => changeCatalog('linije', async () => {
                await removeCatalogEntry('linije', selectedMake, line);
                await addAuditLog(null, null, 'TAXONOMY_DELETE', `linije/${selectedMake}/${line}`);
            }, 'Linija izbrisana.', () => renderVehicleLinesTab(selectedMake)));
        }));
    } catch (e) { wrap.innerHTML = errBox(e); }
}

// ── Taxonomy Proposals review ─────────────────────────────────────────────────
async function renderTaxonomyProposalsTab() {
    const wrap = freshElement('tax-tree');
    const stats = document.getElementById('tax-stats');
    if (!wrap) return;
    wrap.innerHTML = '<div class="adm-loading"><div class="adm-spinner"></div> Nalagam predloge…</div>';

    try {
        const all = await getTaxonomyProposals({ status: 'pending' });
        if (!wrap.isConnected) return;
        if (stats) stats.textContent = `Predlogov za pregled: ${all.length}`;

        if (!all.length) {
            wrap.innerHTML = '<div class="adm-empty" style="padding:2rem">Ni novih predlogov.</div>';
            return;
        }

        const typeLabel = { linija: 'Linija', equipment: 'Oprema', make: '⛵ Znamka', model: '⛵ Model', vrsta: '⛵ Vrsta' };
        const typeBadge = { linija: 'adm-badge-blue', equipment: 'adm-badge-green', make: 'adm-badge-orange', model: 'adm-badge-orange', vrsta: 'adm-badge-orange' };
        const rows = all.map(p => `
          <tr data-proposal-id="${escHtml(p.id)}">
            <td><span class="adm-badge ${Object.hasOwn(typeBadge, p.type) ? typeBadge[p.type] : 'adm-badge-gray'}">${Object.hasOwn(typeLabel, p.type) ? typeLabel[p.type] : escHtml(p.type || '—')}</span></td>
            <td>${escHtml(p.brand || '—')}</td>
            <td>${escHtml(p.category || p.model || '—')}</td>
            <td>
              <input class="adm-input adm-input-sm proposal-value-input" aria-label="Vrednost predloga" style="width:220px"
                value="${escHtml(p.value)}" data-original="${escHtml(p.value)}" />
            </td>
            <td style="white-space:nowrap">
              <button class="adm-btn adm-btn-sm adm-btn-green proposal-approve-btn">✓ Odobri</button>
              <button class="adm-btn adm-btn-sm adm-btn-red proposal-reject-btn" style="margin-left:.25rem">✕ Zavrni</button>
            </td>
          </tr>`).join('');

        wrap.innerHTML = `
          <div style="padding:1rem">
            <p style="font-size:.82rem;color:#6b7280;margin:0 0 1rem">
              Predlogi so linije in oprema, ki so jih uporabniki dodali med objavo oglasa.
              Odobreni predlogi se takoj prikažejo v obrazcih in iskanju. Vrednost lahko uredite pred odobritvijo.
            </p>
            <div class="adm-table-wrap">
              <table class="adm-table">
                <thead><tr>
                  <th>Vrsta</th><th>Znamka</th><th>Kategorija</th><th>Vrednost</th><th>Akcija</th>
                </tr></thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>`;

        wrap.querySelectorAll('tr[data-proposal-id]').forEach(row => {
            const id = row.dataset.proposalId;
            const proposal = all.find(p => p.id === id);
            const input = row.querySelector('.proposal-value-input');

            row.querySelector('.proposal-approve-btn').addEventListener('click', async () => {
                const edited = input.value.trim();
                if (!edited) { showToast('Vrednost ne sme biti prazna.', 'error'); return; }
                try {
                    await approveTaxonomyProposal(proposal, edited);
                    delete _taxCache.linije; delete _taxCache.plovila; delete _taxCache.izvenkrmni;
                    row.remove();
                    const remaining = wrap.querySelectorAll('tr[data-proposal-id]').length;
                    if (stats) stats.textContent = `Predlogov za pregled: ${remaining}`;
                    if (!remaining) wrap.querySelector('tbody').innerHTML = '<tr><td colspan="5" style="text-align:center;color:#6b7280;padding:1.5rem">Vsi predlogi so obdelani.</td></tr>';
                    showToast('Predlog odobren.', 'success');
                } catch (e) { showToast('Napaka: ' + e.message, 'error'); }
            });

            row.querySelector('.proposal-reject-btn').addEventListener('click', async () => {
                try {
                    await rejectTaxonomyProposal(id);
                    row.remove();
                    const remaining = wrap.querySelectorAll('tr[data-proposal-id]').length;
                    if (stats) stats.textContent = `Predlogov za pregled: ${remaining}`;
                    if (!remaining) wrap.querySelector('tbody').innerHTML = '<tr><td colspan="5" style="text-align:center;color:#6b7280;padding:1.5rem">Vsi predlogi so obdelani.</td></tr>';
                    showToast('Predlog zavrnjen.', 'info');
                } catch (e) { showToast('Napaka: ' + e.message, 'error'); }
            });
        });

    } catch (e) { wrap.innerHTML = errBox(e); }
}

// State for taxonomy flat table (D-06)
let _taxSortCol = 'brand';   // 'brand' | 'model' | 'trim'
let _taxSortDir = 'asc';     // 'asc' | 'desc'
let _taxPage    = 1;
const TAX_PAGE_SIZE = 50;

async function renderTaxTable(cat) {
    const wrap = freshElement('tax-tree');
    if (!wrap) return;

    const search         = (document.getElementById('tax-search')?.value          || '').toLowerCase().trim();
    const typeFilter     = document.getElementById('tax-type-filter')?.value     || '';
    const categoryFilter = document.getElementById('tax-category-filter')?.value || '';

    wrap.innerHTML = '<div class="adm-loading"><div class="adm-spinner"></div> Nalagam…</div>';

    try {
        const raw    = await loadTaxJson(cat);
        if (!wrap.isConnected) return;
        let brands   = parseTaxData(raw, cat);

        // Per-category column layout. izvenkrmni = outboard motors (KM column, no
        // Vrsta/type filter); plovila/moto/gospodarska = typed (Vrsta + type filter);
        // avto = fuel + cc columns.
        const isIzvenkrmni = cat === 'izvenkrmni';
        const showType = cat !== 'avto' && !isIzvenkrmni;

        // Populate type filter only for categories that carry a meaningful Vrsta
        const typeFilterEl = document.getElementById('tax-type-filter');
        const catFilterEl  = document.getElementById('tax-category-filter');
        if (showType) {
            const allTypes = [...new Set(brands.flatMap(b => b.models.map(m => m.type)).filter(Boolean))].sort();
            typeFilterEl.style.display = '';
            const curVal = typeFilterEl.value;
            typeFilterEl.innerHTML = '<option value="">Vse vrste</option>' +
                allTypes.map(t => `<option value="${escHtml(t)}"${t === curVal ? ' selected' : ''}>${escHtml(t)}</option>`).join('');
        } else {
            typeFilterEl.style.display = 'none';
        }

        // Populate category filter (plovila only)
        if (cat === 'plovila' && catFilterEl) {
            const allCats = [...new Set(brands.flatMap(b => b.models.map(m => m.category)).filter(Boolean))].sort();
            catFilterEl.style.display = '';
            const curCatVal = catFilterEl.value;
            catFilterEl.innerHTML = '<option value="">Vse kategorije</option>' +
                allCats.map(c => `<option value="${escHtml(c)}"${c === curCatVal ? ' selected' : ''}>${escHtml(c)}</option>`).join('');
        } else if (catFilterEl) {
            catFilterEl.style.display = 'none';
        }

        // Flatten to rows
        let rows = [];
        for (const b of brands) {
            if (!b.models.length && !typeFilter && !categoryFilter) rows.push({ brand: b.brand, model: '', trim: '', specs: {} });
            for (const m of b.models) {
                if (typeFilter && m.type !== typeFilter) continue;
                if (categoryFilter && m.category !== categoryFilter) continue;
                if (m.variants.length === 0) {
                    rows.push({ brand: b.brand, model: m.name, type: m.type, category: m.category, trim: '', specs: {} });
                } else {
                    for (const v of m.variants) {
                        const norm = normalizeTrimEntry(v);
                        rows.push({ brand: b.brand, model: m.name, type: m.type, category: m.category, trim: norm.trim, specs: norm });
                    }
                }
            }
        }

        // Apply search (brand, model, trim, vrsta, kategorija)
        if (search) {
            rows = rows.filter(r =>
                r.brand.toLowerCase().includes(search) ||
                r.model.toLowerCase().includes(search) ||
                r.trim.toLowerCase().includes(search) ||
                (r.type     || '').toLowerCase().includes(search) ||
                (r.category || '').toLowerCase().includes(search)
            );
        }

        // Apply sort
        rows.sort((a, b) => {
            let aVal = a[_taxSortCol] !== undefined ? a[_taxSortCol] : a.specs?.[_taxSortCol];
            let bVal = b[_taxSortCol] !== undefined ? b[_taxSortCol] : b.specs?.[_taxSortCol];

            if (typeof aVal === 'number' || typeof bVal === 'number') {
                const aNum = aVal != null ? Number(aVal) : 0;
                const bNum = bVal != null ? Number(bVal) : 0;
                return _taxSortDir === 'asc' ? aNum - bNum : bNum - aNum;
            }

            aVal = String(aVal || '').toLowerCase();
            bVal = String(bVal || '').toLowerCase();
            return _taxSortDir === 'asc'
                ? aVal.localeCompare(bVal, 'en')
                : bVal.localeCompare(aVal, 'en');
        });

        // Update stats
        const statsEl = document.getElementById('tax-stats');
        if (statsEl) statsEl.textContent = `${fmtNum(rows.length)} ${plural(rows.length, 'različica', 'različici', 'različice', 'različic')}`;

        if (!rows.length) {
            wrap.innerHTML = '<div class="adm-empty">Ni rezultatov.</div>';
            return;
        }

        // Pagination
        const totalPages = Math.max(1, Math.ceil(rows.length / TAX_PAGE_SIZE));
        if (_taxPage > totalPages) _taxPage = totalPages;
        const pageRows = rows.slice((_taxPage - 1) * TAX_PAGE_SIZE, _taxPage * TAX_PAGE_SIZE);

        // Build table
        const hasMotoType = showType;
        const sortArrow   = dir => dir === 'asc' ? ' ▲' : ' ▼';
        const sortTh = (col, label) => `<th data-sort="${col}" ${_taxSortCol === col ? `aria-sort="${_taxSortDir === 'asc' ? 'ascending' : 'descending'}"` : ''}><button type="button" class="adm-th-sort">${label}${_taxSortCol === col ? sortArrow(_taxSortDir) : ''}</button></th>`;

        wrap.innerHTML = `
          <div class="adm-table-wrap tax-table-wrap">
            <div style="padding:.5rem 1rem;display:flex;align-items:center;gap:.75rem">
              <label style="display:flex;align-items:center;gap:.4rem;font-size:.82rem;cursor:pointer">
                <input type="checkbox" id="tax-bulk-check"> Izberi vse
              </label>
              <button class="adm-btn adm-btn-sm adm-btn-red" id="tax-bulk-del-btn" style="display:none">🗑 Briši izbrane</button>
            </div>
            <table class="adm-table tax-table">
              <thead>
                <tr>
                  <th style="width:2rem"><span class="visually-hidden">Izbor</span></th>
                  ${sortTh('brand', 'Znamka')}
                  ${sortTh('model', 'Model')}
                  ${hasMotoType ? '<th>Vrsta</th>' : ''}
                  ${cat === 'plovila' ? '<th>Kategorija</th>' : ''}
                  ${sortTh('trim', 'Različica')}
                  ${cat === 'avto'
                      ? `${sortTh('fuel_type', 'Gorivo')}
                         ${sortTh('engine_capacity_cc', 'Prostornina (cc)')}`
                      : isIzvenkrmni
                          ? `${sortTh('horsepower_km', 'KM')}`
                          : cat === 'plovila' ? '' : '<th>Specifikacije</th>'
                  }
                  <th style="width:6rem">Akcije</th>
                </tr>
              </thead>
              <tbody>
                ${pageRows.map((r, i) => {
                    const specText = buildSpecSummary(r.specs);
                    return `
                      <tr data-row-idx="${(_taxPage - 1) * TAX_PAGE_SIZE + i}">
                        <td><input type="checkbox" class="tax-row-check" aria-label="Izberi: ${escHtml([r.brand, r.model, r.trim].filter(Boolean).join(' '))}" data-brand="${escHtml(r.brand)}" data-model="${escHtml(r.model)}" data-trim="${escHtml(r.trim)}"></td>
                        <td>${escHtml(r.brand)}</td>
                        <td>${escHtml(r.model || '—')}</td>
                        ${hasMotoType ? `<td>${r.type ? `<span class="adm-badge adm-badge-blue" style="font-size:.65rem">${escHtml(r.type)}</span>` : '—'}</td>` : ''}
                        ${cat === 'plovila' ? `<td class="adm-sub">${escHtml(r.category || '—')}</td>` : ''}
                        <td>${escHtml(r.trim || '—')}</td>
                        ${cat === 'avto'
                            ? `<td>${escHtml(fuelLabel(r.specs.fuel_type) || '—')}</td>
                               <td>${r.specs.engine_capacity_cc ? `${escHtml(r.specs.engine_capacity_cc)} cc` : '—'}</td>`
                            : isIzvenkrmni
                                ? `<td>${r.specs.horsepower_km ? `${escHtml(r.specs.horsepower_km)} KM` : '—'}</td>`
                                : cat === 'plovila' ? '' : `<td class="tax-spec-cell">${specText}</td>`
                        }
                        <td>
                          <span style="display:flex;gap:.35rem">
                            <button class="adm-btn adm-btn-xs adm-btn-primary tax-edit-btn" ${r.trim ? '' : 'hidden'} title="Uredi" aria-label="Uredi: ${escHtml(r.trim)}"
                              data-brand="${escHtml(r.brand)}" data-model="${escHtml(r.model)}" data-trim="${escHtml(r.trim)}">✏</button>
                            <button class="adm-btn adm-btn-xs adm-btn-red tax-del-btn" title="Izbriši" aria-label="Izbriši: ${escHtml([r.brand, r.model, r.trim].filter(Boolean).join(' '))}"
                              data-brand="${escHtml(r.brand)}" data-model="${escHtml(r.model)}" data-trim="${escHtml(r.trim)}">🗑</button>
                          </span>
                        </td>
                      </tr>`;
                }).join('')}
              </tbody>
            </table>
            <div class="tax-pagination">
              <button class="adm-btn adm-btn-sm" id="tax-prev-btn" ${_taxPage <= 1 ? 'disabled' : ''}>← Nazaj</button>
              <span style="font-size:.85rem;color:#6b7280">Stran ${_taxPage} / ${totalPages} · vrstic: ${fmtNum(rows.length)}</span>
              <button class="adm-btn adm-btn-sm" id="tax-next-btn" ${_taxPage >= totalPages ? 'disabled' : ''}>Naprej →</button>
            </div>
          </div>`;

        // Wire pagination
        document.getElementById('tax-prev-btn')?.addEventListener('click', () => { _taxPage--; renderTaxTable(cat); });
        document.getElementById('tax-next-btn')?.addEventListener('click', () => { _taxPage++; renderTaxTable(cat); });

        // Wire sort headers
        wrap.querySelectorAll('[data-sort]').forEach(th => {
            th.addEventListener('click', () => {
                const col = th.dataset.sort;
                if (_taxSortCol === col) _taxSortDir = _taxSortDir === 'asc' ? 'desc' : 'asc';
                else { _taxSortCol = col; _taxSortDir = 'asc'; }
                _taxPage = 1;
                renderTaxTable(cat);
            });
        });

        // Wire edit buttons
        wrap.querySelectorAll('.tax-edit-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                openEditVariantModal(cat, btn.dataset.brand, btn.dataset.model, btn.dataset.trim);
            });
        });

        // Wire delete buttons
        wrap.querySelectorAll('.tax-del-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const { brand, model, trim } = btn.dataset;
                confirmAction(`Izbrisati ${[brand, model, trim].filter(Boolean).join(' / ')}?`, () => deleteTaxEntries(cat, [{ brand, model, trim }]));
            });
        });

        // Wire bulk select
        const bulkCheck  = document.getElementById('tax-bulk-check');
        const bulkDelBtn = document.getElementById('tax-bulk-del-btn');

        const updateBulkBtn = () => {
            const checked = wrap.querySelectorAll('.tax-row-check:checked');
            bulkDelBtn.style.display = checked.length > 0 ? '' : 'none';
        };
        bulkCheck?.addEventListener('change', () => {
            wrap.querySelectorAll('.tax-row-check').forEach(cb => { cb.checked = bulkCheck.checked; });
            updateBulkBtn();
        });
        wrap.querySelectorAll('.tax-row-check').forEach(cb => cb.addEventListener('change', updateBulkBtn));

        bulkDelBtn?.addEventListener('click', async () => {
            const checked = [...wrap.querySelectorAll('.tax-row-check:checked')].map(cb => ({ ...cb.dataset }));
            if (checked.length) confirmAction(`Izbrisati izbrane vnose (${checked.length})?`, () => deleteTaxEntries(cat, checked));
        });

    } catch (e) { wrap.innerHTML = errBox(e); }
}

/**
 * Builds a compact spec summary string for the table cell.
 */
function buildSpecSummary(specs) {
    if (!specs || Object.keys(specs).filter(k => k !== 'trim').length === 0) return '<span style="color:#6b7280">—</span>';
    const parts = [];
    const cc = specs.engine_capacity_cc || specs.displacement_cc;
    if (cc)                       parts.push(`${escHtml(cc)} cc`);
    if (specs.fuel_type)          parts.push(escHtml(fuelLabel(specs.fuel_type)));
    if (specs.fuel_consumption_combined) parts.push(`${escHtml(specs.fuel_consumption_combined)} l/100 km`);
    if (specs.fuel_consumption)   parts.push(`${escHtml(specs.fuel_consumption)} l/100 km`);
    if (specs.electric_range_km)  parts.push(`${escHtml(specs.electric_range_km)} km elektrika`);
    if (specs.stroke)             parts.push(escHtml(specs.stroke));
    if (specs.engine_type)        parts.push(escHtml(specs.engine_type));
    if (specs.drivetrain)         parts.push(escHtml(specs.drivetrain));
    if (specs.horsepower_km)      parts.push(`${escHtml(specs.horsepower_km)} KM`);
    if (specs.capacity)           parts.push(escHtml(specs.capacity));
    return parts.map(p => `<span class="adm-badge adm-badge-gray" style="font-size:.65rem;margin:.05rem">${p}</span>`).join('');
}

// ── Taxonomy mutations ────────────────────────────────────────────────────────

/** An entry without a variant removes the model, one without a model the brand. */
async function deleteTaxEntries(cat, entries) {
    await changeCatalog(cat, async () => {
        for (const { brand, model, trim } of entries) {
            await removeCatalogEntry(cat, brand, model, trim);
            await addAuditLog(null, null, 'TAXONOMY_DELETE', [cat, brand, model, trim].filter(Boolean).join('/'));
        }
    }, entries.length === 1 ? 'Izbrisano.' : `Izbrisano: ${entries.length} ${plural(entries.length, 'vnos', 'vnosa', 'vnosi', 'vnosov')}.`, () => renderTaxTable(cat));
}

// ── Variant edit modal + spec field helpers (D-07/D-08/D-11) ─────────────────

const MOTO_STROKES = ['4T', '2T', 'Električni', 'Wankel'];
const MOTO_DRIVETRAINS = ['veriga', 'zobati jermen', 'jekleni jermen', 'kardan'];

// The stored values stay English (the public search filters by them); people see these.
const FUEL_LABELS = { Petrol: 'Bencin', Diesel: 'Dizel', Electric: 'Električni', Hybrid: 'Hibrid', 'Plug-in Hybrid': 'Priključni hibrid',
    LPG: 'LPG (avtoplin)', CNG: 'CNG (metan)', Hydrogen: 'Vodik' };
const fuelLabel = value => Object.hasOwn(FUEL_LABELS, value ?? '') ? FUEL_LABELS[value] : value || '';

function buildSpecFieldsHtml(cat, values = {}) {
    const v = values;
    const fuelOpts = Object.keys(FUEL_LABELS).map(f =>
        `<option value="${f}" ${v.fuel_type === f ? 'selected' : ''}>${fuelLabel(f)}</option>`
    ).join('');

    if (cat === 'avto') {
        return `
          <div class="adm-form-row">
            <label>Vrsta goriva</label>
            <select id="spec-fuel-type" class="adm-select">
              <option value="">— izberi —</option>
              ${fuelOpts}
            </select>
          </div>
          <div class="adm-form-row">
            <label>Prostornina motorja (cc)</label>
            <input id="spec-engine-cc" class="adm-input" type="number" min="50" max="10000"
              placeholder="npr. 1995" value="${escHtml(v.engine_capacity_cc || '')}">
          </div>
          <div id="spec-consumption-wrap" class="tax-ev-conditional">
            <div class="adm-form-row">
              <label>Poraba — mesto (l/100 km)</label>
              <input id="spec-cons-city" class="adm-input" type="number" step="0.1" min="0.1" max="99.9"
                value="${escHtml(v.fuel_consumption_city || '')}">
            </div>
            <div class="adm-form-row">
              <label>Poraba — cesta (l/100 km)</label>
              <input id="spec-cons-highway" class="adm-input" type="number" step="0.1" min="0.1" max="99.9"
                value="${escHtml(v.fuel_consumption_highway || '')}">
            </div>
            <div class="adm-form-row">
              <label>Poraba — skupna (l/100 km)</label>
              <input id="spec-cons-combined" class="adm-input" type="number" step="0.1" min="0.1" max="99.9"
                value="${escHtml(v.fuel_consumption_combined || '')}">
            </div>
          </div>
          <div id="spec-ev-wrap" class="tax-ev-conditional" style="display:none">
            <div class="adm-form-row">
              <label>El. doseg (km)</label>
              <input id="spec-ev-range" class="adm-input" type="number" min="1" max="2000"
                value="${escHtml(v.electric_range_km || '')}">
            </div>
          </div>`;
    }

    if (cat === 'moto') {
        const options = (list, value) => list.map(e => `<option value="${e}" ${value === e ? 'selected' : ''}>${e}</option>`).join('');
        return `
          <div class="adm-form-row">
            <label>Prostornina (cc)</label>
            <input id="spec-displacement" class="adm-input" type="number" min="20" max="3000" value="${escHtml(v.displacement_cc || '')}">
          </div>
          <div class="adm-form-row">
            <label>Takt</label>
            <select id="spec-stroke" class="adm-select"><option value="">— izberi —</option>${options(MOTO_STROKES, v.stroke)}</select>
          </div>
          <div class="adm-form-row">
            <label>Tip motorja</label>
            <input id="spec-engine-type" class="adm-input" maxlength="60" value="${escHtml(v.engine_type || '')}" placeholder="npr. Enovaljnik">
          </div>
          <div class="adm-form-row">
            <label>Prenos moči</label>
            <select id="spec-drivetrain" class="adm-select"><option value="">— izberi —</option>${options(MOTO_DRIVETRAINS, v.drivetrain)}</select>
          </div>`;
    }
    if (cat === 'izvenkrmni') {
        return `
          <div class="adm-form-row">
            <label>Moč (KM)</label>
            <input id="spec-horsepower" class="adm-input" type="number" min="1" max="2000" value="${escHtml(v.horsepower_km || '')}">
          </div>`;
    }
    if (cat !== 'gospodarska') return '';

    // gospodarska (commercial)
    return `
      <div class="adm-form-row">
        <label>Vrsta goriva</label>
        <select id="spec-fuel-type" class="adm-select">
          <option value="">— izberi —</option>
          ${fuelOpts}
        </select>
      </div>
      <div class="adm-form-row">
        <label>Poraba (l/100 km)</label>
        <input id="spec-cons-combined" class="adm-input" type="number" step="0.1" min="0.1" max="99.9"
          value="${escHtml(v.fuel_consumption || '')}">
      </div>
      <div class="adm-form-row">
        <label>Tovornost (opcijsko, največ 20 znakov)</label>
        <input id="spec-capacity" class="adm-input" type="text" maxlength="20"
          value="${escHtml(v.capacity || '')}">
      </div>`;
}

const SPEC_FIELDS = {
    avto: { fuel_type: 'spec-fuel-type', engine_capacity_cc: 'spec-engine-cc', fuel_consumption_city: 'spec-cons-city',
        fuel_consumption_highway: 'spec-cons-highway', fuel_consumption_combined: 'spec-cons-combined', electric_range_km: 'spec-ev-range' },
    moto: { displacement_cc: 'spec-displacement', stroke: 'spec-stroke', engine_type: 'spec-engine-type', drivetrain: 'spec-drivetrain' },
    gospodarska: { fuel_type: 'spec-fuel-type', fuel_consumption: 'spec-cons-combined', capacity: 'spec-capacity' },
    izvenkrmni: { horsepower_km: 'spec-horsepower' },
};

/** Fields the form does not show (for example the number of cylinders) are kept. */
function collectSpecFields(cat, trimName, original = {}) {
    const obj = { ...original, trim: trimName };
    for (const [key, id] of Object.entries(SPEC_FIELDS[cat] || {})) {
        const field = document.getElementById(id);
        const value = field?.value.trim();
        if (!value) delete obj[key];
        else obj[key] = field.type === 'number' ? Number(value) : value;
    }
    if (obj.fuel_type === 'Electric') ['fuel_consumption_city', 'fuel_consumption_highway', 'fuel_consumption_combined'].forEach(key => delete obj[key]);
    else delete obj.electric_range_km;
    return obj;
}

function validateSpecFieldsClient(cat, obj) {
    const errs = [];
    if (obj.fuel_type && !Object.hasOwn(FUEL_LABELS, obj.fuel_type))
        errs.push(`Vrsta goriva "${obj.fuel_type}" ni veljavna.`);
    if (obj.engine_capacity_cc != null && (obj.engine_capacity_cc < 50 || obj.engine_capacity_cc > 10000))
        errs.push('Prostornina mora biti med 50 in 10.000 cc.');
    if (obj.electric_range_km != null && (obj.electric_range_km < 1 || obj.electric_range_km > 2000))
        errs.push('Električni doseg mora biti med 1 in 2000 km.');
    Object.entries({ fuel_consumption_city: 'v mestu', fuel_consumption_highway: 'na cesti', fuel_consumption_combined: '(skupna)', fuel_consumption: '' }).forEach(([k, name]) => {
        if (obj[k] != null && (obj[k] < 0.1 || obj[k] > 99.9))
            errs.push(`Poraba${name && ' ' + name} mora biti med 0,1 in 99,9 l/100 km.`);
    });
    if (obj.displacement_cc != null && !(obj.displacement_cc >= 20 && obj.displacement_cc <= 3000))
        errs.push('Prostornina mora biti med 20 in 3000 cc.');
    if (obj.horsepower_km != null && !(obj.horsepower_km >= 1 && obj.horsepower_km <= 2000))
        errs.push('Moč mora biti med 1 in 2000 KM.');
    if (obj.capacity && obj.capacity.length > 20)
        errs.push('Tovornost ne sme presegati 20 znakov.');
    return errs;
}

function wireEvConditional(cat) {
    if (cat !== 'avto' && cat !== 'gospodarska') return;
    const fuelSel = document.getElementById('spec-fuel-type');
    if (!fuelSel) return;
    const toggle = () => {
        const isEV = fuelSel.value === 'Electric';
        const consWrap = document.getElementById('spec-consumption-wrap');
        const evWrap   = document.getElementById('spec-ev-wrap');
        if (consWrap) consWrap.style.display = isEV ? 'none' : '';
        if (evWrap)   evWrap.style.display   = isEV ? '' : 'none';
    };
    fuelSel.addEventListener('change', toggle);
    toggle();
}

function openEditVariantModal(cat, brand, model, trimName) {
    const raw = _taxCache[cat];
    if (!raw) { showToast('Taksonomija ni naložena.', 'error'); return; }

    let variantObj = { trim: trimName };
    if (cat === 'avto') {
        const variants = raw[brand]?.[model];
        if (Array.isArray(variants)) {
            const found = variants.find(v => normalizeTrimEntry(v).trim === trimName);
            variantObj = found ? normalizeTrimEntry(found) : { trim: trimName };
        }
    } else {
        const variants = raw[brand]?.[model]?.variants;
        if (Array.isArray(variants)) {
            const found = variants.find(v => normalizeTrimEntry(v).trim === trimName);
            variantObj = found ? normalizeTrimEntry(found) : { trim: trimName };
        }
    }

    const specFieldsHtml = buildSpecFieldsHtml(cat, variantObj);

    openDrawer(`Uredi različico — ${trimName}`, `
      <div class="adm-form-row">
        <label>Ime različice <span style="color:#dc2626">*</span></label>
        <input id="edit-trim-name" class="adm-input" value="${escHtml(variantObj.trim || trimName)}">
      </div>
      ${specFieldsHtml}
    `, async el => {
        const newTrimName = document.getElementById('edit-trim-name').value.trim();
        if (!newTrimName) { showToast('Ime različice je obvezno.', 'error'); return; }

        const updatedObj = collectSpecFields(cat, newTrimName, variantObj);
        const validationErrors = validateSpecFieldsClient(cat, updatedObj);
        if (validationErrors.length) { showToast(validationErrors[0], 'error'); return; }
        const siblings = parseTaxData({ [brand]: raw[brand] }, cat)[0].models.find(m => m.name === model)?.variants || [];
        if (newTrimName !== trimName && siblings.some(v => v.trim === newTrimName)) { showToast('Različica s tem imenom že obstaja.', 'error'); return; }
        await changeCatalog(cat, async () => {
            await saveCatalogEntries(cat, [[brand, model, newTrimName, updatedObj]]);
            if (newTrimName !== trimName) await removeCatalogEntry(cat, brand, model, trimName);
            await addAuditLog(null, null, 'TAXONOMY_UPDATE', [cat, brand, model, newTrimName].join('/'));
        }, `Različica "${newTrimName}" posodobljena.`, () => renderTaxTable(cat), el);
    });

    setTimeout(() => wireEvConditional(cat), 50);
}

/** One form adds a brand, a model or a variant, whichever is the last field filled in. */
async function openTaxEntryModal(cat) {
    let raw;
    try { raw = await loadTaxJson(cat); } catch (e) { showToast('Napaka: ' + e.message, 'error'); return; }
    const hasType = !['avto', 'izvenkrmni'].includes(cat);
    const types = [...new Set(parseTaxData(raw, cat).flatMap(b => b.models.map(m => m.type)).filter(Boolean))].sort();
    openDrawer(`Dodaj — ${TAX_SOURCES[cat].label}`, `
      <div class="adm-form-row"><label>Znamka *</label>
        <input id="tax-new-brand" class="adm-input" maxlength="80" list="tax-brands" autocomplete="off">
        <datalist id="tax-brands">${Object.keys(raw).map(b => `<option value="${escHtml(b)}">`).join('')}</datalist></div>
      <div class="adm-form-row"><label>Model</label>
        <input id="tax-new-model" class="adm-input" maxlength="120" list="tax-models" autocomplete="off">
        <datalist id="tax-models"></datalist></div>
      ${hasType ? `<div class="adm-form-row"><label>Vrsta</label>
        <input id="tax-new-type" class="adm-input" maxlength="60" list="tax-types" autocomplete="off">
        <datalist id="tax-types">${types.map(value => `<option value="${escHtml(value)}">`).join('')}</datalist></div>` : ''}
      <div class="adm-form-row"><label>Različica</label>
        <input id="tax-new-variant" class="adm-input" maxlength="160"></div>
      ${buildSpecFieldsHtml(cat)}`, async el => {
        const val = id => document.getElementById(id)?.value.trim() || '';
        const match = (names, name) => names.find(n => n.toLowerCase() === name.toLowerCase()) || name;
        const brand = match(Object.keys(raw), val('tax-new-brand'));
        const models = Object.hasOwn(raw, brand) ? raw[brand] : {};
        const model = match(Object.keys(models), val('tax-new-model'));
        const variant = val('tax-new-variant');
        const type = val('tax-new-type');
        if (!brand) { showToast('Vnesite ime znamke.', 'error'); return; }
        if (variant && !model) { showToast('Različica potrebuje model.', 'error'); return; }
        const existing = Object.hasOwn(models, model) ? parseTaxData({ [brand]: { [model]: models[model] } }, cat)[0].models[0] : null;
        if (variant ? existing?.variants.some(v => v.trim.toLowerCase() === variant.toLowerCase()) : model ? existing && (!type || type === existing.type) : Object.hasOwn(raw, brand)) {
            showToast('Ta vnos že obstaja.', 'warn'); return;
        }
        const specs = collectSpecFields(cat, variant);
        const problems = variant ? validateSpecFieldsClient(cat, specs) : [];
        if (problems.length) { showToast(problems[0], 'error'); return; }
        const entries = [];
        if (!Object.hasOwn(raw, brand)) entries.push([brand]);
        if (model && (!existing || (type && type !== existing.type))) {
            entries.push([brand, model, '', hasType ? { ...(existing?.category && { category: existing.category }), ...((type || existing?.type) && { type: type || existing.type }) } : {}]);
        }
        if (variant) entries.push([brand, model, variant, specs]);
        const name = [brand, model, variant].filter(Boolean).join(' / ');
        await changeCatalog(cat, async () => {
            await saveCatalogEntries(cat, entries);
            await addAuditLog(null, null, 'TAXONOMY_ADD', `${cat}/${name}`);
        }, `Dodano: ${name}`, () => renderTaxTable(cat), el);
    });
    document.getElementById('tax-new-brand').addEventListener('input', e => {
        const brand = Object.keys(raw).find(b => b.toLowerCase() === e.target.value.trim().toLowerCase());
        document.getElementById('tax-models').innerHTML = Object.keys(raw[brand] || {}).map(m => `<option value="${escHtml(m)}">`).join('');
    });
    setTimeout(() => wireEvConditional(cat), 50);
}

async function exportTaxExcel(cat) {
    if (typeof XLSX === 'undefined') { showToast('Knjižnica za Excel ni naložena. Osvežite stran.', 'error'); return; }
    const raw = await loadTaxJson(cat);
    const brands = parseTaxData(raw, cat);
    const search = (document.getElementById('tax-search')?.value || '').toLowerCase().trim();
    const typeFilter = document.getElementById('tax-type-filter')?.value || '';

    // Column names match the import, so an exported file can be corrected and imported.
    const columns = {
        avto: ['Make', 'Model', 'Trim', 'Fuel Type', 'Engine Capacity (cc)'],
        moto: ['Znamka', 'Model', 'Vrsta', 'Različica', 'Prostornina', 'Takt', 'Tip motorja', 'Prenos moči'],
        plovila: ['Znamka', 'Model', 'Različica', 'Vrsta', 'Kategorija'],
        izvenkrmni: ['Znamka', 'Model', 'KM', 'Različica'],
    }[cat] || ['Category', 'Znamka', 'Model', 'Vrsta', 'Različica'];
    const line = (b, m, v) => ({
        avto: [b, m.name, v.trim, v.fuel_type, v.engine_capacity_cc],
        moto: [b, m.name, m.type, v.trim, v.displacement_cc, v.stroke, v.engine_code || v.engine_type, v.drivetrain],
        plovila: [b, m.name, v.trim, m.type, m.category],
        izvenkrmni: [b, m.name, v.horsepower_km, v.trim],
    }[cat] || [cat, b, m.name, m.type, v.trim]).map(value => value ?? '');
    const rows = [columns];
    for (const b of brands) {
        for (const m of b.models) {
            if (typeFilter && m.type !== typeFilter) continue;
            const named = !search || b.brand.toLowerCase().includes(search) || m.name.toLowerCase().includes(search);
            for (const v of m.variants.length ? m.variants : [{ trim: '' }]) {
                if (named || v.trim.toLowerCase().includes(search)) rows.push(line(b.brand, m, v));
            }
        }
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, TAX_SOURCES[cat].label);
    XLSX.writeFile(wb, `taksonomija_${cat}_${new Date().toISOString().slice(0,10)}.xlsx`);
}

// ── 4b. VOZILA UVOZ — Excel import with duplicate detection ───────────────────

async function renderVozilaUvoz() {
    const c = document.getElementById('adm-content');
    const isNavtika = PLATFORM.id === 'navtika';
    const tplButtons = isNavtika
        ? `<button class="adm-btn adm-btn-sm adm-btn-blue"   id="voz-tpl-plovila">⬇ Predloga za plovila</button>
           <button class="adm-btn adm-btn-sm adm-btn-orange" id="voz-tpl-izvenkrmni">⬇ Predloga za izvenkrmne motorje</button>`
        : `<button class="adm-btn adm-btn-sm adm-btn-blue"   id="voz-tpl-avto">⬇ Predloga za avtomobile</button>
           <button class="adm-btn adm-btn-sm adm-btn-orange" id="voz-tpl-moto">⬇ Predloga za motorje</button>
           <button class="adm-btn adm-btn-sm adm-btn-teal"   id="voz-tpl-gosp">⬇ Predloga za gospodarska vozila</button>`;
    const helpText = isNavtika
        ? `<strong>Plovila:</strong> <code>Znamka · Model · Različica · Vrsta · Kategorija</code><br>
           <strong>Izvenkrmni motorji:</strong> <code>Znamka · Model · KM · Različica</code> (KM = konjska moč).<br>
           Uvoženi vnosi so takoj vidni v obrazcih in iskanju. Enak vnos je preskočen, spremenjeni podatki različice so posodobljeni.`
        : `<strong>Avto, gospodarska, prosti čas:</strong> po predlogi ali <code>category · brand · model · variant</code><br>
           <strong>Motorji:</strong> <code>Znamka · Model · Različica · Kategorija · Takt · Konfiguracija</code>
           <br>
           Uvoženi vnosi so takoj vidni v obrazcih in iskanju. Enak vnos je preskočen, spremenjeni podatki različice so posodobljeni.`;
    c.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-header" style="flex-wrap:wrap;gap:.75rem">
          <h3>${isNavtika ? 'Vnos plovil — Excel uvoz' : 'Vnos vozil — Excel uvoz'}</h3>
          <div style="display:flex;gap:.5rem;flex-wrap:wrap;width:100%">
            ${tplButtons}
          </div>
        </div>
        <div style="padding:1.25rem">
          <p style="color:#6b7280;font-size:.875rem;margin:0 0 1rem">
            ${helpText}
          </p>
          <div class="adm-dropzone" id="voz-dropzone">
            <div style="font-size:2rem;margin-bottom:.4rem">📂</div>
            <div>Povlecite datoteko sem ali <button type="button" class="adm-link-btn" id="voz-pick">izberite datoteko</button></div>
            <div style="font-size:.78rem;color:#6b7280;margin-top:.3rem">.xlsx · .xls · .csv</div>
            <input type="file" id="voz-file" aria-label="Datoteka za uvoz" accept=".xlsx,.xls,.csv" style="display:none">
          </div>
          <div id="voz-preview" style="display:none;margin-top:1.25rem">
            <div id="voz-dedup-summary"></div>
            <h4 style="margin:.75rem 0 .5rem;font-size:.875rem;font-weight:700">Predogled (prvih 20 vrstic):</h4>
            <div class="adm-table-wrap" id="voz-preview-table"></div>
            <div id="voz-errors"></div>
            <div style="display:flex;gap:.75rem;margin-top:1rem;align-items:center">
              <button class="adm-btn adm-btn-primary" id="voz-import-btn">📥 Uvozi</button>
              <button class="adm-btn" id="voz-reset-btn">✕ Ponastavi</button>
              <span id="voz-count-label" style="font-size:.82rem;color:#6b7280"></span>
            </div>
          </div>
          <div id="voz-result" style="margin-top:1rem"></div>
        </div>
      </div>`;

    document.getElementById('voz-tpl-avto')?.addEventListener('click', () => downloadVozilaTemplate('avto'));
    document.getElementById('voz-tpl-moto')?.addEventListener('click', () => downloadVozilaTemplate('moto'));
    document.getElementById('voz-tpl-gosp')?.addEventListener('click', () => downloadVozilaTemplate('gospodarska'));
    document.getElementById('voz-tpl-plovila')?.addEventListener('click', () => downloadVozilaTemplate('plovila'));
    document.getElementById('voz-tpl-izvenkrmni')?.addEventListener('click', () => downloadVozilaTemplate('izvenkrmni'));
    let parsedRows = [];

    const fileInput = document.getElementById('voz-file');
    const dropzone  = document.getElementById('voz-dropzone');

    fileInput.addEventListener('change', e => handleVozFile(e.target.files[0]));
    dropzone.addEventListener('dragover',  e => { e.preventDefault(); dropzone.classList.add('adm-dropzone--hover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('adm-dropzone--hover'));
    dropzone.addEventListener('drop', e => { e.preventDefault(); dropzone.classList.remove('adm-dropzone--hover'); handleVozFile(e.dataTransfer.files[0]); });
    dropzone.addEventListener('click', e => { if (e.target !== fileInput) fileInput.click(); });

    document.getElementById('voz-reset-btn')?.addEventListener('click', () => {
        parsedRows = [];
        document.getElementById('voz-preview').style.display = 'none';
        document.getElementById('voz-result').innerHTML = '';
        fileInput.value = '';
    });

    document.getElementById('voz-import-btn')?.addEventListener('click', async () => {
        if (!parsedRows.length) return;
        const btn = document.getElementById('voz-import-btn');
        btn.disabled = true; btn.textContent = '⏳ Uvažam…';
        try {
            const result = await importTaxonomyRows(parsedRows);
            for (const key of Object.keys(_taxCache)) delete _taxCache[key];
            document.getElementById('voz-result').innerHTML = `
              <div class="adm-alert ${result.errors.length ? 'adm-alert-warn' : 'adm-alert-success'}">
                Uvoz končan: <strong>${result.imported}</strong> shranjenih vnosov, <strong>${result.skipped}</strong> vrstic brez sprememb${result.errors.length ? `, ${result.errors.length} vrstic z napako ni uvoženih` : ''}.
              </div>`;
            showToast(result.imported ? 'Uvoz uspešen.' : 'Ni novih vnosov.', result.imported ? 'success' : 'info');
        } catch (e) {
            document.getElementById('voz-result')?.replaceChildren(document.createRange().createContextualFragment(errBox(e)));
        }
        btn.disabled = false; btn.textContent = '📥 Uvozi';
    });

    function detectMotoFormat(row) {
        if (row.category) return row.category.toLowerCase() === 'moto';
        // moto template (v2) SL headers: Znamka, Model, Vrsta, Različica, Prostornina, Takt, Tip motorja, Prenos moči
        // (legacy v1 headers Kategorija/Konfiguracija still accepted for back-compat)
        return 'tip motorja' in row || 'prenos moči' in row || 'prenos moci' in row ||
               'vrsta' in row || 'kategorija' in row || 'takt' in row || 'konfiguracija' in row;
    }

    // Outboard-motor template has a KM (horsepower) column; everything else on the
    // navtika platform is treated as a plovila (vessel) import.
    function detectIzvenkrmniFormat(row) {
        return 'km' in row;
    }

    async function handleVozFile(file) {
        if (!file) return;
            try {
                // Templates start with a note, so look for the row that names the brand column.
                const sheet = await readSheet(file);
                const names = row => row.map(cell => String(cell).toLowerCase().trim());
                const head = sheet.slice(0, 10).findIndex(row => names(row).some(name => ['znamka', 'make', 'brand'].includes(name)));
                if (head < 0) throw new Error('V datoteki ni stolpca Znamka, Make ali Brand.');
                const header = names(sheet[head]);
                const normalised = sheet.slice(head + 1).filter(row => row.some(cell => String(cell).trim()))
                    .map(row => Object.fromEntries(header.map((name, i) => [name, String(row[i] ?? '').trim()])));

                const navtikaImport = PLATFORM.id === 'navtika';
                const isIzvenkrmni = navtikaImport && normalised.length > 0 && detectIzvenkrmniFormat(normalised[0]);
                const isPlovila = navtikaImport && !isIzvenkrmni;
                const isMoto = !navtikaImport && normalised.length > 0 && detectMotoFormat(normalised[0]);

                parsedRows = normalised.map(row => {
                    if (isIzvenkrmni) {
                        // Izvenkrmni motorji: Znamka · Model · KM · Različica
                        const kmNum = parseInt(row['km'] || '', 10);
                        return {
                            category:      'izvenkrmni',
                            brand:         row['znamka'] || row['brand'] || '',
                            model:         row['model'] || '',
                            variant:       row['različica'] || row['razlicica'] || row['variant'] || row['trim'] || '',
                            horsepower_km: (kmNum > 0) ? kmNum : '',
                        };
                    }
                    if (isPlovila) {
                        // Plovila: Znamka · Model · Različica · Vrsta · Kategorija
                        return {
                            category:   'plovila',
                            brand:      row['znamka'] || row['brand'] || '',
                            model:      row['model'] || '',
                            variant:    row['različica'] || row['razlicica'] || row['variant'] || row['trim'] || '',
                            vrsta:      row['vrsta'] || '',
                            kategorija: row['kategorija'] || '',
                        };
                    }
                    if (isMoto) {
                        // v2 moto: Znamka·Model·Vrsta·Različica·Prostornina·Takt·Tip motorja·Prenos moči
                        const codeRaw   = row['tip motorja'] || row['konfiguracija'] || '';
                        const eng       = motoEngineFromCode(codeRaw);
                        const prenosRaw = row['prenos moči'] || row['prenos moci'] || row['prenos'] || '';
                        let   electric  = eng.electric;
                        let   drivetrain = motoDrivetrain(prenosRaw);
                        if (prenosRaw.toLowerCase().startsWith('elektrom')) { electric = true; drivetrain = ''; } // column-leak fix
                        const stroke    = motoStroke(row['takt'] || '', electric);
                        const { canon, sub } = motoVrsta(row['vrsta'] || row['kategorija'] || '');
                        const ccNum     = parseInt(row['prostornina'] || row['engine capacity (cc)'] || '', 10);
                        return {
                            category:        'moto',
                            brand:           row['znamka']    || row['brand'] || '',
                            model:           row['model']                     || '',
                            variant:         row['različica'] || row['razlicica'] || row['variant'] || row['trim'] || 'Base',
                            vrsta:           canon,
                            sub_type:        (canon === 'EVozila' && sub) ? sub : '',
                            displacement_cc: (ccNum > 0) ? ccNum : '',
                            stroke:          stroke,
                            engine_code:     eng.group ? codeRaw.trim() : '',
                            engine_type:     eng.group,            // friendly group for display/filter
                            cylinders:       eng.cyl,
                            cylinder_layout: eng.layout,
                            drivetrain:      drivetrain,
                        };
                    }
                    return {
                        category:                   row['category'] || ('type' in row ? 'gospodarska' : 'avto'),
                        vrsta:                      row['type'] || row['vrsta'] || '',
                        brand:                      row['make']                      || row['brand']                || row['znamka'] || '',
                        model:                      row['model']                                                     || '',
                        variant:                    row['variant']                   || row['različica']             || row['razlicica'] || row['trim'] || '',
                        fuel_type:                  normalizeFuelType(row['fuel type'] || row['fuel_type']           || ''),
                        engine_capacity_cc:         row['engine capacity (cc)']      || row['engine_capacity_cc']   || '',
                        fuel_consumption_city:      row['consumption city (opcijsko)']     || row['consumption city']      || row['fuel_consumption_city']     || '',
                        fuel_consumption_highway:   row['consumption highway (opcijsko)']  || row['consumption highway']   || row['fuel_consumption_highway']  || '',
                        fuel_consumption_combined:  row['consumption combined (opcijsko)'] || row['consumption combined'] || row['fuel_consumption_combined'] || '',
                        electric_range_km:          row['electric range (km) (opcijsko)']  || row['electric range (km)']  || row['electric_range_km']         || '',
                        fuel_consumption:           row['fuel consumption (l/100km) (opcijsko)'] || row['fuel_consumption'] || '',
                        capacity:                   row['capacity (opcijsko)']       || row['capacity']              || '',
                    };
                });
                await renderVozPreview(parsedRows);
            } catch (ex) { showToast('Napaka pri branju: ' + ex.message, 'error'); }
    }

    async function renderVozPreview(rows) {
        const plan = await prepareTaxonomyImport(rows);
        const cell = (count, label, kind) => `<div class="voz-dedup-cell voz-${kind}"><div class="voz-count">${count}</div><div class="voz-label">${label}</div></div>`;
        document.getElementById('voz-preview').style.display = 'block';
        document.getElementById('voz-result').innerHTML = '';
        document.getElementById('voz-dedup-summary').innerHTML = `<div class="voz-dedup-grid">
            ${cell(plan.brands, 'novih znamk', 'new')}${cell(plan.models, 'novih modelov', 'new')}
            ${cell(plan.variants, 'novih ali spremenjenih različic', 'new')}${cell(plan.skipped, 'vrstic brez sprememb', 'dup')}</div>`;
        document.getElementById('voz-preview-table').innerHTML = `
          <table class="adm-table">
            <thead><tr><th>Seznam</th><th>Znamka</th><th>Model</th><th>Vrsta</th><th>Različica</th><th>Podatki</th></tr></thead>
            <tbody>${rows.slice(0, 20).map(r => `<tr>
              <td class="adm-sub">${escHtml(Object.hasOwn(TAX_SOURCES, r.category) ? TAX_SOURCES[r.category].label : r.category)}</td><td><strong>${escHtml(r.brand)}</strong></td><td>${escHtml(r.model)}</td>
              <td class="adm-sub">${escHtml(r.vrsta || '—')}</td><td>${escHtml(r.variant || '—')}</td><td>${buildSpecSummary(r)}</td></tr>`).join('')}
              ${rows.length > 20 ? `<tr><td colspan="6" style="color:#6b7280;text-align:center;padding:.75rem">… in še ${fmtNum(rows.length - 20)} ${plural(rows.length - 20, 'vrstica', 'vrstici', 'vrstice', 'vrstic')}</td></tr>` : ''}
            </tbody>
          </table>`;
        document.getElementById('voz-errors').innerHTML = plan.errors.length ? `
          <div class="adm-alert adm-alert-warn" style="margin-top:1rem">Teh vrstic ne bo mogoče uvoziti:
            <ul>${plan.errors.slice(0, 20).map(e => `<li>${escHtml(e)}</li>`).join('')}</ul>${plan.errors.length > 20 ? `… in še ${plan.errors.length - 20}` : ''}</div>` : '';
        document.getElementById('voz-count-label').textContent = `Skupaj vrstic: ${fmtNum(rows.length)}`;
        document.getElementById('voz-import-btn').disabled = plan.entries.size === 0 || [...plan.entries.values()].every(entries => !entries.size);
    }
}

// ── Moto normalization helpers (mirror of scripts/build_moto_taxonomy.py) ─────
// Engine code (I1, V2 90°, B2, Elektromotor…) → friendly group + cylinders + layout
function motoEngineFromCode(code) {
    const c = (code || '').trim();
    const cl = c.toLowerCase();
    if (['elektromotor', 'elektrom', 'električni', 'electric'].includes(cl)) return { group: 'Električni', cyl: '', layout: '', electric: true };
    if (cl.includes('hibrid')) return { group: 'Hibridni', cyl: '', layout: '', electric: false };
    if (cl.includes('rotor') || cl === 'wankel') return { group: 'Wankel', cyl: '', layout: '', electric: false };
    if (c === '' || c === '/' || cl === 'veriga') return { group: '', cyl: '', layout: '', electric: false };
    if (cl.includes('kvadratni')) return { group: 'Štirivaljnik (kvadratni)', cyl: '4', layout: '', electric: false };
    const L = c[0].toUpperCase();
    let d = '';
    for (const ch of c) { if (ch >= '0' && ch <= '9') { d = ch; break; } }
    const G = {
        I1: ['Enovaljnik', 'Single'], I2: ['Dvovaljnik (vrstni)', 'Parallel-twin'],
        I3: ['Trivaljnik', 'Inline-three'], I4: ['Štirivaljnik', 'Inline-four'], I6: ['Šestvaljnik', 'Inline-six'],
        V2: ['Dvovaljnik (V)', 'V-twin'], V3: ['Trivaljnik (V)', ''], V4: ['Štirivaljnik (V)', 'V4'], V8: ['Osemvaljnik (V)', ''],
        B2: ['Bokser', 'Boxer'], B4: ['Bokser', 'Boxer-four'], B6: ['Bokser', 'Boxer-six'],
    };
    const hit = G[L + d];
    if (hit) return { group: hit[0], cyl: ['1', '2', '3', '4', '6'].includes(d) ? d : '', layout: hit[1], electric: false };
    return { group: '', cyl: '', layout: '', electric: false };
}
function motoStroke(takt, electric) {
    const t = (takt || '').toLowerCase();
    if (electric) return 'Električni';
    if (t.startsWith('4')) return '4T';
    if (t.startsWith('2')) return '2T';
    if (t.includes('elek')) return 'Električni';
    if (t.includes('wankel')) return 'Wankel';
    return '';
}
function motoDrivetrain(p) {
    p = (p || '').trim().toLowerCase();
    if (p.includes('kardan')) return 'kardan';
    if (p.includes('zobati')) return 'zobati jermen';
    if (p.includes('jekleni')) return 'jekleni jermen';
    if (p.includes('verig')) return 'veriga';
    return '';
}
const MOTO_ELECTRIC_VRSTA = new Set(['e-bike', 'električni skiro', 'elektricni skiro', 'električno kolo', 'elektricno kolo', 'električni motocikel', 'elektricni motocikel', 'e-skuter', 'električni moped', 'elektricni moped']);
const MOTO_VRSTA_MAP = {
    sportnimotor: 'SportniMotor', sportnitourer: 'SportniTourer', adventure: 'Adventure', nakedbike: 'NakedBike',
    enduro: 'Enduro', chopper: 'Chopper', tourer: 'Tourer', supermoto: 'Supermoto', trial: 'Trial', cross: 'Cross',
    skuter: 'Skuter', minimoto: 'Minimoto', gokart: 'Gocart', 'motorne sani': 'MotorneSani', classic: 'Classic',
    cruiser: 'Cruiser', moped: 'Moped', utv: 'UTV', atv: 'ATV', 'side-by-side': 'UTV', trikolesnik: 'Trikolesnik', scrambler: 'NakedBike',
};
function motoVrsta(vrsta) {
    const v = (vrsta || '').trim();
    const vl = v.toLowerCase();
    if (MOTO_ELECTRIC_VRSTA.has(vl)) return { canon: 'EVozila', sub: v };
    return { canon: MOTO_VRSTA_MAP[vl] || v, sub: v };
}

// Normalise car fuel-type labels to the allowed set (PHEV → Plug-in Hybrid, etc.)
function normalizeFuelType(fuel) {
    const f = (fuel || '').trim();
    const map = {
        'phev': 'Plug-in Hybrid', 'plug-in hybrid': 'Plug-in Hybrid', 'plugin hybrid': 'Plug-in Hybrid',
        'petrol/oil': 'Petrol', 'petrol': 'Petrol', 'bencin': 'Petrol', 'gasoline': 'Petrol',
        'diesel': 'Diesel', 'dizel': 'Diesel',
        'electric': 'Electric', 'električni': 'Electric', 'ev': 'Electric',
        'hybrid': 'Hybrid', 'hibrid': 'Hybrid',
        'lpg': 'LPG', 'cng': 'CNG', 'hydrogen': 'Hydrogen', 'vodik': 'Hydrogen', 'steam': 'Steam',
    };
    return map[f.toLowerCase()] || f;
}

function downloadVozilaTemplate(cat) {
    if (typeof XLSX === 'undefined') { showToast('Knjižnica za Excel ni naložena. Osvežite stran.', 'error'); return; }

    const TEMPLATES = {
        avto: {
            sheetName: 'Avtomobili',
            fileName: 'predloga_avto.xlsx',
            notes: 'OPOMBA: Stolpci so Make, Model, Trim, Fuel Type, Engine Capacity (cc). Fuel Type: Petrol|Diesel|Electric|Hybrid|Plug-in Hybrid|LPG|CNG|Hydrogen|Steam. Za Electric vozila pustite Engine Capacity prazno.',
            headers: [
                'Make',
                'Model',
                'Trim',
                'Fuel Type',
                'Engine Capacity (cc)',
            ],
            examples: [
                ['BMW', '3 Series', '320d', 'Diesel', 1995],
                ['BMW', '3 Series', '330e', 'Plug-in Hybrid', 1998],
                ['Tesla', 'Model 3', 'Long Range', 'Electric', ''],
            ],
        },
        moto: {
            sheetName: 'Motorji',
            fileName: 'predloga_motorji.xlsx',
            notes: 'OPOMBA: Vrsta = kategorija vozila (SportniMotor, Adventure, NakedBike, Classic, Cruiser, Moped, Skuter, ATV, UTV, Trikolesnik, E-Bike, Električni skiro …). Takt: 4-taktni|2-taktni|Električni|Wankel. Tip motorja = koda (I1=enovaljnik, I2=vrstni 2, I4=vrstni 4, V2=V-dvovaljnik, V4, B2=bokser, Elektromotor). Prenos moči: veriga|zobati jermen|jekleni jermen|kardan. Prostornina v ccm (pri električnih pustite prazno).',
            headers: [
                'Znamka',
                'Model',
                'Vrsta',
                'Različica',
                'Prostornina',
                'Takt',
                'Tip motorja',
                'Prenos moči',
            ],
            examples: [
                ['BMW Motorrad', 'S 1000 RR', 'SportniMotor', 'S 1000 RR M', 999, '4-taktni', 'I4', 'veriga'],
                ['Ducati', 'Panigale V4', 'SportniMotor', 'Panigale V4S', 1103, '4-taktni', 'V4 90°', 'veriga'],
                ['BMW Motorrad', 'R 1250 GS', 'Adventure', 'R 1250 GS Adventure', 1254, '4-taktni', 'B2', 'kardan'],
                ['Amper', 'E-Bike', 'Električni skiro', 'Amper S45', '', 'Električni', 'Elektromotor', 'zobati jermen'],
            ],
        },
        gospodarska: {
            sheetName: 'Gospodarska',
            fileName: 'predloga_gospodarska.xlsx',
            notes: 'OPOMBA: Fuel Type: Diesel|Petrol|Electric|CNG|LPG. Za Electric vozila izpustite Fuel Consumption. Capacity: največ 20 znakov (npr. 3500kg). Stolpci z (opcijsko) niso obvezni.',
            headers: [
                'Brand',
                'Model',
                'Type',
                'Trim',
                'Fuel Type',
                'Fuel Consumption (l/100km) (opcijsko)',
                'Capacity (opcijsko)',
            ],
            examples: [
                ['Mercedes-Benz', 'Sprinter', 'Dostavna', '314 CDI', 'Diesel', 8.4, '3500kg'],
                ['Volkswagen', 'e-Crafter', 'Dostavna', 'e-Crafter 35', 'Electric', '', '3500kg'],
            ],
        },
        plovila: {
            sheetName: 'Plovila',
            fileName: 'predloga_plovila.xlsx',
            notes: 'OPOMBA: Stolpci so Znamka, Model, Različica, Vrsta, Kategorija. Vrsta = tip plovila (Čolni, Jadrnice …). Kategorija = podkategorija (Walkaround, Flybridge, Enotrupna …). Različica = ime variante (privzeto enako modelu).',
            headers: [
                'Znamka',
                'Model',
                'Različica',
                'Vrsta',
                'Kategorija',
            ],
            examples: [
                ['Azimut', 'Atlantis 45', 'Atlantis 45', 'Čolni', 'Športna jahta'],
                ['Bavaria', 'C38', 'C38', 'Jadrnice', 'Enotrupna'],
                ['Bali', '4.2', 'Bali 4.2', 'Jadrnice', 'Jadralni katamaran'],
            ],
        },
        izvenkrmni: {
            sheetName: 'Izvenkrmni motorji',
            fileName: 'predloga_izvenkrmni.xlsx',
            notes: 'OPOMBA: Stolpci so Znamka, Model, KM, Različica. KM = konjska moč (število). Za električne motorje pustite KM prazno ali vnesite nazivno moč v KM.',
            headers: [
                'Znamka',
                'Model',
                'KM',
                'Različica',
            ],
            examples: [
                ['Yamaha', 'F40', 40, 'F40'],
                ['Mercury', 'F150', 150, 'F150'],
                ['ePropulsion', 'Spirit 1.0', '', 'Spirit 1.0 Plus'],
            ],
        },
    };

    const tpl = TEMPLATES[cat];
    if (!tpl) { showToast('Neznana kategorija.', 'error'); return; }

    const rows = [];
    // Row 0: notes hint row
    rows.push([tpl.notes, ...Array(tpl.headers.length - 1).fill('')]);
    // Row 1: column headers
    rows.push(tpl.headers);
    // Rows 2+: example data
    tpl.examples.forEach(ex => rows.push(ex));

    const ws = XLSX.utils.aoa_to_sheet(rows);

    // Style header row (row index 1) — Pro XLSX compatibility
    tpl.headers.forEach((_, ci) => {
        const cellAddr = XLSX.utils.encode_cell({ r: 1, c: ci });
        if (!ws[cellAddr]) ws[cellAddr] = { v: tpl.headers[ci], t: 's' };
        ws[cellAddr].s = { font: { bold: true }, fill: { fgColor: { rgb: 'DCE6F1' } } };
    });

    // Set column widths for readability
    ws['!cols'] = tpl.headers.map(() => ({ wch: 22 }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, tpl.sheetName);
    XLSX.writeFile(wb, tpl.fileName);
}

// ── Static taxonomy reference lists ──────────────────────────────────────────

// ── 5. FEATURED / SPONSORED ───────────────────────────────────────────────────
async function renderFeatured() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-header">
          <h3>Sponzorirani in izpostavljeni oglasi</h3>
        </div>
        <div class="adm-table-wrap" id="featured-table">
          <div class="adm-loading"><div class="adm-spinner"></div></div>
        </div>
      </div>`;

    try {
        const featured = await getFeaturedListings();
        const wrap = document.getElementById('featured-table');
        if (!wrap) return;
        if (!featured.length) { wrap.innerHTML = '<div class="adm-empty">Ni sponzoriranih oglasov.</div>'; return; }
        wrap.innerHTML = `
          <table class="adm-table">
            <thead><tr><th>Oglas</th><th>Tip</th><th>Aktiviran</th><th>Poteče</th><th>Akcije</th></tr></thead>
            <tbody>
              ${featured.map(l => `
                <tr>
                  <td><strong>${escHtml(l.title || l.make || '')}</strong></td>
                  <td>${tierBadge(l.promotion?.tier)}</td>
                  <td class="adm-sub">${fmtDate(l.promotion?.activatedAt)}</td>
                  <td class="adm-sub">${l.promotion?.expiresAt ? fmtDate(l.promotion.expiresAt) : 'Brez roka'}</td>
                  <td>
                    <button class="adm-btn adm-btn-xs adm-btn-red" onclick="window.__featRemove('${l.id}')">Odstrani</button>
                    <button class="adm-btn adm-btn-xs" onclick="window.__featEdit('${l.id}')">Uredi</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>`;

        window.__featRemove = id => confirmAction('Odstraniti sponzoring?', async () => {
            try {
                await adminSetFeatured(id, 'free', 0);
                await addAuditLog(null, null, 'LISTING_FEATURED', id, { tier: 'free' });
                showToast('Sponzoring odstranjen.', 'success');
            } catch (e) { showToast('Napaka: ' + e.message, 'error'); }
            renderFeatured();
        });
        window.__featEdit = id => openFeaturedModal(id);
    } catch (e) {
        document.getElementById('featured-table')?.replaceChildren(document.createRange().createContextualFragment(errBox(e)));
    }
}

// ── 6. REPORTS ────────────────────────────────────────────────────────────────
function renderReports() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <section class="adm-card adm-review">
        <h2>Prijave in tveganja</h2>
        <p>Samodejna opozorila so namigi za pregled. Pred ukrepom preverite vsebino oglasa.</p>
        <div class="adm-review-tools">
          <select aria-label="Status" class="adm-select" id="report-filter">
            <option value="open">Odprte</option><option value="resolved">Potrjene</option>
            <option value="dismissed">Zavrnjene</option><option value="">Vsi statusi</option>
          </select>
          <select aria-label="Portal" class="adm-select" id="report-platform">
            <option value="">Oba portala</option><option value="avto">CarCommerce</option>
            <option value="navtika">MojaNavtika</option>
          </select>
          <select aria-label="Vrsta prijave" class="adm-select" id="report-kind">
            <option value="">Vse vrste</option><option value="listing">Oglasi</option>
            <option value="user">Prodajalci</option><option value="risk">Samodejna opozorila</option>
          </select>
          <button class="adm-btn" id="review-refresh">Osveži</button>
        </div>
        <div id="reports-table" aria-live="polite"></div>
      </section>`;
    if (_adminRole === 'admin') void scoreCases(c,true);
    const wrap = c.querySelector('#reports-table');
    let page = 0, version = 0;
    async function refresh() {
        const request = ++version;
        wrap.textContent = 'Nalagam …';
        try {
            const {rows,count,more} = await getReports({
                status:c.querySelector('#report-filter').value,
                platform:c.querySelector('#report-platform').value,
                kind:c.querySelector('#report-kind').value, page,
            });
            if (!wrap.isConnected || version !== request) return;
            if (!rows.length && page) { page--; return refresh(); }
            wrap.innerHTML = `
              <p>${count ? 'Število zadetkov · ' + count : 'Ni prijav za izbrane filtre.'}</p>
              ${rows.map(reviewCard).join('')}
              <div class="adm-review-tools">
                ${page ? '<button class="adm-btn" data-page="-1">Prejšnja stran</button>' : ''}
                ${more ? '<button class="adm-btn" data-page="1">Naslednja stran</button>' : ''}
              </div>`;
            wrap.querySelectorAll('[data-page]').forEach(btn => {
                btn.onclick = () => { page += Number(btn.dataset.page); refresh(); };
            });
            wrap.querySelectorAll('[data-decision]').forEach(btn => {
                btn.onclick = async () => {
                    const action = btn.dataset.decision;
                    if (!window.confirm(btn.textContent.trim() + '?')) return;
                    const card = btn.closest('article');
                    card.querySelectorAll('button').forEach(b => b.disabled = true);
                    try {
                        await resolveReport(card.dataset.id,action);
                        showToast('Odločitev je shranjena.', 'success');
                    } catch {
                        showToast('Odločitev ni potrjena. Preverite stanje prijave in pravice.', 'error');
                    }
                    if (wrap.isConnected) refresh();
                };
            });
        } catch { wrap.textContent = 'Prijav ni bilo mogoče naložiti. Poskusite znova.'; }
    }
    c.querySelectorAll('select').forEach(el => { el.onchange = () => { page = 0; refresh(); }; });
    c.querySelector('#review-refresh').onclick = refresh;
    refresh();
}

const signalLabels = {
    duplicate_photo:'Ista fotografija v drugem aktivnem oglasu',
    advance:'Zahteva za predplačilo', payment:'Tvegana oblika plačila',
    redirect:'Zunanja povezava za stik ali preusmeritev', credentials:'Zahteva za kodo ali podatke kartice',
};

function reviewCard(r) {
    const seller = r.target_type === 'user';
    const conflict = [r.seller_id,r.reporter_id].includes(_adminUser.id);
    const base = (r.listing?.platform || r.platform) === PLATFORM.id ? document.baseURI : new URL(PLATFORM.siblingUrl,document.baseURI);
    const url = new URL('oglas?id=' + encodeURIComponent(r.listing_id),base);
    const canAct = seller ? _adminRole === 'admin' : Boolean(r.listing);
    return `<article data-id="${escHtml(r.id)}">
        <div class="adm-review-tools">${reportStatusBadge(r.status)} ${reasonBadge(r.reason)}
          <strong>${r.platform === 'navtika' ? 'MojaNavtika' : 'CarCommerce'} · ${seller ? 'Prodajalec' : 'Oglas'}</strong>
          <small>${fmtDate(r.created_at)}</small>
        </div>
        <h3>${r.listing ? `<a href="${escHtml(url.href)}" target="_blank" rel="noopener noreferrer">${escHtml(r.listing.title)} ↗</a>` : 'Oglas ni več aktiven'}</h3>
        <small>Prodajalec · ${escHtml(r.seller_id || '—')}</small>
        ${r.automatic ? `<p>${r.signals.map(k => escHtml(signalLabels[k] || k)).join(' · ')}</p>` : ''}
        ${r.note ? `<blockquote>${escHtml(r.note)}</blockquote>` : ''}
        ${r.listing ? `<details><summary>Trenutni opis oglasa</summary><p>${escHtml(r.listing.description)}</p></details>` : ''}
        ${r.status !== 'open' ? `<p>${fmtDate(r.decided_at)} · ${r.status === 'dismissed' ? 'Brez ukrepa' : seller ? 'Omejitev novih objav za 24 ur' : 'Oglas odstranjen'}</p>`
          : conflict ? '<p>Primer mora obravnavati druga oseba.</p>' : `
        <div class="adm-review-tools">
          ${canAct ? `<button class="adm-btn adm-btn-red" data-decision="remove">${seller ? 'Omeji nove objave na obeh portalih za 24 ur' : 'Odstrani oglas'}</button>`
            : seller ? '<small>Omejitev lahko uvede le skrbnik.</small>' : ''}
          <button class="adm-btn" data-decision="dismiss">Zavrni prijavo</button>
        </div>`}
    </article>`;
}

// ── Dražbe (auctions) ──────────────────────────────────────────────────────────
async function renderDrazbe() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-header">
          <h3>Dražbe</h3>
          <span class="adm-sub" id="drazbe-switch"></span>
        </div>
        <div class="adm-table-wrap" id="drazbe-table"><div class="adm-loading"><div class="adm-spinner"></div></div></div>
      </div>`;
    loadDrazbeTable();
    const { enabled, payments } = await getAuctionConfig();
    const note = document.getElementById('drazbe-switch');
    if (note) note.textContent = !enabled ? 'Dražbe so izklopljene (AUCTIONS_ENABLED).'
        : `Dražbe so vklopljene. Plačila: ${{ stripe: 'Stripe', test: 'test, brez zaračunavanja' }[payments] || 'niso na voljo'}.`;
}

function auctionStatusBadge(s) {
    const map = {
        open:     ['Aktivna', 'adm-badge-green'],
        active:   ['Aktivna', 'adm-badge-green'],
        awaiting_payment: ['Čaka na plačilo', 'adm-badge-yellow'],
        expired:  ['Neplačana', 'adm-badge'],
        ended:    ['Zaključena', 'adm-badge'],
        cancelled:['Preklicana', 'adm-badge-red'],
    };
    const [label, cls] = badgeEntry(map, s, 'adm-badge');
    return `<span class="adm-badge ${cls}">${label}</span>`;
}

async function loadDrazbeTable() {
    const wrap = document.getElementById('drazbe-table');
    if (!wrap) return;
    try {
        const auctions = await getAdminAuctions();
        if (!auctions.length) { wrap.innerHTML = '<div class="adm-empty">Ni dražb.</div>'; return; }
        const eur = n => (Number(n) || 0).toLocaleString('sl-SI', { useGrouping: 'always' }) + ' €';
        const types = { live: 'Živa', prebid: 'Pred-dražba', silent: 'Tiha' };
        const pay = { pending: 'ni plačano', paid: 'plačano', test: 'test', cancelled: 'preklicano', refunded: 'vrnjeno' };
        const reasons = { late_payment: 'plačano po preklicu ali zaključku', second_payment: 'dvojno plačilo', mismatch: 'napačen znesek' };
        const running = a => ['open', 'active'].includes(a.status);
        wrap.innerHTML = `
          <table class="adm-table">
            <thead><tr><th>Dražba</th><th>Vrsta</th><th>Izklicna</th><th>Najvišja</th><th>Ponudb</th><th>Konec</th><th>Status</th><th>Plačila</th><th>Akcije</th></tr></thead>
            <tbody>
              ${auctions.map(a => `
                <tr data-auction="${escHtml(a.id)}">
                  <td><a href="/drazba?id=${encodeURIComponent(a.id)}" target="_blank">${escHtml(a.title || a.id)}</a><br><span class="adm-sub">${escHtml(a.platform)}${a.is_test ? ' · TEST' : ''}</span></td>
                  <td class="adm-sub">${types[a.auction_type] || escHtml(a.auction_type)}</td>
                  <td class="adm-sub">${eur(a.starting_bid)}${a.reserve_price ? `<br>min. ${eur(a.reserve_price)}` : ''}</td>
                  <td><strong>${a.highest_bid ? eur(a.highest_bid) : '—'}</strong></td>
                  <td class="adm-sub">${Number(a.bid_count)}</td>
                  <td class="adm-sub">${a.status === 'awaiting_payment' || a.status === 'expired' ? '—' : new Date(a.ends_at).toLocaleString('sl-SI')}</td>
                  <td>${auctionStatusBadge(a.status)}${a.status === 'ended' ? `<br><span class="adm-sub">${a.sold ? `Prodano, ${eur(a.final_price)}` : 'Brez prodaje'}</span>` : ''}${a.cancel_reason ? `<br><span class="adm-sub">${escHtml(a.cancel_reason)}</span>` : ''}</td>
                  <td class="adm-sub">Objava: ${pay[a.fee_status] || '—'}${a.premium_status ? `<br>Premija ${eur(a.premium_amount)}: ${pay[a.premium_status]}` : ''}${(a.refunds_due || []).map(r => `<br><strong class="adm-badge adm-badge-red">Vrnite ${Number(r.amount).toLocaleString('sl-SI', { minimumFractionDigits: 2 })} €</strong><br>${reasons[r.reason] || escHtml(r.reason)}, Stripe ${escHtml(r.intent)}`).join('')}${a.failed_mail ? `<br><strong>Neposlana e-pošta: ${Number(a.failed_mail)}</strong>` : ''}</td>
                  <td class="adm-actions">
                    <button class="adm-btn adm-btn-xs" data-auction-bids>Ponudbe</button>
                    ${running(a) ? '<button class="adm-btn adm-btn-xs" data-auction-close>Zaključi</button>' : ''}
                    ${running(a) || ['awaiting_payment', 'expired'].includes(a.status) ? '<button class="adm-btn adm-btn-xs adm-btn-red" data-auction-cancel>Prekliči</button>' : ''}
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>`;

        const change = (title, body, work) => openModal(title, `${body}<p role="alert" data-error></p>`, async modal => {
            const confirm = modal.querySelector('#adm-modal-confirm');
            confirm.disabled = true;
            try {
                await work(modal);
                modal.remove();
                showToast('Dražba je posodobljena.');
                loadDrazbeTable();
            } catch (e) {
                modal.querySelector('[data-error]').textContent = e.message;
                confirm.disabled = false;
            }
        });
        wrap.querySelectorAll('tr[data-auction] button').forEach(button => button.addEventListener('click', async () => {
            const a = auctions.find(item => item.id === button.closest('tr').dataset.auction);
            const name = `<p><strong>${escHtml(a.title || a.id)}</strong></p>`;
            if (button.hasAttribute('data-auction-close')) {
                change('Zaključi dražbo zdaj', `${name}<p>Dražba se konča takoj. Če je najvišja ponudba veljavna, je vozilo prodano. Tega ni mogoče razveljaviti.</p>`, () => closeAdminAuction(a.id));
            } else if (button.hasAttribute('data-auction-cancel')) {
                change('Prekliči dražbo', `${name}<p>Vse ponudbe prenehajo veljati. Plačana objava se ne vrne samodejno, vračilo uredite v Stripe. Razlog vidijo prodajalec in ponudniki.</p>
                    <label>Razlog<textarea class="adm-input" data-reason rows="3" maxlength="500" style="width:100%"></textarea></label>`,
                modal => cancelAdminAuction(a.id, modal.querySelector('[data-reason]').value));
            } else {
                try {
                    const bids = await getAdminAuctionBids(a.id);
                    openModal('Ponudbe', bids.length ? `<table class="adm-table"><thead><tr><th>Ponudnik</th><th>Znesek</th><th>Čas</th></tr></thead><tbody>
                      ${bids.map(b => `<tr><td class="adm-sub">${escHtml(b.bidder_id?.slice(0, 8) || '—')}</td><td><strong>${eur(b.amount)}</strong></td><td class="adm-sub">${new Date(b.created_at).toLocaleString('sl-SI')}</td></tr>`).join('')}
                      </tbody></table>` : '<p>Ni ponudb.</p>');
                } catch (e) { showToast('Napaka: ' + e.message, 'error'); }
            }
        }));
    } catch (e) { wrap.innerHTML = errBox(e); }
}

// ── 7. ANALYTICS ──────────────────────────────────────────────────────────────
async function renderAnalytics() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div class="adm-kpi-grid" id="ana-kpis">
        <div class="adm-loading" style="grid-column:1/-1"><div class="adm-spinner"></div></div>
      </div>
      <div class="adm-grid-2">
        <div class="adm-card">
          <div class="adm-card-header"><h3>Oglasi po dnevih (30 dni)</h3></div>
          <canvas id="ana-chart-listings" role="img" aria-label="Oglasi po dnevih" height="180"></canvas>
        </div>
        <div class="adm-card">
          <div class="adm-card-header"><h3>Top znamke</h3></div>
          <canvas id="ana-chart-brands" role="img" aria-label="Najpogostejše znamke" height="180"></canvas>
        </div>
      </div>
      `;

    try {
        const [stats, chartData30, topBrands] = await Promise.all([
            getDashboardStats(), getListingsByDay(30), getTopBrands(8),
        ]);
        if (!document.getElementById('ana-kpis')) return;

        document.getElementById('ana-kpis').innerHTML = `
          ${kpi('Skupaj oglasov', stats.totalListings, '📋', 'blue')}
          ${kpi('Aktivni', stats.activeCount, '✅', 'green')}
          ${kpi('Novih danes', stats.newToday, '🆕', 'orange')}
          ${kpi('Skupaj uporabnikov', stats.totalUsers, '👥', 'purple')}`;

        // Listings chart
        if (typeof Chart !== 'undefined') {
            if (_chart) { _chart.destroy(); _chart = null; }
            const ctx1 = document.getElementById('ana-chart-listings');
            if (ctx1) {
                _chart = new Chart(ctx1, {
                    type: 'line',
                    data: {
                        labels: chartData30.map(d => chartDay(d.date)),
                        datasets: [{ label: 'Oglasi', data: chartData30.map(d => d.count),
                            borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,0.08)',
                            tension: 0.3, fill: true, pointRadius: 3 }],
                    },
                    options: { responsive: true, plugins: { legend: { display: false } },
                               scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
                });
            }
            const ctx2 = document.getElementById('ana-chart-brands');
            if (ctx2 && topBrands.length) {
                new Chart(ctx2, {
                    type: 'doughnut',
                    data: {
                        labels: topBrands.map(b => b.name),
                        datasets: [{ data: topBrands.map(b => b.count),
                            backgroundColor: ['#2563eb','#7c3aed','#db2777','#ea580c','#16a34a','#0891b2','#ca8a04','#9333ea'] }],
                    },
                    options: { responsive: true, plugins: { legend: { position: 'right' } } },
                });
            }
        }

    } catch (e) {
        document.getElementById('ana-kpis')?.replaceChildren(document.createRange().createContextualFragment(errBox(e)));
    }
}

// ── 8. SEO ────────────────────────────────────────────────────────────────────
async function renderSeo() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-header">
          <h3>Naslovi in opisi strani</h3>
          <button class="adm-btn adm-btn-primary" id="seo-add-btn">+ Dodaj stran</button>
        </div>
        <p class="adm-sub" style="margin:0;padding:14px 20px">Velja za stalne strani portala, na primer <code>/oglasi</code>. Posamezni oglasi imajo svoj naslov.</p>
        <div class="adm-table-wrap" id="seo-table">
          <div class="adm-loading"><div class="adm-spinner"></div></div>
        </div>
      </div>`;

    document.getElementById('seo-add-btn').addEventListener('click', () => openSeoModal(null));
    loadSeoTable();
}

async function loadSeoTable() {
    const wrap = document.getElementById('seo-table');
    if (!wrap) return;
    try {
        const pages = await getSeoPages();
        if (!pages.length) { wrap.innerHTML = '<div class="adm-empty">Ni še nobene nastavitve. Dodajte prvo stran.</div>'; return; }
        wrap.innerHTML = `
          <table class="adm-table">
            <thead><tr><th>Pot strani</th><th>Naslov v iskalnikih</th><th>Opis v iskalnikih</th><th>Akcije</th></tr></thead>
            <tbody>
              ${pages.map(p => `
                <tr>
                  <td><code>${escHtml(p.slug || '')}</code></td>
                  <td>${escHtml(p.metaTitle || '—')}</td>
                  <td class="adm-sub" style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(p.metaDescription || '—')}</td>
                  <td>
                    <button class="adm-btn adm-btn-xs" data-seo-edit="${escHtml(p.slug)}">Uredi</button>
                    <button class="adm-btn adm-btn-xs adm-btn-red" data-seo-del="${escHtml(p.slug)}">Izbriši</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>`;

        wrap.querySelectorAll('[data-seo-edit]').forEach(b => b.addEventListener('click', () => openSeoModal(pages.find(p => p.slug === b.dataset.seoEdit))));
        wrap.querySelectorAll('[data-seo-del]').forEach(b => b.addEventListener('click', () => confirmAction(`Izbrisati nastavitve za ${b.dataset.seoDel}?`, async () => {
            try {
                await deleteSeoPage(b.dataset.seoDel);
                await addAuditLog(null, null, 'SEO_DELETE', b.dataset.seoDel);
                showToast('Izbrisano. Stran ima spet privzeti naslov.', 'success');
            } catch (e) { showToast('Napaka: ' + e.message, 'error'); }
            loadSeoTable();
        })));
    } catch (e) { wrap.innerHTML = errBox(e); }
}

// ── 9. PAYMENTS ───────────────────────────────────────────────────────────────
const PAYMENT_STATUS = { paid: ['Plačano', 'green'], released: ['Izplačano', 'green'], pending: ['Čaka', 'yellow'], held: ['Zadržano', 'yellow'],
    failed: ['Neuspešno', 'red'], test: ['Test, ni zaračunano', 'gray'], cancelled: ['Preklicano', 'gray'], refunded: ['Vrnjeno', 'gray'], disputed: ['Spor', 'red'] };

async function renderPayments() {
    const c = document.getElementById('adm-content');
    try {
        const payments = await getPayments();
        if (_activeSection !== 'payments' || !c.isConnected) return;
        const eur = n => new Intl.NumberFormat('sl-SI', { useGrouping: 'always', style: 'currency', currency: 'EUR' }).format(n || 0);
        const paid = payments.filter(p => ['paid', 'released'].includes(p.status));
        c.innerHTML = `
          <div class="adm-kpi-grid">
            ${kpi('Zabeleženih plačil', payments.length, '💳', 'blue')}
            ${kpi('Plačanih', paid.length, '✅', 'green')}
            ${kpi('Neuspešnih', payments.filter(p => p.status === 'failed').length, '❌', 'red')}
            ${kpi('Plačani znesek', eur(paid.reduce((sum, p) => sum + p.amount, 0)), '💰', 'purple')}
          </div>
          <div class="adm-card">
            <div class="adm-card-header"><h3>Plačila</h3></div>
            <p class="adm-sub" style="margin:0;padding:14px 20px">Zadnjih 200 plačil oglasov in 200 plačil dražb, ki jih je potrdil ponudnik plačil.</p>
            <div class="adm-table-wrap">${payments.length ? `<table class="adm-table">
              <thead><tr><th>Datum</th><th>Vrsta</th><th>Za</th><th>Znesek</th><th>Stanje</th><th>Sklic</th></tr></thead>
              <tbody>${payments.map(p => { const [label, color] = badgeEntry(PAYMENT_STATUS, p.status); return `<tr>
                <td class="adm-sub">${fmtDate(p.at)}</td><td>${p.kind}</td><td>${escHtml(p.label || '—')}</td><td><strong>${eur(p.amount)}</strong></td>
                <td><span class="adm-badge adm-badge-${color}">${label}</span></td><td class="adm-sub">${escHtml(p.ref || '—')}</td></tr>`; }).join('')}</tbody></table>`
              : '<div class="adm-empty">Ni še nobenega plačila.</div>'}</div>
          </div>`;
    } catch (e) { c.innerHTML = errBox(e); }
}

// ── 11. AUDIT LOG ─────────────────────────────────────────────────────────────
const DECISIONS = { 'report.dismiss': 'Prijava zavrnjena', 'report.remove': 'Oglas odstranjen', 'report.pause24h': 'Omejitev objav za 24 ur' };

async function renderAudit() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-header"><h3>Odločitve o prijavah (zadnjih 100)</h3></div>
        <div class="adm-table-wrap" id="audit-table">
          <div class="adm-loading"><div class="adm-spinner"></div></div>
        </div>
      </div>`;

    try {
        const logs = await getAuditLogs(100);
        const wrap = document.getElementById('audit-table');
        if (!wrap) return;
        if (!logs.length) { wrap.innerHTML = '<div class="adm-empty">Ni še nobene odločitve.</div>'; return; }
        wrap.innerHTML = `
          <table class="adm-table">
            <thead><tr><th>Čas</th><th>Skrbnik</th><th>Odločitev</th><th>Zadeva</th><th>Prijava</th></tr></thead>
            <tbody>
              ${logs.map(l => `
                <tr>
                  <td class="adm-sub" style="white-space:nowrap">${fmtDateTime(l.createdAt)}</td>
                  <td class="adm-sub">${escHtml(l.adminName || l.adminUid?.slice(0,8) || '—')}</td>
                  <td>${escHtml(Object.hasOwn(DECISIONS, l.action) ? DECISIONS[l.action] : l.action || '')}</td>
                  <td class="adm-sub">${l.details?.targetType === 'user' ? 'Prodajalec' : 'Oglas'} · ${escHtml(l.target || '—')}</td>
                  <td class="adm-sub" title="${escHtml(l.details?.reportId || '')}">${escHtml(l.details?.reportId?.slice(0, 8) || '—')}</td>
                </tr>`).join('')}
            </tbody>
          </table>`;
    } catch (e) {
        document.getElementById('audit-table')?.replaceChildren(document.createRange().createContextualFragment(errBox(e)));
    }
}

// ── 12. SETTINGS ──────────────────────────────────────────────────────────────
async function renderSettings() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-header"><h3>Nastavitve sistema</h3></div>
        <div id="settings-form-wrap">
          <div class="adm-loading"><div class="adm-spinner"></div></div>
        </div>
      </div>`;

    try {
        const s = await getSiteSettings({ strict: true });
        if (!c.isConnected) return;
        document.getElementById('settings-form-wrap').innerHTML = `
          <form id="settings-form" style="padding:1.5rem">
            <div class="adm-form-grid">

              <div class="adm-form-section">
                <h4>Naslovna stran</h4>
                <p style="color:#6b7280;font-size:.85rem;margin-top:0">Slika se prikaže za naslovom in se konča približno na sredini iskalnega obrazca.</p>
                <div class="adm-form-row">
                  <label for="hero-background-file">Naslovna slika (nova datoteka)</label>
                  <input class="adm-input" id="hero-background-file" name="heroBackgroundFile" type="file" accept="image/jpeg,image/png,image/webp">
                </div>
                <div class="adm-form-row">
                  <label for="hero-background-url">Povezava do trenutne slike</label>
                  <div>
                    <input class="adm-input" id="hero-background-url" style="width:100%" name="heroBackgroundUrl" type="url" value="${escHtml(s.heroBackgroundUrl || '')}" placeholder="https://…">
                    <small style="display:block;color:#6b7280;margin-top:.35rem">Priporočeno: 1920 × 900 px, JPG/WebP, do približno 1 MB.</small>
                  </div>
                </div>
              </div>

            </div>
            <div style="padding-top:1.5rem;border-top:1px solid #e5e7eb;display:flex;gap:.75rem">
              <button type="submit" class="adm-btn adm-btn-primary">💾 Shrani nastavitve</button>
            </div>
          </form>`;

        document.getElementById('settings-form').addEventListener('submit', async e => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const updates = { heroBackgroundUrl: (fd.get('heroBackgroundUrl') || '').trim() };
            try {
                const imageFile = fd.get('heroBackgroundFile');
                if (imageFile?.size) {
                    showToast('Nalaganje slike …', 'info');
                    updates.heroBackgroundUrl = await uploadSiteHeroImage(imageFile);
                }
                await updateSiteSettings(updates);
                await addAuditLog(null, null, 'SETTINGS_UPDATE', 'siteConfig', updates);
                showToast('Nastavitve shranjene.', 'success');
                renderSettings();
            } catch (err) { showToast('Napaka: ' + err.message, 'error'); }
        });
    } catch (e) {
        document.getElementById('settings-form-wrap')?.replaceChildren(document.createRange().createContextualFragment(errBox(e)));
    }
}

// ── PRICE COLLECTION: approved shops, trial, runs and history ─────────────────
const SOURCE_KINDS = { feed: 'Seznam izdelkov (XML ali CSV)', sitemap: 'Zemljevid strani (sitemap)' };
const SOURCE_CATEGORIES = { oboje: 'Deli in gume', deli: 'Deli', gume: 'Gume' };
const VEHICLE_LABELS = { avto: 'Avtomobili', moto: 'Motorna kolesa', gospodarska: 'Gospodarska', 'prosti-cas': 'Prosti čas', colni: 'Plovila' };
const RUN_STATUS = {
    running: ['Poteka', 'blue'], ok: ['Uspešno', 'green'], partial: ['Delno', 'yellow'],
    failed: ['Neuspešno', 'red'], stopped: ['Ustavljeno', 'orange'], interrupted: ['Prekinjeno', 'gray'],
};
const SKIP_REASONS = {
    no_title: 'brez naziva', bad_url: 'neveljavna povezava', not_new: 'rabljeno ali obnovljeno', not_eur: 'cena ni v evrih',
    bad_price: 'nejasna ali neverjetna cena', not_tire: 'ni guma', not_part: 'ni rezervni del', unclear_type: 'nejasna vrsta izdelka',
    gone: 'stran ne obstaja več', page_failed: 'strani ni bilo mogoče prebrati', robots: 'branje prepoveduje robots.txt', no_product: 'stran brez podatkov o izdelku',
};
const runBadge = status => RUN_STATUS[status] ? `<span class="adm-badge adm-badge-${RUN_STATUS[status][1]}">${RUN_STATUS[status][0]}</span>` : '';
const skippedText = (skipped = {}) => Object.entries(skipped || {}).map(([reason, count]) => `${SKIP_REASONS[reason] || reason}: ${Number(count)}`).join(', ');
const options = (labels, selected) => Object.entries(labels).map(([value, label]) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${label}</option>`).join('');
function fmtDateTime(value) {
    const date = new Date(value);
    return !value || isNaN(date) ? '—' : date.toLocaleString('sl-SI', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
const fmtCents = value => new Intl.NumberFormat('sl-SI', { useGrouping: 'always', style: 'currency', currency: 'EUR' }).format(value);
/** Runs a modal's save once at a time and keeps the modal open on an error. */
async function saveModal(el, save) {
    const button = el.querySelector('#adm-modal-confirm');
    button.disabled = true;
    try { await save(); el.remove(); }
    catch (err) { showToast('Napaka: ' + err.message, 'error'); button.disabled = false; }
}

let scrapingEnabled = false;
async function renderWebscraping() {
    const c = document.getElementById('adm-content');
    c.innerHTML = `
      <div id="ws-server"></div>
      <div class="adm-card">
        <div class="adm-card-header">
          <h3>Trgovine za zajem cen</h3>
          <button class="adm-btn adm-btn-primary" id="ws-add">+ Dodaj trgovino</button>
        </div>
        <p class="adm-card-intro">Cene se enkrat na dan preberejo samo iz trgovin, ki so to <strong>pisno dovolile</strong> in ste jih tu odobrili.
          Pred odobritvijo vnesite naslov seznama izdelkov in opombo o dovoljenju. Ponudbe, starejše od 7 dni, se na strani ne prikažejo.</p>
        <div class="adm-table-wrap" id="ws-table-wrap"><div class="adm-loading"><div class="adm-spinner"></div></div></div>
      </div>
      <div class="adm-card">
        <div class="adm-card-header"><h3>Zgodovina zajemov</h3></div>
        <div class="adm-table-wrap" id="ws-runs-wrap"><div class="adm-loading"><div class="adm-spinner"></div></div></div>
      </div>`;
    document.getElementById('ws-add').addEventListener('click', () => openScrapingSourceModal(null));
    let notice = '';
    try {
        scrapingEnabled = (await getScrapingStatus()).enabled === true;
        if (!scrapingEnabled) notice = 'Zajem cen je na strežniku izklopljen. Trgovine lahko pripravite že zdaj, preizkus in zajem pa bosta na voljo, ko skrbnik strežnika vklopi nastavitev CATALOG_IMPORT_ENABLED.';
    } catch {
        scrapingEnabled = false;
        notice = 'Strežnik za zajem cen trenutno ni dosegljiv. Preizkus in zajem nista na voljo.';
    }
    const box = document.getElementById('ws-server');
    if (!box) return;
    if (notice) box.innerHTML = `<div class="adm-alert adm-alert-warn" role="status">${escHtml(notice)}</div>`;
    loadScrapingSourcesTable();
}

let scrapingTimer = null;
async function loadScrapingSourcesTable() {
    clearTimeout(scrapingTimer);
    const wrap = document.getElementById('ws-table-wrap');
    const runsWrap = document.getElementById('ws-runs-wrap');
    if (!wrap || !runsWrap) return;
    let sources, runs;
    try {
        [sources, runs] = await Promise.all([getScrapingSources(), getScrapingRuns()]);
    } catch (e) {
        wrap.innerHTML = errBox(e);
        runsWrap.innerHTML = '';
        return;
    }
    if (!wrap.isConnected) return;
    const running = new Set(runs.filter(run => run.status === 'running').map(run => run.source_id));
    renderScrapingRuns(runsWrap, runs, sources);
    if (running.size) scrapingTimer = setTimeout(loadScrapingSourcesTable, 4000);
    if (!sources.length) {
        wrap.innerHTML = '<div class="adm-empty-note">Dodana ni še nobena trgovina. Začnite z gumbom »Dodaj trgovino«.</div>';
        return;
    }
    const lastRun = s => {
        if (running.has(s.id)) return runBadge('running');
        if (!s.last_run_status) return '<span class="adm-sub">Še ni bilo zajema</span>';
        const saved = Number(s.last_counts?.saved);
        return `${runBadge(s.last_run_status)}<div class="adm-sub">${fmtDateTime(s.lastScrapedAt)}${Number.isFinite(saved) ? ` · shranjenih: ${saved}` : ''}</div>
          ${s.last_error ? `<div class="adm-sub adm-run-error">${escHtml(s.last_error)}</div>` : ''}`;
    };
    wrap.innerHTML = `<table class="adm-table">
      <thead><tr><th>Trgovina</th><th>Vir</th><th>Dovoljenje</th><th>Zadnji zajem</th><th>Dejanja</th></tr></thead>
      <tbody>${sources.map(s => {
        const ready = s.approved && s.status !== 'paused' && !running.has(s.id) && scrapingEnabled;
        const blocked = ready ? '' : `disabled title="${!scrapingEnabled ? 'Zajem je na strežniku izklopljen.' : running.has(s.id) ? 'Zajem že poteka.' : s.status === 'paused' ? 'Trgovina je na pavzi.' : 'Najprej odobrite trgovino.'}"`;
        return `<tr>
          <td><strong>${escHtml(s.name || s.domain)}</strong><div class="adm-sub">${escHtml(s.domain)}</div></td>
          <td>${s.kind === 'sitemap' ? 'Zemljevid strani' : 'Seznam izdelkov'}<div class="adm-sub">${escHtml(SOURCE_CATEGORIES[s.category] || s.category || '')} · ${escHtml(VEHICLE_LABELS[s.vehicle_category] || '')}</div>${s.source_url ? '' : '<div class="adm-sub adm-run-error">Manjka naslov</div>'}</td>
          <td>${s.approved ? '<span class="adm-badge adm-badge-green">Odobreno</span>' : '<span class="adm-badge adm-badge-gray">Ni odobreno</span>'}${s.status === 'paused' ? ' <span class="adm-badge adm-badge-yellow">Na pavzi</span>' : ''}</td>
          <td class="adm-run-cell">${lastRun(s)}</td>
          <td><div class="adm-row-actions">
            <button class="adm-btn adm-btn-xs" data-preview="${escHtml(s.id)}" ${blocked}>Preizkusi</button>
            <button class="adm-btn adm-btn-xs adm-btn-blue" data-run="${escHtml(s.id)}" ${blocked}>Zaženi zdaj</button>
            <button class="adm-btn adm-btn-xs" data-edit="${escHtml(s.id)}">Uredi</button>
            <button class="adm-btn adm-btn-xs ${s.approved ? '' : 'adm-btn-green'}" data-approve="${escHtml(s.id)}">${s.approved ? 'Prekliči odobritev' : 'Odobri'}</button>
            <button class="adm-btn adm-btn-xs adm-btn-red" data-del="${escHtml(s.id)}">Izbriši</button>
          </div></td>
        </tr>`; }).join('')}
      </tbody></table>`;

    const bind = (name, action) => wrap.querySelectorAll(`[data-${name}]`).forEach(b => b.addEventListener('click', () => action(sources.find(x => x.id === b.dataset[name]), b)));
    const change = async (s, action, audit, done) => {
        try {
            await manageScrapingSource(s.id, action);
            await addAuditLog(null, null, audit, s.domain, { action });
            showToast(done, 'success');
        } catch (err) { showToast('Napaka: ' + err.message, 'error'); }
        loadScrapingSourcesTable();
    };
    bind('edit', s => openScrapingSourceModal(s));
    bind('preview', s => openScrapingPreview(s));
    bind('run', async (s, b) => {
        b.disabled = true;
        try { await runScrapingSource(s.id); showToast('Zajem se je začel. Stanje se osvežuje samodejno.', 'success'); }
        catch (err) { showToast('Napaka: ' + err.message, 'error'); }
        loadScrapingSourcesTable();
    });
    bind('approve', s => {
        if (s.approved) return confirmAction(`Prekličem odobritev za ${s.domain}? Ponudbe te trgovine takoj izginejo s strani.`, () => change(s, 'revoke', 'SCRAPING_SOURCE_APPROVE', 'Odobritev je preklicana.'));
        if (!s.source_url || !s.permissionNote?.trim()) { showToast('Pred odobritvijo vnesite naslov vira in opombo o pisnem dovoljenju.', 'error'); return openScrapingSourceModal(s); }
        confirmAction(`Potrjujem, da je trgovina ${s.name || s.domain} pisno dovolila redno branje cen z naslova ${s.source_url}. Opomba o dovoljenju: ${s.permissionNote}`,
            () => change(s, 'approve', 'SCRAPING_SOURCE_APPROVE', 'Trgovina je odobrena.'));
    });
    bind('del', s => confirmAction(`Izbrišem trgovino ${s.domain}? Izbrišejo se tudi vse njene zbrane ponudbe.`, () => change(s, 'delete', 'SCRAPING_SOURCE_DELETE', 'Trgovina je izbrisana.')));
}

function renderScrapingRuns(wrap, runs, sources) {
    if (!runs.length) { wrap.innerHTML = '<div class="adm-empty-note">Zajemov še ni bilo.</div>'; return; }
    const duration = run => {
        const seconds = Math.max(0, Math.round((Date.parse(run.finished_at || new Date()) - Date.parse(run.started_at)) / 1000));
        return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
    };
    wrap.innerHTML = `<table class="adm-table">
      <thead><tr><th>Začetek</th><th>Trgovina</th><th>Stanje</th><th>Izdelki</th><th>Trajanje</th><th>Opomba</th></tr></thead>
      <tbody>${runs.map(run => {
        const n = run.counters || {}; const skipped = skippedText(n.skipped);
        return `<tr>
          <td>${fmtDateTime(run.started_at)}<div class="adm-sub">${run.trigger === 'manual' ? 'Ročno' : 'Samodejno'}</div></td>
          <td>${escHtml(sources.find(s => s.id === run.source_id)?.name || run.domain)}</td>
          <td>${runBadge(run.status)}</td>
          <td>Shranjenih: ${Number(n.saved) || 0}<div class="adm-sub">novih: ${Number(n.created) || 0} · odstranjenih: ${Number(n.removed) || 0}</div></td>
          <td>${duration(run)}</td>
          <td class="adm-run-cell">${run.error ? `<div>${escHtml(run.error)}</div>` : ''}${skipped ? `<div class="adm-sub">Preskočeno – ${escHtml(skipped)}</div>` : ''}${run.error || skipped ? '' : '—'}</td>
        </tr>`; }).join('')}
      </tbody></table>`;
}

async function openScrapingPreview(source) {
    const el = openModal(`Preizkus: ${source.name || source.domain}`, '<div class="adm-loading"><div class="adm-spinner"></div></div><p class="adm-sub" style="text-align:center">Berem nekaj izdelkov. Nič se ne shrani.</p>');
    const body = el.querySelector('.adm-modal-body');
    try {
        const result = await previewScrapingSource(source.id);
        const skipped = skippedText(result.skipped);
        body.innerHTML = `
          ${result.error ? `<div class="adm-alert adm-alert-error">${escHtml(result.error)}</div>` : ''}
          ${result.items.length ? `<p class="adm-sub">Tako bi bili izdelki shranjeni. Preizkus ni shranil ničesar.</p>
          <ul class="adm-preview-list">${result.items.map(item => {
            const a = item.attributes || {};
            const facts = [item.itemType === 'tire' ? 'Guma' : 'Del', item.brand, a.size, a.season, a.oemNumber && `OEM ${a.oemNumber}`, a.gtin && `EAN ${a.gtin}`,
                item.inStock === true ? 'na zalogi' : item.inStock === false ? 'ni na zalogi' : 'zaloga ni navedena'].filter(Boolean).join(' · ');
            return `<li><div><strong>${escHtml(item.title)}</strong><div class="adm-sub">${escHtml(facts)}</div></div><b>${fmtCents(item.price)}</b></li>`;
          }).join('')}</ul>` : result.error ? '' : '<p>Med prebranimi izdelki ni bilo nobenega primernega. Preverite naslov, kategorijo in razloge spodaj.</p>'}
          ${skipped ? `<p class="adm-sub">Preskočeno – ${escHtml(skipped)}</p>` : ''}`;
    } catch (err) { body.innerHTML = errBox(err); }
}

function openScrapingSourceModal(src) {
    const s = src || { kind: 'feed', category: 'oboje', vehicle_category: 'avto', max_items: 5000, max_pages: 500, delay_ms: 2000 };
    const el = openModal(src ? 'Uredi trgovino' : 'Dodaj trgovino', `
      <div class="adm-form-row"><label for="ws-domain">Domena *</label>
        <input id="ws-domain" class="adm-input" value="${escHtml(s.domain || '')}" placeholder="npr. trgovina.si"></div>
      <div class="adm-form-row"><label for="ws-name">Ime trgovine, kot ga vidijo kupci</label>
        <input id="ws-name" class="adm-input" value="${escHtml(s.name || '')}" placeholder="npr. Trgovina z deli"></div>
      <div class="adm-form-row"><label for="ws-kind">Vrsta vira</label>
        <select id="ws-kind" class="adm-select">${options(SOURCE_KINDS, s.kind)}</select>
        <small class="adm-sub">Seznam izdelkov je hitrejši in zanesljivejši. Trgovina ga pogosto že ima za Google Nakupovanje.</small></div>
      <div class="adm-form-row"><label for="ws-url">Naslov vira</label>
        <input id="ws-url" class="adm-input" type="url" value="${escHtml(s.source_url || '')}" placeholder="https://www.trgovina.si/izdelki.xml">
        <small class="adm-sub">Mora biti https in na domeni trgovine. Sprememba naslova prekliče odobritev.</small></div>
      <div class="adm-form-row" data-kind="sitemap"><label for="ws-contains">Samo strani, ki v naslovu vsebujejo</label>
        <input id="ws-contains" class="adm-input" value="${escHtml(s.url_contains || '')}" maxlength="100" placeholder="npr. /izdelek/"></div>
      <div class="adm-form-pair">
        <div class="adm-form-row"><label for="ws-cat">Kaj prodaja</label>
          <select id="ws-cat" class="adm-select">${options(SOURCE_CATEGORIES, s.category)}</select></div>
        <div class="adm-form-row"><label for="ws-vehcat">Za vozila</label>
          <select id="ws-vehcat" class="adm-select">${options(VEHICLE_LABELS, s.vehicle_category)}</select></div>
      </div>
      <div class="adm-form-row"><label for="ws-note">Opomba o pisnem dovoljenju</label>
        <textarea id="ws-note" class="adm-input" rows="2" placeholder="Kdo je dovolil, kdaj in kje je shranjeno">${escHtml(s.permissionNote || '')}</textarea></div>
      <div class="adm-form-pair">
        <div class="adm-form-row"><label for="ws-items">Največ izdelkov</label>
          <input id="ws-items" class="adm-input" type="number" min="1" max="20000" value="${Number(s.max_items)}"></div>
        <div class="adm-form-row" data-kind="sitemap"><label for="ws-pages">Največ strani</label>
          <input id="ws-pages" class="adm-input" type="number" min="1" max="5000" value="${Number(s.max_pages)}"></div>
        <div class="adm-form-row"><label for="ws-delay">Premor med zahtevami (s)</label>
          <input id="ws-delay" class="adm-input" type="number" min="1" max="60" value="${Math.round(Number(s.delay_ms) / 1000)}"></div>
      </div>
      <div class="adm-form-row adm-form-row--check"><label for="ws-images">Dovoljena je tudi uporaba slik</label>
        <input type="checkbox" id="ws-images" ${s.use_images ? 'checked' : ''}></div>
      <div class="adm-form-row adm-form-row--check"><label for="ws-paused">Na pavzi</label>
        <input type="checkbox" id="ws-paused" ${s.status === 'paused' ? 'checked' : ''}></div>
    `, modal => {
        const value = id => modal.querySelector('#' + id).value.trim();
        const data = {
            domain: canonicalDomain(value('ws-domain')), name: value('ws-name'), kind: value('ws-kind'), sourceUrl: value('ws-url'), urlContains: value('ws-contains'),
            category: value('ws-cat'), vehicleCategory: value('ws-vehcat'), permissionNote: value('ws-note'),
            maxItems: Number(value('ws-items')), maxPages: Number(value('ws-pages')), delayMs: Number(value('ws-delay')) * 1000,
            useImages: modal.querySelector('#ws-images').checked, status: modal.querySelector('#ws-paused').checked ? 'paused' : 'active',
        };
        const problem = scrapingSourceProblem(data);
        if (problem) { showToast(problem, 'error'); return; }
        return saveModal(modal, async () => {
            if (src) await updateScrapingSource(src, data); else await createScrapingSource(data);
            await addAuditLog(null, null, src ? 'SCRAPING_SOURCE_UPDATE' : 'SCRAPING_SOURCE_CREATE', data.domain, data);
            showToast(src ? 'Trgovina je posodobljena.' : 'Trgovina je dodana. Pred zajemom jo morate še odobriti.', 'success');
            loadScrapingSourcesTable();
        });
    });
    const kind = el.querySelector('#ws-kind');
    const toggle = () => el.querySelectorAll('[data-kind]').forEach(row => { row.hidden = row.dataset.kind !== kind.value; });
    kind.addEventListener('change', toggle);
    toggle();
}

// ── CATALOG: price-comparison products, entered by hand or collected ──────────
function parseOffersText(text, previous = []) {
    return String(text || '').split('\n').filter(line => line.trim()).map(line => {
        const [shop, domain, rawPrice, url = ''] = line.split('|').map(p => p.trim());
        const price = /^\d{1,6}([.,]\d{1,2})?$/.test(String(rawPrice || '').replace(/[\s€]/g, '')) ? Number(rawPrice.replace(/[\s€]/g, '').replace(',', '.')) : 0;
        if (!shop || !price || (url && !isHttpsUrl(url))) return null;
        // Details the text form does not show, such as stock, stay as they were.
        const known = previous.find(o => o.shop === shop && (o.url || '') === url);
        return { inStock: true, ...known, shop, domain, price, url };
    });
}
const isCollected = offer => Boolean(offer.sourceId);
function offersToText(offers = []) {
    return offers.map(o => `${o.shop || ''} | ${o.domain || ''} | ${o.price ?? ''} | ${o.url || ''}`).join('\n');
}

const catalogFilter = { q: '', origin: '', limit: 50 };
async function renderCatalog() {
    const c = document.getElementById('adm-content');
    Object.assign(catalogFilter, { q: '', origin: '', limit: 50 });
    c.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-header">
          <h3>Izdelki in ponudbe trgovin</h3>
          <button class="adm-btn adm-btn-primary" id="cat-add">+ Dodaj izdelek</button>
        </div>
        <p class="adm-card-intro">Izdelki so takoj vidni na strani <em>Gume in deli</em>, razen skritih. Kar vnesete ali popravite ročno, samodejni zajem ne spremeni.</p>
        <div class="adm-card-tools">
          <input id="cat-search" class="adm-input" type="search" placeholder="Išči naziv, znamko, dimenzijo ali OEM" aria-label="Iskanje izdelkov">
          <select id="cat-origin" class="adm-select" aria-label="Izvor izdelka">${options({ '': 'Vsi izdelki', manual: 'Ročno vneseni', import: 'Samodejno zbrani' }, '')}</select>
        </div>
        <div class="adm-table-wrap" id="cat-table-wrap"><div class="adm-loading"><div class="adm-spinner"></div></div></div>
      </div>`;
    document.getElementById('cat-add').addEventListener('click', () => openCatalogModal(null));
    let timer = null;
    document.getElementById('cat-search').addEventListener('input', e => {
        clearTimeout(timer);
        timer = setTimeout(() => { catalogFilter.q = e.target.value; catalogFilter.limit = 50; loadCatalogTable(); }, 250);
    });
    document.getElementById('cat-origin').addEventListener('change', e => { catalogFilter.origin = e.target.value; catalogFilter.limit = 50; loadCatalogTable(); });
    loadCatalogTable();
}

let catalogRequest = 0;
async function loadCatalogTable() {
    const wrap = document.getElementById('cat-table-wrap');
    if (!wrap) return;
    const request = ++catalogRequest;
    try {
        const { products, total } = await getCatalogProductsAdmin(catalogFilter);
        if (request !== catalogRequest || !wrap.isConnected) return;
        if (!products.length) {
            wrap.innerHTML = `<div class="adm-empty-note">${catalogFilter.q || catalogFilter.origin ? 'Noben izdelek ne ustreza iskanju.' : 'Izdelkov še ni.'}</div>`;
            return;
        }
        wrap.innerHTML = `<table class="adm-table">
          <thead><tr><th>Naziv</th><th>Vrsta</th><th>Izvor</th><th>Najnižja cena</th><th>Ponudbe</th><th>Stanje</th><th>Dejanja</th></tr></thead>
          <tbody>
            ${products.map(p => `<tr>
              <td class="adm-run-cell"><strong>${escHtml(p.title || '')}</strong><div class="adm-sub">${escHtml([p.brand, p.attributes?.size, p.attributes?.oemNumber].filter(Boolean).join(' · '))}</div></td>
              <td>${p.itemType === 'tire' ? 'Guma' : 'Del'}<div class="adm-sub">${escHtml(VEHICLE_LABELS[p.vehicleCategory] || p.vehicleCategory || '')}</div></td>
              <td>${p.ingestSource === 'import' ? `<span class="adm-badge adm-badge-blue">Samodejno</span>${p.locked ? '<div class="adm-sub">ročno popravljen</div>' : ''}` : '<span class="adm-badge adm-badge-gray">Ročno</span>'}</td>
              <td style="white-space:nowrap">${p.lowestPrice != null ? fmtCents(p.lowestPrice) : '—'}</td>
              <td>${p.offers.length}</td>
              <td>${p.status === 'hidden' ? '<span class="adm-badge adm-badge-gray">Skrit</span>' : p.ingestSource === 'import' && !p.offers.length ? '<span class="adm-badge adm-badge-yellow">Brez ponudb</span>' : '<span class="adm-badge adm-badge-green">Viden</span>'}</td>
              <td><div class="adm-row-actions">
                <button class="adm-btn adm-btn-xs" data-edit="${escHtml(p.id)}">Uredi</button>
                <button class="adm-btn adm-btn-xs adm-btn-red" data-del="${escHtml(p.id)}">Izbriši</button>
              </div></td>
            </tr>`).join('')}
          </tbody></table>
          <div class="adm-table-foot"><span class="adm-sub">Prikazanih ${products.length} od ${total}</span>${products.length < total && catalogFilter.limit < 1000 ? '<button class="adm-btn adm-btn-sm" id="cat-more">Prikaži več</button>' : ''}</div>`;
        document.getElementById('cat-more')?.addEventListener('click', () => { catalogFilter.limit = Math.min(1000, catalogFilter.limit + 100); loadCatalogTable(); });
        wrap.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () =>
            openCatalogModal(products.find(x => x.id === b.dataset.edit))));
        wrap.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
            const p = products.find(x => x.id === b.dataset.del);
            const again = p.ingestSource === 'import' ? ' Ob naslednjem zajemu se lahko spet pojavi; če ga ne želite prikazovati, ga raje skrijte.' : '';
            confirmAction(`Izbrišem izdelek »${p.title}«?${again}`, async () => {
                try {
                    await deleteCatalogProduct(p.id);
                    await addAuditLog(null, null, 'CATALOG_DELETE', p.title);
                    showToast('Izdelek je izbrisan.', 'success');
                } catch (err) { showToast('Napaka: ' + err.message, 'error'); }
                loadCatalogTable();
            });
        }));
    } catch (e) {
        if (request === catalogRequest) wrap.innerHTML = errBox(e);
    }
}

function openCatalogModal(prod) {
    const a = prod?.attributes || {};
    const manual = (prod?.offers || []).filter(o => !isCollected(o));
    const collected = (prod?.offers || []).filter(isCollected);
    const field = (id, label, value, placeholder = '') => `<div class="adm-form-row"><label for="${id}">${label}</label>
        <input id="${id}" class="adm-input" value="${escHtml(value ?? '')}" placeholder="${escHtml(placeholder)}"></div>`;
    const el = openModal(prod ? 'Uredi izdelek' : 'Dodaj izdelek', `
      ${field('cat-title', 'Naziv *', prod?.title, 'npr. Michelin Primacy 4 205/55 R16')}
      <div class="adm-form-pair">
        ${field('cat-brand', 'Znamka', prod?.brand, 'npr. Michelin')}
        ${field('cat-gtin', 'Koda EAN', a.gtin, '13 številk')}
      </div>
      <div class="adm-form-pair">
        <div class="adm-form-row"><label for="cat-type">Vrsta</label>
          <select id="cat-type" class="adm-select">${options({ part: 'Del', tire: 'Guma' }, prod?.itemType)}</select></div>
        <div class="adm-form-row"><label for="cat-vehcat">Za vozila</label>
          <select id="cat-vehcat" class="adm-select">${options(VEHICLE_LABELS, prod?.vehicleCategory)}</select></div>
      </div>
      ${field('cat-img', 'Slika (naslov https)', prod?.imageUrl, 'https://…')}
      <div class="adm-form-pair" data-type="tire">
        ${field('cat-size', 'Dimenzija', a.size, '205/55 R16')}
        <div class="adm-form-row"><label for="cat-season">Sezona</label>
          <select id="cat-season" class="adm-select">${options({ '': '—', letne: 'Letne', zimske: 'Zimske', celoletne: 'Celoletne' }, a.season || '')}</select></div>
      </div>
      <div class="adm-form-pair" data-type="part">
        <div class="adm-form-row"><label for="cat-pgroup">Sklop</label><select id="cat-pgroup" class="adm-select"></select></div>
        <div class="adm-form-row"><label for="cat-ptype">Vrsta dela</label><select id="cat-ptype" class="adm-select"></select></div>
      </div>
      <div data-type="part">${field('cat-oem', 'Številka OEM', a.oemNumber)}</div>
      ${collected.length ? `<div class="adm-form-row"><label>Samodejno zbrane ponudbe</label>
        <ul class="adm-preview-list">${collected.map(o => `<li><div><strong>${escHtml(o.shop || o.domain || '')}</strong><div class="adm-sub">Preverjeno ${fmtDateTime(o.lastSeenAt)}</div></div><b>${o.price != null ? fmtCents(o.price) : '—'}</b></li>`).join('')}</ul></div>` : ''}
      <div class="adm-form-row"><label for="cat-offers">Ročno vnesene ponudbe</label>
        <textarea id="cat-offers" class="adm-input" rows="4" placeholder="Trgovina | trgovina.si | 89,90 | https://…">${escHtml(offersToText(manual))}</textarea>
        <small class="adm-sub">Ena ponudba na vrstico: ime | domena | cena | povezava https</small></div>
      <div class="adm-form-row adm-form-row--check"><label for="cat-hidden">Skrij izdelek</label>
        <input type="checkbox" id="cat-hidden" ${prod?.status === 'hidden' ? 'checked' : ''}></div>
    `, modal => {
        const value = id => modal.querySelector('#' + id).value.trim();
        const title = value('cat-title');
        if (!title) { showToast('Naziv je obvezen.', 'error'); return; }
        const imageUrl = value('cat-img');
        if (imageUrl && !isHttpsUrl(imageUrl)) { showToast('Naslov slike se mora začeti s https://', 'error'); return; }
        const offers = parseOffersText(value('cat-offers'), manual);
        if (offers.includes(null)) { showToast(`Preverite ${offers.indexOf(null) + 1}. ponudbo: ime | domena | cena | https://povezava`, 'error'); return; }
        const itemType = value('cat-type');
        const edited = itemType === 'tire'
            ? { size: value('cat-size'), season: value('cat-season') }
            : { partGroup: value('cat-pgroup'), partType: value('cat-ptype'), oemNumber: value('cat-oem') };
        // Attributes without a field here (load index, EU label, vehicles) are kept.
        const attributes = { ...(prod?.itemType === itemType ? a : {}), ...edited, gtin: value('cat-gtin').replace(/\s/g, '') };
        if (itemType === 'tire' && edited.size !== (a.size || '')) for (const key of ['width', 'aspect', 'rim']) delete attributes[key];
        for (const key of Object.keys(attributes)) if (attributes[key] === '') delete attributes[key];
        const data = { title, brand: value('cat-brand'), itemType, vehicleCategory: value('cat-vehcat'), imageUrl, attributes, offers,
            status: modal.querySelector('#cat-hidden').checked ? 'hidden' : 'active' };
        return saveModal(modal, async () => {
            if (prod) await updateCatalogProduct(prod.id, data); else await createCatalogProduct(data);
            await addAuditLog(null, null, prod ? 'CATALOG_UPDATE' : 'CATALOG_CREATE', title, { offers: offers.length });
            showToast(prod ? 'Izdelek je posodobljen.' : 'Izdelek je dodan.', 'success');
            loadCatalogTable();
        });
    });
    const get = id => el.querySelector('#' + id);
    const choices = (items, selected) => `<option value="">—</option>${items.map(i => `<option value="${escHtml(i.value)}" ${i.value === selected ? 'selected' : ''}>${escHtml(i.label)}</option>`).join('')}${selected && !items.some(i => i.value === selected) ? `<option value="${escHtml(selected)}" selected>${escHtml(selected)}</option>` : ''}`;
    const types = selected => { get('cat-ptype').innerHTML = choices(getPartTypes(get('cat-vehcat').value, get('cat-pgroup').value), selected); };
    const groups = (group, type) => { get('cat-pgroup').innerHTML = choices(getPartGroups(get('cat-vehcat').value), group); types(type); };
    const toggle = () => el.querySelectorAll('[data-type]').forEach(row => { row.hidden = row.dataset.type !== get('cat-type').value; });
    get('cat-type').addEventListener('change', toggle);
    get('cat-vehcat').addEventListener('change', () => groups('', ''));
    get('cat-pgroup').addEventListener('change', () => types(''));
    groups(a.partGroup || '', a.partType || '');
    toggle();
}

// ══════════════════════════════════════════════════════════════════════════════
// MODALS
// ══════════════════════════════════════════════════════════════════════════════

function openModal(title, bodyHtml, onConfirm = null) {
    document.getElementById('adm-modal-overlay')?.remove();
    const el = document.createElement('div');
    el.id = 'adm-modal-overlay';
    el.className = 'adm-modal-overlay';
    el.innerHTML = `
      <div class="adm-modal">
        <div class="adm-modal-header">
          <h3>${escHtml(title)}</h3>
          <button class="adm-modal-close" id="adm-modal-close" aria-label="Zapri">✕</button>
        </div>
        <div class="adm-modal-body">${bodyHtml}</div>
        ${onConfirm ? `<div class="adm-modal-footer">
          <button class="adm-btn" id="adm-modal-cancel">Prekliči</button>
          <button class="adm-btn adm-btn-primary" id="adm-modal-confirm">Potrdi</button>
        </div>` : ''}
      </div>`;
    document.body.appendChild(el);

    return wireDialog(el, 'adm-modal', onConfirm, () => el.remove());
}

/** Labels, close buttons, Escape, focus and the confirm action of a modal or drawer. */
function wireDialog(el, prefix, onConfirm, hide) {
    el.querySelectorAll('.adm-form-row > label:not([for])').forEach(label => {
        const field = label.parentElement.querySelector('input:not([type="hidden"]),select,textarea');
        if (field?.id) label.htmlFor = field.id;
    });
    const body = el.querySelector(`.${prefix}-body`);
    const close = () => { hide(); release(); };
    const release = openDialogFocus(el.firstElementChild, {
        onClose: close,
        label: el.querySelector('h3').textContent,
        initial: body.querySelector('input:not([type="hidden"]):not([readonly]),select,textarea') || document.getElementById(`${prefix}-cancel`),
    });
    el.addEventListener('mousedown', e => { if (e.target === el) close(); });
    document.getElementById(`${prefix}-close`).addEventListener('click', close);
    document.getElementById(`${prefix}-cancel`)?.addEventListener('click', close);
    document.getElementById(`${prefix}-confirm`)?.addEventListener('click', async e => {
        const button = e.currentTarget;
        button.disabled = true; // one save per click
        try { await onConfirm(el, close); }
        finally {
            button.disabled = false;
            if (!el.isConnected) release();
        }
    });
    return el;
}

function openDrawer(title, bodyHtml, onConfirm = null) {
    document.getElementById('adm-drawer-overlay')?.remove();
    const el = document.createElement('div');
    el.id = 'adm-drawer-overlay';
    el.className = 'adm-drawer-overlay';
    el.innerHTML = `
      <div class="adm-drawer">
        <div class="adm-drawer-header">
          <h3>${escHtml(title)}</h3>
          <button class="adm-modal-close" id="adm-drawer-close" aria-label="Zapri">✕</button>
        </div>
        <div class="adm-drawer-body">${bodyHtml}</div>
        ${onConfirm ? `<div class="adm-drawer-footer">
          <button class="adm-btn" id="adm-drawer-cancel">Prekliči</button>
          <button class="adm-btn adm-btn-primary" id="adm-drawer-confirm">Shrani</button>
        </div>` : ''}
      </div>`;
    document.body.appendChild(el);
    
    // trigger animation
    setTimeout(() => el.classList.add('is-open'), 10);

    return wireDialog(el, 'adm-drawer', onConfirm, () => {
        el.classList.remove('is-open');
        setTimeout(() => el.remove(), 300);
    });
}

// ── Command Palette ──────────────────────────────────────────────────────────
function openCommandPalette() {
    if (document.getElementById('adm-cmd-overlay')) return;
    // The menu is the list of what this person may open.
    const routes = [...document.querySelectorAll('.adm-nav-item')].map(item => ({ id: item.dataset.section, label: item.title, icon: item.querySelector('.adm-nav-icon').innerHTML }));
    const overlay = document.createElement('div');
    overlay.id = 'adm-cmd-overlay';
    overlay.className = 'adm-cmd-overlay is-active';
    overlay.innerHTML = `
      <div class="adm-cmd-palette">
        <div class="adm-cmd-input-wrap">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input type="text" class="adm-cmd-input" id="adm-cmd-input" autocomplete="off" aria-label="Poišči razdelek" placeholder="Kam želite iti? Na primer: oglasi">
        </div>
        <div class="adm-cmd-results" id="adm-cmd-results"></div>
      </div>`;
    document.body.appendChild(overlay);

    const input = document.getElementById('adm-cmd-input');
    const results = document.getElementById('adm-cmd-results');
    const close = () => { overlay.remove(); release(); };
    const release = openDialogFocus(overlay.firstElementChild, { onClose: close, label: 'Iskanje po skrbniškem delu', initial: input });
    const render = () => {
        const query = input.value.trim().toLowerCase();
        const found = routes.filter(r => r.label.toLowerCase().includes(query));
        results.innerHTML = `<div class="adm-cmd-result-group">Razdelki</div>${found.map(r =>
            `<button type="button" class="adm-cmd-result-item" data-go="${r.id}"><span class="adm-nav-icon">${r.icon}</span>${escHtml(r.label)}</button>`).join('')
            || '<div class="adm-empty" style="padding:1rem">Ni rezultatov.</div>'}`;
    };
    input.addEventListener('input', render);
    overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
    results.addEventListener('click', e => {
        const item = e.target.closest('[data-go]');
        if (!item) return;
        close();
        adminNavTo(item.dataset.go);
    });
    overlay.addEventListener('keydown', e => {
        const items = [...results.querySelectorAll('[data-go]')];
        if (e.key === 'Enter' && e.target === input) { e.preventDefault(); items[0]?.click(); }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const next = items.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
        (items[next] || (next < 0 ? input : items[items.length - 1]))?.focus();
    });
    render();
}

document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && document.querySelector('.adm-wrap')) {
        e.preventDefault();
        openCommandPalette();
    }
});

function openRejectModal(listingId) {
    if (window.confirm('Odstranim oglas iz javnega prikaza?')) quickStatus(listingId,'removed');
}

function openFeaturedModal(listingId) {
    openModal('Nastavi sponzoring', `
      <div class="adm-form-row">
        <label>Tip sponzoringa</label>
        <select id="feat-tier" class="adm-select">
          <option value="homepage">Naslovna stran (premium)</option>
          <option value="sponsored">Na vrhu seznama</option>
          <option value="free">Odstrani sponzoring</option>
        </select>
      </div>
      <div class="adm-form-row">
        <label>Trajanje (dni)</label>
        <input id="feat-days" type="number" class="adm-input" value="7" min="1" max="365">
      </div>`, async (el, close) => {
        const tier = document.getElementById('feat-tier').value;
        const days = parseInt(document.getElementById('feat-days').value) || 7;
        try {
            await adminSetFeatured(listingId, tier, Math.min(Math.max(days, 1), 365));
            await addAuditLog(null, null, 'LISTING_FEATURED', listingId, { tier, days });
            showToast('Sponzoring nastavljen.', 'success');
            close();
            if (_activeSection === 'featured') renderFeatured();
        } catch (e) { showToast('Napaka: ' + e.message, 'error'); }
    });
}

function openSeoModal(page) {
    openModal(page ? 'Uredi naslov in opis strani' : 'Dodaj stran', `
      <div class="adm-form-row"><label>Pot strani</label>
        <input id="seo-slug" class="adm-input" value="${escHtml(page?.slug || '')}" ${page ? 'readonly' : ''} maxlength="200" placeholder="npr. /oglasi">
      </div>
      <div class="adm-form-row"><label>Naslov v iskalnikih</label>
        <input id="seo-title" class="adm-input" value="${escHtml(page?.metaTitle || '')}" maxlength="200" placeholder="npr. ${PLATFORM.id === 'navtika' ? 'Rabljena plovila' : 'Rabljena vozila'}">
      </div>
      <div class="adm-form-row"><label>Opis v iskalnikih</label>
        <textarea id="seo-desc" class="adm-input" rows="3" maxlength="500" placeholder="Opis, ki se prikaže v iskalnikih, na primer Google">${escHtml(page?.metaDescription || '')}</textarea>
      </div>`, async (el) => {
        const slug  = document.getElementById('seo-slug').value.trim();
        const title = document.getElementById('seo-title').value.trim();
        const desc  = document.getElementById('seo-desc').value.trim();
        if (!/^\/[^?#\s]*$/.test(slug)) { showToast('Pot se mora začeti z / in ne sme vsebovati presledkov, ? ali #.', 'error'); return; }
        if (!title && !desc) { showToast('Vnesite naslov ali opis.', 'error'); return; }
        try {
            await upsertSeoPage(slug, { metaTitle: title, metaDescription: desc });
            await addAuditLog(null, null, 'SEO_UPDATE', slug, { title });
            showToast('Shranjeno.', 'success');
            el.remove();
            loadSeoTable();
        } catch (err) { showToast('Napaka: ' + err.message, 'error'); }
    });
}

function confirmAction(msg, onConfirm) {
    openModal('Potrdite dejanje', `<p style="margin:0">${escHtml(msg)}</p>`, async (el, close) => {
        close();
        await onConfirm();
    });
}

// ══════════════════════════════════════════════════════════════════════════════
// UI HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function kpi(label, value, icon, color, trend = null) {
    const trendHtml = trend ? `<div class="adm-kpi-trend ${trend.status}">${trend.val}</div>` : '';
    return `
      <div class="adm-kpi adm-kpi--${color}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div class="adm-kpi-icon">${icon}</div>
          ${trendHtml}
        </div>
        <div class="adm-kpi-value">${typeof value === 'number' ? fmtNum(value) : value ?? '—'}</div>
        <div class="adm-kpi-label">${label}</div>
      </div>`;
}

// Known values use the fixed label; anything else comes from a database row and
// must be escaped. Object.hasOwn keeps keys such as "constructor" out of the map.
function badgeEntry(map, key, color = 'gray') {
    return Object.hasOwn(map, key) ? map[key] : [escHtml(key || '—'), color];
}

function statusBadge(status) {
    const map = {
        active:   ['Aktiven',   'green'],
        draft: ['Osnutek','yellow'], removed: ['Odstranjen','red'], sold: ['Prodano','gray'],
        rejected: ['Zavrnjen',  'red'],
        expired:  ['Potekel',   'gray'],
    };
    const [label, color] = badgeEntry(map, status);
    return `<span class="adm-badge adm-badge-${color}">${label}</span>`;
}

function roleBadge(role) {
    const map = {
        admin:     ['Administrator','purple'],
        moderator: ['Moderator',    'blue'],
        editor:    ['Urednik',      'teal'],
        dealer:    ['Trgovec',       'orange'],
        user:      ['Uporabnik',    'gray'],
    };
    const [label, color] = badgeEntry(map, role || 'user');
    return `<span class="adm-badge adm-badge-${color}">${label}</span>`;
}

function tierBadge(tier) {
    const map = {
        sponsored: ['⭐ Na vrhu seznama', 'purple'],
        homepage:  ['🔝 Naslovna stran',  'orange'],
        free:      ['Brezplačni',   'gray'],
    };
    const [label, color] = badgeEntry(map, tier);
    return `<span class="adm-badge adm-badge-${color}">${label}</span>`;
}

function reasonBadge(reason) {
    const map = {
        risk: ['Samodejno opozorilo','orange'],
        impersonation: ['Lažna identiteta','red'],
        harassment: ['Nadlegovanje','yellow'],
        scam:     ['🚨 Prevara',         'red'],
        spam: ['Spam ali prevara', 'yellow'],
        napacna_cena: ['Napačni podatki', 'orange'],
        ze_prodano: ['Že prodano', 'gray'],
        neprimerno: ['Neprimerna vsebina', 'red'],
        ostalo: ['Drugo', 'gray'],
        wrong:    ['❌ Napačni podatki',  'orange'],
        other:    ['❓ Drugo',            'gray'],
    };
    const [label, color] = badgeEntry(map, reason);
    return `<span class="adm-badge adm-badge-${color}">${label}</span>`;
}

function reportStatusBadge(status) {
    const map = { open: ['Odprto','red'], resolved: ['Rešeno','green'], dismissed: ['Zavrnjeno','gray'] };
    const [label, color] = badgeEntry(map, status);
    return `<span class="adm-badge adm-badge-${color}">${label}</span>`;
}

function fmtNum(n) {
    return new Intl.NumberFormat('sl-SI', { useGrouping: 'always' }).format(n);
}

function fmtPrice(eur) {
    if (!eur && eur !== 0) return '—';
    return new Intl.NumberFormat('sl-SI', { useGrouping: 'always', style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(eur);
}

function fmtMileage(km) {
    if (!km && km !== 0) return '—';
    return new Intl.NumberFormat('sl-SI', { useGrouping: 'always' }).format(km) + ' km';
}

function fmtDate(ts) {
    if (!ts) return '—';
    const d = ts?.toDate ? ts.toDate() : (ts?.seconds ? new Date(ts.seconds * 1000) : new Date(ts));
    if (isNaN(d)) return '—';
    return d.toLocaleDateString('sl-SI', { useGrouping: 'always', day: '2-digit', month: '2-digit', year: 'numeric' });
}


/** The browser and the database report common failures in English. */
function readable(message) {
    const text = String(message || '');
    if (/failed to fetch|networkerror|load failed/i.test(text)) return 'Ni povezave s strežnikom. Preverite internet in poskusite znova.';
    if (/permission denied|row-level security|jwt/i.test(text)) return 'Za to nimate pravic ali pa je prijava potekla. Prijavite se znova.';
    return text || 'Poskusite znova.';
}

function errBox(e) {
    return `<div class="adm-alert adm-alert-error" role="alert">Napaka: ${escHtml(readable(e?.message || e))}</div>`;
}

window.__adminNav = s => adminNavTo(s);

function showToast(msg, type = 'success') {
    document.querySelector('.adm-toast')?.remove();
    const el = document.createElement('div');
    el.className = `adm-toast adm-toast--${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.textContent = /^Napaka[^:]*: /.test(msg) ? msg.replace(/: ([\s\S]*)$/, (_, text) => ': ' + readable(text)) : readable(msg);
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('adm-toast--show'), 10);
    setTimeout(() => { el.classList.remove('adm-toast--show'); setTimeout(() => el.remove(), 300); }, type === 'error' ? 6000 : 3000);
}

function debounce(fn, delay) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), delay); };
}

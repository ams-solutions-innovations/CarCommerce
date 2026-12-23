// b2b-dashboard.js — Overview page for B2B users
import { mountB2BShell, roleLabel } from '../layouts/b2b-layout.js';
import { getB2BProfile, getRoles } from '../core/b2bContext.js';
import { PLATFORM } from '../config/platform.js';
import { t } from '../core/i18n.js';
import { getDashboardStats, getMyBusiness, listServices, profileChecklist, profileCompleteness } from '../services/b2bService.js';

export async function initB2bDashboardPage() {
    const main = mountB2BShell({ activeRoute: '/b2b', title: 'Pregled' });
    if (!main) return;

    const profile = getB2BProfile();
    const roles = getRoles();
    const navtika = PLATFORM.id === 'navtika';
    const inventoryName = navtika ? t('b2b_nav_inventory_navtika', 'Zaloga plovil') : t('b2b_nav_inventory', 'Zaloga vozil');
    const storageName = navtika ? t('b2b_nav_tire_hotel_navtika', 'Zimovanje / privez') : t('b2b_nav_tire_hotel', 'Hotel za gume');
    const serviceEntryName = navtika ? t('b2b_nav_service_entry_navtika', 'Vnos servisa') : t('b2b_nav_service_entry', 'VIN vnos servisa');

    main.innerHTML = `
        <div class="b2b-grid">
            <div id="profileBanner"></div>
            <div class="b2b-kpi-row">
                ${kpiCard('Nove rezervacije', '—', 'pending', 'calendar-check', '#2563eb')}
                ${kpiCard('Storitve', '—', 'services', 'tags', '#16a34a')}
                ${kpiCard('Prihodki (opravljeno)', '—', 'revenue', 'euro', '#0d9488')}
                ${roles.includes('dealer') ? kpiCard(inventoryName, '—', 'inventory', 'warehouse', '#f59e0b') : ''}
                ${kpiCard('Nova povpraševanja', '—', 'leads', 'inbox', '#ea580c')}
            </div>

            <section class="b2b-card">
                <h2 class="b2b-card-title"><i data-lucide="zap"></i> Hitra dejanja</h2>
                <div class="b2b-quick-actions">
                    <a href="/b2b/storitve" class="b2b-quick-btn"><i data-lucide="plus"></i> Dodaj storitev</a>
                    <a href="/novi-oglas" class="b2b-quick-btn"><i data-lucide="${navtika ? 'ship' : 'car'}"></i> Dodaj oglas</a>
                    ${roles.includes('dealer') && profile?.businessTier === 'verified' ? `<a href="/b2b/bulk-import" class="b2b-quick-btn"><i data-lucide="file-json"></i> Skupinski uvoz</a>` : ''}
                    <a href="/b2b/rezervacije?status=pending" class="b2b-quick-btn"><i data-lucide="calendar-check"></i> Odpri rezervacije</a>
                    <a href="/b2b/profil" class="b2b-quick-btn"><i data-lucide="edit"></i> Uredi javni profil</a>
                    ${roles.includes('dealer') ? `<a href="/b2b/zaloga" class="b2b-quick-btn"><i data-lucide="warehouse"></i> Upravljaj zalogo</a>` : ''}
                    ${roles.includes('vulcanizer') ? `<a href="/b2b/hotel-gum" class="b2b-quick-btn"><i data-lucide="circle-dot"></i> ${storageName}</a>` : ''}
                    ${roles.includes('mechanic') ? `<a href="/b2b/servis-vnos" class="b2b-quick-btn"><i data-lucide="clipboard-list"></i> ${serviceEntryName}</a>` : ''}
                </div>
            </section>

            <section class="b2b-card">
                <h2 class="b2b-card-title"><i data-lucide="info"></i> Status računa</h2>
                <ul class="b2b-info-list">
                    <li><strong>Ime podjetja:</strong> ${esc(profile?.companyDetails?.companyName || '—')}</li>
                    <li><strong>Davčna:</strong> ${esc(profile?.companyDetails?.taxId || '—')}</li>
                    <li><strong>Naslov:</strong> ${esc(profile?.companyDetails?.address || '—')}</li>
                    <li><strong>Dejavnosti:</strong> ${roles.length ? esc(roles.map(r => roleLabel(r)).join(', ')) : '—'}</li>
                    <li><strong>Status:</strong> ${profile?.businessTier === 'verified' ? '<span class="b2b-badge-ok">Verificirano</span>' : '<span class="b2b-badge-warn">V preverjanju</span>'}</li>
                </ul>
            </section>
        </div>
    `;

    if (window.lucide) window.lucide.createIcons();

    // Load stats
    try {
        const stats = await getDashboardStats();
        // A part that could not be loaded is null and must not look like a real zero.
        const { bookings, leads } = stats;
        if (bookings) {
            setKpi('pending', bookings.pending, `${bookings.total} skupaj`);
            setKpi('revenue', fmtEur(bookings.revenue), `${bookings.completed} zaključeno`);
        } else ['pending', 'revenue'].forEach(noData);
        if (leads) setKpi('leads', leads.new, `${leads.total} skupaj`);
        else noData('leads');
        for (const k of ['services', 'inventory']) {
            if (stats[k] == null) noData(k);
            else setKpi(k, stats[k], '');
        }
    } catch (err) {
        console.warn('[b2b-dashboard] stats failed', err);
        ['pending', 'services', 'revenue', 'inventory', 'leads'].forEach(noData);
    }

    // Nudge unfinished profiles towards the guided setup (/b2b/zacetek).
    try {
        const [biz, services] = await Promise.all([getMyBusiness(), listServices()]);
        const checklist = profileChecklist(biz, services.length);
        const pct = profileCompleteness(biz, services.length);
        const banner = document.getElementById('profileBanner');
        if (banner && pct < 100) {
            const missing = checklist.filter(i => !i.ok).map(i => i.label.replace(/ \(.*\)$/, '')).slice(0, 4).join(', ');
            banner.innerHTML = `
                <section class="b2b-card b2b-onboarding-banner">
                    <div class="b2b-onboarding-banner-body">
                        <h2 class="b2b-card-title"><i data-lucide="rocket"></i> Dokončajte javni profil — ${pct} %</h2>
                        <div class="b2b-progress"><div class="b2b-progress-fill" style="width:${pct}%"></div></div>
                        <p class="b2b-hint">Manjka še: ${esc(missing)}.</p>
                    </div>
                    <a href="/b2b/zacetek" class="btn b2b-btn-primary">${biz ? 'Nadaljuj nastavitev' : 'Začni nastavitev'}</a>
                </section>`;
            if (window.lucide) window.lucide.createIcons();
        }
    } catch (err) {
        console.warn('[b2b-dashboard] profile banner failed', err);
    }
}

function kpiCard(label, value, key, icon, color) {
    return `
        <div class="b2b-kpi" data-kpi="${key}">
            <div class="b2b-kpi-icon" style="background:${color}1a;color:${color};"><i data-lucide="${icon}"></i></div>
            <div class="b2b-kpi-body">
                <div class="b2b-kpi-label">${label}</div>
                <div class="b2b-kpi-value" data-kpi-value>${value}</div>
                <div class="b2b-kpi-sub" data-kpi-sub>&nbsp;</div>
            </div>
        </div>`;
}

function noData(key) { setKpi(key, '—', 'ni podatkov'); }

function setKpi(key, value, sub) {
    const card = document.querySelector(`[data-kpi="${key}"]`);
    if (!card) return;
    card.querySelector('[data-kpi-value]').textContent = value;
    card.querySelector('[data-kpi-sub]').textContent = sub || '';
}

function fmtEur(n) {
    return new Intl.NumberFormat('sl-SI', { useGrouping: 'always', style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n || 0);
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

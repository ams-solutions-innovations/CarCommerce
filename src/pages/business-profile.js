import { escHtml } from '../utils/escHtml.js';
import { navigateTo } from '../router.js';
import '../../css/business-profile.css';
import { loadBusiness, loadBusinessListings, loadReviews, canReview, saveReview, getTypeLabels } from '../services/businessService.js';
import { priceLabel } from '../services/bookingService.js';
import { openBusinessContact } from '../components/autohub/contact.js';
import { showToast } from '../utils/toast.js';
import { supabase } from '../lib/supabase.js';
import { fetchStatic } from '../core/staticFiles.js';
import { t, translatePage } from '../core/i18n.js';
import { failureText, mapError } from '../utils/errorMap.js';
import { renderError, renderLoading } from '../utils/uiState.js';
import { getBrandLogo, getBrandInitial, isBrandMonochrome } from '../data/brandLogos.js';
import { getBrandRgb } from '../data/brandColors.js';
import { countLabel, decimalLabel } from '../utils/countLabels.js';

// Each portal lists a dealer's stock with the filters and cards of its own results page.
const marine = import.meta.env.VITE_PLATFORM === 'navtika';
const loadResultsPage = marine
    ? () => Promise.all([import('./oglasi.navtika.js'), fetchStatic('views/oglasi.navtika.html').then(response => response.text())])
    : () => Promise.all([import('./oglasi.js')]);

// ── Helpers ──────────────────────────────────────────────────
function getStars(rating) {
    const full = Math.floor(rating);
    const half = rating % 1 >= 0.5;
    const empty = 5 - full - (half ? 1 : 0);
    return '★'.repeat(full) + (half ? '½' : '') + '☆'.repeat(empty);
}

const bookable = biz => biz.verified && biz.services.length > 0;
const bookingLink = (biz, service) => `/booking?businessId=${encodeURIComponent(biz.id)}${service ? `&service=${encodeURIComponent(service)}` : ''}`;
const telLink = phone => 'tel:' + phone.replace(/[^\d+]/g, '');

// ── Build Hero ────────────────────────────────────────────────
function buildHero(biz) {
    const coverImg = document.getElementById('bizCoverImg');
    if (coverImg) {
        if (biz.coverImage) {
            coverImg.src = biz.coverImage;
            coverImg.alt = '';
            coverImg.onerror = () => { coverImg.style.visibility = 'hidden'; };
        } else {
            // Hidden, not removed: the image gives the header its height.
            coverImg.style.visibility = 'hidden';
        }
    }
    const logoImg = document.getElementById('bizLogoImg');
    if (logoImg) {
        if (biz.logo) logoImg.src = biz.logo; else logoImg.style.display = 'none';
        logoImg.alt = '';
        logoImg.onerror = () => { logoImg.style.display = 'none'; };
    }
    document.getElementById('bizName').textContent = biz.name;
    renderRating(biz);

    // Badges
    const badges = [];
    // Type badges
    const labels = getTypeLabels(biz);
    const icons = { dealer: 'building-2', service: 'wrench', vulcanizer: 'circle', tuner: 'gauge', detailing: 'sparkles', carwash: 'droplets' };
    biz.businessTypes.forEach((type, i) => badges.push(`<span class="biz-badge ${type}"><i data-lucide="${icons[type]}"></i>${escHtml(labels[i])}</span>`));
    badges.push(biz.verified
        ? `<span class="biz-badge verified"><i data-lucide="badge-check"></i>Potrjeno podjetje</span>`
        : `<span class="biz-badge"><i data-lucide="clock"></i>Podjetje še ni potrjeno</span>`);
    if (biz.offersLeasing) badges.push(`<span class="biz-badge leasing"><i data-lucide="landmark"></i>Leasing</span>`);
    if (biz.offersTyreStorage) badges.push(`<span class="biz-badge tyre"><i data-lucide="circle"></i>Hramba gum</span>`);

    document.getElementById('bizBadges').innerHTML = badges.join('');

    // CTA buttons
    const actions = [`<button type="button" class="biz-cta-btn primary" id="bizContactBtn"><i data-lucide="mail"></i>Pošlji povpraševanje</button>`];
    if (biz.contact.phone) actions.push(`<a href="${escHtml(telLink(biz.contact.phone))}" class="biz-cta-btn outline"><i data-lucide="phone"></i>Pokliči</a>`);
    if (bookable(biz)) actions.push(`<a class="biz-cta-btn outline" id="bookingHeroBtn" href="${escHtml(bookingLink(biz))}"><i data-lucide="calendar"></i>Rezerviraj termin</a>`);
    document.getElementById('bizHeroActions').innerHTML = actions.join('');
    document.getElementById('bizContactBtn').addEventListener('click', () => openBusinessContact(biz));
}

function renderRating(biz) {
    document.getElementById('bizStars').textContent = biz.reviewCount ? getStars(biz.rating) : '';
    document.getElementById('bizRatingNum').textContent = biz.reviewCount ? decimalLabel(biz.rating) : '';
    document.getElementById('bizRatingCount').textContent = biz.reviewCount ? `(${countLabel(biz.reviewCount, 'reviews')})` : 'Ni še ocen';
}

// ── Helper to render brand tags with logos and colors ───────────
function renderBrandTag(b, isAuthorized = false) {
    const logoUrl = getBrandLogo(b);
    const rgb = getBrandRgb(b);
    const initial = getBrandInitial(b);
    const isAdaptive = isBrandMonochrome(b);
    const adaptiveClass = isAdaptive ? 'logo-adaptive' : '';
    const logoHtml = logoUrl
        ? `<img src="${escHtml(logoUrl)}" class="biz-brand-tag-logo ${adaptiveClass}" alt="" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='inline-flex';" /><span class="biz-brand-tag-badge" style="display:none;">${escHtml(initial)}</span>`
        : `<span class="biz-brand-tag-badge">${escHtml(initial)}</span>`;
    const authCls = isAuthorized ? ' authorized' : '';
    const authTitle = isAuthorized ? ' title="Pooblaščen"' : '';
    return `<span class="biz-brand-tag${authCls}" style="--brand-rgb: ${rgb};"${authTitle}>${logoHtml}<span>${escHtml(b)}</span></span>`;
}

// ── Build Info Bar ────────────────────────────────────────────
function buildInfoBar(biz) {
    const brands = [...new Set([...biz.authorizedBrands, ...biz.supportedBrands])];
    const brandsHtml = brands.length > 0
        ? `<div class="biz-brands-row">
            ${biz.authorizedBrands.map(b => renderBrandTag(b, true)).join('')}
            ${biz.supportedBrands.filter(b => !biz.authorizedBrands.includes(b)).map(b => renderBrandTag(b, false)).join('')}
           </div>`
        : '';

    const { address, phone, email } = biz.contact;
    const item = (icon, html) => `<div class="biz-info-item"><i data-lucide="${icon}"></i>${html}</div>`;
    document.getElementById('bizInfoBar').innerHTML = [
        address && item('map-pin', escHtml(address)),
        phone && item('phone', `<a href="${escHtml(telLink(phone))}">${escHtml(phone)}</a>`),
        email && item('mail', `<a href="mailto:${escHtml(email)}">${escHtml(email)}</a>`),
        biz.website && item('globe', `<a href="${escHtml(biz.website)}" target="_blank" rel="noopener nofollow">${escHtml(new URL(biz.website).hostname)}</a>`),
        brandsHtml && item('tag', brandsHtml),
    ].filter(Boolean).join('');
}

// ── Build Tabs ────────────────────────────────────────────────
function buildTabs(biz, listings) {
    const tabs = [];
    if (listings.length || biz.businessTypes.includes('dealer')) tabs.push({ id: 'oglasi', label: 'Oglasi', icon: 'car' });
    if (biz.services.length || !biz.businessTypes.includes('dealer')) {
        tabs.push({ id: 'storitve', label: 'Storitve', icon: 'wrench' });
    }
    tabs.push({ id: 'ocene', label: 'Ocene', icon: 'star' });
    tabs.push({ id: 'o-podjetju', label: 'O podjetju', icon: 'info' });

    const nav = document.getElementById('bizTabsNav');
    nav.innerHTML = tabs.map((tab, i) => `
        <button class="biz-tab-btn ${i === 0 ? 'active' : ''}" data-tab="${tab.id}" id="tabBtn-${tab.id}">
            <i data-lucide="${tab.icon}"></i>${tab.label}
        </button>
    `).join('');

    // Show first tab
    const wanted = location.hash.slice(1);
    showTab(tabs.some(tab => tab.id === wanted) ? wanted : tabs[0].id);

    // Bind tab clicks
    nav.querySelectorAll('.biz-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => showTab(btn.getAttribute('data-tab')));
    });
}

function showTab(tabId) {
    document.querySelectorAll('.biz-tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.biz-tab-btn').forEach(btn => btn.classList.remove('active'));

    const content = document.getElementById(`tab-${tabId}`);
    const btn = document.querySelector(`.biz-tab-btn[data-tab="${tabId}"]`);
    if (content) content.classList.add('active');
    if (btn) btn.classList.add('active');

    if (window.lucide) window.lucide.createIcons();
}

// ── Build Listings Tab ────────────────────────────────────────
async function buildListingsTab(listings, resultsPage) {
    const tab = document.getElementById('tab-oglasi');
    if (!listings.length) {
        tab.innerHTML = `<div class="biz-empty">${escHtml(t('biz_no_listings', 'Ta prodajalec nima aktivnih oglasov.'))}</div>`;
        return;
    }
    if (marine) renderLoading(tab); // this view holds the filters for cars
    try {
        const [page, view] = await resultsPage;
        if (!tab.isConnected) return;
        if (!marine) { page.initBusinessListingsFilters(listings); return; }
        document.getElementById('legendOverlay').remove(); // the boat results bring their own
        tab.innerHTML = view;
        translatePage(tab);
        page.initNavtikaOglasiPage(listings);
    } catch (failure) {
        console.error('[BusinessProfile] listings', failure);
        if (tab.isConnected) renderError(tab, { mapped: mapError(failure), onRetry: () => window.location.reload() });
    }
}

// ── Build Services Tab ────────────────────────────────────────
function buildServicesTab(biz) {
    const grid = document.getElementById('bizServicesGrid');
    if (!biz.services.length) grid.innerHTML = '<div class="biz-empty" style="grid-column:1/-1;">Storitve niso navedene.</div>';
    else grid.innerHTML = biz.services.map(s => `
        <div class="biz-service-card">
            <div class="biz-service-icon"><i data-lucide="${escHtml(s.icon || 'wrench')}"></i></div>
            <div class="biz-service-name">${escHtml(s.name)}</div>
            ${s.description ? `<div>${escHtml(s.description)}</div>` : ''}
            <div class="biz-service-price">${escHtml(priceLabel(s))}</div>
            ${bookable(biz) ? `<a class="biz-service-cta" href="${escHtml(bookingLink(biz, s.id))}">Rezerviraj →</a>` : ''}
        </div>`).join('');
    const banner = document.getElementById('bizBookingBanner');
    if (banner && !bookable(biz)) banner.style.display = 'none';
    document.getElementById('bizBookingBtn')?.addEventListener('click', () => navigateTo(bookingLink(biz)));
}

// ── Build Reviews Tab ─────────────────────────────────────────
function buildReviewsTab(biz, reviews, user, mayReview) {
    const summary = document.getElementById('bizReviewsSummary');
    const list = document.getElementById('bizReviewsList');
    summary.style.display = reviews.length ? '' : 'none';
    summary.innerHTML = reviews.length ? `
        <div class="biz-reviews-big-rating">
            <div class="biz-rating-big">${decimalLabel(biz.rating)}</div>
            <div class="biz-rating-stars-big">${getStars(biz.rating)}</div>
            <div class="biz-rating-total">${countLabel(biz.reviewCount, 'reviews')}</div>
        </div>
        <div class="biz-rating-bars">
            ${[5, 4, 3, 2, 1].map(stars => {
                const pct = Math.round(100 * reviews.filter(r => r.rating === stars).length / reviews.length);
                return `
                <div class="biz-rating-bar-row">
                    <span style="min-width:12px;">${stars}</span>
                    <i data-lucide="star" style="width:11px;height:11px;color:#f59e0b;"></i>
                    <div class="biz-rating-bar-bg"><div class="biz-rating-bar-fill" style="width:${pct}%;"></div></div>
                    <span style="min-width:30px;">${pct}%</span>
                </div>`;
            }).join('')}
        </div>` : '';

    const form = mayReview && !reviews.some(r => r.author_id === user.id) ? `
        <form class="biz-review-card" id="bizReviewForm">
            <h3>Ocenite podjetje</h3>
            <label class="ah-form-field">Ocena
                <select name="rating" required><option value="">Izberite</option>${[5, 4, 3, 2, 1].map(n => `<option value="${n}">${n} – ${['slabo', 'zadostno', 'dobro', 'prav dobro', 'odlično'][n - 1]}</option>`).join('')}</select></label>
            <label class="ah-form-field">Mnenje (neobvezno)<textarea name="comment" rows="3" maxlength="2000"></textarea></label>
            <p role="alert" hidden></p>
            <button type="submit" class="biz-cta-btn primary">Objavi oceno</button>
        </form>` : '';
    list.innerHTML = form + (reviews.map(r => `
        <div class="biz-review-card">
            <div class="biz-review-header">
                <div>
                    <div class="biz-review-author">Stranka z zaključeno rezervacijo</div>
                    <div class="biz-review-stars">${getStars(r.rating)}</div>
                    <div class="biz-review-date">${new Date(r.created_at).toLocaleDateString('sl-SI')}</div>
                </div>
            </div>
            ${r.comment ? `<div class="biz-review-text">${escHtml(r.comment)}</div>` : ''}
        </div>`).join('') || '<div class="biz-empty">Podjetje še nima ocen. Oceno lahko odda stranka po zaključeni rezervaciji.</div>');

    document.getElementById('bizReviewForm')?.addEventListener('submit', async event => {
        event.preventDefault();
        const values = new FormData(event.target);
        const button = event.target.querySelector('button');
        const alert = event.target.querySelector('[role="alert"]');
        button.disabled = true;
        alert.hidden = true;
        try {
            await saveReview(biz.id, user.id, Number(values.get('rating')), String(values.get('comment')).trim());
            const [fresh, updated] = await Promise.all([loadBusiness(biz.id), loadReviews(biz.id)]);
            renderRating(fresh);
            buildReviewsTab(fresh, updated, user, mayReview);
            if (window.lucide) window.lucide.createIcons();
            showToast('Hvala, ocena je objavljena.');
        } catch (error) {
            alert.textContent = failureText(error);
            alert.hidden = false;
            button.disabled = false;
        }
    });
}

// ── Build About Tab ───────────────────────────────────────────
function buildAboutTab(biz) {
    const container = document.getElementById('bizAboutContent');
    if (!container) return;

    const section = (icon, title, html) => `<div class="biz-about-section"><h3><i data-lucide="${icon}"></i>${title}</h3>${html}</div>`;
    const days = { monday: 'Ponedeljek', tuesday: 'Torek', wednesday: 'Sreda', thursday: 'Četrtek', friday: 'Petek', saturday: 'Sobota', sunday: 'Nedelja' };
    const hours = Object.entries(days).filter(([key]) => biz.workingHours[key]);
    const { address, phone, email } = biz.contact;
    const contact = [
        address && `<strong>Naslov:</strong> ${escHtml(address)}`,
        phone && `<strong>Telefon:</strong> <a href="${escHtml(telLink(phone))}">${escHtml(phone)}</a>`,
        email && `<strong>E-pošta:</strong> <a href="mailto:${escHtml(email)}">${escHtml(email)}</a>`,
        ...Object.entries(biz.social).map(([name, url]) => `<a href="${escHtml(url)}" target="_blank" rel="noopener nofollow">${escHtml(name[0].toUpperCase() + name.slice(1))}</a>`),
    ].filter(Boolean);
    container.innerHTML = [
        (biz.tagline || biz.description) && section('info', 'O podjetju', `${biz.tagline ? `<p class="biz-about-text"><strong>${escHtml(biz.tagline)}</strong></p>` : ''}<p class="biz-about-text">${escHtml(biz.description)}</p>`),
        biz.certifications.length && section('award', 'Certifikati', `<p class="biz-about-text">${biz.certifications.map(escHtml).join(', ')}</p>`),
        hours.length && section('clock', 'Delovni čas', `<p class="biz-about-text">${hours.map(([key, label]) => `<strong>${label}:</strong> ${escHtml(biz.workingHours[key])}`).join('<br>')}</p>`),
        biz.gallery.length && section('image', 'Galerija', `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:.6rem">${biz.gallery.map(url => `<img src="${escHtml(url)}" alt="" loading="lazy" style="width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:.6rem">`).join('')}</div>`),
        contact.length && section('map-pin', 'Kontakt & lokacija', `<p class="biz-about-text">${contact.join('<br>')}</p>`),
    ].filter(Boolean).join('') || '<div class="biz-empty">Podjetje še ni dodalo opisa.</div>';
}

// ── Page Init ─────────────────────────────────────────────────
export async function initBusinessProfilePage() {
    const loading = document.getElementById('bizProfileLoading');
    const error = document.getElementById('bizProfileError');
    const content = document.getElementById('bizProfileContent');
    const id = new URLSearchParams(location.search).get('id');
    const resultsPage = loadResultsPage();
    resultsPage.catch(() => {}); // the tab with the listings reports it

    let biz, listings = [], reviews = [], user = null, mayReview = false;
    try {
        biz = await loadBusiness(id);
        if (biz && !biz.isSample) {
            user = (await supabase.auth.getSession()).data.session?.user || null;
            [listings, reviews, mayReview] = await Promise.all([loadBusinessListings(biz), loadReviews(biz.id), canReview(biz, user?.id)]);
        }
    } catch (failure) {
        console.error('[BusinessProfile]', failure);
        if (!loading.isConnected) return;
        loading.setAttribute('role', 'alert');
        loading.textContent = 'Profila trenutno ni mogoče naložiti. Osvežite stran.';
        return;
    }
    if (!loading.isConnected) return;
    loading.style.display = 'none';
    if (!biz) { error.style.display = 'block'; return; }
    content.style.display = 'block';

    if (biz.isSample) {
        content.innerHTML = '<section class="ah-container"><h1></h1><p role="note">Vzorčno podjetje. Kontakt, ocene in naročanje niso na voljo.</p><a href="/zemljevid">Nazaj na zemljevid</a></section>';
        content.querySelector('h1').textContent = biz.name;
        return;
    }
    buildHero(biz);
    buildInfoBar(biz);
    void buildListingsTab(listings, resultsPage);
    buildServicesTab(biz);
    buildReviewsTab(biz, reviews, user, mayReview);
    buildAboutTab(biz);
    buildTabs(biz, listings);
    if (window.lucide) window.lucide.createIcons();
}

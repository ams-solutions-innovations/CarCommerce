import { NO_PHOTO, fuelLabel, getChargingDetails } from '../../utils/listingUtils.js';
import { bodyTypeLabel, choiceLabel, conditionLabel, driveLabel, isVehicle, itemFacts, monthLabel, originLabel, ownersLabel, priceLabel, priceTerms, priceUnit, sameKind, sellerLabel, usageLabel } from '../../utils/listingFacts.js';
import { countLabel, decimalLabel } from '../../utils/countLabels.js';
import { askingPrice, coverFirst, isBusinessListing, vehicleName } from '../../lib/listingDisplay.js';
import { isPhone } from '../../utils/viewport.js';
import { attachTabGlider } from '../../utils/tabGlider.js';
// ═══════════════════════════════════════════════════════════════════════════════
// AutoHub Listing Detail View — 1:1 Implementation of 04 Oglas.dc.html
// ═══════════════════════════════════════════════════════════════════════════════

import { escHtml } from '../../utils/escHtml.js';
import { getCurrentLang, t } from '../../core/i18n.js';
import { openSellerContact } from './contact.js';
import { add3dButton } from './listing3d.js';
import { formatPrice } from '../../services/listingService.js';
import { getBrandRgb } from '../../data/brandColors.js';
import { getBrandLogo, isBrandMonochrome } from '../../data/brandLogos.js';
import { getVehicleRating } from '../../utils/valuationScore.js';
import { EQUIPMENT_GROUPS } from '../../data/equipment.js';
import { TOW_BARS } from '../../data/listingCategories.js';
import { navigateTo } from '../../router.js';
import { COUNTRIES } from '../../data/locationData.js';
import { createGalleryPhotoTransition } from '../../utils/galleryPhotoTransition.js';

// SVG symbol definitions matching 04 Oglas.dc.html
const SVG_DEFS = `
<svg width="0" height="0" style="position:absolute;overflow:hidden" aria-hidden="true" focusable="false">
<defs>
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7.5"></circle><path d="m20.5 20.5-4-4"></path></symbol>
<symbol id="i-heart" viewBox="0 0 24 24"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"></path></symbol>
<symbol id="i-pin" viewBox="0 0 24 24"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"></path><circle cx="12" cy="10" r="3"></circle></symbol>
<symbol id="i-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"></path></symbol>
<symbol id="i-right" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"></path></symbol>
<symbol id="i-left" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"></path></symbol>
<symbol id="i-cal" viewBox="0 0 24 24"><path d="M8 2v4M16 2v4"></path><rect width="18" height="18" x="3" y="4" rx="2"></rect><path d="M3 10h18"></path></symbol>
<symbol id="i-gauge" viewBox="0 0 24 24"><path d="m12 14 4-4"></path><path d="M3.34 19a10 10 0 1 1 17.32 0"></path></symbol>
<symbol id="i-zap" viewBox="0 0 24 24"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"></path></symbol>
<symbol id="i-fuel" viewBox="0 0 24 24"><path d="M3 22h12M4 9h10"></path><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"></path><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2 2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"></path></symbol>
<symbol id="i-gear" viewBox="0 0 24 24"><circle cx="6" cy="5.5" r="2"></circle><circle cx="18" cy="5.5" r="2"></circle><circle cx="6" cy="18.5" r="2"></circle><circle cx="18" cy="18.5" r="2"></circle><path d="M6 7.5v9M18 7.5v9M6 12h12"></path></symbol>
<symbol id="i-cog" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"></circle><circle cx="12" cy="12" r="7"></circle><path d="M12 2v3M12 19v3M2 12h3M19 12h3"></path></symbol>
<symbol id="i-wheel" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><circle cx="12" cy="12" r="2.5"></circle><path d="M12 3v6.5M5 16.5l5.2-3M19 16.5l-5.2-3"></path></symbol>
<symbol id="i-box" viewBox="0 0 24 24"><path d="M21 8 12 3 3 8v8l9 5 9-5z"></path><path d="m3 8 9 5 9-5M12 13v8"></path></symbol>
<symbol id="i-usercheck" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="m16 11 2 2 4-4"></path></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"></path></symbol>
<symbol id="i-shield" viewBox="0 0 24 24"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path><path d="m9 12 2 2 4-4"></path></symbol>
<symbol id="i-verified" viewBox="0 0 24 24"><path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"></path><path d="m9 12 2 2 4-4"></path></symbol>
<symbol id="i-trend" viewBox="0 0 24 24"><path d="M22 17 13.5 8.5 8.5 13.5 2 7"></path><path d="M16 17h6v-6"></path></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path></symbol>
<symbol id="i-camera" viewBox="0 0 24 24"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"></path><circle cx="12" cy="13" r="3"></circle></symbol>
<symbol id="i-scale" viewBox="0 0 24 24"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"></path><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"></path><path d="M7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"></path></symbol>
<symbol id="i-phone" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"></path></symbol>
<symbol id="i-msg" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></symbol>
<symbol id="i-share" viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"></path></symbol>
<symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path><circle cx="12" cy="12" r="3"></circle></symbol>
<symbol id="i-expand" viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"></path></symbol>
<symbol id="i-flag" viewBox="0 0 24 24"><path d="M4 22V4a1 1 0 0 1 1-1h13l-2 5 2 5H5"></path></symbol>
<symbol id="i-wrench" viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"></path></symbol>
<symbol id="i-repeat" viewBox="0 0 24 24"><path d="m17 2 4 4-4 4"></path><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"></path><path d="M21 13v1a4 4 0 0 1-4 4H3"></path></symbol>
<symbol id="i-banknote" viewBox="0 0 24 24"><rect width="20" height="12" x="2" y="6" rx="2"></rect><circle cx="12" cy="12" r="2"></circle><path d="M6 12h.01M18 12h.01"></path></symbol>
<symbol id="i-star" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></symbol>
<symbol id="i-folder" viewBox="0 0 24 24"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"></path></symbol>
<symbol id="i-car" viewBox="0 0 24 24"><path d="M5 17H3v-5l2-5h14l2 5v5h-2"></path><circle cx="7.5" cy="17" r="2"></circle><circle cx="16.5" cy="17" r="2"></circle><path d="M9.5 17h5"></path></symbol>
<symbol id="i-palette" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><circle cx="9" cy="10" r="1"></circle><circle cx="14" cy="9" r="1"></circle><circle cx="15" cy="14" r="1"></circle></symbol>
<symbol id="i-door" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"></rect><circle cx="15" cy="12" r="1"></circle></symbol>
<symbol id="i-leaf" viewBox="0 0 24 24"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"></path><path d="M2 21c0-3 1.85-5.36 5.08-6"></path></symbol>
</defs>
</svg>
`;

const DAY_LABELS = [['mon', 'Pon'], ['tue', 'Tor'], ['wed', 'Sre'], ['thu', 'Čet'], ['fri', 'Pet'], ['sat', 'Sob'], ['sun', 'Ned']];

/** Formats a { mon: {from,to}|null, … } map as grouped "Pon–pet 08:00–18:00" lines (escaped HTML). */
function formatWorkingHours(hours) {
    if (!hours || typeof hours !== 'object') return '';
    const groups = [];
    DAY_LABELS.forEach(([key, label], dayIndex) => {
        const day = hours[key];
        if (!day || !day.from || !day.to) return;
        const range = `${day.from}–${day.to}`;
        const last = groups[groups.length - 1];
        if (last && last.range === range && last.end === dayIndex - 1) {
            last.end = dayIndex;
            last.endLabel = label;
        } else {
            groups.push({ range, startLabel: label, endLabel: label, end: dayIndex });
        }
    });
    return groups
        .map(g => `${escHtml(g.startLabel === g.endLabel ? g.startLabel : `${g.startLabel}–${g.endLabel.toLowerCase()}`)} ${escHtml(g.range)}`)
        .join('<br>');
}

/**
 * Fullscreen gallery. Swipe left/right to change photo, swipe down or Esc to close,
 * pinch-zoom is left to the browser (`touch-action: pinch-zoom` on the image).
 */
export function openGalleryLightbox(images, startIndex = 0, label = '') {
    if (!Array.isArray(images) || !images.length) return;
    let index = Math.min(Math.max(0, startIndex), images.length - 1);
    const opener = document.activeElement;
    const box = document.createElement('div');
    box.className = 'ah-lightbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', label || 'Galerija');
    const chevron = d => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
    box.innerHTML = `
        <div class="ah-lightbox-top">
            <span class="ah-lightbox-count" aria-live="polite"></span>
            <button type="button" class="ah-lightbox-close" aria-label="Zapri">${chevron('M6 6l12 12M18 6 6 18')}</button>
        </div>
        <div class="ah-lightbox-stage"><img class="ah-lightbox-img" alt=""></div>
        ${images.length > 1 ? `<button type="button" class="ah-lightbox-nav prev" aria-label="Prejšnja fotografija">${chevron('m15 18-6-6 6-6')}</button>
        <button type="button" class="ah-lightbox-nav next" aria-label="Naslednja fotografija">${chevron('m9 18 6-6-6-6')}</button>` : ''}`;
    const img = box.querySelector('.ah-lightbox-img');
    const count = box.querySelector('.ah-lightbox-count');
    const stage = box.querySelector('.ah-lightbox-stage');
    const showPhoto = createGalleryPhotoTransition(img);
    const show = (next) => {
        index = (next + images.length) % images.length;
        showPhoto(images[index], `${label} — ${index + 1}`);
        count.textContent = `${index + 1} / ${images.length}`;
        const ahead = new Image();
        ahead.src = images[(index + 1) % images.length];
    };
    const close = () => {
        document.removeEventListener('keydown', onKey, true);
        document.removeEventListener('routeChanged', close);
        document.body.classList.remove('ah-lightbox-open');
        box.remove();
        if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
    function onKey(event) {
        if (event.key === 'Escape') { event.preventDefault(); close(); }
        else if (event.key === 'ArrowLeft') show(index - 1);
        else if (event.key === 'ArrowRight') show(index + 1);
        else if (event.key === 'Tab') {
            const focusables = [...box.querySelectorAll('button')];
            if (!focusables.length) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
    }
    let startX = 0, startY = 0, tracking = false;
    stage.addEventListener('touchstart', (event) => {
        if (event.touches.length !== 1) { tracking = false; img.style.transform = ''; return; }
        tracking = true;
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
        img.style.transition = 'none';
    }, { passive: true });
    stage.addEventListener('touchmove', (event) => {
        if (!tracking || event.touches.length !== 1) return;
        const dy = event.touches[0].clientY - startY;
        const dx = event.touches[0].clientX - startX;
        if (dy > 0 && Math.abs(dy) > Math.abs(dx)) img.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    stage.addEventListener('touchcancel', () => {
        tracking = false;
        img.style.transform = '';
    });
    stage.addEventListener('touchend', (event) => {
        if (!tracking) return;
        tracking = false;
        const dx = event.changedTouches[0].clientX - startX;
        const dy = event.changedTouches[0].clientY - startY;
        img.style.transition = 'transform .2s ease';
        img.style.transform = '';
        if (dy > 90 && Math.abs(dy) > Math.abs(dx)) close();
        else if (images.length > 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
            event.preventDefault();
            show(dx < 0 ? index + 1 : index - 1);
        }
    });
    box.querySelector('.ah-lightbox-close').addEventListener('click', close);
    box.querySelector('.ah-lightbox-nav.prev')?.addEventListener('click', () => show(index - 1));
    box.querySelector('.ah-lightbox-nav.next')?.addEventListener('click', () => show(index + 1));
    stage.addEventListener('click', (event) => { if (event.target === stage) close(); });
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('routeChanged', close);
    document.body.classList.add('ah-lightbox-open');
    document.body.appendChild(box);
    show(index);
    box.querySelector('.ah-lightbox-close').focus({ preventScroll: true });
}


/**
 * Main renderer for AutoHub vehicle detail page
 */
export function renderAutoHubListing(page, listing, allListings = [], extraFacts = []) {
    page.classList.add('ah-listing-detail');
    document.body.classList.add('ah-listing-detail-page');
    document.addEventListener('routeChanged', () => document.body.classList.remove('ah-listing-detail-page'), { once: true });

    const l = listing;
    const returnTo = new URLSearchParams(window.location.search).get('from');
    const searchHref = returnTo === '/oglasi' || returnTo?.startsWith('/oglasi?')
        ? returnTo : `/oglasi?cat=${encodeURIComponent(l.category || 'avto')}`;
    const fmtNum = n => new Intl.NumberFormat('sl-SI', { useGrouping: 'always' }).format(n);
    const make = l.make || l.brand || '';
    const model = l.model || '';
    const variant = l.variant || l.data?.variant || '';
    const brandTitle = (!isVehicle(l) && l.title) || vehicleName({ make, model }) || t('vehicle', 'Vozilo');
    const brandRgb = getBrandRgb(make);
    const brandLogo = getBrandLogo(make);

    // Pricing & discounts
    const currentPrice = askingPrice(l);
    const originalPrice = Number(l.priceEur || l.priceRaw || l.price || currentPrice);
    const hasDiscount = Boolean(currentPrice && l.salePriceEur && l.salePriceEur < originalPrice);
    const discountPct = hasDiscount ? Math.round((1 - l.salePriceEur / originalPrice) * 100) : 0;
    const priceFormatted = formatPrice(currentPrice, l.callForPrice);
    const terms = priceTerms(l);
    const origPriceFormatted = fmtNum(originalPrice) + ' €';

    // Rows without a publishing date carry 0; sample listings carry none.
    const postedAt = l.createdAt?.toMillis?.() || Date.parse(l.createdAt) || 0;
    const posted = postedAt ? t('lp_posted_on', 'Objavljeno {date}').replace('{date}',
        new Date(postedAt).toLocaleDateString(getCurrentLang() === 'en' ? 'en-GB' : 'sl-SI', { day: 'numeric', month: 'short', year: 'numeric' })) : '';
    const metaText = [l.year ? String(l.year) : '', posted].filter(Boolean).join(' · ');

    // Condition
    const condition = conditionLabel(l);

    // Images
    const exterior = coverFirst(l);
    const interior = Array.isArray(l.images?.interior) ? l.images.interior : [];
    const allImages = exterior.length > 0 ? exterior : (interior.length > 0 ? interior : [NO_PHOTO]);
    const firstImg = allImages[0];

    // Contacts (real data only)
    const phone = l.contact?.showPhone === true ? (l.contact.phone || l.dealerDetails?.phone || l.phone || '') : '';
    const cleanPhone = String(phone).replace(/[^\d+]/g, '');

    // Rating / valuation (only when comparables exist)
    const rating = getVehicleRating(l, allListings);
    const delta = rating ? rating.deltaPercent : null;
    const valBadge = rating ? (delta <= -8 ? 'Odlična vrednost' : delta <= 0 ? 'Ugodna cena' : 'Tržna cena') : '';
    const valBadgeBg = delta !== null && delta <= -8 ? '#d9f2ee' : '#e6eefc';
    const valBadgeColor = delta !== null && delta <= -8 ? '#0b5c53' : '#1d4ed8';
    const gaugePos = delta !== null ? Math.max(10, Math.min(90, Math.round(50 + delta * 2))) : 50;
    const priceNote = [hasDiscount ? `−${discountPct} %` : '', valBadge].filter(Boolean).join(' · ');

    // Key facts — only those that have a value
    const kwVal = Number(l.powerKw || l.power || 0);
    const hpVal = Math.round(kwVal * 1.35962);
    const dispCc = Number(l.engineCc || l.displacement || 0);
    const usage = usageLabel(l);
    const stated = ([, , value]) => value !== '' && value !== 0 && value != null;
    const facts = (isVehicle(l) ? [
        ['i-gauge', usage.endsWith(' h') ? 'Obratovalne ure' : 'Prevoženi km', usage],
        ['i-zap', 'Moč motorja', kwVal ? `${kwVal} kW (${hpVal}\u00a0KM)` : ''],
        ['i-fuel', 'Gorivo', fuelLabel(l.fuel)],
        ['i-cal', 'Prva registracija', monthLabel(l.firstRegistration || l.registrationDate)],
        ['i-gear', 'Menjalnik', l.transmission],
        ['i-cog', 'Oblika motorja', l.engineConfig || l.engineLayout || l.engineType],
        ['i-usercheck', 'Prejšnji lastniki', ownersLabel(l)],
        ['i-wheel', 'Pogon', driveLabel(l)],
        ['i-box', 'Prostornina', dispCc ? `${fmtNum(dispCc)} cm³` : '']
    ] : itemFacts(l).map(([label, value]) => ['i-check', label, value])).filter(stated);
    const specCatMap = { avto: 'Avtomobil', moto: 'Motorno kolo', motor: 'Motorno kolo', gospodarska: 'Gospodarsko vozilo', mehanizacija: 'Mehanizacija', 'prosti-cas': 'Prosti čas' };
    const fmtSpecVal = v => {
        const s = String(v || '').trim();
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    };
    const paint = { metallic: t('cl_paint_metallic', 'Kovinska'), pearl: t('cl_paint_pearl', 'Biserna'), matte: t('cl_paint_matte', 'Mat') }[l.colorType];
    const litres = value => Number(value) > 0 ? `${decimalLabel(value)} l/100 km` : '';
    const charging = getChargingDetails(l);
    const chargePower = [charging.acKw && `AC ${fmtNum(charging.acKw)} kW`, charging.dcKw && `DC ${fmtNum(charging.dcKw)} kW`].filter(Boolean).join(', ');
    const detailSpecs = [
        ['i-folder', isVehicle(l) ? 'Kategorija' : 'Za vozilo', l.category ? (specCatMap[String(l.category).toLowerCase()] || fmtSpecVal(l.category)) : ''],
        ['i-car', 'Karoserija', bodyTypeLabel(l.bodyType)],
        ['i-car', 'Linija opreme', l.linija],
        ['i-palette', 'Barva', l.color ? [fmtSpecVal(l.color), paint?.toLowerCase()].filter(Boolean).join(', ') : ''],
        ['i-door', 'Število vrat', l.doorsCount || l.doors],
        ['i-usercheck', 'Število sedežev', l.seatsCount || l.seats],
        ['i-fuel', 'Poraba (kombinirana)', litres(l.fuelL100kmCombined || l.fuelL100km)],
        ['i-fuel', 'Poraba (mesto)', litres(l.fuelL100kmCity)],
        ['i-fuel', 'Poraba (avtocesta)', litres(l.fuelL100kmHighway)],
        ['i-zap', 'Poraba elektrike', Number(l.consumptionKwh100) > 0 ? `${decimalLabel(l.consumptionKwh100)} kWh/100 km` : ''],
        ['i-zap', 'Električni doseg', charging.rangeKm ? `${fmtNum(charging.rangeKm)} km` : ''],
        ['i-zap', 'Kapaciteta baterije', l.batteryKwh ? `${fmtNum(l.batteryKwh)} kWh` : ''],
        ['i-zap', 'Zdravje baterije', l.batteryHealth ? `${fmtNum(l.batteryHealth)} %` : ''],
        ['i-zap', 'Moč polnjenja', chargePower],
        ['i-clock', 'Čas polnjenja 10–80 %', charging.timeMinutes ? `${fmtNum(charging.timeMinutes)} min` : ''],
        ['i-zap', 'Polnilni priključki', charging.connectors.join(', ')],
        ['i-leaf', 'Emisijski razred', l.emissionClass],
        ['i-leaf', 'Izpust CO₂', l.co2 ? `${fmtNum(l.co2)} g/km` : ''],
        ['i-box', 'Nosilnost vleke', l.towingKg ? `${fmtNum(l.towingKg)} kg` : ''],
        ['i-box', 'Vlečna kljuka', choiceLabel(TOW_BARS, l.trailerCoupling)],
        ['i-check', 'Primerno za izpit A2', l.a2Eligible === true ? t('cl_val_yes', 'Da') : ''],
        ...extraFacts.map(([label, value]) => ['i-check', escHtml(label), value]),
        ['i-box', 'VIN številka', l.vin],
        ['i-pin', 'Poreklo', originLabel(l)]
    ].filter(stated);

    // Equipment — real values grouped like the create-listing form
    const ownEquipment = new Set(Array.isArray(l.equipment) ? l.equipment : []);
    const equipmentGroups = EQUIPMENT_GROUPS
        .map(group => ({ id: group.id, label: t(group.label, group.id), items: group.items.filter(item => ownEquipment.has(item.value)).map(item => t(item.label, item.value)) }))
        .filter(group => group.items.length);
    const customEquipment = (Array.isArray(l.customEquipment) ? l.customEquipment : []).map(item => item?.value || item).filter(Boolean);
    const standardCount = equipmentGroups.reduce((sum, group) => sum + group.items.length, 0);

    // Seller (real data only)
    const dealer = l.dealerDetails || null;
    const sellerRaw = typeof l.seller === 'object' ? (l.seller?.name || l.seller?.companyName) : l.seller;
    const sellerName = dealer?.companyName || dealer?.name || sellerRaw || l.contact?.name || sellerLabel(l);
    const sellerMonogram = sellerName.split(' ').map(s => s[0]).slice(0, 2).join('').toUpperCase() || 'AH';
    const location = l.location;
    const area = typeof location === 'string' ? location : location?.city || location?.region;
    const country = COUNTRIES.find(({ code }) => code === location?.country)?.label || location?.country;
    const sellerAddress = dealer?.address || [area, country].filter(Boolean).join(', ');
    const sellerHours = dealer?.hours || formatWorkingHours(dealer?.workingHours) || formatWorkingHours(l.businessHours);
    const sellerServices = Array.isArray(dealer?.services) ? dealer.services.filter(Boolean) : [];
    const sellerTag = isBusinessListing(l) ? t('company', 'Podjetje') : '';

    // TCO breakdown (estimate derived from price; shown only with a price and never for rentals)
    const isRental = l.listingType === 'rental' || Boolean(l.isRental);
    const showTco = currentPrice > 0 && kwVal > 0 && !isRental;
    const monthlyTotal = Math.round(currentPrice * 0.0195);
    const depVal = Math.round(monthlyTotal * 0.62);
    const fuelCostVal = Math.round(monthlyTotal * 0.21);
    const insVal = Math.round(monthlyTotal * 0.09);
    const maintVal = monthlyTotal - depVal - fuelCostVal - insVal;

    // Breadcrumb category label follows the listing category
    const catKey = String(l.category || 'avto').toLowerCase();
    const catLabels = { avto: 'Avtomobili', moto: 'Motorna kolesa', motor: 'Motorna kolesa', gospodarska: 'Gospodarska vozila', mehanizacija: 'Mehanizacija', 'prosti-cas': 'Prosti čas' };
    const catLabel = catLabels[catKey] || 'Avtomobili';

    // Gallery thumbnails
    const thumbsHtml = allImages.slice(0, 6).map((img, i) => `
        <div class="lp-thumb ${i === 0 ? 'active' : ''}" data-idx="${i}">
            <img src="${escHtml(img)}" alt="Foto ${i + 1}" loading="lazy">
            ${i === 5 && allImages.length > 6 ? `<span class="lp-thumb-more">+${allImages.length - 6}</span>` : ''}
        </div>
    `).join('');

    const icoFact = (sym, label, value) => `<div class="fact"><span class="ic"><svg class="i" style="width:22px;height:22px"><use href="#${sym}"></use></svg></span><div><div class="k">${label}</div><div class="v num">${escHtml(String(value))}</div></div></div>`;
    const eqChip = (label, cls = '', sym = 'i-check') => `<span class="eq ${cls}"><svg class="i"><use href="#${sym}"></use></svg>${escHtml(label)}</span>`;
    const eqLabel = text => `<div style="font-size:12px;font-weight:700;letter-spacing:.08em;color:var(--ah-muted);margin-bottom:10px">${escHtml(String(text).toUpperCase())}</div>`;

    const hasKeyBox = facts.length > 0;
    const hasDescription = Boolean(l.description);
    const showTabs = {
        pregled: true,
        podatki: hasKeyBox || hasDescription,
        'ocena-cene': Boolean(rating),
        oprema: standardCount + customEquipment.length > 0,
        stroski: showTco,
        prodajalec: true
    };
    const tabsHtml = [['pregled', 'Pregled'], ['podatki', 'Podatki'], ['ocena-cene', 'Ocena cene'], ['oprema', 'Oprema'], ['stroski', 'Stroški'], ['prodajalec', 'Prodajalec']]
        .filter(([id]) => showTabs[id])
        .map(([id, text], index) => `<a href="#${id}" class="tab${index === 0 ? ' on' : ''}">${text}</a>`).join('');

    // Full page DOM
    page.innerHTML = `
        ${SVG_DEFS}

        <div class="lp-container">

            <!-- Breadcrumbs -->
            <nav class="lp-breadcrumb" aria-label="Pot">
                <a href="/">Domov</a>
                <svg class="i" style="width:14px;height:14px"><use href="#i-right"></use></svg>
                <a href="/oglasi?cat=${encodeURIComponent(l.category || 'avto')}">${escHtml(catLabel)}</a>
                ${make ? `
                    <svg class="i" style="width:14px;height:14px"><use href="#i-right"></use></svg>
                    <a href="/oglasi?make=${encodeURIComponent(make)}">${escHtml(make)}</a>
                ` : ''}
                ${model ? `
                    <svg class="i" style="width:14px;height:14px"><use href="#i-right"></use></svg>
                    <span class="lp-bc-current">${escHtml(vehicleName({ model, variant }))}</span>
                ` : ''}
                <a class="pill ah-back-to-results" href="${escHtml(searchHref)}">
                    <svg class="i" style="width:15px;height:15px"><use href="#i-left"></use></svg>Nazaj na rezultate
                </a>
            </nav>

            <!-- Two-column flex layout -->
            <div class="lp-layout">

                <!-- ════════ LEFT COLUMN ════════ -->
                <div class="lp-main">

                    <!-- Gallery -->
                    <section class="lp-gallery" aria-label="Galerija" id="pregled">
                        <div class="lp-gallery-main">
                            <img id="galleryMainImg" src="${escHtml(firstImg)}" alt="${escHtml(brandTitle)}">
                            ${condition ? `<span class="lp-condition-badge">${escHtml(condition)}</span>` : ''}
                            <button type="button" class="lp-float-btn lp-float-back" data-detail-back aria-label="Nazaj">
                                <svg class="i"><use href="#i-left"></use></svg>
                            </button>
                            <button type="button" class="lp-float-btn lp-float-share" data-detail-share aria-label="Deli oglas">
                                <svg class="i"><use href="#i-share"></use></svg>
                            </button>
                            <button class="lp-gallery-nav prev" id="gallPrev" aria-label="Prejšnja fotografija">
                                <svg class="i"><use href="#i-left"></use></svg>
                            </button>
                            <button class="lp-gallery-nav next" id="gallNext" aria-label="Naslednja fotografija">
                                <svg class="i"><use href="#i-right"></use></svg>
                            </button>
                            ${exterior.length || interior.length ? `
                            <div class="seg lp-view-toggle" role="group" aria-label="Vrsta fotografij">
                                <button type="button" class="lp-view-btn ${exterior.length ? 'active' : ''}" data-view="exterior" aria-pressed="${Boolean(exterior.length)}" ${exterior.length ? '' : 'disabled'}>Zunanjost</button>
                                <button type="button" class="lp-view-btn ${!exterior.length && interior.length ? 'active' : ''}" data-view="interior" aria-pressed="${!exterior.length && Boolean(interior.length)}" ${interior.length ? '' : 'disabled'}>Notranjost</button>
                            </div>` : ''}
                            <div class="lp-gallery-ctrls">
                                <span class="num lp-gallery-counter" id="gallCounter" aria-live="polite">1 / ${allImages.length}</span>
                                <button type="button" class="ibtn lp-gallery-fullscreen" id="gallFullscreen" aria-label="Celozaslonski prikaz">
                                    <svg class="i" style="width:16px;height:16px"><use href="#i-expand"></use></svg>
                                </button>
                            </div>
                        </div>
                        <div id="gallThumbs" class="lp-thumbs-grid">
                            ${thumbsHtml}
                        </div>
                    </section>

                    <!-- In-page floating glass tabs -->
                    <nav class="glass ah-detail-tabs" aria-label="Hitri skoki">
                        ${tabsHtml}
                    </nav>

                    ${hasKeyBox ? `
                    <!-- Ključni podatki card -->
                    <section id="podatki" data-tab-panel="podatki" class="card lp-section lp-key-specs-box" style="padding:8px" aria-label="Tehnični podatki">
                        <div style="display:flex;align-items:center;justify-content:space-between;padding:18px 20px 6px">
                            <h2 class="h3">Ključni podatki</h2>
                        </div>
                        <div class="lp-key-grid">
                            ${facts.map(([sym, label, value]) => icoFact(sym, label, value)).join('')}
                        </div>
                        ${detailSpecs.length ? `
                        <div id="allSpecsContainer" class="lp-all-specs-direct">
                            <ul class="lp-specs-list">
                                ${detailSpecs.map(([sym, label, value]) => `<li class="lp-spec-row"><span class="lp-spec-k"><svg class="i" aria-hidden="true"><use href="#${sym}"></use></svg><span>${label}</span></span><strong class="lp-spec-v">${escHtml(String(value))}</strong></li>`).join('')}
                            </ul>
                        </div>` : ''}
                    </section>` : ''}

                    ${rating ? `
                    <!-- Ocena cene (only with real comparables) -->
                    <div id="ocena-cene" data-tab-panel="ocena-cene" style="display:flex;flex-wrap:wrap;gap:24px">
                        <section class="card ah-price-assessment" style="flex:1 1 min(380px,100%);padding:26px 26px 24px;display:flex;flex-direction:column;gap:18px" aria-label="Ocena cene">
                            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
                                <div>
                                    <h2 class="h3">Ocena cene</h2>
                                    <p style="font-size:13px;color:var(--ah-muted);margin-top:4px">${countLabel(rating.comparablesCount, 'comparableListings')} (${escHtml(brandTitle)})</p>
                                </div>
                                <span style="display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:9999px;background:${valBadgeBg};color:${valBadgeColor};font-size:12px;font-weight:700;white-space:nowrap">${valBadge}</span>
                            </div>
                            <div style="display:flex;align-items:center;gap:4px;color:var(--ah-link)" aria-label="Ocena ${String(rating.stars).replace('.', ',')} od 5">
                                ${Array.from({ length: 5 }, (_, i) => `<svg class="i" style="width:22px;height:22px;${i < Math.round(rating.stars) ? 'fill:currentColor' : 'opacity:.3'}"><use href="#i-star"></use></svg>`).join('')}
                                <span class="d" style="color:inherit;font-weight:800;margin-left:8px;font-size:15px">${String(rating.stars).replace('.', ',')} / 5</span>
                            </div>
                            <div style="display:flex;flex-direction:column;gap:8px">
                                <div class="ah-gauge-track"><span class="ah-gauge-knob" style="left:${gaugePos}%"></span></div>
                                <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;font-weight:600;color:var(--ah-muted)"><span>${t('lp_cheap', 'Ugodno')}</span><span>${t('lp_market_price', 'Tržna cena')}</span><span>${t('lp_expensive', 'Drago')}</span></div>
                            </div>
                            <div class="num" style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:13px;color:var(--ah-muted);padding-top:6px;border-top:1px solid rgba(12,27,48,.08)">
                                <span>Ta oglas: <strong style="color:inherit">${priceFormatted}</strong></span>
                                <span>Mediana primerljivih: <strong style="color:inherit">${fmtNum(Math.round(rating.median))} €</strong></span>
                            </div>
                            <div id="lpRatingBlock" style="display:none;"></div>
                        </section>
                    </div>` : ''}

                    ${(standardCount + customEquipment.length) ? `
                    <!-- Oprema card -->
                    <section id="oprema" data-tab-panel="oprema" class="card lp-section" style="padding:26px 26px 28px;display:flex;flex-direction:column;gap:20px" aria-label="Oprema">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
                            <h2 class="h3">Oprema</h2>
                            <span style="font-size:13px;color:var(--ah-muted)">${countLabel(standardCount, 'standardEquipment')}${customEquipment.length ? ` in ${countLabel(customEquipment.length, 'extraEquipment')}` : ''}</span>
                        </div>
                        ${customEquipment.length ? `
                        <div style="display:flex;flex-direction:column;gap:6px">
                            <div style="font-size:12px;font-weight:700;letter-spacing:.08em;color:var(--ah-muted)">DODATNO PRI TEM VOZILU</div>
                            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">
                                ${customEquipment.map(eq => eqChip(eq, 'x', 'i-star')).join('')}
                            </div>
                        </div>` : ''}
                        ${equipmentGroups.length ? `
                        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr));gap:24px">
                            ${equipmentGroups.map(group => `
                            <div>
                                ${eqLabel(group.label)}
                                <div style="display:flex;flex-wrap:wrap;gap:8px">
                                    ${group.items.map(eq => eqChip(eq)).join('')}
                                </div>
                            </div>`).join('')}
                        </div>` : ''}
                    </section>` : ''}

                    ${showTco ? `
                    <!-- Realni mesečni strošek (TCO) card -->
                    <div id="stroski" data-tab-panel="stroski" class="card lp-section" style="padding:24px 26px;display:flex;flex-direction:column;gap:16px">
                        <div style="font-size:12px;font-weight:700;letter-spacing:.08em;color:var(--ah-muted)">REALNI MESEČNI STROŠEK</div>
                        <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap">
                            <span class="d num" style="font-size:36px;font-weight:800;letter-spacing:-.02em">~ ${fmtNum(monthlyTotal)} €</span>
                            <span style="font-size:13px;color:var(--ah-muted)">ocena lastništva na mesec</span>
                        </div>
                        <div style="display:flex;height:12px;border-radius:9999px;overflow:hidden;gap:2px" role="img" aria-label="Razčlenitev stroškov: izguba vrednosti 62 %, gorivo 21 %, zavarovanje 9 %, ostalo 8 %">
                            <div style="width:62%;background:var(--ah-bar-strong)"></div>
                            <div style="width:21%;background:#2563eb"></div>
                            <div style="width:9%;background:#7aa2f0"></div>
                            <div style="width:8%;background:#c3d4f3"></div>
                        </div>
                        <div style="display:flex;flex-direction:column;gap:9px;font-size:13px">
                            ${[['var(--ah-bar-strong)', 'Izguba vrednosti', depVal], ['#2563eb', 'Gorivo', fuelCostVal], ['#7aa2f0', 'Zavarovanje', insVal], ['#c3d4f3', 'Servis, pnevmatike, davki', maintVal]].map(([color, label, value]) => `
                            <div style="display:flex;align-items:center;gap:10px">
                                <span style="width:10px;height:10px;border-radius:3px;background:${color};flex:none"></span>
                                <span>${label}</span>
                                <span class="num" style="margin-left:auto;font-weight:700">${fmtNum(value)} €</span>
                            </div>`).join('')}
                        </div>
                        <button type="button" class="pill" id="btnAdjustTco" style="height:44px;font-size:13px;width:100%">Prilagodi izračun</button>
                        <div id="react-cost-panel-root" style="display:none;margin-top:12px;"></div>
                    </div>` : ''}

                    <!-- Prodajalec Card -->
                    <div id="prodajalec" data-tab-panel="prodajalec" class="card lp-seller-section">
                        <div style="display:flex;align-items:center;gap:14px">
                            <span class="d lp-seller-avatar">${escHtml(sellerMonogram)}</span>
                            <div>
                                <div class="d" style="font-weight:800;font-size:17px;line-height:1.2">${escHtml(sellerName)}</div>
                                ${sellerTag ? `<span style="display:inline-flex;align-items:center;gap:6px;margin-top:6px;font-size:12px;font-weight:700;color:var(--ah-link)">
                                    ${escHtml(sellerTag)}
                                </span>` : ''}
                            </div>
                        </div>
                        ${(sellerAddress || sellerHours) ? `<div style="display:flex;flex-direction:column;gap:10px;font-size:14px;color:var(--ah-muted)">
                            ${sellerAddress ? `<div style="display:flex;gap:10px;align-items:flex-start">
                                <svg class="i" style="width:16px;height:16px;margin-top:2px;color:currentColor"><use href="#i-pin"></use></svg>
                                <span>${escHtml(sellerAddress)}</span>
                            </div>` : ''}
                            ${sellerHours ? `<div style="display:flex;gap:10px;align-items:flex-start">
                                <svg class="i" style="width:16px;height:16px;margin-top:2px;color:currentColor"><use href="#i-clock"></use></svg>
                                <span>${sellerHours}</span>
                            </div>` : ''}
                        </div>` : ''}
                        ${sellerServices.length ? `<div style="display:flex;flex-wrap:wrap;gap:8px">
                            ${sellerServices.map(service => `<span class="sp"><svg class="i"><use href="#i-check"></use></svg>${escHtml(service)}</span>`).join('')}
                        </div>` : ''}
                        <div class="lp-seller-cta">
                            <button type="button" class="btn-cta" data-seller-contact><svg class="i"><use href="#i-msg"></use></svg>Kontakt</button>
                            <button type="button" class="pill" data-seller-book><svg class="i"><use href="#i-cal"></use></svg>Rezerviraj ogled</button>
                        </div>
                        ${l.ownerId ? `<a href="/oglasi?seller=${encodeURIComponent(l.ownerId)}" class="pill" style="height:46px;width:100%;box-sizing:border-box">
                            Vsi oglasi prodajalca<svg class="i" style="width:15px;height:15px"><use href="#i-right"></use></svg>
                        </a>` : ''}
                        <a href="#" id="lpReportBtn" style="display:inline-flex;align-items:center;gap:6px;align-self:center;font-size:13px;color:var(--ah-muted);min-height:44px">
                            <svg class="i" style="width:14px;height:14px"><use href="#i-flag"></use></svg>Prijavi oglas ali prodajalca
                        </a>
                    </div>

                    ${hasDescription ? `
                    <!-- Opis prodajalca card -->
                    <section id="opis" class="card lp-section lp-desc-section" data-tab-panel="podatki" style="padding:26px 26px 28px" aria-label="Opis prodajalca">
                        <h2 class="h3">Opis prodajalca</h2>
                        <div style="font-size:16px;line-height:1.65;color:inherit;margin-top:12px;max-width:680px;text-wrap:pretty;opacity:.92">
                            ${escHtml(l.description).replace(/\n/g, '<br>')}
                        </div>
                        ${[[t('seller_note', 'Opomba prodajalca'), l.sellerNote], ['Pogoji financiranja', l.leasingConditions]].filter(([, text]) => text).map(([label, text]) => `
                        <div class="ah-seller-says"><h3>${escHtml(label)}</h3><p>${escHtml(text).replace(/\n/g, '<br>')}</p></div>`).join('')}
                    </section>` : ''}

                    <!-- Service history (populated async if VIN exists) -->
                    <div id="service-history-container" data-tab-panel="podatki" style="display:none;"></div>

                    <!-- Podobni oglasi -->
                    <section class="lp-similar" aria-label="Podobni oglasi">
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px">
                            <h2 class="h3">Podobni oglasi</h2>
                            <a class="lp-all-similar" href="/oglasi?cat=${encodeURIComponent(l.category || 'avto')}" style="font-size:13px;font-weight:700;color:var(--ah-link);display:inline-flex;align-items:center;gap:6px">
                                Vsi podobni<svg class="i" style="width:15px;height:15px"><use href="#i-right"></use></svg>
                            </a>
                        </div>
                        <div id="similarGrid" class="lp-similar-grid">
                            <p style="color:var(--ah-muted);font-size:0.85rem;">Nalaganje podobnih oglasov...</p>
                        </div>
                    </section>

                </div>

                <!-- ════════ RIGHT COLUMN (STICKY SIDEBAR) ════════ -->
                <aside class="lp-sidebar" aria-label="Cena in prodajalec">

                    <!-- Summary card wrapping title & price/actions -->
                    <div class="ah-listing-summary" aria-label="Pregled oglasa">

                        <!-- Brand gradient title banner -->
                        <div class="lp-title-card" style="background:linear-gradient(90deg,rgba(${brandRgb},.28) 0%,rgba(${brandRgb},.04) 100%);border:1px solid rgba(${brandRgb},.35);box-shadow:0 12px 32px -18px rgba(${brandRgb},.35)">
                            <div>
                                <h1 class="d lp-title">${escHtml(brandTitle)}</h1>
                                ${variant ? `<div class="lp-subtitle">${escHtml(variant)}</div>` : ''}
                                ${metaText ? `<div class="lp-title-meta">${escHtml(metaText)}</div>` : ''}
                            </div>
                            ${brandLogo ? `<img class="lp-title-card-logo ${isBrandMonochrome(make) ? 'is-monochrome' : ''}" src="${escHtml(brandLogo)}" alt="${escHtml(make)}">` : ''}
                        </div>

                        <!-- Price block & Actions -->
                        <div class="lp-header-price">
                            <div>
                                <div style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap">
                                    <span class="d num lp-price">${priceFormatted}</span>
                                    ${priceUnit(l) ? `<span style="font-size:15px;font-weight:600;color:var(--ah-muted)">${escHtml(priceUnit(l))}</span>` : ''}
                                    ${hasDiscount ? `<span class="num lp-original-price">${origPriceFormatted}</span>` : ''}
                                </div>
                                ${priceNote ? `<span class="lp-discount-pct" style="margin-top:12px">
                                    <svg class="i" style="width:14px;height:14px"><use href="#i-trend"></use></svg>
                                    ${priceNote}
                                </span>` : ''}
                                ${terms.length ? `<div class="ah-price-terms">${terms.map(term => `<span class="sp">${escHtml(term)}</span>`).join('')}</div>` : ''}
                            </div>

                            ${rating ? `<!-- 3-color gauge track -->
                            <div style="display:flex;flex-direction:column;gap:8px">
                                <div class="ah-gauge-track">
                                    <span class="ah-gauge-knob" style="left:${gaugePos}%"></span>
                                </div>
                                <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;font-weight:600;color:var(--ah-muted)">
                                    <span>${t('lp_cheap', 'Ugodno')}</span>
                                    <span>${t('lp_market_price', 'Tržna cena')}</span>
                                    <span>${t('lp_expensive', 'Drago')}</span>
                                </div>
                            </div>` : ''}

                            <div class="ah-summary-contact">
                                <button type="button" class="pill ah-bar-save" id="lpFavBarBtn" aria-pressed="false"><svg class="i"><use href="#i-heart"></use></svg><span>Shrani</span></button>
                                <button type="button" class="btn-cta" data-seller-contact><svg class="i"><use href="#i-msg"></use></svg>Kontakt</button>
                                ${cleanPhone || sellerAddress ? `
                                <div class="ah-summary-seller-details">
                                    ${cleanPhone ? `<a href="tel:${cleanPhone}"><svg class="i" aria-hidden="true"><use href="#i-phone"></use></svg>${escHtml(phone)}</a>` : ''}
                                    ${sellerAddress ? `<span><svg class="i" aria-hidden="true"><use href="#i-pin"></use></svg>${escHtml(sellerAddress)}</span>` : ''}
                                </div>` : ''}
                                <button type="button" class="pill ah-book-btn" id="btnBookViewing" style="height:50px"><svg class="i"><use href="#i-cal"></use></svg>Rezerviraj ogled</button>
                            </div>

                            <!-- Secondary actions -->
                            <div class="lp-action-row lp-sidebar-actions">
                                <button type="button" class="pill lp-action-btn lp-fav-btn" id="lpFavBtn" data-listing-id="${l.id}" style="flex:1.4;padding:0 12px" title="Shrani v mapo">
                                    <svg class="i"><use href="#i-heart"></use></svg>
                                    <span>Shrani v mapo</span>
                                    <svg class="i lp-fav-chevron" style="width:15px;height:15px"><use href="#i-down"></use></svg>
                                </button>
                                <button type="button" class="pill lp-action-btn lp-compare-btn" id="lpCompareBtn" data-listing-id="${l.id}" style="flex:1;padding:0 12px" title="Primerjaj">
                                    <svg class="i"><use href="#i-scale"></use></svg>
                                    <span>Primerjaj</span>
                                </button>
                                <button type="button" class="ibtn" id="lpShareBtn" aria-label="Deli oglas" title="Deli oglas">
                                    <svg class="i"><use href="#i-share"></use></svg>
                                </button>
                            </div>

                            <!-- Auction compatibility slot -->
                            <div class="lp-price-card" style="display:none;"></div>
                            <div id="lpServiceBadge"></div>
                        </div>

                    </div>

                    <!-- Ogled oglasa stats card -->
                    <div class="card lp-views-card" data-view-stats="${escHtml(l.id)}" style="display:none">
                        <div style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;letter-spacing:.08em;color:var(--ah-muted)">
                            <svg class="i" style="width:16px;height:16px"><use href="#i-eye"></use></svg>OGLED OGLASA
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px">
                            <div class="lp-view-stat">
                                <div class="d num lp-view-num" data-views="today"></div>
                                <div class="lp-view-label">Danes</div>
                            </div>
                            <div class="lp-view-stat">
                                <div class="d num lp-view-num" data-views="week"></div>
                                <div class="lp-view-label">Ta teden</div>
                            </div>
                            <div class="lp-view-stat">
                                <div class="d num lp-view-num" data-views="total"></div>
                                <div class="lp-view-label">Skupaj</div>
                            </div>
                        </div>
                    </div>

                </aside>

            </div>

        </div>
    `;

    // In-page tabs: "Pregled" shows every panel, any other tab shows only its own panel (no auto-scroll)
    const tabsNav = page.querySelector('.ah-detail-tabs');
    if (tabsNav) {
        const tabLinks = tabsNav.querySelectorAll('.tab');
        const panels = page.querySelectorAll('.lp-main > [data-tab-panel], .lp-main .lp-similar');
        const showTab = (tabId) => {
            tabLinks.forEach(a => {
                const on = a.getAttribute('href') === `#${tabId}`;
                a.classList.toggle('on', on);
                a.classList.toggle('is-active', on);
            });
            panels.forEach(el => {
                const names = (el.dataset.tabPanel || '').split(' ');
                const visible = tabId === 'pregled' || names.includes(tabId);
                el.classList.toggle('ah-tab-hidden', !visible);
            });
        };
        tabLinks.forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                showTab(link.getAttribute('href')?.replace('#', '') || 'pregled');
            });
        });
        showTab('pregled');
        attachTabGlider(tabsNav, { activeSelector: '.tab.on, .tab.is-active', variant: 'detail-pill', observe: true });
    }

    const bookMessage = 'Pozdravljeni, želim se dogovoriti za termin za ogled vozila.';
    page.querySelectorAll('[data-seller-contact]').forEach(button => {
        button.addEventListener('click', () => openSellerContact(l));
    });
    page.querySelector('#btnBookViewing')?.addEventListener('click', () => openSellerContact(l, bookMessage));
    page.querySelector('[data-seller-book]')?.addEventListener('click', () => openSellerContact(l, bookMessage));

    // Bind Share button
    const btnShare = page.querySelector('#lpShareBtn');
    if (btnShare) {
        btnShare.addEventListener('click', async () => {
            const shared = new URL(import.meta.env.BASE_URL + 'oglas', window.location.origin);
            shared.searchParams.set('id', l.id);
            const url = shared.href;
            if (navigator.share) {
                try {
                    await navigator.share({ title: brandTitle, url });
                    return;
                } catch { /* cancelled / fallback */ }
            }
            try {
                await navigator.clipboard.writeText(url);
                btnShare.style.borderColor = '#10b981';
                setTimeout(() => { btnShare.style.borderColor = ''; }, 2000);
            } catch { /* ignore */ }
        });
    }

    // Floating back/share buttons on the hero (phone)
    page.querySelector('[data-detail-share]')?.addEventListener('click', () => page.querySelector('#lpShareBtn')?.click());
    page.querySelector('[data-detail-back]')?.addEventListener('click', () => {
        if (window.history.length > 1) window.history.back(); else navigateTo('/oglasi');
    });

    // Bind Adjust TCO toggle
    const btnAdjustTco = page.querySelector('#btnAdjustTco');
    const costPanelRoot = page.querySelector('#react-cost-panel-root');
    if (btnAdjustTco && costPanelRoot) {
        btnAdjustTco.addEventListener('click', () => {
            const isHidden = costPanelRoot.style.display === 'none';
            costPanelRoot.style.display = isHidden ? 'block' : 'none';
            if (isHidden) {
                costPanelRoot.querySelector('.cost-panel__collapsed')?.click();
                costPanelRoot.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });
    }

    // Favourite button: chevron opens the folder picker; saving a new favourite also offers a folder
    const favBtn = page.querySelector('#lpFavBtn');
    if (favBtn) {
        let wasActive = false;
        favBtn.addEventListener('click', (e) => {
            const viaChevron = Boolean(e.target.closest?.('.lp-fav-chevron'));
            wasActive = favBtn.classList.contains('active');
            if (viaChevron) {
                e.stopImmediatePropagation();
                import('./collectionUi.js').then(m => m.openFolderPickerForListing(l));
                return;
            }
            if (!wasActive) {
                setTimeout(() => {
                    if (favBtn.classList.contains('active')) {
                        import('./collectionUi.js').then(m => m.openFolderPickerForListing(l));
                    }
                }, 350);
            }
        }, true);
    }

    // Contact-bar "Shrani" mirrors the sidebar favourite button (single source of truth for saving).
    const favBarBtn = page.querySelector('#lpFavBarBtn');
    const favMainBtn = page.querySelector('#lpFavBtn');
    if (favBarBtn && favMainBtn) {
        const syncFavBar = () => {
            const on = favMainBtn.classList.contains('active');
            favBarBtn.classList.toggle('active', on);
            favBarBtn.setAttribute('aria-pressed', String(on));
            favBarBtn.querySelector('span').textContent = on ? 'Shranjeno' : 'Shrani';
        };
        favBarBtn.addEventListener('click', () => favMainBtn.click());
        new MutationObserver(syncFavBar).observe(favMainBtn, { attributes: true, attributeFilter: ['class'] });
        syncFavBar();
    }

    // Gallery lightbox (fullscreen button, hero tap, "+N" thumbnail)
    if (exterior.length || interior.length) {
        const openLightbox = (startAt) => {
            const view = page.querySelector('.lp-view-btn.active')?.dataset.view;
            const list = view === 'interior' && interior.length ? interior : (exterior.length ? exterior : interior);
            const shown = parseInt(((page.querySelector('#gallCounter')?.textContent || '').match(/(\d+)\s*\//) || [])[1], 10) || 1;
            openGalleryLightbox(list, startAt ?? shown - 1, brandTitle);
        };
        page.querySelector('#gallFullscreen')?.addEventListener('click', () => openLightbox());
        page.querySelector('#galleryMainImg')?.addEventListener('click', () => openLightbox());
        page.querySelector('#gallThumbs')?.addEventListener('click', (e) => {
            if (!e.target.closest('.lp-thumb-more')) return;
            e.stopPropagation();
            openLightbox(5);
        }, true);
    }

    void add3dButton(page, l.id, brandTitle);

    // Load similar listings
    loadAutoHubSimilar(l, allListings);

    // Initial layout sync
    attachTabGlider(page.querySelector('.lp-view-toggle'), { activeSelector: 'button.on, button.active', variant: 'seg-pill', observe: true });
    syncAutoHubListingLayout(page);
}

/**
 * Responsive layout sync: moves .ah-listing-summary below gallery on mobile (<600px)
 * and returns it to .lp-sidebar on desktop/tablet.
 */
export function syncAutoHubListingLayout(page) {
    const summary = page.querySelector('.ah-listing-summary');
    const sidebar = page.querySelector('.lp-sidebar');
    const tabs = page.querySelector('.ah-detail-tabs');
    if (!summary || !sidebar) return;

    if (isPhone()) {
        const gallery = page.querySelector('.lp-gallery');
        if (gallery && summary.previousElementSibling !== gallery) {
            gallery.after(summary);
        }
        if (tabs && summary.nextElementSibling !== tabs) {
            summary.after(tabs);
        }
    } else if (summary.parentElement !== sidebar) {
        sidebar.prepend(summary);
    }
}

/**
 * Backwards compatible adapter
 */
export function enhanceAutoHubListing(page, listing, allListings = []) {
    renderAutoHubListing(page, listing, allListings);
}

/**
 * Updates price assessment section when rating is resolved
 */
export function renderAutoHubPriceAssessment(page, rating) {
    if (!rating) return;
    const badge = page.querySelector('.ah-price-assessment [style*="border-radius:9999px"]');
    if (badge && rating.label) badge.textContent = rating.label;
}

/**
 * Similar listings card renderer for AutoHub
 */
export async function loadAutoHubSimilar(current, allListings = []) {
    const grid = document.getElementById('similarGrid');
    if (!grid) return;

    try {
        let all = Array.isArray(allListings) && allListings.length > 0 ? allListings : null;
        if (!all) {
            const { getListings } = await import('../../services/listingService.js');
            all = await getListings().catch(() => []);
        }

        const currentPrice = askingPrice(current);
        const currentIsRental = current.listingType === 'rental' || Boolean(current.isRental);
        const similar = all.filter(l =>
            l.id !== current.id &&
            (!l.status || l.status === 'active') && sameKind(l, current) &&
            (l.listingType === 'rental' || Boolean(l.isRental)) === currentIsRental &&
            (l.make === current.make || l.category === current.category)
        ).slice(0, 3);

        if (similar.length === 0) {
            grid.innerHTML = '<p style="color:var(--ah-muted);font-size:0.85rem;">Ni primerljivih oglasov.</p>';
            return;
        }

        grid.innerHTML = similar.map(l => {
            const img = l.images?.exterior?.[0] || (Array.isArray(l.images) ? l.images[0] : null) || NO_PHOTO;
            const priceVal = askingPrice(l);
            const diff = priceVal - currentPrice;
            const diffSign = diff < 0 ? '−' : '+';
            const diffColor = diff < 0 ? 'var(--ah-positive)' : 'var(--ah-muted)';
            const diffText = !priceVal || !currentPrice ? '' : diff === 0 ? 'Enaka cena' : `${diffSign}${new Intl.NumberFormat('sl-SI', { useGrouping: 'always' }).format(Math.abs(diff))} € od tega oglasa`;
            const title = (!isVehicle(l) && l.title) || vehicleName(l);
            const power = l.powerKw ? `${l.powerKw} kW` : (l.power ? `${l.power} kW` : '');
            const meta = [l.year, usageLabel(l), power].filter(Boolean).join(' · ');

            return `
            <article class="card lp-similar-card">
                <a href="/oglas?id=${l.id}" class="lp-similar-link">
                    <div class="lp-similar-thumb">
                        <img src="${escHtml(img)}" alt="${escHtml(title)}" loading="lazy">
                    </div>
                    <div class="lp-similar-info">
                        <div class="lp-similar-title">${escHtml(title)}</div>
                        <div class="lp-similar-meta">${escHtml(meta)}</div>
                    </div>
                    <div class="lp-similar-price-col">
                        <span class="lp-similar-price">${escHtml(priceLabel(l))}</span>
                        <span class="lp-similar-diff" style="color:${diffColor}">${diffText}</span>
                    </div>
                </a>
            </article>`;
        }).join('');
    } catch (err) {
        console.warn('[loadAutoHubSimilar] Error:', err);
    }
}

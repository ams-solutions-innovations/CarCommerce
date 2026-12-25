// booking.js — Booking wizard: vehicle → services → proposed times → confirmation

import { escHtml } from '../utils/escHtml.js';
import { loadBusiness, getTypeLabels } from '../services/businessService.js';
import '../../css/booking.css';
import { t } from '../core/i18n.js';
import { PLATFORM } from '../config/platform.js';
import {
    calculateTotal, formatPrice, priceLabel, openingHours, loadBusySlots,
    saveBooking, getVehiclesForUser, saveVehicle, formatBookingDate,
} from '../services/bookingService.js';
import { loadCatalog } from '../data/brandFiles.js';
import { getBrandLogo, getBrandInitial, isBrandMonochrome } from '../data/brandLogos.js';
import { getBrandRgb } from '../data/brandColors.js';
import { splitPopularBrands } from '../data/popularBrands.js';
import { splitPopularModels } from '../data/popularModels.js';
import { store } from '../store/store.js';
import { supabase } from '../lib/supabase.js';
import QRCode from 'qrcode';
import { buildGoogleCalendarUrl } from '../services/googleCalendarService.js';
import { scrollToTopOnMobile } from '../utils/viewport.js';
import { failureText } from '../utils/errorMap.js';

const VEHICLE_CATALOG = PLATFORM.id === 'navtika' ? 'plovila' : 'avto';
const MAX_SLOTS = 10;
const MONTHS_AHEAD = 6;
const TIME_SLOTS = Array.from({ length: 27 }, (_, i) => `${String(7 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let controller = null;

// ── Wizard state (reset on every initBookingPage call) ────────
let state = {};

function resetState() {
    state = {
        businessId: null, business: null, user: null, customerName: '',
        currentStep: 1,
        selectedVehicleId: null, vehicles: [], catalog: {},
        selectedServiceIds: [],
        selectedDate: null, selectedTime: null, proposedSlots: [], notes: '', busy: new Map(),
        calendarYear: new Date().getFullYear(), calendarMonth: new Date().getMonth(),
        serviceNumber: null,
    };
}

// ── Helpers ───────────────────────────────────────────────────
function getStepLabels() {
    return [
        t('booking_step_vehicle', 'Vozilo'),
        t('booking_step_services', 'Storitve'),
        t('booking_step_datetime', 'Termin'),
        t('booking_step_confirm', 'Potrditev')
    ];
}
const vehicleLabel = v => v ? `${v.brand} ${v.model} ${v.year}${v.licensePlate ? ' · ' + v.licensePlate : ''}` : '';

const totalLabel = total => total > 0 ? t('total_from', 'Skupaj od') : 'Skupaj';
const totalText = total => total > 0 ? formatPrice(total) : 'Po ogledu';

/** Times still free on a day: within opening hours, not in the past and not taken. */
function freeTimes(date) {
    const [year, month, day] = date.split('-').map(Number);
    const hours = openingHours(state.business.workingHours, new Date(year, month - 1, day).getDay());
    const busy = state.busy.get(date);
    if (!hours || busy === 'all') return [];
    const now = new Date();
    const earliest = date === ymd(now) ? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` : '';
    return TIME_SLOTS.filter(time => time >= hours.from && time < hours.to && time > earliest && !busy?.has(time));
}

// Generates a human-readable service number
function generateServiceNumber() {
    const now = new Date();
    const day = ymd(now).replace(/-/g, '');
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `MA-${day}-${rand}`;
}

// Async: renders a QR code canvas
async function renderQRCanvas(canvasId, data) {
    const el = document.getElementById(canvasId);
    if (!el) return;
    try {
        await QRCode.toCanvas(el, data, {
            width: 160,
            margin: 2,
            color: { dark: '#1e293b', light: '#ffffff' },
        });
    } catch (e) {
        console.warn('[Booking] QR render failed', e);
    }
}

// ── Step validation ───────────────────────────────────────────
function validateStep(step) {
    if (step === 1 && !state.selectedVehicleId) return 'Prosim izberite vozilo.';
    if (step === 2 && !state.selectedServiceIds.length) return 'Prosim izberite vsaj eno storitev.';
    if (step === 3 && !state.proposedSlots.length) return 'Prosim predlagajte vsaj en termin (izberite datum in čas ter kliknite "Dodaj ta termin").';
    return null;
}

// ── Price summary update ──────────────────────────────────────
function updateSummaryPanel() {
    const linesEl = document.getElementById('bookingSummaryLines');
    const totalEl = document.getElementById('bookingSummaryTotal');
    const dividerEl = document.getElementById('bookingSummaryDivider');
    const quoteEl = document.getElementById('bookingSummaryQuote');
    const emptyEl = document.getElementById('bookingSummaryEmpty');
    if (!linesEl) return;
    let mobileTotal = document.getElementById('ahBookingTotal');
    const nav = document.getElementById('bookingNav');
    if (PLATFORM.id === 'avto' && nav && !mobileTotal) {
        mobileTotal = document.createElement('div');
        mobileTotal.id = 'ahBookingTotal';
        mobileTotal.className = 'ah-booking-total';
        mobileTotal.setAttribute('aria-live','polite');
        nav.prepend(mobileTotal);
    }
    if (mobileTotal) {
        const amount = calculateTotal(state.business.services, state.selectedServiceIds).total;
        // The last step shows the total in the page itself.
        mobileTotal.textContent = !state.selectedServiceIds.length || state.currentStep === getStepLabels().length ? '' : `${totalLabel(amount)} ${totalText(amount)}`;
    }

    if (state.selectedServiceIds.length === 0) {
        if (emptyEl) emptyEl.style.display = 'block';
        linesEl.innerHTML = '';
        if (totalEl) totalEl.style.display = 'none';
        if (dividerEl) dividerEl.style.display = 'none';
        if (quoteEl) quoteEl.style.display = 'none';
        return;
    }

    if (emptyEl) emptyEl.style.display = 'none';

    const { lineItems, total, hasQuoteItems } = calculateTotal(state.business.services, state.selectedServiceIds);

    linesEl.innerHTML = lineItems.map(item => `
        <div class="summary-line">
            <span class="summary-line-label">${escHtml(item.label)}</span>
            <span class="summary-line-price ${item.isQuote ? 'quote' : ''}">
                ${escHtml(item.priceLabel)}
            </span>
        </div>
    `).join('');

    if (totalEl) {
        if (total > 0) {
            totalEl.style.display = 'flex';
            if (dividerEl) dividerEl.style.display = 'block';
            totalEl.innerHTML = `
                <span class="summary-total-label">${t('total_from', 'Skupaj od')}</span>
                <span class="summary-total-price">${formatPrice(total)}</span>
            `;
        } else {
            totalEl.style.display = 'none';
            if (dividerEl) dividerEl.style.display = 'none';
        }
    }

    if (quoteEl) quoteEl.style.display = hasQuoteItems ? 'flex' : 'none';

    if (window.lucide) window.lucide.createIcons();
}

// ── Progress bar ──────────────────────────────────────────────
function renderProgress() {
    const track = document.getElementById('bookingProgressTrack');
    if (!track) return;

    const labels = getStepLabels();
    const total = labels.length;
    const currentDisplay = state.currentStep;
    let stepTitle = document.getElementById('ahBookingStep');
    if (PLATFORM.id === 'avto' && !stepTitle) {
        stepTitle = document.createElement('p');
        stepTitle.id = 'ahBookingStep';
        stepTitle.className = 'ah-booking-step';
        stepTitle.setAttribute('aria-live','polite');
        track.after(stepTitle);
    }
    if (stepTitle) stepTitle.textContent = `${currentDisplay}/${total} · ${labels[currentDisplay - 1]}`;

    let html = '';
    for (let i = 1; i <= total; i++) {
        const isDone = i < currentDisplay;
        const isActive = i === currentDisplay;
        const cls = isDone ? 'done' : isActive ? 'active' : '';

        // Add responsive visibility classes
        let visibilityClass = '';
        if (i === currentDisplay) visibilityClass = 'step-current';
        else if (i === currentDisplay - 1) visibilityClass = 'step-prev';
        else if (i === currentDisplay + 1) visibilityClass = 'step-next';
        else visibilityClass = 'step-out-of-range';

        html += `<div class="booking-step-pill ${visibilityClass}">
            <div class="booking-step-pill-btn ${cls}">
                ${isDone ? '<i data-lucide="check" style="width:14px;height:14px;"></i>' : i}
            </div>
            <span class="booking-step-pill-label ${cls}">${labels[i - 1]}</span>
        </div>`;

        if (i < total) {
            let connVisibilityClass = '';
            if (i >= currentDisplay - 1 && i <= currentDisplay) {
                connVisibilityClass = 'conn-visible';
            } else {
                connVisibilityClass = 'conn-out-of-range';
            }

            html += `<div class="booking-step-connector ${isDone ? 'done' : ''} ${connVisibilityClass}"></div>`;
        }
    }

    track.innerHTML = html;
    if (window.lucide) window.lucide.createIcons();
}

// ── Nav buttons state ────────────────────────────────────────
function updateNavButtons() {
    const backBtn = document.getElementById('wizardBack');
    const nextBtn = document.getElementById('wizardNext');
    if (!backBtn || !nextBtn) return;

    backBtn.style.display = state.currentStep > 1 ? 'inline-flex' : 'none';

    const isLast = state.currentStep === getStepLabels().length;
    nextBtn.style.display = isLast ? 'none' : 'inline-flex';
    nextBtn.innerHTML = `${t('next_step', 'Naprej')} <i data-lucide="chevron-right"></i>`;
    if (window.lucide) window.lucide.createIcons();
}

// ── Step renderer ─────────────────────────────────────────────
function renderStep(stepNum) {
    const wizard = document.getElementById('bookingWizard');
    if (!wizard) return;

    // Exit animation
    wizard.classList.add('step-exit');

    setTimeout(() => {
        wizard.classList.remove('step-exit');
        wizard.classList.add('step-enter');

        const [build, bind] = [[buildStep1, bindStep1], [buildStep3, bindStep3], [buildStep5, bindStep5], [buildStep6, bindStep6]][stepNum - 1];
        wizard.innerHTML = build();
        bind();

        requestAnimationFrame(() => wizard.classList.remove('step-enter'));
        updateSummaryPanel();
        if (window.lucide) window.lucide.createIcons();
    }, 150);
}

// ── STEP 1: Vehicle ───────────────────────────────────────────
function buildStep1() {
    const vehicleCards = state.vehicles.map(v => {
        const sel = v.id === state.selectedVehicleId ? 'selected' : '';
        return `
        <div class="vehicle-card glass-card ${sel}" data-vid="${escHtml(v.id)}" role="radio" tabindex="0" aria-checked="${Boolean(sel)}">
            <div class="vehicle-radio"><div class="vehicle-radio-dot"></div></div>
            <div class="vehicle-icon"><i data-lucide="car"></i></div>
            <div class="vehicle-info">
                <div class="vehicle-name">${escHtml(v.brand)} ${escHtml(v.model)} ${escHtml(v.year)}</div>
                <div class="vehicle-plate">${escHtml(v.licensePlate || 'Ni registrske številke')}</div>
            </div>
        </div>`;
    }).join('');

    const years = Array.from({ length: 60 }, (_, i) => new Date().getFullYear() + 1 - i);

    const renderBrandOptionItem = (b) => {
        const logoUrl = getBrandLogo(b);
        const rgb = getBrandRgb(b);
        const initial = getBrandInitial(b);
        const isAdaptive = isBrandMonochrome(b);
        const adaptiveClass = isAdaptive ? 'logo-adaptive' : '';
        const watermarkHtml = logoUrl
            ? `<div class="custom-select-brand-watermark"><img src="${escHtml(logoUrl)}" class="custom-select-brand-logo ${adaptiveClass}" alt="" loading="lazy" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='inline-flex';" /><span class="custom-select-brand-badge" style="display:none;">${escHtml(initial)}</span></div>`
            : `<div class="custom-select-brand-watermark"><span class="custom-select-brand-badge">${escHtml(initial)}</span></div>`;
        return `<div class="custom-dropdown-option brand-option" data-value="${escHtml(b)}" style="--brand-rgb: ${rgb};"><div class="custom-select-brand-item"><span class="custom-select-brand-name">${escHtml(b)}</span>${watermarkHtml}</div></div>`;
    };
    const { popular: popularBookingBrands, rest: restBookingBrands } = splitPopularBrands(Object.keys(state.catalog), VEHICLE_CATALOG);
    const groupLbl = (txt) => `<div class="custom-dropdown-group-label" style="padding:6px 12px 4px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--text-muted,#64748b);pointer-events:none;">${txt}</div>`;
    const brandOptionItems = [
        ...(popularBookingBrands.length ? [groupLbl(t('ah_popular_brands', 'Priljubljene znamke')), ...popularBookingBrands.map(renderBrandOptionItem)] : []),
        ...(restBookingBrands.length ? [groupLbl(t('all_brands_az', 'Vse znamke A–Ž')), ...restBookingBrands.map(renderBrandOptionItem)] : []),
    ].join('');

    const yearOptionItems = years.map(y =>
        `<div class="custom-dropdown-option" data-value="${y}">${y}</div>`
    ).join('');

    return `
    <div class="wizard-step">
        <h2 class="step-title"><i data-lucide="car"></i> Izberite vozilo</h2>
        <div class="vehicle-list" role="radiogroup" aria-label="Vozilo">${vehicleCards || '<div class="step-empty"><i data-lucide="car"></i>Nimate shranjenega vozila.</div>'}</div>
        <button class="add-vehicle-toggle" id="addVehicleToggle">
            <i data-lucide="plus"></i> Dodaj novo vozilo
        </button>
        <div class="add-vehicle-form glass-card" id="addVehicleForm" style="display:none;">
            <div class="form-row">
                <label id="vBrandLabel">Znamka</label>
                <div class="custom-dropdown" id="ddBrand">
                    <button type="button" id="vBrandBtn" aria-labelledby="vBrandLabel vBrandBtn" class="custom-dropdown-btn placeholder" data-value="">
                        <span class="dd-label">Izberite znamko...</span>
                        <svg class="dd-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
                    </button>
                    <div class="custom-dropdown-list">${brandOptionItems}</div>
                </div>
            </div>
            <div class="form-row">
                <label id="vModelLabel">Model</label>
                <div class="custom-dropdown" id="ddModel">
                    <button type="button" id="vModelBtn" aria-labelledby="vModelLabel vModelBtn" class="custom-dropdown-btn placeholder disabled" data-value="">
                        <span class="dd-label">Najprej izberite znamko</span>
                        <svg class="dd-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
                    </button>
                    <div class="custom-dropdown-list"></div>
                </div>
            </div>
            <div class="form-row">
                <label id="vYearLabel">Letnik</label>
                <div class="custom-dropdown" id="ddYear">
                    <button type="button" id="vYearBtn" aria-labelledby="vYearLabel vYearBtn" class="custom-dropdown-btn placeholder" data-value="">
                        <span class="dd-label">Letnik...</span>
                        <svg class="dd-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
                    </button>
                    <div class="custom-dropdown-list">${yearOptionItems}</div>
                </div>
            </div>
            <div class="form-row">
                <label for="vPlate">Registrska številka</label>
                <input id="vPlate" class="glass-input" maxlength="20" placeholder="npr. LJ A1-234" />
            </div>
            <button class="btn-save-vehicle" id="saveVehicleBtn">
                <i data-lucide="save"></i> Shrani in izberi vozilo
            </button>
        </div>
    </div>`;
}

function bindStep1() {
    // Vehicle card selection
    document.querySelectorAll('.vehicle-card').forEach(card => {
        const choose = () => {
            state.selectedVehicleId = card.getAttribute('data-vid');
            document.querySelectorAll('.vehicle-card').forEach(c => {
                c.classList.toggle('selected', c === card);
                c.setAttribute('aria-checked', String(c === card));
            });
            clearStepError();
        };
        card.addEventListener('click', choose);
        card.addEventListener('keydown', event => {
            if (!['Enter', ' '].includes(event.key)) return;
            event.preventDefault();
            choose();
        });
    });

    // Toggle add form
    document.getElementById('addVehicleToggle')?.addEventListener('click', () => {
        const form = document.getElementById('addVehicleForm');
        if (form) form.style.display = form.style.display === 'none' ? 'grid' : 'none';
    });

    // Custom dropdown wiring
    function initCustomDropdown(wrapperId, onChange) {
        const wrapper = document.getElementById(wrapperId);
        if (!wrapper) return;
        const btn = wrapper.querySelector('.custom-dropdown-btn');
        const list = wrapper.querySelector('.custom-dropdown-list');

        btn.addEventListener('click', () => {
            if (btn.classList.contains('disabled')) return;
            const isOpen = list.classList.contains('open');
            // close all others
            document.querySelectorAll('.custom-dropdown-list.open').forEach(l => {
                l.classList.remove('open');
                l.closest('.custom-dropdown').querySelector('.custom-dropdown-btn').classList.remove('open');
            });
            if (!isOpen) { list.classList.add('open'); btn.classList.add('open'); }
        });

        list.addEventListener('click', e => {
            const opt = e.target.closest('.custom-dropdown-option');
            if (!opt) return;
            const val = opt.dataset.value;
            const label = opt.querySelector('.custom-select-brand-name')?.textContent || opt.textContent;
            btn.dataset.value = val;
            if (wrapperId === 'ddBrand' && val) {
                const logoUrl = getBrandLogo(val);
                const rgb = getBrandRgb(val);
                const initial = getBrandInitial(val);
                const isAdaptive = isBrandMonochrome(val);
                const adaptiveClass = isAdaptive ? 'logo-adaptive' : '';
                btn.style.setProperty('--brand-rgb', rgb);
                btn.classList.add('brand-selected');
                const triggerItemHtml = logoUrl
                    ? `<div class="custom-select-brand-item trigger-item" style="--brand-rgb: ${rgb};"><span class="custom-select-brand-name">${escHtml(label)}</span><div class="custom-select-brand-watermark"><img src="${escHtml(logoUrl)}" class="custom-select-brand-logo ${adaptiveClass}" alt="" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='inline-flex';" /><span class="custom-select-brand-badge" style="display:none;">${escHtml(initial)}</span></div></div>`
                    : `<div class="custom-select-brand-item trigger-item" style="--brand-rgb: ${rgb};"><span class="custom-select-brand-name">${escHtml(label)}</span><div class="custom-select-brand-watermark"><span class="custom-select-brand-badge">${escHtml(initial)}</span></div></div>`;
                btn.querySelector('.dd-label').innerHTML = triggerItemHtml;
            } else {
                btn.style.removeProperty('--brand-rgb');
                btn.classList.remove('brand-selected');
                btn.querySelector('.dd-label').textContent = label;
            }
            btn.classList.remove('placeholder');
            list.querySelectorAll('.custom-dropdown-option').forEach(o => o.classList.remove('selected'));
            opt.classList.add('selected');
            list.classList.remove('open');
            btn.classList.remove('open');
            if (onChange) onChange(val);
        });
    }

    function setModelDropdownOptions(wrapperId, brand, items, placeholder) {
        const wrapper = document.getElementById(wrapperId);
        if (!wrapper) return;
        const btn = wrapper.querySelector('.custom-dropdown-btn');
        const list = wrapper.querySelector('.custom-dropdown-list');
        const { popular, rest } = splitPopularModels(brand, items);
        const groupLbl = (txt) => `<div class="custom-dropdown-group-label" style="padding:6px 12px 4px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--text-muted,#64748b);pointer-events:none;">${txt}</div>`;
        if (popular.length && rest.length) {
            list.innerHTML = [
                groupLbl(t('ah_popular_models', 'Priljubljeni in najnovejši modeli')),
                ...popular.map(v => `<div class="custom-dropdown-option" data-value="${escHtml(v)}">${escHtml(v)}</div>`),
                groupLbl(t('ah_other_models', 'Ostali modeli (A–Ž)')),
                ...rest.map(v => `<div class="custom-dropdown-option" data-value="${escHtml(v)}">${escHtml(v)}</div>`),
            ].join('');
        } else {
            list.innerHTML = [...popular, ...rest].map(v => `<div class="custom-dropdown-option" data-value="${escHtml(v)}">${escHtml(v)}</div>`).join('');
        }
        btn.dataset.value = '';
        btn.querySelector('.dd-label').textContent = placeholder;
        btn.classList.add('placeholder');
        if (items.length === 0) { btn.classList.add('disabled'); } else { btn.classList.remove('disabled'); }
    }

    initCustomDropdown('ddBrand', (brand) => {
        const models = Object.keys(state.catalog[brand] || {});
        setModelDropdownOptions('ddModel', brand, models, models.length ? 'Izberite model...' : 'Ni modelov');
    });
    initCustomDropdown('ddModel');
    initCustomDropdown('ddYear');

    // Save vehicle
    document.getElementById('saveVehicleBtn')?.addEventListener('click', () => {
        const brand = document.getElementById('ddBrand')?.querySelector('.custom-dropdown-btn')?.dataset.value;
        const model = document.getElementById('ddModel')?.querySelector('.custom-dropdown-btn')?.dataset.value;
        const year = parseInt(document.getElementById('ddYear')?.querySelector('.custom-dropdown-btn')?.dataset.value);
        const plate = document.getElementById('vPlate')?.value.trim();

        if (!brand || !model || !year) {
            showStepError('Prosim izpolnite znamko, model in letnik.');
            return;
        }

        clearStepError();
        const userId = state.user.id;
        const newVehicle = saveVehicle(userId, { brand, model, year, licensePlate: plate, userId });
        state.vehicles = [...state.vehicles, newVehicle];
        state.selectedVehicleId = newVehicle.id;
        store.addVehicle(newVehicle);

        // Re-render step to show new vehicle
        const wizard = document.getElementById('bookingWizard');
        wizard.innerHTML = buildStep1();
        bindStep1();
        if (window.lucide) window.lucide.createIcons();
    });
}

// ── STEP 3: Services ──────────────────────────────────────────
function buildStep3() {
    const cards = state.business.services.map(s => {
        const sel = state.selectedServiceIds.includes(s.id);
        return `
        <button type="button" class="service-check-card ${sel ? 'selected' : ''}" data-sid="${escHtml(s.id)}" role="checkbox" aria-checked="${sel}">
            <div class="service-check-icon"><i data-lucide="${escHtml(s.icon || 'wrench')}"></i></div>
            <div class="service-check-info">
                <div class="service-check-name">${escHtml(s.name)}</div>
                <div class="service-check-price">${escHtml(priceLabel(s))}${s.duration ? ` · ${Number(s.duration)} min` : ''}</div>
            </div>
            <div class="service-check-mark"><i data-lucide="check"></i></div>
        </button>`;
    }).join('');

    return `
    <div class="wizard-step">
        <h2 class="step-title"><i data-lucide="wrench"></i> Izberite storitve</h2>
        <div class="services-grid">${cards}</div>
    </div>`;
}

function bindStep3() {
    document.querySelectorAll('.service-check-card').forEach(card => card.addEventListener('click', () => {
        const id = card.dataset.sid;
        const selected = !state.selectedServiceIds.includes(id);
        state.selectedServiceIds = selected ? [...state.selectedServiceIds, id] : state.selectedServiceIds.filter(value => value !== id);
        card.classList.toggle('selected', selected);
        card.setAttribute('aria-checked', String(selected));
        updateSummaryPanel();
    }));
}

// ── STEP 5: Date & Time — Modern Calendar ─────────────────────
const SL_MONTHS = ['Januar','Februar','Marec','April','Maj','Junij','Julij','Avgust','September','Oktober','November','December'];
const SL_DOW    = ['Pon','Tor','Sre','Čet','Pet','Sob','Ned'];

function buildCalendarGrid(year, month) {
    const today = new Date(); today.setHours(0,0,0,0);
    // First day of month (0=Sun…6=Sat), convert to Mon-based
    const firstDay = new Date(year, month, 1);
    let startDow = firstDay.getDay(); // 0=Sun
    startDow = startDow === 0 ? 6 : startDow - 1; // Mon=0…Sun=6
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrev  = new Date(year, month, 0).getDate();

    let cells = '';
    // Leading cells from previous month
    for (let i = startDow - 1; i >= 0; i--) {
        cells += `<div class="cal-day other-month">${daysInPrev - i}</div>`;
    }
    // Days of current month
    for (let d = 1; d <= daysInMonth; d++) {
        const date   = new Date(year, month, d);
        const iso    = ymd(date);
        const free   = date >= today && freeTimes(iso).length > 0;
        const isTod  = date.getTime() === today.getTime();
        const isSel  = state.selectedDate === iso;

        let cls = 'cal-day';
        if (!free) cls += ' disabled';
        else if (isSel)      cls += ' selected';
        if (isTod)           cls += ' today';

        const dataAttr = free ? `data-date="${iso}" role="button" tabindex="0" aria-label="${formatBookingDate(iso)}" aria-pressed="${isSel}"` : '';
        cells += `<div class="${cls}" ${dataAttr}>${d}${isTod ? '<span class="cal-today-dot"></span>' : ''}</div>`;
    }
    // Trailing cells
    const total = startDow + daysInMonth;
    const trailing = total % 7 === 0 ? 0 : 7 - (total % 7);
    for (let i = 1; i <= trailing; i++) {
        cells += `<div class="cal-day other-month">${i}</div>`;
    }
    return cells;
}

function buildStep5() {
    const free = state.selectedDate ? freeTimes(state.selectedDate) : [];
    const timePills = state.selectedDate
        ? free.map(time => `<button type="button" class="time-pill ${state.selectedTime === time ? 'selected' : ''}" data-time="${time}">${time}</button>`).join('')
        : '<div class="proposed-slots-empty">Najprej izberite datum.</div>';

    const { calendarYear: yr, calendarMonth: mo } = state;
    const prevOk = !(yr === new Date().getFullYear() && mo <= new Date().getMonth());

    // Render list of proposed slots
    const proposedListHtml = state.proposedSlots.length === 0
        ? `<div class="proposed-slots-empty">Niste še dodali nobenega predloga. Izberite datum in čas zgoraj ter kliknite "Dodaj ta termin".</div>`
        : state.proposedSlots.map((slot, idx) => `
            <div class="proposed-slot-item">
                <div class="psi-info">
                    <i data-lucide="calendar"></i>
                    <span><strong>${formatBookingDate(slot.date)}</strong> ob ${slot.time}</span>
                </div>
                <button class="psi-remove-btn" data-idx="${idx}" title="Odstrani" aria-label="Odstrani termin">
                    <i data-lucide="x"></i>
                </button>
            </div>
        `).join('');

    const canAdd = state.selectedDate && state.selectedTime && state.proposedSlots.length < MAX_SLOTS;

    return `
    <div class="wizard-step">
        <h2 class="step-title"><i data-lucide="calendar"></i> Predlagajte termine za rezervacijo</h2>
        <p class="step-subtitle-hint" style="font-size:0.8rem;color:var(--biz-muted);margin:-0.5rem 0 1.25rem 2.1rem;">Predlagajte enega ali več terminov (največ ${MAX_SLOTS}), ko imate čas. Ponudnik bo potrdil enega izmed njih.</p>
        
        <div class="datetime-layout">
            <div class="cal-section">
                <div class="dt-section-label">Izberite datum</div>
                <div class="cal-widget glass-card">
                    <div class="cal-header">
                        <button type="button" class="cal-nav-btn" id="calPrev" aria-label="Prejšnji mesec" ${prevOk ? '' : 'disabled'}>
                            <i data-lucide="chevron-left"></i>
                        </button>
                        <span class="cal-month-label">${SL_MONTHS[mo]} ${yr}</span>
                        <button type="button" class="cal-nav-btn" id="calNext" aria-label="Naslednji mesec">
                            <i data-lucide="chevron-right"></i>
                        </button>
                    </div>
                    <div class="cal-dow-row">
                        ${SL_DOW.map(d => `<span>${d}</span>`).join('')}
                    </div>
                    <div class="cal-grid" id="calGrid">
                        ${buildCalendarGrid(yr, mo)}
                    </div>
                    ${state.selectedDate ? `<div class="cal-selected-label">
                        <i data-lucide="check-circle" style="width:13px;height:13px;"></i>
                        ${formatBookingDate(state.selectedDate)}
                    </div>` : ''}
                </div>
            </div>

            <div class="time-section">
                <div class="dt-section-label">Izberite uro</div>
                <div class="time-grid">${timePills}</div>
                
                <button class="add-slot-btn" id="addProposedSlotBtn" ${canAdd ? '' : 'disabled'}>
                    <i data-lucide="plus"></i> Dodaj ta termin v predloge
                </button>
            </div>
        </div>

        <div class="proposed-slots-section glass-card">
            <div class="proposed-slots-header">
                <i data-lucide="list-todo" style="color:var(--color-primary-start); width: 14px; height: 14px;"></i>
                Vaši predlagani termini (${state.proposedSlots.length})
            </div>
            <div class="proposed-slots-list-container">
                ${proposedListHtml}
            </div>
        </div>

        <div class="notes-section" style="margin-top: 1.5rem;">
            <label class="dt-section-label" for="bookingNotes" style="display:block;">Opomba za ponudnika (neobvezno)</label>
            <textarea id="bookingNotes" class="glass-input" rows="2" maxlength="2000"
                placeholder="Npr. Prosim pokličite dan prej...">${escHtml(state.notes)}</textarea>
        </div>
    </div>`;
}

function redrawStep5() {
    const wizard = document.getElementById('bookingWizard');
    wizard.innerHTML = buildStep5();
    // The entrance animation belongs to a new step, not to every click in the calendar.
    wizard.firstElementChild.style.animation = 'none';
    bindStep5();
    if (window.lucide) window.lucide.createIcons();
}

function bindStep5() {
    const move = step => {
        const now = new Date();
        const month = new Date(state.calendarYear, state.calendarMonth + step, 1);
        if (month < new Date(now.getFullYear(), now.getMonth(), 1) || month > new Date(now.getFullYear(), now.getMonth() + MONTHS_AHEAD, 1)) return;
        state.calendarYear = month.getFullYear();
        state.calendarMonth = month.getMonth();
        redrawStep5();
    };
    document.getElementById('calPrev').addEventListener('click', () => move(-1));
    document.getElementById('calNext').addEventListener('click', () => move(1));

    const pickDay = event => {
        const cell = event.target.closest('.cal-day[data-date]');
        if (!cell || (event.type === 'keydown' && !['Enter', ' '].includes(event.key))) return;
        event.preventDefault();
        state.selectedDate = cell.dataset.date;
        state.selectedTime = null;
        redrawStep5();
    };
    document.getElementById('calGrid').addEventListener('click', pickDay);
    document.getElementById('calGrid').addEventListener('keydown', pickDay);

    document.querySelectorAll('.time-pill').forEach(btn => btn.addEventListener('click', () => {
        state.selectedTime = btn.dataset.time;
        redrawStep5();
    }));
    document.getElementById('addProposedSlotBtn').addEventListener('click', () => {
        const { selectedDate: date, selectedTime: time } = state;
        if (!state.proposedSlots.some(s => s.date === date && s.time === time)) state.proposedSlots.push({ date, time });
        state.selectedTime = null;
        clearStepError();
        redrawStep5();
    });
    document.querySelectorAll('.psi-remove-btn').forEach(btn => btn.addEventListener('click', () => {
        state.proposedSlots.splice(Number(btn.dataset.idx), 1);
        redrawStep5();
    }));
    document.getElementById('bookingNotes').addEventListener('input', event => { state.notes = event.target.value; });
}

// ── STEP 6: Summary & Confirm ─────────────────────────────────
function buildStep6() {
    const biz = state.business;
    const vehicle = state.vehicles.find(v => v.id === state.selectedVehicleId);
    const { lineItems, total, hasQuoteItems } = calculateTotal(state.business.services, state.selectedServiceIds);

    // Generate service number preview (final saved on confirm)
    if (!state.serviceNumber) state.serviceNumber = generateServiceNumber();

    const serviceLines = lineItems.map(item => `
        <div class="confirm-line-item">
            <span class="confirm-line-label">${escHtml(item.label)}</span>
            <strong class="confirm-line-price">${escHtml(item.priceLabel)}</strong>
        </div>
    `).join('');

    return `
    <div class="wizard-step">
        <h2 class="step-title"><i data-lucide="clipboard-check"></i> Preglejte in pošljite rezervacijo</h2>
        <div class="confirm-layout">

            <!-- Service number badge -->
            <div class="confirm-service-number-card glass-card">
                <div class="csn-icon"><i data-lucide="hash"></i></div>
                <div>
                    <div class="csn-label">Številka storitve</div>
                    <div class="csn-value">${state.serviceNumber}</div>
                </div>
                <div class="confirm-qr-mini">
                    <canvas id="confirmQRMini"></canvas>
                </div>
            </div>

            <div class="confirm-section glass-card">
                <div class="confirm-section-label">Podjetje</div>
                <div class="confirm-section-value">${escHtml([biz.name, biz.location.city].filter(Boolean).join(' · '))}</div>
            </div>

            <div class="confirm-section glass-card">
                <div class="confirm-section-label">Vozilo</div>
                <div class="confirm-section-value">
                    ${escHtml(vehicleLabel(vehicle) || '—')}
                </div>
            </div>



            <div class="confirm-section glass-card">
                <div class="confirm-section-label">Storitve in cene</div>
                <div class="confirm-section-value">${serviceLines}</div>
            </div>

            <div class="confirm-section glass-card">
                <div class="confirm-section-label">Predlagani termini (ponudnik potrdi enega)</div>
                <div class="confirm-section-value">
                    <ul style="margin: 0.25rem 0 0; padding-left: 1.25rem; font-size: 0.82rem; line-height: 1.5;">
                        ${state.proposedSlots.map(slot => {
                            return `<li><strong>${formatBookingDate(slot.date)}</strong> ob ${slot.time}</li>`;
                        }).join('')}
                    </ul>
                    ${state.notes ? `<br><small style="color:var(--biz-muted);">Opomba: ${escHtml(state.notes)}</small>` : ''}
                </div>
            </div>

            <div class="confirm-total-card">
                <span class="confirm-total-label">${totalLabel(total)}</span>
                <span class="confirm-total-price">${totalText(total)}</span>
            </div>

            ${hasQuoteItems ? `<p class="confirm-quote-note">
                * Nekatere storitve so po ogledu in niso vključene v skupno ceno.
            </p>` : ''}

            <button class="btn-confirm-booking" id="confirmBookingBtn">
                <i data-lucide="check-circle"></i> Pošlji rezervacijo
            </button>
        </div>
    </div>`;
}

function bindStep6() {
    document.getElementById('confirmBookingBtn')?.addEventListener('click', confirmBooking);

    // Render QR preview
    renderQRCanvas('confirmQRMini', state.serviceNumber);
}

// ── Confirm and save booking ──────────────────────────────────
async function confirmBooking() {
    const vehicle = state.vehicles.find(v => v.id === state.selectedVehicleId);
    const { total } = calculateTotal(state.business.services, state.selectedServiceIds);
    const serviceNumber = state.serviceNumber || generateServiceNumber();

    const btn = document.getElementById('confirmBookingBtn');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i data-lucide="loader"></i> Shranjujem...';
        if (window.lucide) window.lucide.createIcons();
    }

    const bookingData = {
        userId: state.user.id,
        businessId: state.businessId,
        businessName: state.business.name,
        vehicleId: state.selectedVehicleId,
        vehicleLabel: vehicleLabel(vehicle),
        // Names are stored so the booking stays readable after the price list changes.
        services: state.business.services.filter(s => state.selectedServiceIds.includes(s.id)).map(s => s.name),
        serviceIds: state.selectedServiceIds,
        totalPrice: total || null,
        date: state.proposedSlots[0].date,
        time: state.proposedSlots[0].time,
        proposedSlots: state.proposedSlots,
        notes: state.notes.trim(),
        serviceNumber,
        customerName: state.customerName,
        customerContact: state.user.email || '',
    };

    let saved;
    try {
        saved = await saveBooking(bookingData);
        if (window.store && window.store.addBooking) {
            window.store.addBooking(saved);
        }
    } catch (e) {
        showStepError(failureText(e, 'Napaka pri shranjevanju rezervacije. Poskusite ponovno.'));
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i data-lucide="check-circle"></i> Pošlji rezervacijo';
            if (window.lucide) window.lucide.createIcons();
        }
        return;
    }

    // Build Google Calendar URL
    const gCalUrl = buildGoogleCalendarUrl(saved, state.business);

    // Hide nav buttons
    const nav = document.getElementById('bookingNav');
    if (nav) nav.style.display = 'none';

    // Show success state
    const wizard = document.getElementById('bookingWizard');
    wizard.classList.remove('step-exit', 'step-enter');
    wizard.innerHTML = `
    <div class="booking-success">
        <div class="success-icon"><i data-lucide="check-circle"></i></div>
        <h2 class="success-title">Rezervacija je poslana</h2>
        <p class="success-subtitle">
            Ponudnik mora potrditi enega od predlaganih terminov.
            Stanje rezervacije spremljajte v <a href="/dashboard?tab=bookings">svojem profilu</a>.
        </p>

        <!-- Service number + QR -->
        <div class="success-sn-block">
            <div class="success-sn-left">
                <div class="success-sn-label">Številka storitve</div>
                <div class="success-sn-value">${serviceNumber}</div>
                <div class="success-sn-hint">
                    <i data-lucide="info" style="width:11px;height:11px;"></i>
                    Pokažite QR kodo serviserju ob prihodu
                </div>
            </div>
            <div class="success-qr-wrap">
                <canvas id="successQRCanvas"></canvas>
            </div>
        </div>

        <div class="success-details">
            <div class="success-detail-row">
                <span class="success-detail-key">Podjetje</span>
                <span class="success-detail-val">${escHtml(state.business.name)}</span>
            </div>
            <div class="success-detail-row">
                <span class="success-detail-key">Predlagani termini</span>
                <span class="success-detail-val">
                    ${state.proposedSlots.map(slot => `${formatBookingDate(slot.date)} (${slot.time})`).join(', ')}
                </span>
            </div>
            <div class="success-detail-row">
                <span class="success-detail-key">${totalLabel(total)}</span>
                <span class="success-detail-val">${totalText(total)}</span>
            </div>
            <div class="success-detail-row">
                <span class="success-detail-key">Status</span>
                <span class="success-detail-val pending">Čaka potrditve</span>
            </div>
        </div>

        <div class="success-actions">
            <a href="${escHtml(gCalUrl)}" target="_blank" rel="noopener" class="btn-gcal">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style="flex-shrink:0">
                    <rect x="3" y="4" width="18" height="18" rx="2" stroke="currentColor" stroke-width="2"/>
                    <path d="M16 2v4M8 2v4M3 10h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                    <path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" stroke="#4285f4" stroke-width="2.5" stroke-linecap="round"/>
                </svg>
                Prvi predlog shrani v Google Koledar
            </a>
            <a href="/dashboard?tab=bookings" class="booking-btn-primary" style="text-decoration:none;">
                <i data-lucide="layout-dashboard"></i> Pojdi na profil
            </a>
        </div>
    </div>`;

    // Render QR code on the canvas
    renderQRCanvas('successQRCanvas', serviceNumber);

    // Hide summary on mobile
    const summary = document.getElementById('bookingSummary');
    if (summary) summary.style.display = 'none';

    if (window.lucide) window.lucide.createIcons();
}

// ── Navigation ────────────────────────────────────────────────
function showStep(step) {
    state.currentStep = step;
    clearStepError();
    renderProgress();
    renderStep(step);
    updateNavButtons();
    scrollToTopOnMobile();
}

function goNext() {
    const error = validateStep(state.currentStep);
    if (error) showStepError(error);
    else if (state.currentStep < getStepLabels().length) showStep(state.currentStep + 1);
}

function goBack() {
    if (state.currentStep > 1) showStep(state.currentStep - 1);
}

function showStepError(msg) {
    let err = document.getElementById('wizardError');
    if (!err) {
        err = document.createElement('div');
        err.id = 'wizardError';
        err.setAttribute('role', 'alert');
        err.style.cssText = 'background:#fef2f2;border:1px solid #fecaca;border-radius:0.75rem;padding:0.65rem 1rem;font-size:0.82rem;color:#dc2626;font-weight:600;margin-bottom:0.75rem;display:flex;align-items:center;gap:0.4rem;';
        err.innerHTML = '<i data-lucide="alert-circle" style="width:14px;height:14px;flex-shrink:0;"></i><span></span>';
        const wizard = document.getElementById('bookingWizard');
        wizard?.insertAdjacentElement('afterend', err);
    }
    err.querySelector('span').textContent = msg;
    err.style.display = 'flex';
    if (window.lucide) window.lucide.createIcons();
}

function clearStepError() {
    document.getElementById('wizardError')?.remove();
}

// ── Build biz context card ────────────────────────────────────
function renderBizContext() {
    const biz = state.business;
    if (!biz) return;
    const el = document.getElementById('bookingBizContext');
    if (!el) return;

    const labels = getTypeLabels(biz);
    const types = biz.businessTypes.map((type, i) => `<span class="booking-biz-type-badge ${type}">${escHtml(labels[i])}</span>`).join('');

    el.innerHTML = `
        ${biz.logo ? `<img class="booking-biz-logo" src="${escHtml(biz.logo)}" alt="" />` : ''}
        <div class="booking-biz-info">
            <div class="booking-biz-name">${escHtml(biz.name)}</div>
            <div class="booking-biz-meta">
                <i data-lucide="map-pin"></i>${escHtml(biz.location.city)}
                &nbsp;${types}
            </div>
        </div>
        <a href="/poslovni-profil?id=${encodeURIComponent(biz.id)}" class="booking-back" style="margin:0;font-size:0.75rem;">
            Profil →
        </a>
    `;
    if (window.lucide) window.lucide.createIcons();
}

// ── Page init ─────────────────────────────────────────────────
function showNotice(title, text, link) {
    document.getElementById('bookingNav').style.display = 'none';
    document.getElementById('bookingSummary').style.display = 'none';
    document.getElementById('bookingWizard').innerHTML = `
        <div class="booking-error" role="alert">
            <h2>${escHtml(title)}</h2>
            <p>${escHtml(text)}</p>
            <a href="${escHtml(link[0])}">${escHtml(link[1])}</a>
        </div>`;
    window.lucide?.createIcons();
}

export async function initBookingPage() {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    document.addEventListener('beforeRouteChange', () => controller.abort(), { once: true, signal });
    resetState();

    const params = new URLSearchParams(location.search);
    state.businessId = params.get('businessId') || '';
    const profile = `/poslovni-profil?id=${encodeURIComponent(state.businessId)}`;
    const wizard = document.getElementById('bookingWizard');
    wizard.innerHTML = `<div class="step-empty" role="status">${t('loading', 'Nalagam…')}</div>`;

    const from = new Date();
    const to = new Date(from.getFullYear(), from.getMonth() + MONTHS_AHEAD + 1, 0);
    let session;
    try {
        [state.business, session] = await Promise.all([loadBusiness(state.businessId), supabase.auth.getSession()]);
        if (state.business?.verified) [state.busy, state.catalog] = await Promise.all([loadBusySlots(state.businessId, ymd(from), ymd(to)), loadCatalog(VEHICLE_CATALOG)]);
    } catch (error) {
        console.error('[Booking]', error);
        if (!signal.aborted) showNotice('Podatkov ni mogoče naložiti', 'Poskusite znova čez nekaj trenutkov.', [location.pathname + location.search, 'Poskusi znova']);
        return;
    }
    if (signal.aborted) return;

    const { business } = state;
    if (!business) return showNotice('Podjetje ni najdeno', 'Tega poslovnega profila ni.', ['/zemljevid', 'Nazaj na zemljevid']);
    if (!business.verified || !business.services.length) {
        const reason = business.isSample ? 'To je vzorčno podjetje.' : business.verified ? 'Podjetje še nima objavljenih storitev.' : 'Podjetje še ni potrjeno.';
        return showNotice('Spletno naročanje trenutno ni na voljo', `${reason} Rezervacija ni bila oddana.`, [profile, 'Nazaj na profil podjetja']);
    }
    state.user = session.data.session?.user;
    if (!state.user) return showNotice('Za rezervacijo se prijavite', 'Podjetje vam bo termin potrdilo v vašem računu.', [`/prijava?next=${encodeURIComponent(location.pathname + location.search)}`, 'Prijava']);
    if (state.user.id === business.ownerId) return showNotice('To je vaše podjetje', 'Termin lahko zaprete v poslovnem delu.', ['/b2b/rezervacije', 'Odpri rezervacije']);

    const { data: customer } = await supabase.from('profiles').select('display_name').eq('id', state.user.id).maybeSingle();
    if (signal.aborted) return;
    state.customerName = customer?.display_name || state.user.user_metadata?.full_name || '';
    state.vehicles = getVehiclesForUser(state.user.id);
    store.setVehicles(state.vehicles);
    if (business.servicesOffered.includes(params.get('service'))) state.selectedServiceIds = [params.get('service')];

    document.getElementById('bookingBackLabel').textContent = 'Nazaj na profil';
    document.getElementById('bookingBack').href = profile;
    document.addEventListener('click', event => {
        if (!event.target.closest('.custom-dropdown')) document.querySelectorAll('.custom-dropdown .open').forEach(el => el.classList.remove('open'));
    }, { signal });
    document.getElementById('wizardNext').addEventListener('click', goNext);
    document.getElementById('wizardBack').addEventListener('click', goBack);
    renderBizContext();
    showStep(1);
}

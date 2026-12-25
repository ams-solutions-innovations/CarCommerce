// Comparison of up to three vessels on MojaNavtika (CarCommerce has compare.autohub.js).
// The browser remembers only which listings were chosen. Everything shown is read again,
// so a changed price or a withdrawn listing is never presented as current.
import { PLATFORM } from '../config/platform.js';
import { getListingById, getListingsByIds } from '../services/listingService.js';
import { openSellerContact } from '../components/autohub/contact.js';
import { escHtml } from '../utils/escHtml.js';
import { key as lsKey } from '../config/storageKeys.js';
import { t } from '../core/i18n.js';
import { coverFirst } from '../lib/listingDisplay.js';
import { mapError } from '../utils/errorMap.js';
import { renderError, renderLoading } from '../utils/uiState.js';
import { NO_PHOTO, fuelLabel } from '../utils/listingUtils.js';
import { conditionLabel, ownersLabel, priceLabel, usageLabel } from '../utils/listingFacts.js';
import { cabinsAndBerths, engineMountLabel, enginePowerLabel, formatMetres, hullMaterialLabel } from '../utils/boatUi.js';

// The keys are saved with the visitor's choice of fields.
const FIELDS = [
    { key: 'year', icon: 'calendar', label: () => t('year', 'Letnik'), value: l => l.year },
    { key: 'condition', icon: 'badge-check', label: () => t('cl_condition', 'Stanje'), value: conditionLabel },
    { key: 'mileage', icon: 'clock', label: () => t('navtika_hours', 'Ure motorja'), value: usageLabel },
    { key: 'power', icon: 'gauge', label: () => t('navtika_power', 'Moč motorja'), value: enginePowerLabel },
    { key: 'engines', icon: 'cog', label: () => t('navtika_engine_count', 'Število motorjev'), value: l => (l.engineCount && l.powerKw ? `${l.engineCount}× ${engineMountLabel(l)}`.trim() : engineMountLabel(l)) },
    { key: 'fuel', icon: 'fuel', label: () => t('fuel', 'Gorivo'), value: l => fuelLabel(l.fuel) },
    { key: 'length', icon: 'ruler', label: () => t('navtika_length', 'Dolžina plovila'), value: l => formatMetres(l.lengthM) },
    { key: 'beam', icon: 'move-horizontal', label: () => t('navtika_beam', 'Širina'), value: l => formatMetres(l.beamM) },
    { key: 'cabins', icon: 'bed-double', label: () => t('navtika_cabins', 'Kabine in ležišča'), value: l => ((l.cabins || l.berths) > 0 ? cabinsAndBerths(l.cabins, l.berths) : '') },
    { key: 'hull', icon: 'ship', label: () => t('navtika_hull_material', 'Material trupa'), value: hullMaterialLabel },
    { key: 'owners', icon: 'users', label: () => t('previous_owners', 'Prejšnji lastniki'), value: ownersLabel },
    { key: 'location', icon: 'map-pin', label: () => t('location', 'Lokacija'), value: l => l.location?.city || l.location?.region },
    { key: 'seller', icon: 'user', label: () => t('seller', 'Prodajalec'), value: l => l.contact?.name || (l.sellerType === 'business' ? t('dealer', 'Navtični trgovec') : t('private_seller', 'Zasebni prodajalec')) },
];
const DEFAULT_VISIBLE = ['year', 'mileage', 'power', 'fuel', 'length', 'location', 'seller'];
const STORAGE_KEY_FIELDS = lsKey('compare_fields');

function readSaved(key, fallback) {
    try {
        const value = JSON.parse(localStorage.getItem(key));
        return Array.isArray(value) ? value : fallback;
    } catch {
        return fallback;
    }
}
const chosenListings = () => readSaved(lsKey('compare'), []);
const visibleFields = () => readSaved(STORAGE_KEY_FIELDS, DEFAULT_VISIBLE);

function saveChosen(list) {
    localStorage.setItem(lsKey('compare'), JSON.stringify(list));
    window.updateHeaderCompare?.();
}

export async function initComparePage() {
    const container = document.getElementById('compareContent');
    if (!container) return;
    const ids = chosenListings().map(({ id }) => id);
    if (ids.length) renderLoading(container);
    try {
        const listings = ids.length ? await getListingsByIds(ids) : new Map();
        if (container.isConnected) renderComparison(container, listings);
    } catch (err) {
        console.error('[Compare]', err);
        if (container.isConnected) renderError(container, { mapped: mapError(err), onRetry: initComparePage });
    }
}

function renderComparison(container, listings) {
    const chosen = chosenListings();
    if (!chosen.length) {
        container.innerHTML = `
            <div class="compare-empty">
                <i data-lucide="scale" class="compare-empty-icon"></i>
                <h2>${t('compare_empty_title', 'Niste izbrali nobenega plovila za primerjavo')}</h2>
                <p>${t('compare_empty_desc', 'Pojdite na oglasno desko in pri oglasih kliknite na ikono tehtnice, da jih dodate v primerjavo.')}</p>
                <a href="/oglasi"><i data-lucide="search" style="width:16px;height:16px;"></i> ${t('compare_go_listings', 'Pojdi na oglase')}</a>
            </div>`;
        window.lucide?.createIcons();
        return;
    }

    const visible = visibleFields();
    const fields = FIELDS.filter(({ key }) => visible.includes(key));
    const available = saved => {
        const listing = listings.get(String(saved.id));
        return listing?.status === 'active' && listing.platform === PLATFORM.id ? listing : null;
    };

    container.innerHTML = `
        <div class="compare-grid ${chosen.length === 3 ? 'cols-3' : 'cols-2'}">
            ${chosen.map(saved => columnHtml(saved, available(saved), fields)).join('')}
        </div>
        <div class="compare-actions">
            <button class="compare-clear-all" id="clearAllCompare">${t('compare_clear_all', 'Počisti vse')}</button>
            <button class="compare-edit-fields-btn" id="editFieldsBtn">
                <i data-lucide="sliders-horizontal" style="width:16px;height:16px;"></i> ${t('compare_edit_fields', 'Uredi polja')}
            </button>
            ${chosen.length < 3 ? `<a href="/oglasi" class="compare-add-more"><i data-lucide="plus" style="width:16px;height:16px;"></i> ${t('compare_add_more', 'Dodaj plovilo')}</a>` : ''}
        </div>
        ${fieldDialogHtml(visible)}`;
    window.lucide?.createIcons();

    container.querySelectorAll('.compare-contact-btn').forEach(button => button.addEventListener('click', async () => {
        button.disabled = true;
        try {
            // The seller may have sold it, or hidden the phone number, since the page opened.
            const fresh = await getListingById(button.closest('[data-compare-id]').dataset.compareId);
            if (!button.isConnected || fresh.platform !== PLATFORM.id || fresh.status !== 'active') throw new Error('not available');
            openSellerContact(fresh);
            button.disabled = false;
        } catch {
            button.textContent = t('contact_unavailable', 'Kontakt ni na voljo.');
        }
    }));
    container.querySelectorAll('.compare-remove-btn').forEach(button => button.addEventListener('click', () => {
        saveChosen(chosenListings().filter(({ id }) => String(id) !== button.dataset.removeId));
        renderComparison(container, listings);
    }));
    container.querySelector('#clearAllCompare').addEventListener('click', () => {
        saveChosen([]);
        renderComparison(container, listings);
    });
    bindFieldDialog(container, () => renderComparison(container, listings));
}

function columnHtml(saved, listing, fields) {
    const title = listing ? listing.title || [listing.make, listing.model].filter(Boolean).join(' ') : saved.title;
    const photo = (listing && coverFirst(listing)[0]) || saved.image || NO_PHOTO;
    return `
        <div class="compare-col" data-compare-id="${escHtml(saved.id)}">
            <div class="compare-col-img">
                <img src="${escHtml(photo)}" alt="${escHtml(title)}" loading="lazy">
            </div>
            <div class="compare-col-header">
                <h2 class="compare-col-title">${listing ? `<a href="/oglas?id=${encodeURIComponent(listing.id)}" style="color:inherit;text-decoration:none;">${escHtml(title)}</a>` : escHtml(title)}</h2>
                ${listing ? `<div class="compare-col-price-row"><span class="compare-col-price">${escHtml(priceLabel(listing))}</span></div>`
        : `<p class="compare-col-subtitle">${t('navtika_listing_gone', 'Oglas ne obstaja ali ni več objavljen.')}</p>`}
            </div>
            <div class="compare-specs">${listing ? fields.map(({ icon, label, value }) => `
                <div class="compare-spec-row">
                    <span class="compare-spec-label"><i data-lucide="${icon}"></i> ${label()}</span>
                    <span class="compare-spec-value">${escHtml(value(listing) || '—')}</span>
                </div>`).join('') : ''}</div>
            <div class="compare-col-footer">
                <button class="compare-remove-btn" data-remove-id="${escHtml(saved.id)}">
                    <i data-lucide="x"></i> ${t('compare_remove', 'Odstrani')}
                </button>
                ${listing ? `
                <button type="button" class="compare-contact-btn">
                    <i data-lucide="mail"></i> ${t('contact', 'Kontakt')}
                </button>` : ''}
            </div>
        </div>`;
}

function fieldDialogHtml(visible) {
    const checkboxes = FIELDS.map(({ key, icon, label }) => `
        <label class="cfe-field-row">
            <input type="checkbox" class="cfe-checkbox" value="${key}" ${visible.includes(key) ? 'checked' : ''}>
            <i data-lucide="${icon}" class="cfe-field-icon"></i>
            <span>${label()}</span>
            <span class="cfe-toggle" aria-hidden="true"></span>
        </label>`).join('');

    return `
        <div class="cfe-backdrop" id="cfeBackdrop" style="display:none;">
            <div class="cfe-modal" role="dialog" aria-modal="true" aria-label="${t('compare_modal_fields_title', 'Prikazana polja')}">
                <div class="cfe-modal-header">
                    <span class="cfe-modal-title">${t('compare_modal_fields_title', 'Prikazana polja')}</span>
                    <button class="cfe-close-btn" id="cfeClose" aria-label="${t('close', 'Zapri')}">
                        <i data-lucide="x"></i>
                    </button>
                </div>
                <div class="cfe-field-list">${checkboxes}</div>
                <div class="cfe-modal-footer">
                    <button class="cfe-reset-btn" id="cfeReset">${t('compare_reset_defaults', 'Privzeto')}</button>
                    <button class="cfe-save-btn" id="cfeSave">${t('save', 'Shrani')}</button>
                </div>
            </div>
        </div>`;
}

function bindFieldDialog(container, onSave) {
    const backdrop = container.querySelector('#cfeBackdrop');
    const close = () => { backdrop.style.display = 'none'; };
    const boxes = [...container.querySelectorAll('.cfe-checkbox')];

    container.querySelector('#editFieldsBtn').addEventListener('click', () => { backdrop.style.display = 'flex'; });
    container.querySelector('#cfeClose').addEventListener('click', close);
    backdrop.addEventListener('click', event => { if (event.target === backdrop) close(); });
    container.querySelector('#cfeReset').addEventListener('click', () => {
        for (const box of boxes) box.checked = DEFAULT_VISIBLE.includes(box.value);
    });
    container.querySelector('#cfeSave').addEventListener('click', () => {
        localStorage.setItem(STORAGE_KEY_FIELDS, JSON.stringify(boxes.filter(box => box.checked).map(box => box.value)));
        onSave();
    });
}

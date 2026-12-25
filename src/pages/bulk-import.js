// bulk-import.js — B2B bulk listing import from a Carcommerce AI Converter JSON file.
// Only accessible to verified business users.

import { mountB2BShell } from '../layouts/b2b-layout.js';
import { getB2BProfile, isVerifiedBusiness } from '../core/b2bContext.js';
import { getMyBusiness } from '../services/b2bService.js';
import { createListing } from '../services/listingService.js';
import { BOAT_CATEGORIES, draftProblems } from '../lib/listingDraft.js';
import { ALL_EQUIPMENT_VALUES } from '../data/equipment.js';
import { currentUser } from '../lib/currentUser.js';
import { getCurrentLang, t } from '../core/i18n.js';
import { PLATFORM } from '../config/platform.js';
import { notifyError, plural } from '../utils/b2bUi.js';
import { failureText } from '../utils/errorMap.js';

const REQUIRED_FORMAT = 'mojavto-bulk-v1';

// Real path (History-API router) of the listing editor; create-listing reads ?edit=<id>.
function editListingUrl(id) {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
    return `${base}/novi-oglas?edit=${encodeURIComponent(id)}`;
}

const BOATS = PLATFORM.id === 'navtika';

const SAMPLE = BOATS ? [
    {
        category: 'colni', subcategory: 'motorni-coln', bodyType: 'Gliser', make: 'Quicksilver', model: 'Activ 675', year: 2021, condition: 'Rabljeno',
        lengthM: 6.45, beamM: 2.55, draughtM: 0.5, hullMaterial: 'Poliester', color: 'Bela',
        fuel: 'Bencin', engineBrand: 'Mercury', powerKw: 147, engineHoursUsed: 180, priceEur: 54900, priceInclVat: true,
        description: 'Redno servisirano plovilo, prvi lastnik, pripravljeno na sezono.', equipment: ['bimini', 'vhf_radio'],
    },
    {
        category: 'jadrnice', subcategory: 'jadrnica', bodyType: 'jadrnica', make: 'Bavaria', model: 'Cruiser 37', year: 2016, condition: 'Rabljeno',
        lengthM: 11.3, beamM: 3.67, draughtM: 1.95, cabins: 3, berths: 6, hullMaterial: 'Poliester', color: 'Bela',
        fuel: 'Dizel', engineBrand: 'Volvo Penta', powerKw: 14, engineHoursUsed: 1450, priceEur: 82000,
        description: 'Jadrnica z novimi jadri, teak palubo in obnovljenim salonom.', equipment: ['autopilot'],
    },
] : [
    {
        make: 'Volkswagen', model: 'Passat', variant: '2.0 TDI Business DSG', year: 2022, mileageKm: 64500, fuel: 'Dizel',
        transmission: 'Avtomatski', powerKw: 110, engineCc: 1968, bodyType: 'Karavan', color: 'Srebrna', condition: 'Rabljeno',
        priceEur: 24900, priceInclVat: true, previousOwnersCount: 1,
        description: 'Odlično ohranjeno službeno vozilo s potrjeno servisno knjigo.', equipment: ['Climate', 'AdaptiveCruise', 'LED'],
    },
    {
        make: 'Škoda', model: 'Octavia', variant: '1.5 TSI Style', year: 2023, mileageKm: 28900, fuel: 'Petrol',
        transmission: 'Ročni', powerKw: 110, engineCc: 1498, bodyType: 'Kombilimuzina', color: 'Modra', condition: 'Rabljeno',
        priceEur: 22400, priceInclVat: true, description: 'Slovensko poreklo, tovarniška garancija do konca leta.', equipment: ['CruiseControl'],
    },
];

function downloadSampleJson() {
    const sample = { format: REQUIRED_FORMAT, generatedAt: new Date().toISOString(), listings: SAMPLE };
    const blob = new Blob([JSON.stringify(sample, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vzorec-uvoza.mojavto.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function initBulkImportPage() {
    const main = mountB2BShell({ activeRoute: '/b2b/bulk-import', title: t('bi_title', 'Skupinski uvoz oglasov') });
    if (!main) return;

    if (!isVerifiedBusiness()) {
        main.innerHTML = `
            <div class="bi-wrap">
                <div class="b2b-card" style="max-width:680px;margin:0 auto;display:grid;gap:1rem;">
                    <div style="display:flex;align-items:flex-start;gap:0.85rem;">
                        <div class="b2b-kpi-icon" style="background:#fef3c7;color:#b45309;"><i data-lucide="shield-alert"></i></div>
                        <div>
                            <h2 style="margin:0 0 0.35rem;font-size:1.15rem;">${t('bi_not_verified_title', 'Skupinski uvoz je na voljo verificiranim partnerjem')}</h2>
                            <p style="margin:0;color:var(--b2b-muted);font-size:0.9rem;line-height:1.5;">
                                ${t('bi_not_verified', 'Za samodejni uvoz večjega števila vozil iz DMS sistema ali datoteke .mojavto.json mora biti vaše podjetje verificirano. Med čakanjem na potrditev si lahko prenesete vzorčno shemo ali posamezne oglase oddate ročno.')}
                            </p>
                        </div>
                    </div>
                    <div style="background:var(--b2b-bg);border:1px solid var(--b2b-border);border-radius:0.65rem;padding:0.9rem 1rem;font-size:0.84rem;color:var(--b2b-muted);">
                        <strong style="color:var(--b2b-ink);display:block;margin-bottom:0.35rem;">Kako deluje uvoz (${REQUIRED_FORMAT})?</strong>
                        1. Pripravite ali pretvorite zalogo v format <code>.mojavto.json</code> &rarr; 2. Preglejte veljavnost vrstic v predogledu &rarr; 3. Z enim klikom ustvarite oglase in jim dodajte fotografije.
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:0.6rem;align-items:center;">
                        <a href="/b2b/profil" class="btn b2b-btn-primary"><i data-lucide="building-2"></i> Dopolni profil podjetja</a>
                        <button type="button" id="biDownloadSample" class="btn b2b-btn-secondary"><i data-lucide="download"></i> Prenesi vzorčni .mojavto.json</button>
                        <a href="/novi-oglas" class="btn b2b-btn-secondary"><i data-lucide="plus"></i> Objavi posamezen oglas</a>
                    </div>
                </div>
            </div>`;
        if (window.lucide) window.lucide.createIcons();
        document.getElementById('biDownloadSample')?.addEventListener('click', downloadSampleJson);
        return;
    }

    renderUploadStep(main);
}

// ── Step 1: file picker ───────────────────────────────────────────────────────

function renderUploadStep(main) {
    main.innerHTML = `
        <div class="bi-wrap">
            <div class="b2b-card bi-upload-card">
                <div class="bi-upload-area" id="biDropZone">
                    <i data-lucide="file-json"></i>
                    <p class="bi-upload-hint">${t('bi_drop_hint', 'Povlecite datoteko .mojavto.json sem ali')}</p>
                    <label class="btn b2b-btn-primary bi-file-label">
                        ${t('bi_choose_file', 'Izberite datoteko')}
                        <input type="file" id="biFileInput" accept=".json" hidden>
                    </label>
                    <p class="bi-format-note">${t('bi_format_note', 'Sprejemamo samo datoteke v formatu mojavto-bulk-v1 (Carcommerce AI Converter).')}</p>
                    <button type="button" id="biDownloadSample" class="btn b2b-btn-secondary btn-sm" style="margin-top:0.5rem;">
                        <i data-lucide="download"></i> Prenesi vzorčni .mojavto.json
                    </button>
                </div>
                <div id="biError" class="bi-error" hidden></div>
            </div>
        </div>`;

    if (window.lucide) window.lucide.createIcons();
    document.getElementById('biDownloadSample')?.addEventListener('click', downloadSampleJson);

    const fileInput = document.getElementById('biFileInput');
    const dropZone = document.getElementById('biDropZone');
    const errorEl = document.getElementById('biError');

    fileInput.addEventListener('change', () => {
        if (fileInput.files[0]) handleFile(fileInput.files[0], main, errorEl);
    });

    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('bi-drag-over'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('bi-drag-over'));
    dropZone.addEventListener('drop', e => {
        e.preventDefault();
        dropZone.classList.remove('bi-drag-over');
        const file = e.dataTransfer.files[0];
        if (file) handleFile(file, main, errorEl);
    });
}

// ── File parsing ──────────────────────────────────────────────────────────────

function handleFile(file, main, errorEl) {
    const reader = new FileReader();
    reader.onload = evt => {
        let parsed;
        try {
            parsed = JSON.parse(evt.target.result);
        } catch {
            showError(errorEl, t('bi_err_json', 'Datoteka ni veljavna JSON datoteka.'));
            return;
        }
        if (parsed?.format !== REQUIRED_FORMAT) {
            showError(errorEl, t('bi_err_format', `Format ni podprt. Pričakovano: ${REQUIRED_FORMAT}, prejeto: "${parsed?.format || '?'}".`));
            return;
        }
        if (!Array.isArray(parsed.listings) || parsed.listings.length === 0) {
            showError(errorEl, t('bi_err_empty', 'Datoteka ne vsebuje nobenih oglasov.'));
            return;
        }
        renderPreviewStep(main, parsed.listings);
    };
    reader.readAsText(file);
}

function showError(el, msg) {
    el.textContent = msg;
    el.hidden = false;
}

// ── Step 2: preview table ─────────────────────────────────────────────────────

/** Why a listing from the file cannot be published; empty when it can. */
function problemsOf(draft) {
    const problems = draftProblems(draft);
    // Without its type a vessel would appear in no search.
    if (BOATS && !BOAT_CATEGORIES.includes(draft.category)) problems.unshift(t('bi_boat_category', { types: BOAT_CATEGORIES.join(', ') }));
    return problems;
}

function renderPreviewStep(main, rawListings) {
    const rows = rawListings.map((listing, idx) => {
        const draft = listing && typeof listing === 'object' ? listing : {};
        const problems = problemsOf(draft);
        const unknown = [draft.equipment].flat().filter(value => value && !ALL_EQUIPMENT_VALUES.includes(value));
        return { idx, draft, valid: !problems.length, selected: !problems.length,
            notes: [...problems, ...(unknown.length ? [`${t('bi_unknown_equipment', 'Neznana oprema, ki ne bo uvožena')}: ${unknown.join(', ')}.`] : [])] };
    });

    main.innerHTML = `
        <div class="bi-wrap">
            <div class="b2b-card">
                <div class="bi-preview-header">
                    <div>
                        <h2>${t('bi_preview_title', 'Pregled uvoza')}</h2>
                        <p class="bi-preview-sub" id="biSelCount"></p>
                    </div>
                    <div class="bi-preview-actions">
                        <button id="biSelectAll" class="btn b2b-btn-secondary">${t('bi_select_all', 'Izberi vse veljavne')}</button>
                        <button id="biImportBtn" class="btn b2b-btn-primary" disabled>
                            <i data-lucide="upload"></i> <span id="biImportBtnLabel">${t('bi_import_btn', 'Ustvari oglase')}</span>
                        </button>
                    </div>
                </div>

                <div class="bi-table-wrap">
                    <table class="bi-table" id="biTable">
                        <thead>
                            <tr>
                                <th class="bi-col-check"><span class="visually-hidden">${t('bi_col_select', 'Izbor')}</span></th>
                                <th>${t('bi_col_vehicle', 'Vozilo')}</th>
                                <th>${t('bi_col_year', 'Letnik')}</th>
                                <th>${t('bi_col_fuel', 'Gorivo')}</th>
                                <th>${t('bi_col_price', 'Cena')}</th>
                                <th>${t('bi_col_status', 'Status')}</th>
                            </tr>
                        </thead>
                        <tbody id="biTableBody"></tbody>
                    </table>
                </div>
            </div>
        </div>`;

    if (window.lucide) window.lucide.createIcons();

    renderTableRows(rows);
    updateSelCount(rows);

    document.getElementById('biSelectAll').addEventListener('click', () => {
        rows.forEach(r => { if (r.valid) r.selected = true; });
        renderTableRows(rows);
        updateSelCount(rows);
    });

    document.getElementById('biImportBtn').addEventListener('click', () => {
        const selected = rows.filter(r => r.selected);
        if (selected.length > 0) runImport(main, selected.map(r => r.draft));
    });
}

function renderTableRows(rows) {
    const tbody = document.getElementById('biTableBody');
    if (!tbody) return;
    tbody.innerHTML = rows.map(r => {
        const { valid } = r;
        const vehicleName = [r.draft.make, r.draft.model, r.draft.variant].filter(Boolean).join(' ') || '—';
        const price = r.draft.priceEur ? `${Number(r.draft.priceEur).toLocaleString('sl-SI', { useGrouping: 'always' })} €` : '—';
        return `
            <tr class="bi-row ${!valid ? 'bi-row-invalid' : ''} ${r.selected ? 'bi-row-selected' : ''}" data-idx="${r.idx}">
                <td class="bi-col-check">
                    <input type="checkbox" class="bi-row-check" aria-label="${esc(vehicleName)}" data-idx="${r.idx}"
                        ${r.selected ? 'checked' : ''} ${!valid ? 'disabled' : ''}>
                </td>
                <td class="bi-col-vehicle">${esc(vehicleName)}</td>
                <td>${esc(String(r.draft.year || '—'))}</td>
                <td>${esc(r.draft.fuel || '—')}</td>
                <td>${esc(price)}</td>
                <td>
                    <span class="bi-badge ${valid ? 'bi-badge-ok' : 'bi-badge-err'}">${valid ? t('bi_valid', 'Veljavno') : t('bi_invalid', 'Neveljavno')}</span>
                    ${r.notes.map(note => `<small class="bi-row-note">${esc(note)}</small>`).join('')}
                </td>
            </tr>`;
    }).join('');

    tbody.querySelectorAll('.bi-row-check').forEach(cb => {
        cb.addEventListener('change', () => {
            const idx = Number(cb.dataset.idx);
            const row = rows[idx];
            if (row) {
                row.selected = cb.checked;
                const tr = tbody.querySelector(`tr[data-idx="${idx}"]`);
                tr?.classList.toggle('bi-row-selected', cb.checked);
            }
            updateSelCount(rows);
        });
    });
}

function updateSelCount(rows) {
    const sel = rows.filter(r => r.selected).length;
    const total = rows.length;
    const invalid = rows.filter(r => !r.valid).length;
    const countEl = document.getElementById('biSelCount');
    const btnEl = document.getElementById('biImportBtn');
    const btnLabel = document.getElementById('biImportBtnLabel');
    if (countEl) {
        let msg = t('bi_sel_count', `Izbrano: ${sel} / ${total}`).replace('{sel}', sel).replace('{total}', total);
        if (invalid > 0) msg += ` — ${invalid} ${t('bi_invalid_count', 'neveljavnih (preskočeno)')}`;
        countEl.textContent = msg;
    }
    if (btnEl) btnEl.disabled = sel === 0;
    if (btnLabel) {
        btnLabel.textContent = sel > 0
            ? (getCurrentLang() === 'en' ? `Create ${sel} ${sel === 1 ? 'listing' : 'listings'}` : `Ustvari ${sel} ${plural(sel, 'oglas', 'oglasa', 'oglase', 'oglasov')}`)
            : t('bi_import_btn', 'Ustvari oglase');
    }
}

// ── Step 3: import execution ──────────────────────────────────────────────────

async function runImport(main, drafts) {
    const user = currentUser();
    if (!user) {
        notifyError(new Error(t('bi_err_auth', 'Niste prijavljeni. Prosimo, prijavite se in poskusite znova.')));
        return;
    }

    main.innerHTML = `
        <div class="bi-wrap">
            <div class="b2b-card">
                <h2>${t('bi_importing', 'Uvažam oglase…')}</h2>
                <div class="bi-progress-bar"><div class="bi-progress-fill" id="biProgressFill" style="width:0%"></div></div>
                <p class="bi-progress-label" id="biProgressLabel">0 / ${drafts.length}</p>
                <div id="biResultsList" class="bi-results-list"></div>
            </div>
        </div>`;

    // The same starting data as in the listing form of a business.
    const business = await getMyBusiness().catch(() => null);
    const own = draft => ({
        ...draft, entryType: 'bulk-import', sellerType: 'business',
        contact: { ...draft.contact, name: draft.contact?.name || business?.name },
        location: { ...draft.location, country: draft.location?.country || 'SI', region: draft.location?.region || getB2BProfile()?.region },
    });

    const results = [];
    const fillEl = document.getElementById('biProgressFill');
    const labelEl = document.getElementById('biProgressLabel');
    const listEl = document.getElementById('biResultsList');

    for (let i = 0; i < drafts.length; i++) {
        const draft = own(drafts[i]);
        let id = null;
        let err = null;
        try {
            id = await createListing(draft, [], [], user);
        } catch (e) {
            err = failureText(e);
        }
        results.push({ draft, id, err });

        const pct = Math.round(((i + 1) / drafts.length) * 100);
        if (fillEl) fillEl.style.width = `${pct}%`;
        if (labelEl) labelEl.textContent = `${i + 1} / ${drafts.length}`;

        // Render row as we go
        if (listEl) {
            const vehicleName = [draft.make, draft.model, draft.variant].filter(Boolean).join(' ') || '—';
            const row = document.createElement('div');
            row.className = `bi-result-row ${err ? 'bi-result-err' : 'bi-result-ok'}`;
            if (err) {
                row.innerHTML = `<i data-lucide="x-circle"></i> <span class="bi-result-name">${esc(vehicleName)}</span> <span class="bi-result-msg">${esc(err)}</span>`;
            } else {
                const editUrl = editListingUrl(id);
                row.innerHTML = `<i data-lucide="check-circle"></i> <span class="bi-result-name">${esc(vehicleName)}</span> <a href="${editUrl}" target="_blank" class="bi-result-link">${t('bi_add_photos', 'Dodaj fotografije →')}</a>`;
            }
            listEl.appendChild(row);
            if (window.lucide) window.lucide.createIcons();
        }
    }

    renderResultsStep(main, results);
}

// ── Step 4: completion ────────────────────────────────────────────────────────

function renderResultsStep(main, results) {
    const ok = results.filter(r => r.id);
    const failed = results.filter(r => r.err);

    const linksText = ok.map(r => {
        const name = [r.draft.make, r.draft.model, r.draft.variant].filter(Boolean).join(' ') || r.id;
        return `${name}: ${window.location.origin}${editListingUrl(r.id)}`;
    }).join('\n');

    main.innerHTML = `
        <div class="bi-wrap">
            <div class="b2b-card">
                <h2>${t('bi_done_title', 'Uvoz zaključen')}</h2>
                <p class="bi-done-summary">
                    <span class="bi-badge bi-badge-ok">${ok.length} ${t('bi_done_ok', 'uspešno')}</span>
                    ${failed.length > 0 ? `<span class="bi-badge bi-badge-err">${failed.length} ${t('bi_done_err', 'neuspešno')}</span>` : ''}
                </p>

                ${ok.length > 0 ? `
                <div class="bi-links-section">
                    <div class="bi-links-header">
                        <span>${t('bi_links_title', 'Oglasi — dodajte fotografije')}</span>
                        <button id="biCopyAll" class="btn b2b-btn-secondary bi-copy-btn">
                            <i data-lucide="copy"></i> ${t('bi_copy_links', 'Kopiraj vse povezave')}
                        </button>
                    </div>
                    <div class="bi-links-list">
                        ${ok.map(r => {
                            const name = [r.draft.make, r.draft.model, r.draft.variant].filter(Boolean).join(' ') || r.id;
                            const editUrl = editListingUrl(r.id);
                            return `<div class="bi-link-row">
                                <span class="bi-link-name">${esc(name)}</span>
                                <a href="${editUrl}" class="bi-result-link" target="_blank">${t('bi_add_photos', 'Dodaj fotografije →')}</a>
                            </div>`;
                        }).join('')}
                    </div>
                </div>` : ''}

                ${failed.length > 0 ? `
                <div class="bi-errors-section">
                    <h3>${t('bi_failed_title', 'Neuspeli oglasi')}</h3>
                    ${failed.map(r => {
                        const name = [r.draft.make, r.draft.model, r.draft.variant].filter(Boolean).join(' ') || '—';
                        return `<div class="bi-result-row bi-result-err"><i data-lucide="x-circle"></i> ${esc(name)} — ${esc(r.err)}</div>`;
                    }).join('')}
                </div>` : ''}

                <div class="bi-done-actions">
                    <a href="/b2b" class="btn b2b-btn-secondary">${t('bi_back_dashboard', 'Nazaj na pregled')}</a>
                    <button id="biImportAnother" class="btn b2b-btn-primary">${t('bi_import_another', 'Uvozi novo datoteko')}</button>
                </div>
            </div>
        </div>`;

    if (window.lucide) window.lucide.createIcons();

    document.getElementById('biCopyAll')?.addEventListener('click', () => {
        navigator.clipboard.writeText(linksText).then(() => {
            const btn = document.getElementById('biCopyAll');
            if (btn) btn.textContent = t('bi_copied', 'Kopirano!');
        }).catch(() => {});
    });

    document.getElementById('biImportAnother')?.addEventListener('click', () => {
        renderUploadStep(main);
    });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

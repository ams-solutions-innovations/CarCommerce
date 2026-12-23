import { escHtml } from '../utils/escHtml.js';
import { loadCatalog } from '../data/brandFiles.js';
import { scoreCases } from '../services/trust.js';
import { PLATFORM } from '../config/platform.js';
// Profile page — Carcommerce
// Moja garaža: add/manage vehicles with tire info
import { getVehicles, addVehicle, updateVehicle, deleteVehicle, getFavourites, removeFromFavourites } from '../services/garageService.js';
import { navigateTo } from '../router.js';

import { appendBrandOptions } from '../data/popularBrands.js';
import { appendModelOptions } from '../data/popularModels.js';
import { t } from '../core/i18n.js';
import { key as lsKey } from '../config/storageKeys.js';
import { scrollIntoViewOnMobile } from '../utils/viewport.js';
import { downloadMyGdprExport, incompleteExportMessage } from '../services/privacyExportService.js';
import { mountContactPrivacy } from '../components/contactPrivacy.js';
import { showToast } from '../utils/toast.js';

// Only the boat portal renders this page: the car portal has profile.autohub.js.
const CATALOG = PLATFORM.id === 'navtika' ? 'plovila' : 'avto';
const ICON = PLATFORM.thumbFallback;
// Tyres and mileage do not apply to boats; the inputs stay in the form, hidden.
const carOnly = PLATFORM.id === 'navtika' ? 'display:none' : 'display:contents';

export async function initProfilePage() {
    await renderProfile();
    const host = document.querySelector('.ah-profile-page, #app-container > div');
    if (host && location.pathname.endsWith('/profil')) void scoreCases(host);
}
async function renderProfile() {
    if(PLATFORM.id==='avto')return import('./profile.autohub.js').then(module=>module.initAutoHubProfilePage());
    const container = document.getElementById('app-container');
    if (!container) return;

    const user = window.__currentUser;
    if (!user) { navigateTo('/prijava'); return; }

    container.innerHTML = `
    <div style="max-width:900px;margin:2rem auto;padding:0 1rem;">

      <!-- Header -->
      <div style="display:flex;align-items:center;gap:1rem;margin-bottom:2rem;">
        ${user.user_metadata?.avatar_url
            ? `<img src="${escHtml(user.user_metadata.avatar_url)}" style="width:56px;height:56px;border-radius:50%;object-fit:cover;" />`
            : `<div style="width:56px;height:56px;border-radius:50%;background:#e5e7eb;display:flex;align-items:center;justify-content:center;font-size:1.5rem;">👤</div>`}
        <div>
          <h1 style="margin:0;font-size:1.5rem;font-weight:700;">${escHtml(user.user_metadata?.display_name || user.user_metadata?.full_name || user.email || t('profile_user_fallback'))}</h1>
          <p style="margin:0;color:#6b7280;font-size:0.9rem;">${escHtml(user.email)}</p>
        </div>
      </div>

      <!-- Moja garaža -->
      <div class="profile-card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.25rem;">
          <h2>${t('profile_my_garage')}</h2>
          <button id="btn-add-vehicle" style="font-size:0.85rem;font-weight:700;color:#fff;background:linear-gradient(135deg,#2563eb,#4f46e5);border:none;padding:8px 20px;border-radius:9999px;cursor:pointer;transition:all 0.2s;">${t('profile_add_vehicle')}</button>
        </div>

        <!-- Add/edit form (hidden by default) -->
        <div id="vehicle-form-wrap" style="display:none;margin-bottom:1.5rem;">
          <div class="profile-form-container">
            <h3 id="vehicle-form-title">${t('profile_new_vehicle')}</h3>
            <form id="vehicle-form" style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;">
              <div style="grid-column:1/-1;">
                <label for="vf-nickname">${t('profile_nickname_label')}</label>
                <input id="vf-nickname" type="text" placeholder="${t('profile_nickname_placeholder')}">
              </div>

              <div>
                <label for="vf-make">${t('profile_make_label')}</label>
                <select id="vf-make" required>
                  <option value="">${t('profile_select_make')}</option>
                </select>
              </div>
              <div>
                <label for="vf-model">${t('profile_model_label')}</label>
                <select id="vf-model" required>
                  <option value="">${t('profile_select_make_first')}</option>
                </select>
              </div>

              <div>
                <label for="vf-year">${t('profile_year_label')}</label>
                <input id="vf-year" type="number" min="1950" max="${new Date().getFullYear() + 1}" required placeholder="${t('profile_year_placeholder')}">
              </div>
              <div>
                <label for="vf-fuel">${t('profile_fuel_label')}</label>
                <select id="vf-fuel">
                  <option value="">${t('profile_select_generic')}</option>
                  <option value="Petrol">${t('profile_fuel_petrol')}</option>
                  <option value="Dizel">${t('profile_fuel_diesel')}</option>
                  <option value="Električni">${t('profile_fuel_electric')}</option>
                  <option value="Hibrid">${t('profile_fuel_hybrid')}</option>
                  <option value="Plug-in hibrid">${t('profile_fuel_plugin_hybrid')}</option>
                  <option value="LPG">${t('profile_fuel_lpg')}</option>
                  <option value="CNG">${t('profile_fuel_cng')}</option>
                </select>
              </div>

              <div>
                <label for="vf-plate">${t('profile_plate_label')}</label>
                <input id="vf-plate" type="text" placeholder="${t('profile_plate_placeholder')}" style="text-transform:uppercase;">
              </div>
              <div style="${carOnly}"><div>
                <label for="vf-km">${t('profile_mileage_label')}</label>
                <input id="vf-km" type="number" min="0" placeholder="${t('profile_mileage_placeholder')}">
              </div>

              <!-- Tire section -->
              <div style="grid-column:1/-1;margin-top:0.5rem;">
                <div style="border-top:1.5px solid rgba(255,255,255,0.1);padding-top:1rem;">
                  <h4 style="margin:0 0 0.75rem;font-size:0.9rem;font-weight:700;">${t('profile_tires_title')}</h4>
                </div>
              </div>

              <div style="grid-column:1/-1;">
                <label for="vf-tire-season">${t('profile_current_tire_type')}</label>
                <select id="vf-tire-season">
                  <option value="">${t('profile_select_generic')}</option>
                  <option value="letne">${t('profile_tire_summer')}</option>
                  <option value="zimske">${t('profile_tire_winter')}</option>
                  <option value="celoletne">${t('profile_tire_all_season')}</option>
                </select>
              </div>

              <!-- Letne pnevmatike -->
              <div style="grid-column:1/-1;">
                <p style="font-size:0.78rem;font-weight:700;color:#f59e0b;margin:0.5rem 0 0.4rem;">${t('profile_summer_tires_label')}</p>
              </div>
              <div>
                <label for="vf-summer-width" style="font-size:0.75rem;display:block;margin-bottom:3px;">${t('profile_tire_width')}</label>
                <input id="vf-summer-width" type="number" placeholder="205">
              </div>
              <div>
                <label for="vf-summer-profile" style="font-size:0.75rem;display:block;margin-bottom:3px;">${t('profile_tire_profile')}</label>
                <input id="vf-summer-profile" type="number" placeholder="55">
              </div>
              <div>
                <label for="vf-summer-rim" style="font-size:0.75rem;display:block;margin-bottom:3px;">${t('profile_tire_rim')}</label>
                <input id="vf-summer-rim" type="number" placeholder="16">
              </div>
              <div>
                <label for="vf-summer-brand" style="font-size:0.75rem;display:block;margin-bottom:3px;">${t('profile_tire_brand')}</label>
                <input id="vf-summer-brand" type="text" placeholder="Michelin">
              </div>

              <!-- Zimske pnevmatike -->
              <div style="grid-column:1/-1;">
                <p style="font-size:0.78rem;font-weight:700;color:#3b82f6;margin:0.5rem 0 0.4rem;">${t('profile_winter_tires_label')}</p>
              </div>
              <div>
                <label for="vf-winter-width" style="font-size:0.75rem;display:block;margin-bottom:3px;">${t('profile_tire_width')}</label>
                <input id="vf-winter-width" type="number" placeholder="195">
              </div>
              <div>
                <label for="vf-winter-profile" style="font-size:0.75rem;display:block;margin-bottom:3px;">${t('profile_tire_profile')}</label>
                <input id="vf-winter-profile" type="number" placeholder="65">
              </div>
              <div>
                <label for="vf-winter-rim" style="font-size:0.75rem;display:block;margin-bottom:3px;">${t('profile_tire_rim')}</label>
                <input id="vf-winter-rim" type="number" placeholder="15">
              </div>
              <div>
                <label for="vf-winter-brand" style="font-size:0.75rem;display:block;margin-bottom:3px;">${t('profile_tire_brand')}</label>
                <input id="vf-winter-brand" type="text" placeholder="Continental">
              </div>

              </div>

              <!-- Buttons -->
              <div style="grid-column:1/-1;display:flex;gap:0.75rem;margin-top:0.5rem;">
                <button type="submit" id="vf-submit" style="flex:1;padding:10px;background:linear-gradient(135deg,#2563eb,#4f46e5);color:#fff;border:none;border-radius:0.75rem;font-size:0.9rem;font-weight:700;cursor:pointer;font-family:inherit;">${t('profile_save_vehicle')}</button>
                <button type="button" id="vf-cancel" style="padding:10px 20px;background:#f1f5f9;color:#475569;border:1.5px solid #e2e8f0;border-radius:0.75rem;font-size:0.9rem;font-weight:600;cursor:pointer;font-family:inherit;">${t('profile_cancel')}</button>
              </div>
            </form>
          </div>
        </div>

        <!-- Vehicle list -->
        <div id="vehicles-container">
          <div style="text-align:center;padding:2rem;color:#9ca3af;">
            <i class="fas fa-spinner fa-spin" style="font-size:1.5rem;"></i>
            <p style="margin:0.5rem 0 0;font-size:0.85rem;">${t('profile_loading_vehicles')}</p>
          </div>
        </div>
      </div>

      <!-- Shranjeni oglasi -->
      <div class="profile-card" style="margin-top:2rem;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.25rem;">
          <h2>❤️ ${t('profile_liked_listings') || 'Shranjeni oglasi'}</h2>
        </div>
        <div id="liked-listings-container">
          <div style="text-align:center;padding:2rem;color:#9ca3af;">
            <i class="fas fa-spinner fa-spin" style="font-size:1.5rem;"></i>
            <p style="margin:0.5rem 0 0;font-size:0.85rem;">${t('profile_loading_vehicles') || 'Nalagam...'}</p>
          </div>
        </div>
      </div>

      <!-- Nastavitve TCO -->
      <div class="profile-card" style="margin-top:2rem;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.25rem;">
          <div>
            <h2>💰 ${t('tco_settings_title') || 'TCO Settings'}</h2>
            <p style="margin:0.25rem 0 0;color:#64748b;font-size:0.85rem;">
              ${t('tco_settings_subtitle') || 'Configure your vehicle cost estimates'}
            </p>
          </div>
          <a href="/nastavitve-tco" style="font-size:0.85rem;font-weight:700;color:#fff;background:linear-gradient(135deg,#16a34a,#15803d);padding:8px 20px;border-radius:9999px;text-decoration:none;transition:all 0.2s;" onmouseover="this.style.transform='translateY(-1px)'" onmouseout="this.style.transform='translateY(0)'">
            ${t('cl_edit') || 'Edit'}
          </a>
        </div>
        <p style="margin:0;font-size:0.82rem;color:#64748b;">
          ${t('tco_settings_card_desc') || 'Adjust annual mileage, fuel prices, and other parameters to calculate the total cost of ownership (TCO) for vehicles.'}
        </p>
      </div>

      <!-- Zasebnost in GDPR izvoz -->
      <div class="profile-card" style="margin-top:2rem;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:0.85rem;">
          <div>
            <h2>🛡️ ${t('vp_privacy', 'Zasebnost in podatki')}</h2>
            <div data-contact-privacy></div>
            <p data-export-status role="status"></p>
            <p style="margin:0.25rem 0 0;color:#64748b;font-size:0.85rem;">
              ${t('vp_privacy_self_service', 'Kadar koli lahko prenesete izvoz svojih osebnih podatkov (JSON) ali prilagodite nastavitve piškotkov.')}
            </p>
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <button type="button" id="btnGdprExport" style="padding:8px 16px;font-size:0.84rem;font-weight:700;border:none;border-radius:9999px;background:#0f172a;color:#fff;cursor:pointer;font-family:inherit;">${t('vp_export_data', 'Prenesi moje podatke (JSON)')}</button>
            <button type="button" data-open-cookie-settings style="padding:8px 16px;font-size:0.84rem;font-weight:600;border:1.5px solid #cbd5e1;border-radius:9999px;background:#f8fafc;color:#0f172a;cursor:pointer;font-family:inherit;">${t('footer_cookie_settings', 'Nastavitve piškotkov')}</button>
          </div>
        </div>
        <p style="margin:0;font-size:0.82rem;color:#64748b;">
          <a href="/zasebnost" style="color:#2563eb;">${t('footer_privacy', 'Varstvo osebnih podatkov')}</a> ·
          <a href="/piskotki" style="color:#2563eb;">${t('footer_cookies', 'Politika piškotkov')}</a>
        </p>
      </div>

      <!-- Back link -->
      <div style="text-align:center;margin-top:2rem;margin-bottom:1rem;">
        <a href="/dashboard" class="profile-back-link" style="display:inline-block;font-size:0.9rem;font-weight:700;color:#fff;text-decoration:none;padding:11px 32px;background:#2563eb;border-radius:9999px;transition:background 0.2s;" onmouseover="this.style.background='#1d4ed8'" onmouseout="this.style.background='#2563eb'">${t('profile_back_to_dashboard_link')}</a>
      </div>
    </div>
    `;

    mountContactPrivacy(container.querySelector('[data-contact-privacy]'), user.id);

    // ── Load brands into make select ─────────────────────────────────────────
    const makeSelect = document.getElementById('vf-make');
    const modelSelect = document.getElementById('vf-model');
    // The shared vehicle garage uses the same bundled catalog as the listing form.
    let garageCatalog = {};
    try {
        garageCatalog = await loadCatalog(CATALOG);
        appendBrandOptions(makeSelect, Object.keys(garageCatalog), CATALOG, {
            popularLabel: t('ah_popular_brands', 'Priljubljene znamke'),
        });
    } catch {
        for (const select of [makeSelect, modelSelect]) {
            const input = document.createElement('input');
            input.id = select.id + '-text';
            input.required = true;
            select.disabled = select.hidden = true;
            select.after(input);
        }
    }

    makeSelect.addEventListener('change', () => {
        modelSelect.replaceChildren(new Option(t('profile_select_model'), ''));
        const models = garageCatalog[makeSelect.value];
        if (models) {
            appendModelOptions(modelSelect, makeSelect.value, Array.isArray(models) ? models : Object.keys(models), {
                popularLabel: t('ah_popular_models', 'Priljubljeni in najnovejši modeli'),
                restLabel: t('ah_other_models', 'Ostali modeli (A–Ž)'),
            });
        }
    });

    // ── Show/hide form ───────────────────────────────────────────────────────
    const formWrap = document.getElementById('vehicle-form-wrap');
    const form = document.getElementById('vehicle-form');
    let editingId = null;

    document.getElementById('btn-add-vehicle').addEventListener('click', () => {
        editingId = null;
        form.reset();
        document.getElementById('vehicle-form-title').textContent = t('profile_new_vehicle_title');
        document.getElementById('vf-submit').textContent = t('profile_save_vehicle');
        formWrap.style.display = 'block';
        scrollIntoViewOnMobile(formWrap, { behavior: 'smooth', block: 'nearest' });
    });

    document.getElementById('vf-cancel').addEventListener('click', () => {
        formWrap.style.display = 'none';
        editingId = null;
    });

    const gdprExportBtn = document.getElementById('btnGdprExport');
    gdprExportBtn?.addEventListener('click', async () => {
        const status = document.querySelector('[data-export-status]');
        status.textContent = '';
        gdprExportBtn.disabled = true;
        const orig = gdprExportBtn.textContent;
        gdprExportBtn.textContent = t('vp_exporting_data', 'Pripravljam izvoz...');
        try {
            const result = await downloadMyGdprExport(user);
            status.textContent = result.exportStatus.complete ? 'Izvoz je pripravljen.' : incompleteExportMessage(result.exportStatus.failedRecords);
        } catch (err) {
            console.error('[Profile] GDPR export error:', err);
            status.textContent = 'Izvoza trenutno ni mogoče pripraviti. Poskusite znova.';
        } finally {
            gdprExportBtn.disabled = false;
            gdprExportBtn.textContent = orig;
        }
    });

    // ── Form submit ──────────────────────────────────────────────────────────
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = document.getElementById('vf-submit');
        submitBtn.disabled = true;
        submitBtn.textContent = t('profile_saving');

        const vehicle = {
            nickname: document.getElementById('vf-nickname').value.trim(),
            make: makeSelect.value || document.getElementById('vf-make-text')?.value?.trim() || '',
            model: modelSelect.value || document.getElementById('vf-model-text')?.value?.trim() || '',
            year: Number(document.getElementById('vf-year').value) || 0,
            fuel: document.getElementById('vf-fuel').value,
            plate: document.getElementById('vf-plate').value.trim().toUpperCase(),
            mileageKm: Number(document.getElementById('vf-km').value) || 0,
            tires: {
                currentSeason: document.getElementById('vf-tire-season').value,
                summer: {
                    width: Number(document.getElementById('vf-summer-width').value) || null,
                    profile: Number(document.getElementById('vf-summer-profile').value) || null,
                    rim: Number(document.getElementById('vf-summer-rim').value) || null,
                    brand: document.getElementById('vf-summer-brand').value.trim(),
                },
                winter: {
                    width: Number(document.getElementById('vf-winter-width').value) || null,
                    profile: Number(document.getElementById('vf-winter-profile').value) || null,
                    rim: Number(document.getElementById('vf-winter-rim').value) || null,
                    brand: document.getElementById('vf-winter-brand').value.trim(),
                },
            },
        };

        try {
            if (editingId) {
                await updateVehicle(user.uid, editingId, vehicle);
            } else {
                await addVehicle(user.uid, vehicle);
            }
            formWrap.style.display = 'none';
            editingId = null;
            await renderVehicles();
        } catch (err) {
            console.error('[Profile] Save vehicle error:', err);
            showToast(t('profile_error_saving'), 'alert-circle');
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = editingId ? t('profile_update_vehicle') : t('profile_save_vehicle');
        }
    });

    // ── Render vehicles list ─────────────────────────────────────────────────
    async function renderVehicles() {
        const vc = document.getElementById('vehicles-container');
        try {
            const vehicles = await getVehicles(user.uid);

            if (vehicles.length === 0) {
                vc.innerHTML = `
                    <div style="text-align:center;padding:2.5rem 1rem;color:#94a3b8;">
                        <div style="font-size:2.5rem;margin-bottom:0.5rem;">${ICON}</div>
                        <p style="margin:0;font-size:0.9rem;font-weight:500;">${t('profile_garage_empty')}</p>
                        <p style="margin:0.25rem 0 0;font-size:0.8rem;">${t('profile_garage_empty_hint')}</p>
                    </div>`;
                return;
            }

            vc.innerHTML = vehicles.map(v => {
                const tireLabel = formatTireLabel(v.tires);
                const seasonBadge = v.tires?.currentSeason
                    ? `<span style="font-size:0.7rem;font-weight:700;padding:3px 10px;border-radius:9999px;${seasonStyle(v.tires.currentSeason)}">${escHtml(seasonText(v.tires.currentSeason))}</span>`
                    : '';

                return `
                <div class="profile-vehicle-card">
                    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
                        <div style="flex:1;min-width:0;">
                            <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                                <span style="font-size:1.3rem;">${ICON}</span>
                                <h3>
                                    ${escHtml(v.nickname || (v.make + ' ' + v.model))}
                                </h3>
                                ${seasonBadge}
                            </div>
                            <p>
                                ${v.nickname ? escHtml(`${v.make} ${v.model}`) : ''}
                                ${v.year ? (v.nickname ? ' · ' : '') + t('profile_year_label_short') + ' ' + escHtml(v.year) : ''}
                                ${v.fuel ? ' · ' + escHtml(fuelText(v.fuel)) : ''}
                                ${v.mileageKm ? ' · ' + formatNumber(v.mileageKm) + ' km' : ''}
                            </p>
                            ${v.plate ? `<p style="margin:0.15rem 0 0;font-size:0.78rem;color:#94a3b8;font-weight:600;letter-spacing:1px;">${escHtml(v.plate)}</p>` : ''}
                            ${tireLabel ? `<div style="margin-top:0.5rem;font-size:0.78rem;color:#475569;">${escHtml(tireLabel)}</div>` : ''}
                        </div>
                        <div style="display:flex;gap:0.5rem;flex-shrink:0;">
                            <button class="edit-vehicle-btn" data-id="${escHtml(v.id)}" style="padding:6px 14px;font-size:0.78rem;font-weight:600;border:1.5px solid #e2e8f0;background:#f8fafc;color:#475569;border-radius:0.5rem;cursor:pointer;font-family:inherit;">${t('profile_edit')}</button>
                            <button class="delete-vehicle-btn" data-id="${escHtml(v.id)}" style="padding:6px 14px;font-size:0.78rem;font-weight:600;border:1.5px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:0.5rem;cursor:pointer;font-family:inherit;">${t('profile_delete')}</button>
                        </div>
                    </div>
                </div>`;
            }).join('');

            // Bind edit buttons
            vc.querySelectorAll('.edit-vehicle-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const v = vehicles.find(x => x.id === btn.dataset.id);
                    if (!v) return;
                    editingId = v.id;
                    document.getElementById('vehicle-form-title').textContent = t('profile_edit_vehicle_title');
                    document.getElementById('vf-submit').textContent = t('profile_update_vehicle');

                    document.getElementById('vf-nickname').value = v.nickname || '';
                    makeSelect.value = v.make || '';
                    makeSelect.dispatchEvent(new Event('change'));
                    setTimeout(() => { modelSelect.value = v.model || ''; }, 500);
                    document.getElementById('vf-year').value = v.year || '';
                    document.getElementById('vf-fuel').value = v.fuel || '';
                    document.getElementById('vf-plate').value = v.plate || '';
                    document.getElementById('vf-km').value = v.mileageKm || '';
                    document.getElementById('vf-tire-season').value = v.tires?.currentSeason || '';
                    document.getElementById('vf-summer-width').value = v.tires?.summer?.width || '';
                    document.getElementById('vf-summer-profile').value = v.tires?.summer?.profile || '';
                    document.getElementById('vf-summer-rim').value = v.tires?.summer?.rim || '';
                    document.getElementById('vf-summer-brand').value = v.tires?.summer?.brand || '';
                    document.getElementById('vf-winter-width').value = v.tires?.winter?.width || '';
                    document.getElementById('vf-winter-profile').value = v.tires?.winter?.profile || '';
                    document.getElementById('vf-winter-rim').value = v.tires?.winter?.rim || '';
                    document.getElementById('vf-winter-brand').value = v.tires?.winter?.brand || '';

                    formWrap.style.display = 'block';
                    scrollIntoViewOnMobile(formWrap, { behavior: 'smooth', block: 'nearest' });
                });
            });

            // Bind delete buttons
            vc.querySelectorAll('.delete-vehicle-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    if (!confirm(t('profile_confirm_delete'))) return;
                    btn.disabled = true;
                    btn.textContent = t('profile_deleting');
                    try {
                        await deleteVehicle(user.uid, btn.dataset.id);
                        await renderVehicles();
                    } catch (err) {
                        console.error('[Profile] Delete error:', err);
                        showToast(t('profile_error_deleting'), 'alert-circle');
                        btn.disabled = false;
                        btn.textContent = t('profile_delete');
                    }
                });
            });

        } catch (err) {
            console.error('[Profile] Load vehicles error:', err);
            vc.innerHTML = `<p style="color:#ef4444;text-align:center;font-size:0.85rem;">${t('profile_error_loading')}</p>`;
        }
    }

    // ── Initial load ─────────────────────────────────────────────────────────
    await renderVehicles();
    await renderLikedListings();

    async function renderLikedListings() {
        const container = document.getElementById('liked-listings-container');
        if (!container) return;
        try {
            const favourites = await getFavourites(user.uid);
            if (favourites.length === 0) {
                container.innerHTML = `
                    <div style="text-align:center;padding:2.5rem 1rem;color:#94a3b8;">
                        <div style="font-size:2.5rem;margin-bottom:0.5rem;">❤️</div>
                        <p style="margin:0;font-size:0.9rem;font-weight:500;">${t('profile_no_liked_listings') || 'Ni shranjenih oglasov'}</p>
                        <p style="margin:0.25rem 0 0;font-size:0.8rem;">${t('profile_no_liked_hint') || 'Kliknite srce na oglasu, da ga shranite sem.'}</p>
                    </div>`;
                return;
            }

            container.innerHTML = favourites.map(fav => {
                const price = fav.priceEur ?? fav.price;
                const priceStr = price
                    ? new Intl.NumberFormat('sl-SI', { useGrouping: 'always', style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(price)
                    : '';
                const img = escHtml(fav.image || '');
                const title = escHtml(fav.title || fav.listingId);
                return `
                <div class="profile-vehicle-card" style="display:flex;align-items:center;gap:1rem;flex-wrap:wrap;">
                    ${img ? `<img src="${img}" alt="${title}" style="width:90px;height:64px;object-fit:cover;border-radius:0.75rem;flex-shrink:0;">` : `<div style="width:90px;height:64px;border-radius:0.75rem;background:#f1f5f9;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:1.5rem;">${ICON}</div>`}
                    <div style="flex:1;min-width:0;">
                        <a href="/oglas?id=${encodeURIComponent(fav.listingId)}" style="font-size:0.95rem;font-weight:700;color:#0f172a;text-decoration:none;display:block;margin-bottom:0.2rem;">${title}</a>
                        ${priceStr ? `<span style="font-size:0.9rem;font-weight:700;color:#2563eb;">${priceStr}</span>` : ''}
                    </div>
                    <button class="remove-liked-btn" data-id="${escHtml(fav.listingId)}" title="${t('profile_remove_liked') || 'Odstrani'}" style="padding:6px 14px;font-size:0.78rem;font-weight:600;border:1.5px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:0.5rem;cursor:pointer;font-family:inherit;flex-shrink:0;">${t('profile_remove_liked') || 'Odstrani'}</button>
                </div>`;
            }).join('');

            container.querySelectorAll('.remove-liked-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    btn.disabled = true;
                    try {
                        await removeFromFavourites(user.uid, btn.dataset.id);
                        // Remove from localStorage cache too
                        try {
                            const lsKey2 = 'ma_liked';
                            const cached = JSON.parse(localStorage.getItem(lsKey2) || '[]');
                            localStorage.setItem(lsKey2, JSON.stringify(cached.filter(id => id !== btn.dataset.id)));
                        } catch { /* ignore */ }
                        await renderLikedListings();
                    } catch (err) {
                        console.error('[Profile] Remove liked error:', err);
                        btn.disabled = false;
                    }
                });
            });
        } catch (err) {
            console.error('[Profile] Load liked listings error:', err);
            container.innerHTML = `<p style="color:#ef4444;text-align:center;font-size:0.85rem;">${t('profile_error_loading') || 'Napaka pri nalaganju.'}</p>`;
        }
    }
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function formatTireLabel(tires) {
    if (!tires) return '';
    const parts = [];
    if (tires.summer?.width) {
        const s = tires.summer;
        parts.push(`${t('profile_summer_short')} ${s.width}/${s.profile} R${s.rim}${s.brand ? ' (' + s.brand + ')' : ''}`);
    }
    if (tires.winter?.width) {
        const w = tires.winter;
        parts.push(`${t('profile_winter_short')} ${w.width}/${w.profile} R${w.rim}${w.brand ? ' (' + w.brand + ')' : ''}`);
    }
    return parts.join('<br>');
}

function seasonStyle(season) {
    switch (season) {
        case 'letne': return 'background:#fef3c7;color:#d97706;border:1px solid #fde68a;';
        case 'zimske': return 'background:#dbeafe;color:#2563eb;border:1px solid #bfdbfe;';
        case 'celoletne': return 'background:#d1fae5;color:#059669;border:1px solid #a7f3d0;';
        default: return 'background:#f1f5f9;color:#64748b;border:1px solid #e2e8f0;';
    }
}

function seasonText(season) {
    switch (season) {
        case 'letne': return t('profile_tire_summer');
        case 'zimske': return t('profile_tire_winter');
        case 'celoletne': return t('profile_tire_all_season');
        default: return season;
    }
}

function fuelText(fuel) {
    if (!fuel) return '';
    switch (fuel) {
        case 'Petrol': return t('profile_fuel_petrol');
        case 'Dizel': return t('profile_fuel_diesel');
        case 'Električni': return t('profile_fuel_electric');
        case 'Hibrid': return t('profile_fuel_hybrid');
        case 'Plug-in hibrid': return t('profile_fuel_plugin_hybrid');
        case 'LPG': return t('profile_fuel_lpg');
        case 'CNG': return t('profile_fuel_cng');
        default: return fuel;
    }
}

function formatNumber(num) {
    return new Intl.NumberFormat('sl-SI', { useGrouping: 'always' }).format(num);
}

import { countLabel } from '../utils/countLabels.js';
import { fuelLabel } from '../utils/listingUtils.js';
import { getVehicleSearchInventory } from '../services/vehicleSearchInventory.js';
import { getVehicles, updateVehicle } from '../services/garageService.js';
import { estimateVehicle } from '../services/vehicleEstimate.js';
import { brandsFileFor, loadCatalog } from '../data/brandFiles.js';
import { brandOptionsHtml } from '../data/popularBrands.js';
import { appendModelOptions, modelOptionsHtml } from '../data/popularModels.js';
import { brandAsset, icon } from '../components/autohub/icons.js';
import { text, money, escHtml, count, compactVehicleCard } from '../components/autohub/vehicleUi.js';
import { createCustomSelect } from '../utils/customSelect.js';
import { setupNumericFormatter, parseFormattedNumber } from '../utils/inputFormatters.js';
import { failureText } from '../utils/errorMap.js';

const CATEGORIES = [
    { id: 'avto', label: 'Avtomobili', icon: 'car', title: 'Koliko je vaš avto', accent: 'res vreden?' },
    { id: 'motor', label: 'Motorna kolesa', icon: 'bike', title: 'Koliko je vaš motor', accent: 'res vreden?' },
    { id: 'gospodarska', label: 'Gospodarska vozila', icon: 'truck', title: 'Koliko je vaše tovorno vozilo', accent: 'res vredno?' },
    { id: 'prosti-cas', label: 'Prosti čas', icon: 'tent', title: 'Koliko je vaše počitniško vozilo', accent: 'res vredno?' }
];

const FUEL_OPTIONS = [
    { value: '', label: 'Vsa goriva' },
    { value: 'Bencin', label: 'Bencin' },
    { value: 'Dizel', label: 'Dizel' },
    { value: 'Hibrid', label: 'Hibrid' },
    { value: 'Priključni hibrid', label: 'Priključni hibrid' },
    { value: 'Elektrika', label: 'Elektrika' },
    { value: 'LPG / Plin', label: 'LPG / Plin' },
    { value: 'CNG', label: 'CNG' },
    { value: 'Vodik', label: 'Vodik' },
    { value: 'Etanol', label: 'Etanol' }
];

const TRANSMISSION_OPTIONS = [
    { value: '', label: 'Vsi menjalniki' },
    { value: 'Ročni', label: 'Ročni' },
    { value: 'Avtomatski', label: 'Avtomatski' },
    { value: 'Polavtomatski', label: 'Polavtomatski' }
];

const currentYear = new Date().getFullYear();
const YEARS = [];
for (let y = currentYear + 1; y >= 1960; y--) {
    YEARS.push(y);
}

export async function initAutoHubEvaluatePage() {
    const host = document.getElementById('app-container');
    const controller = new AbortController();
    const { signal } = controller;
    document.addEventListener('beforeRouteChange', () => controller.abort(), { once: true, signal });

    let selectedCategory = new URLSearchParams(location.search).get('cat') || 'avto';
    if (!CATEGORIES.some(c => c.id === selectedCategory)) selectedCategory = 'avto';

    let vehicles = [];
    let brands = {};
    let target = { category: selectedCategory };
    let result = null;
    let selectedVehicle = '';
    let error = '';
    let busy = false;
    let lastFeed = [];

    host.innerHTML = `<div class="ah-container ah-workspace" role="status">${text('ah_loading', 'Nalaganje …')}</div>`;

    async function loadBrandsFor(cat) {
        const list = await loadCatalog(brandsFileFor(cat)).catch(() => null);
        if (cat !== selectedCategory) return; // another kind of vehicle was chosen in the meantime
        brands = list || {};
        if (!list) error = text('ve_brands_failed', 'Znamk ni mogoče naložiti. Vnesete jih lahko ročno.');
    }

    await loadBrandsFor(selectedCategory);

    await window.__authReady;
    if (window.__currentUser) {
        try {
            vehicles = await getVehicles(window.__currentUser.id);
        } catch {
            error = text('ap_garage_failed', 'Garaže trenutno ni mogoče naložiti.');
        }
    }
    if (signal.aborted) return;

    selectedVehicle = new URLSearchParams(location.search).get('vehicle') || '';
    if (selectedVehicle) {
        const found = vehicles.find(car => car.id === selectedVehicle);
        if (found) {
            target = { ...found, category: found.category || selectedCategory };
            if (target.category && target.category !== selectedCategory) {
                selectedCategory = target.category;
                await loadBrandsFor(selectedCategory);
            }
        }
    }

    function distribution() {
        const prices = result.prices;
        if (!prices.length) return '';
        const min = prices[0];
        const max = prices.at(-1);
        const bins = Array(16).fill(0);
        for (const value of prices) {
            bins[Math.min(15, Math.floor((value - min) / Math.max(1, max - min) * 16))]++;
        }
        const peak = Math.max(...bins);
        return `<div class="ah-estimate-distribution" role="img" aria-label="${text('ve_distribution', 'Porazdelitev cen primerljivih oglasov')}">${bins.map((value, index) => `<span style="height:${8 + 70 * value / peak}px" title="${money(min + (max - min) * index / 16)}: ${value}"></span>`).join('')}</div><div class="ah-range-summary"><span>${money(min)}</span><span>${money(max)}</span></div>`;
    }

    function initFormSelects() {
        const makeSelect = host.querySelector('#eval-make');
        const modelSelect = host.querySelector('#eval-model');
        const yearSelect = host.querySelector('#eval-year');
        const fuelSelect = host.querySelector('#eval-fuel');
        const transmissionSelect = host.querySelector('#eval-transmission');
        const mileageInput = host.querySelector('#eval-mileage');

        if (mileageInput) {
            setupNumericFormatter(mileageInput, { appendUnit: false });
        }

        if (makeSelect) createCustomSelect(makeSelect);
        if (modelSelect) createCustomSelect(modelSelect);
        if (yearSelect) createCustomSelect(yearSelect);
        if (fuelSelect) createCustomSelect(fuelSelect);
        if (transmissionSelect) createCustomSelect(transmissionSelect);

        if (makeSelect && modelSelect) {
            makeSelect.addEventListener('change', () => {
                const selMake = makeSelect.value;
                target.make = selMake;
                target.model = '';

                const values = brands[selMake] || [];

                modelSelect.innerHTML = `<option value="">${selMake ? 'Izberite model' : 'Najprej izberite znamko'}</option>`;
                if (selMake) {
                    appendModelOptions(modelSelect, selMake, values, {
                        popularLabel: text('ah_popular_models', 'Priljubljeni in najnovejši modeli'),
                        restLabel: text('ah_other_models', 'Ostali modeli (A–Ž)'),
                    });
                }

                modelSelect.disabled = !selMake;
                modelSelect.value = '';
                modelSelect._syncCustomSelect?.();
            });
        }
    }

    function draw() {
        if (signal.aborted) return;

        // Result view
        if (result) {
            const catObj = CATEGORIES.find(c => c.id === (target.category || selectedCategory)) || CATEGORIES[0];
            host.innerHTML = `<section class="ah-container ah-estimate-page">
                <div class="ah-workspace-heading">
                    <h1>${text('ve_result', 'Ocena vrednosti')}</h1>
                    <button class="ah-pill" data-edit-estimate>${icon('edit')}${text('ve_edit', 'Spremeni podatke')}</button>
                </div>
                <div class="ah-estimate-target">
                    <span class="ah-tag" style="background:#2563eb;color:#fff;">${icon(catObj.icon)} ${catObj.label}</span>
                    ${[target.make, target.model, target.year, target.mileageKm ? `${count(target.mileageKm)} km` : '', fuelLabel(target.fuel), target.transmission, target.powerKw ? `${target.powerKw} kW` : ''].filter(Boolean).map(value => `<span class="ah-tag">${escHtml(value)}</span>`).join('')}
                </div>
                <div class="ah-estimate-result-grid">
                    <div class="ah-estimate-result-card">
                        <span class="ah-tag">${icon('calculator')}${text('ve_market_estimate', 'Informativna ocena iz oglasnih cen')}</span>
                        <strong class="ah-estimate-price">${result.median != null ? money(Math.round(result.median)) : text('ve_insufficient', 'Premalo podatkov za oceno')}</strong>
                        ${result.low != null ? `<div class="ah-estimate-price-track"><i></i></div><div class="ah-range-summary"><span>${money(Math.round(result.low))}</span><span>${money(Math.round(result.high))}</span></div>` : ''}
                        <div class="ah-actions">
                            <span class="ah-tag">${text(`ve_confidence_${result.confidence}`, { high: 'Visoka zanesljivost', medium: 'Srednja zanesljivost', low: 'Nizka zanesljivost' }[result.confidence])}</span>
                            <span class="ah-tag">${countLabel(result.count, 'comparableListings')} · ±${countLabel(result.wide ? 4 : 2, 'years')}</span>
                        </div>
                        <p>${text('ve_range_copy', 'Razpon predstavlja 10.–90. percentil trenutnih primerljivih oglasnih cen. To niso dosežene prodajne cene.')}</p>
                        <div class="ah-actions">
                            ${result.median != null ? `<a class="ah-orange-button" href="/novi-oglas">${text('ve_post', 'Objavi oglas')}</a>${selectedVehicle && window.__currentUser ? `<button class="ah-pill" data-save-estimate>${text('ve_save_garage', 'Shrani oceno v garažo')}</button>` : ''}` : ''}
                            <button class="ah-pill" data-expand-estimate>${text('ve_expand', 'Razširi na ±4 leta in širši obseg kilometrov')}</button>
                        </div>
                        <p role="status" data-estimate-status></p>
                    </div>
                    <div class="ah-estimate-result-card">
                        <h2>${icon('trend')}${text('ve_distribution', 'Porazdelitev cen primerljivih oglasov')}</h2>
                        ${distribution()}
                        <hr>
                        <h3>${text('ve_price_history', 'Gibanje vrednosti')}</h3>
                        <p>${text('ve_no_history', 'Za zgodovinski graf še ni povezanega časovnega vira. Prikazana porazdelitev uporablja trenutne oglase.')}</p>
                    </div>
                </div>
                <div class="ah-section-heading">
                    <h2>${text('ve_similar', 'Podobna vozila na portalu')} <small>${result.count}</small></h2>
                </div>
                <div class="ah-estimate-listings">
                    ${result.candidates.slice(0, 4).map(car => compactVehicleCard(car)).join('') || `<div class="ah-vehicle-empty">${text('ve_no_matches', 'Za te podatke ni primerljivih vozil. Spremenite podatke ali razširite izbor.')}</div>`}
                </div>
                <p class="ah-parts-disclaimer">${text('ve_feed_limit', 'Ocena temelji na trenutno naloženem izboru, največ 48 oglasov. Neznani podatki ne štejejo kot ujemanje.')}</p>
            </section>`;
            return;
        }

        // Form view
        const currentCat = CATEGORIES.find(c => c.id === selectedCategory) || CATEGORIES[0];
        const brandKeys = Object.keys(brands).sort();
        const selectedMake = target.make || '';
        const rawModels = selectedMake && brands[selectedMake] ? brands[selectedMake] : [];

        // Filter garage vehicles for this category if possible
        const matchingVehicles = vehicles.filter(v => !v.category || v.category === selectedCategory || (selectedCategory === 'avto' && !v.category));

        host.innerHTML = `<section class="ah-container ah-estimate-page">
            <div class="ah-estimate-form-layout">
                <form class="ah-estimate-form" data-estimate-form>
                    <span class="ah-tag">${icon('calculator')}${text('ve_free', 'Brezplačna ocena')}</span>
                    <h1>${currentCat.title} <span>${currentCat.accent}</span></h1>
                    <p class="ah-estimate-intro">${text('ve_intro_cc', 'Vnesite osnovne podatke in primerjajte vozilo s podobnimi oglasi na {brand}.')}</p>

                    <!-- Category Switcher -->
                    <div class="ah-eval-categories" role="tablist" aria-label="Kategorija vozila">
                        ${CATEGORIES.map(cat => `
                            <button type="button" class="ah-eval-cat-btn ${selectedCategory === cat.id ? 'is-active' : ''}" data-cat="${cat.id}" role="tab" aria-selected="${selectedCategory === cat.id}">
                                ${icon(cat.icon)}
                                <span>${cat.label}</span>
                            </button>
                        `).join('')}
                    </div>

                    ${matchingVehicles.length ? `
                        <h3>${text('ve_garage_optional', 'Vozilo iz garaže (neobvezno)')}</h3>
                        <div class="ah-estimate-garage">
                            ${matchingVehicles.map(car => `
                                <button type="button" class="ah-pill" data-evaluate-vehicle="${escHtml(car.id)}" aria-pressed="${selectedVehicle === car.id}">
                                    ${icon(currentCat.icon)}
                                    <span>
                                        <strong>${escHtml(car.nickname || car.model)}</strong>
                                        <small>${escHtml(`${car.make} ${car.model} · ${car.year}`)}</small>
                                    </span>
                                </button>
                            `).join('')}
                            <button type="button" class="ah-pill" data-evaluate-other>${text('ve_other_vehicle', 'Drugo vozilo')}</button>
                        </div>
                    ` : ''}

                    <div class="ah-editor-grid">
                        <div class="ah-form-field">
                            <label for="eval-make">${text('profile_make_label', 'Znamka *')}</label>
                            <select id="eval-make" name="make" data-type="make" required>
                                ${brandOptionsHtml(brandKeys, selectedCategory, {
                                    selected: selectedMake,
                                    emptyLabel: text('select_brand', 'Izberite znamko'),
                                    popularLabel: text('ah_popular_brands', 'Priljubljene znamke')
                                })}
                            </select>
                        </div>

                        <div class="ah-form-field">
                            <label for="eval-model">${text('profile_model_label', 'Model *')}</label>
                            <select id="eval-model" name="model" required ${!selectedMake ? 'disabled' : ''}>
                                <option value="">${selectedMake ? 'Izberite model' : 'Najprej izberite znamko'}</option>
                                ${selectedMake ? modelOptionsHtml(selectedMake, rawModels, {
                                    selected: target.model || '',
                                    popularLabel: text('ah_popular_models', 'Priljubljeni in najnovejši modeli'),
                                    restLabel: text('ah_other_models', 'Ostali modeli (A–Ž)'),
                                }) : ''}
                            </select>
                        </div>

                        <div class="ah-form-field">
                            <label for="eval-year">${text('profile_year_label', 'Letnik *')}</label>
                            <select id="eval-year" name="year" required>
                                <option value="">Izberite letnik</option>
                                ${YEARS.map(y => `<option value="${y}" ${Number(target.year) === y ? 'selected' : ''}>${y}</option>`).join('')}
                            </select>
                        </div>

                        <div class="ah-form-field">
                            <label for="eval-mileage">${text('profile_mileage_label', 'Prevoženi km *')}</label>
                            <div class="ah-input-suffix-wrap">
                                <input name="mileageKm" id="eval-mileage" type="text" inputmode="numeric" placeholder="npr. 120.000" value="${target.mileageKm ? count(target.mileageKm) : ''}" required>
                                <span class="ah-input-suffix">km</span>
                            </div>
                        </div>
                    </div>

                    <details class="ah-estimate-precision" open>
                        <summary>${icon('calculator')}${text('ve_precision', 'Natančnejši izbor (neobvezno)')}</summary>
                        <div class="ah-editor-grid">
                            <div class="ah-form-field">
                                <label for="eval-fuel">${text('fuel', 'Gorivo')}</label>
                                <select id="eval-fuel" name="fuel">
                                    ${FUEL_OPTIONS.map(opt => `<option value="${escHtml(opt.value)}" ${(target.fuel || '') === opt.value ? 'selected' : ''}>${escHtml(opt.label)}</option>`).join('')}
                                </select>
                            </div>

                            <div class="ah-form-field">
                                <label for="eval-transmission">${text('transmission', 'Menjalnik')}</label>
                                <select id="eval-transmission" name="transmission">
                                    ${TRANSMISSION_OPTIONS.map(opt => `<option value="${escHtml(opt.value)}" ${(target.transmission || '') === opt.value ? 'selected' : ''}>${escHtml(opt.label)}</option>`).join('')}
                                </select>
                            </div>

                            <div class="ah-form-field">
                                <label for="eval-power">${text('ve_power', 'Moč motorja')}</label>
                                <div class="ah-input-suffix-wrap">
                                    <input name="powerKw" id="eval-power" type="number" min="1" max="2000" placeholder="npr. 110" value="${target.powerKw || ''}">
                                    <span class="ah-input-suffix">kW</span>
                                </div>
                            </div>
                        </div>
                        <p>${text('ve_precision_copy', 'Dodatni podatki zožijo primerljive oglase; ne dodajajo izmišljenih pribitkov k vrednosti.')}</p>
                    </details>

                    ${error ? `<p role="alert">${error}</p>` : ''}
                    <p role="alert" data-estimate-error hidden></p>
                    <button class="ah-orange-button" type="submit">${icon('calculator')}${text('eval_btn_text', 'Izračunaj vrednost')}</button>
                    <p class="ah-parts-disclaimer">${text('ve_disclaimer', 'Ocena je informativna in temelji na oglasih, ne na dejanskih prodajnih cenah.')}</p>
                </form>

                <aside class="ah-estimate-explainer">
                    <span class="ah-tag">${icon('calculator')}${text('ve_how', 'Kako izračunamo')}</span>
                    <h2>${text('ve_real_ads', 'Ocena iz primerljivih oglasov')}</h2>
                    <p>${text('ve_method', 'Isti model, letnik ±2 leti ter primerljivi kilometri. Uporabimo mediano in odstranimo izrazite cenovne odklone.')}</p>
                    <div>${icon(currentCat.icon)}<strong>${text('ve_similar', 'Podobna vozila na portalu')}</strong></div>
                    <p>${text('ve_scope', 'Prikažemo dejansko število primerjav in razpon. Pri premalo podatkih zanesljive ocene ne izračunamo.')}</p>
                    <img src="${brandAsset('19b2696b50d78da5a5d7dfa453e67ce0.webp')}" alt="${text('ve_art', 'Referenčna ilustracija avtomobila')}">
                </aside>
            </div>
        </section>`;

        initFormSelects();
    }

    // Form submission
    host.addEventListener('submit', async event => {
        if (!event.target.hasAttribute('data-estimate-form')) return;
        event.preventDefault();
        if (busy) return;
        busy = true;

        const form = event.target;
        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;

        const values = new FormData(form);
        const rawMileage = values.get('mileageKm');
        const parsedMileage = rawMileage ? parseFormattedNumber(rawMileage) : null;

        target = {
            category: selectedCategory,
            make: String(values.get('make') || '').trim(),
            model: String(values.get('model') || '').trim(),
            year: values.get('year') ? Number(values.get('year')) : null,
            mileageKm: parsedMileage,
            fuel: String(values.get('fuel') || '').trim(),
            transmission: String(values.get('transmission') || '').trim(),
            powerKw: values.get('powerKw') ? Number(values.get('powerKw')) : null
        };

        try {
            lastFeed = await getVehicleSearchInventory();
            if (signal.aborted) return;
            result = estimateVehicle(target, lastFeed);
            draw();
            window.scrollTo({ top: 0, behavior: 'instant' });
        } catch (failure) {
            if (!signal.aborted) {
                const area = form.querySelector('[data-estimate-error]');
                if (area) {
                    area.hidden = false;
                    area.textContent = failureText(failure);
                }
                submit.disabled = false;
            }
        } finally {
            busy = false;
        }
    }, { signal });

    // Category click and button actions
    host.addEventListener('click', async event => {
        const catBtn = event.target.closest('[data-cat]');
        if (catBtn) {
            const newCat = catBtn.dataset.cat;
            if (newCat && newCat !== selectedCategory) {
                selectedCategory = newCat;
                target.category = newCat;
                target.make = '';
                target.model = '';
                selectedVehicle = '';
                await loadBrandsFor(selectedCategory);
                draw();
            }
            return;
        }

        const button = event.target.closest('button');
        if (!button) return;

        if (button.dataset.evaluateVehicle) {
            selectedVehicle = button.dataset.evaluateVehicle;
            const found = vehicles.find(car => car.id === selectedVehicle);
            if (found) {
                target = { ...found, category: found.category || selectedCategory };
                if (target.category && target.category !== selectedCategory) {
                    selectedCategory = target.category;
                    await loadBrandsFor(selectedCategory);
                }
                draw();
            }
        } else if (button.hasAttribute('data-evaluate-other')) {
            selectedVehicle = '';
            target = { category: selectedCategory };
            draw();
        } else if (button.hasAttribute('data-edit-estimate')) {
            result = null;
            draw();
        } else if (button.hasAttribute('data-expand-estimate')) {
            result = estimateVehicle(target, lastFeed, { wide: true });
            draw();
        } else if (button.hasAttribute('data-save-estimate') && !busy) {
            busy = true;
            button.disabled = true;
            try {
                await updateVehicle(window.__currentUser.id, selectedVehicle, {
                    valuation: {
                        price: Math.round(result.median),
                        low: Math.round(result.low),
                        high: Math.round(result.high),
                        count: result.count,
                        estimatedAt: new Date().toISOString(),
                        method: 'listing-median',
                        inputs: target
                    }
                });
                if (!signal.aborted) {
                    const statusEl = host.querySelector('[data-estimate-status]');
                    if (statusEl) statusEl.textContent = text('ve_saved', 'Ocena je shranjena v garaži.');
                }
            } catch (failure) {
                if (!signal.aborted) {
                    const statusEl = host.querySelector('[data-estimate-status]');
                    if (statusEl) statusEl.textContent = failureText(failure);
                    button.disabled = false;
                }
            } finally {
                busy = false;
            }
        }
    }, { signal });

    draw();
}

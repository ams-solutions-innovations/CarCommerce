import { escHtml } from '../utils/escHtml.js';
import { formatPrice } from '../services/listingService.js';
import { getVehicleSearchInventory } from '../services/vehicleSearchInventory.js';
import { estimateVehicle } from '../services/vehicleEstimate.js';
import { NO_PHOTO } from '../utils/listingUtils.js';
import { usageLabel } from '../utils/listingFacts.js';
import { coverFirst } from '../lib/listingDisplay.js';
import { setupNumericFormatter, parseFormattedNumber } from '../utils/inputFormatters.js';
import { t } from '../core/i18n.js';
import { PLATFORM } from '../config/platform.js';
import { brandsFileFor, loadCatalog } from '../data/brandFiles.js';
import { appendBrandOptions } from '../data/popularBrands.js';
import { appendModelOptions } from '../data/popularModels.js';

export function initEvaluatePage() {
    console.log('[EvaluatePage] init');
    window.scrollTo({ top: 0, behavior: 'instant' });
    bindEvaluationLogic();
    if (window.lucide) {
        window.lucide.createIcons();
    }
}

function bindEvaluationLogic() {
    const form = document.getElementById("evaluationForm");
    const brandSelect = document.getElementById("eval-make");
    const modelSelect = document.getElementById("eval-model");
    const yearSelect = document.getElementById("eval-year");
    const mileageInput = document.getElementById("eval-mileage");
    const evalBtn = document.getElementById("evalBtn");

    if (mileageInput) setupNumericFormatter(mileageInput);

    const resultsContainer = document.getElementById("evaluation-results");
    const estPriceContainer = document.getElementById("est-price-container");
    const estCountSpan = document.getElementById("est-count");
    const compResultsContainer = document.getElementById("comp-results-container");

    if (!form || !brandSelect) return;

    // --- Populate Years ---
    const currentYear = new Date().getFullYear();
    for (let y = currentYear; y >= 1990; y--) {
        const option = document.createElement("option");
        option.value = y;
        option.textContent = y;
        yearSelect.appendChild(option);
    }

    // --- Populate Makes and Models ---
    const category = PLATFORM.id === 'navtika' ? 'colni' : 'avto';
    const jsonFile = brandsFileFor(category);

    loadCatalog(jsonFile)
        .then(brandModelData => {
            appendBrandOptions(brandSelect, Object.keys(brandModelData), category, {
                popularLabel: t('ah_popular_brands', 'Priljubljene znamke')
            });

            import('../utils/customSelect.js').then(m => {
                m.createCustomSelect(brandSelect);
                m.createCustomSelect(modelSelect);
                m.createCustomSelect(yearSelect);
            });

            brandSelect.addEventListener("change", function () {
                const selectedMake = brandSelect.value;
                modelSelect.innerHTML = `<option value="">${t('cl_select_model', 'Izberite model')}</option>`;
                modelSelect.disabled = true;

                if (selectedMake && brandModelData[selectedMake]) {
                    appendModelOptions(modelSelect, selectedMake, brandModelData[selectedMake], {
                        popularLabel: t('ah_popular_models', 'Priljubljeni in najnovejši modeli'),
                        restLabel: t('ah_other_models', 'Ostali modeli (A–Ž)'),
                    });
                    modelSelect.disabled = false;
                }
                import('../utils/customSelect.js').then(m => m.createCustomSelect(modelSelect));
            });
        }).catch(err => console.warn(`Could not load ${jsonFile}.`, err));

    // --- Form Submission ---
    form.addEventListener("submit", async (e) => {
        e.preventDefault();

        const make = brandSelect.value;
        const model = modelSelect.value;
        const year = parseInt(yearSelect.value, 10);

        if (!make || !model || !year) {
            alert(t('eval_fill_required', 'Prosimo, izpolnite vse obvezne podatke.'));
            return;
        }

        evalBtn.disabled = true;
        evalBtn.querySelector('span').textContent = t('eval_btn_evaluating', 'Ocenjujem...');
        resultsContainer.style.display = 'none';

        try {
            renderResults(estimateVehicle({ make, model, year }, await getVehicleSearchInventory()));

        } catch (error) {
            console.error("Napaka pri oceni:", error);
            alert(t('eval_error_alert', 'Prišlo je do napake pri oceni vrednosti vozila.'));
        } finally {
            evalBtn.disabled = false;
            evalBtn.querySelector('span').textContent = t('eval_btn_text', 'Izračunaj vrednost');
        }
    });

    // Without enough similar listings there is no estimate, only the listings we have.
    function renderResults({ candidates, count, median }) {
        const enough = median !== null;
        resultsContainer.querySelectorAll('[data-estimate]').forEach(el => { el.hidden = !enough; });
        resultsContainer.querySelector('[data-no-estimate]').hidden = enough;
        resultsContainer.querySelector('[data-similar]').hidden = count === 0;
        if (enough) estPriceContainer.textContent = formatPrice(median);
        estCountSpan.textContent = count;

        compResultsContainer.innerHTML = candidates.slice(0, 4).map(l => `
            <a href="/oglas?id=${encodeURIComponent(l.id)}" target="_blank" class="listing-card glass-card" style="text-decoration:none; color:inherit; display:block; padding:0; overflow:hidden; border-radius:1rem;">
                <div style="position:relative; padding-top:60%; overflow:hidden;">
                    <img src="${escHtml(coverFirst(l)[0] || NO_PHOTO)}" alt="${escHtml(l.title || `${l.make} ${l.model}`)}" style="position:absolute; top:0; left:0; width:100%; height:100%; object-fit:cover;">
                </div>
                <div style="padding:10px;">
                    <div style="font-size:14px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escHtml(l.make)} ${escHtml(l.model)}</div>
                    <div style="font-size:16px; font-weight:bold; color:var(--color-primary-start); margin:4px 0;">${formatPrice(l.priceEur)}</div>
                    <div style="font-size:12px; color:#6b7280;">${escHtml([`L. ${l.year}`, usageLabel(l)].filter(Boolean).join(' • '))}</div>
                </div>
            </a>`).join('');

        resultsContainer.style.display = 'block';
        resultsContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

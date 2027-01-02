import {
    authenticatedAccount, accountMfa, pendingAccount, readPrivateIntro,
    safeAccountReturn, savePrivateIntro, takeOAuthKind,
} from '../services/accountFlowService.js';
import { navigateTo } from '../router.js';
import { authCallbackPath } from '../lib/authCallback.js';
import { REGIONS } from '../data/locationData.js';
import { text, icon, escHtml } from '../components/autohub/vehicleUi.js';
import { brandAsset, AUTOHUB_LOGO } from '../components/autohub/icons.js';
import { failureText } from '../utils/errorMap.js';
import { syncIntroSearchAlert } from '../components/searchAlert.js';
import { searchAlertsEnabled } from '../services/searchAlertService.js';
import { t } from '../core/i18n.js';

const intents = [
    ['buy', 'car', 'ob_buy', 'Iščem vozilo'],
    ['sell', 'tag', 'ob_sell', 'Prodajam vozilo'],
    ['parts', 'disc', 'ob_parts', 'Gume in deli'],
    ['service', 'gear', 'ob_service', 'Servis in vzdrževanje'],
    ['auctions', 'gavel', 'ob_auctions', 'Dražbe'],
    ['browse', 'eye', 'ob_browse', 'Samo brskam'],
];

const categories = [
    ['avto', 'car', 'cat_cars', 'Avtomobili'],
    ['moto', 'bike', 'cat_moto', 'Motorji'],
];

const vehicleFilters = {
    avto: {
        bodies: ['Limuzina', 'Kombilimuzina', 'Karavan', 'SUV', 'Enoprostorec', 'Kabriolet', 'Coupe', 'Pick-up'],
        brands: ['Volkswagen', 'BMW', 'Audi', 'Škoda', 'Toyota', 'Tesla', 'Mercedes-Benz', 'Hyundai'],
        fuels: ['Bencin', 'Dizel', 'Hibrid', 'Elektrika', 'LPG'],
    },
    moto: {
        bodies: ['Naked', 'Sport', 'Touring', 'Adventure', 'Chopper', 'Scooter'],
        brands: ['BMW', 'Honda', 'Yamaha', 'Kawasaki', 'Suzuki', 'Ducati', 'KTM', 'Triumph'],
        fuels: ['Bencin', 'Elektrika'],
    },
};

const numericFields = ['priceFrom', 'priceTo', 'yearFrom', 'mileageTo'];

export function introSearchParams(state) {
    const choice = state.choices?.[state.category] || {};
    const params = new URLSearchParams({ cat: state.category || 'avto', advanced: '1' });
    if (choice.brands?.length) params.set('vehicles', JSON.stringify(choice.brands.map(make => ({ make }))));
    if (choice.bodies?.length) params.set('bodyType', choice.bodies.join(','));
    if (choice.fuels?.length) params.set('fuel', choice.fuels.join(','));
    for (const key of numericFields) if (choice[key]) params.set(key, choice[key]);
    if (state.scope === 'region' && state.region) params.set('region', state.region);
    if (!state.neighbours) params.set('country', 'SI');
    return params;
}

function field(name, label, value = '', type = 'text', attributes = '') {
    return `<label class="ah-account-field">${label}<input name="${name}" type="${type}" value="${escHtml(value ?? '')}" ${attributes}></label>`;
}

function preferenceButtons(type, options, selected) {
    return `<div class="ah-onboarding-pills">${[...new Set([...options, ...selected])].map(value =>
        `<button type="button" class="ah-pill" data-intro-${type}="${escHtml(value)}" aria-pressed="${selected.includes(value)}">${escHtml(value)}</button>`
    ).join('')}</div>`;
}

function vehiclePreferences(category, state) {
    const choice = state.choices[category];
    const options = vehicleFilters[category];
    const active = state.category === category;
    return `
        <fieldset class="ah-intro-vehicle-fields" data-intro-vehicle-fields="${category}" ${active ? '' : 'hidden disabled'}>
            <legend class="sr-only">${category === 'moto' ? text('cat_moto', 'Motorji') : text('cat_cars', 'Avtomobili')}</legend>
            <h3>${text('ob_body', 'Vrsta vozila')}</h3>
            ${preferenceButtons('body', options.bodies, choice.bodies)}
            <h3>${text('gd_part_brand', 'Znamka')}</h3>
            ${preferenceButtons('brand', options.brands, choice.brands)}
            <h3>${text('fuel', 'Gorivo')}</h3>
            ${preferenceButtons('fuel', options.fuels, choice.fuels)}
            <div class="ah-onboarding-fields">
                ${field('priceFrom', text('ac_price_from', 'Cena od (€)'), choice.priceFrom, 'number', 'min="0"')}
                ${field('priceTo', text('ac_price_to', 'Cena do (€)'), choice.priceTo, 'number', 'min="0"')}
                ${field('yearFrom', text('ac_year_from', 'Letnik od'), choice.yearFrom, 'number', `min="1950" max="${new Date().getFullYear() + 1}"`)}
                ${field('mileageTo', text('ac_mileage_to', 'Največ prevoženih km'), choice.mileageTo, 'number', 'min="0"')}
            </div>
        </fieldset>`;
}

function renderIntro(host, state, needsTerms) {
    host.innerHTML = `
        <section class="ah-onboarding-page ah-quick-intro">
            <div class="ah-account-top">
                <a href="/"><img src="${brandAsset(AUTOHUB_LOGO)}" alt="CarCommerce"></a>
                <a class="ah-pill" href="/profil?tab=settings">${text('vp_edit_profile', 'Uredi profil')}</a>
            </div>
            <form data-intro-form class="ah-onboarding-card">
                <h1>${text('ob_interests_title', 'Kaj iščete?')}</h1>
                <p>${text('ob_quick_copy', 'Izberite, kaj vas zanima. Izbor lahko dopolnite tudi pozneje.')}</p>
                <div class="ah-onboarding-intents">
                    ${intents.map(([value, glyph, key, label]) => `<button type="button" class="ah-onboarding-intent" data-intent="${value}" aria-pressed="${state.interests.includes(value)}">${icon(glyph)}<span>${text(key, label)}</span></button>`).join('')}
                </div>
                <div class="ah-intro-categories" role="group" aria-label="${text('ob_body', 'Vrsta vozila')}">
                    ${categories.map(([value, glyph, key, label]) => `<button type="button" class="ah-pill" data-intro-category="${value}" aria-pressed="${state.category === value}">${icon(glyph)}${text(key, label)}</button>`).join('')}
                </div>
                ${needsTerms ? `<label class="ah-account-consent"><input name="terms" type="checkbox" required>
                    <span>${text('ac_accept_terms','Strinjam se s pogoji uporabe in politiko zasebnosti.')} <a href="/pravno-obvestilo" target="_blank" rel="noopener">${text('ac_terms','Pogoji')}</a> · <a href="/zasebnost" target="_blank" rel="noopener">${text('ac_privacy','Zasebnost')}</a></span>
                </label>` : ''}
                <div class="ah-onboarding-navigation">
                    <button class="ah-text-button" type="button" data-intro-skip>${text('ob_skip', 'Preskoči uvod')}</button>
                    <button class="ah-blue-button" type="submit">${text('ob_see_results', 'Poglej oglase')}${icon('arrow')}</button>
                </div>
                <p data-intro-error role="alert" tabindex="-1" hidden></p>
                <details class="ah-intro-options">
                    <summary>${text('ob_optional_choices', 'Dodatne izbire in shranjevanje')}</summary>
                    ${categories.map(([category]) => vehiclePreferences(category, state)).join('')}
                    <div class="ah-onboarding-fields">
                        <label class="ah-account-field">${text('ac_region', 'Regija')}
                            <select name="region"><option value="">${text('ac_select_region', 'Izberite regijo')}</option>${REGIONS.SI.map(region => `<option ${state.region === region ? 'selected' : ''}>${escHtml(region)}</option>`).join('')}</select>
                        </label>
                        <label class="ah-account-field">${text('ob_search_area', 'Kje iščete?')}
                            <select name="scope"><option value="all" ${state.scope === 'all' ? 'selected' : ''}>${text('ah_all_slovenia', 'Vsa Slovenija')}</option><option value="region" ${state.scope === 'region' ? 'selected' : ''}>${text('ob_my_region', 'Izbrana regija')}</option></select>
                        </label>
                    </div>
                    <label class="ah-account-switch">${text('ob_neighbours', 'Vključi oglase iz sosednjih držav')}<input type="checkbox" name="neighbours" ${state.neighbours ? 'checked' : ''}></label>
                    <label class="ah-account-switch">${text('ob_save_search', 'Shrani iskanje v moj račun')}<input type="checkbox" name="createSearch" ${state.createSearch && !state.completed ? 'checked' : ''}></label>
                    ${field('searchName', text('ob_search_name', 'Ime iskanja'), state.searchName || state.savedSearch?.name, 'text', 'maxlength="80"')}
                    <label class="ah-account-switch">${text('ob_email_preferences', 'Želim obvestila o novih ujemanjih po e-pošti')}<input type="checkbox" name="emailNotifications" ${state.emailNotifications ? 'checked' : ''}></label>
                    ${field('phone', text('ob_optional_phone', 'Telefon (neobvezno)'), state.phone, 'tel', 'maxlength="30"')}
                    <p class="ah-onboarding-note">${text('ob_notification_note', 'Shranimo vaše preference. Pošiljanje opozoril za iskanja, push in SMS še ni povezano.')}</p>
                </details>
            </form>
        </section>`;
}

function readChoices(form, state) {
    const input = new FormData(form);
    const choice = state.choices[state.category];
    const scope = input.get('scope');
    const region = input.get('region');
    const priceFrom = input.get('priceFrom');
    const priceTo = input.get('priceTo');
    if (scope === 'region' && !region) throw new Error(text('ac_select_region', 'Izberite regijo'));
    if (priceFrom && priceTo && Number(priceFrom) > Number(priceTo)) {
        throw new Error(text('ob_price_range', 'Spodnja cena ne sme presegati zgornje.'));
    }

    for (const key of numericFields) choice[key] = input.get(key) || '';
    const selection = {
        ...state, region, scope, neighbours: input.has('neighbours'),
        emailNotifications: input.has('emailNotifications'),
        phone: String(input.get('phone') || '').trim(),
    };
    if (input.has('createSearch')) {
        const name = String(input.get('searchName') || '').trim() || text('ob_my_search', 'Moj izbor vozil');
        selection.createSearch = true;
        selection.searchName = name;
        selection.savedSearch = {
            id: 'onboarding-selection', name, query: introSearchParams(selection).toString(),
            createdAt: new Date().toISOString(),
        };
    }
    return selection;
}

export async function initAutoHubOnboardingPage() {
    const host = document.getElementById('app-container');
    const controller = new AbortController();
    const { signal } = controller;
    document.body.classList.add('ah-auth-route');
    document.addEventListener('beforeRouteChange', () => {
        controller.abort();
        document.body.classList.remove('ah-auth-route');
    }, { once: true, signal });

    const params = new URLSearchParams(location.search);
    const failedCallback = authCallbackPath(location.search, location.hash);
    if (failedCallback) {
        await navigateTo(failedCallback);
        return;
    }
    host.innerHTML = `<div class="ah-container ah-workspace" role="status">${text('ah_loading', 'Nalaganje …')}</div>`;

    const next = params.get('next');
    const returnTo = next ? safeAccountReturn(next, '/oglasi') : '';
    let user;
    let state;
    try {
        user = await authenticatedAccount();
        if (signal.aborted) return;
        if (!user.email_confirmed_at) {
            await navigateTo('/potrdi-eposto');
            return;
        }
        const needsMfa = await accountMfa();
        if (signal.aborted) return;
        if (needsMfa) {
            await navigateTo(`/prijava?mode=mfa&next=${encodeURIComponent('/zacetek' + location.search)}`);
            return;
        }

        const { prefs, intro } = await readPrivateIntro(user.id);
        if (signal.aborted) return;
        const oauthKind = takeOAuthKind();
        const kind = params.get('kind') || user.user_metadata?.autohub_intro || oauthKind
            || (prefs.sellerType === 'business' ? 'business' : 'private');
        if (kind === 'business') {
            await navigateTo('/poslovni-uvod');
            return;
        }

        const termsAcceptedAt = intro.termsAcceptedAt || user.user_metadata?.terms_accepted_at || '';
        if (returnTo && intro.completed && termsAcceptedAt) {
            await navigateTo(returnTo);
            return;
        }

        state = {
            interests: [], scope: 'all', neighbours: false, completed: false,
            ...intro, termsAcceptedAt,
            category: intro.category === 'moto' ? 'moto' : 'avto',
            region: intro.region || pendingAccount().region || user.user_metadata?.region || prefs.region || '',
            choices: Object.fromEntries(categories.map(([category]) => [
                category, { brands: [], bodies: [], fuels: [], ...intro.choices?.[category] },
            ])),
        };
    } catch (error) {
        if (!signal.aborted) host.innerHTML = `<div class="ah-container ah-workspace ah-vehicle-empty">
            <h1>${text('ob_load_failed', 'Nastavitve računa ni mogoče odpreti')}</h1>
            <p role="alert">${escHtml(failureText(error))}</p>
            <a class="ah-blue-button" href="/prijava">${text('login_title', 'Prijava')}</a>
        </div>`;
        return;
    }

    renderIntro(host, state, !state.termsAcceptedAt);
    const form = host.querySelector('[data-intro-form]');
    const errorArea = form.querySelector('[data-intro-error]');
    const completionButtons = form.querySelectorAll('[type="submit"], [data-intro-skip]');
    const original = {
        ...state, interests: [...state.interests], choices: structuredClone(state.choices),
    };
    let saving = false;

    // The note under the switches says what the server really does.
    void searchAlertsEnabled().then(on => {
        if (on && !signal.aborted) form.querySelector('.ah-onboarding-note').textContent = t('ob_notification_note_alerts',
            'Shranimo vaše preference. Če vklopite obvestila po e-pošti, vam pišemo o novih oglasih, ki ustrezajo izbiri. Push in SMS še nista povezana.');
    });

    // The e-mail switch keeps one alert for the chosen filters. Categories and
    // countries alone are not a choice: that would mail every new listing.
    async function keepSearchAlert(selection) {
        const query = introSearchParams(selection);
        const alertId = await syncIntroSearchAlert({
            id: selection.searchAlertId,
            wanted: selection.emailNotifications,
            chosen: [...query.keys()].some(key => !['cat', 'advanced', 'country'].includes(key)),
            name: selection.searchName || t('ob_my_search', 'Moj izbor vozil'),
            query: query.toString(),
        });
        if (alertId !== selection.searchAlertId) {
            state.searchAlertId = alertId;
            await savePrivateIntro(user.id, { searchAlertId: alertId });
        }
    }

    async function finish(skip) {
        if (saving) return;
        const terms = form.elements.namedItem('terms');
        if (terms && !terms.reportValidity()) return;

        errorArea.hidden = true;
        saving = true;
        completionButtons.forEach(button => { button.disabled = true; });
        try {
            const selection = skip ? original : readChoices(form, state);
            const termsAcceptedAt = state.termsAcceptedAt || new Date().toISOString();
            await savePrivateIntro(user.id, { ...selection, termsAcceptedAt, completed: true, step: 'welcome' });
            if (signal.aborted) return;
            if (!skip) await keepSearchAlert(selection);
            if (signal.aborted) return;
            const search = skip ? '/oglasi' : `/oglasi?${introSearchParams(selection)}`;
            await navigateTo(returnTo || search);
        } catch (error) {
            if (signal.aborted) return;
            errorArea.textContent = failureText(error);
            errorArea.hidden = false;
            errorArea.focus();
        } finally {
            saving = false;
            completionButtons.forEach(button => { button.disabled = false; });
        }
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        finish(false);
    }, { signal });

    form.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button || saving) return;
        const { intent, introCategory, introBody, introBrand, introFuel } = button.dataset;
        if (button.hasAttribute('data-intro-skip')) {
            finish(true);
            return;
        }
        if (introCategory) {
            state.category = introCategory;
            form.querySelectorAll('[data-intro-category]').forEach(option => {
                option.setAttribute('aria-pressed', String(option.dataset.introCategory === introCategory));
            });
            form.querySelectorAll('[data-intro-vehicle-fields]').forEach(group => {
                const active = group.dataset.introVehicleFields === introCategory;
                group.hidden = !active;
                group.disabled = !active;
            });
            return;
        }

        const fieldKey = introBody ? 'bodies' : introBrand ? 'brands' : 'fuels';
        const selected = intent ? state.interests : state.choices[state.category][fieldKey];
        const value = intent || introBody || introBrand || introFuel;
        if (!value) return;
        const position = selected.indexOf(value);
        if (position === -1) selected.push(value);
        else selected.splice(position, 1);
        button.setAttribute('aria-pressed', String(position === -1));
    }, { signal });

    form.addEventListener('invalid', event => {
        const options = event.target.closest('details');
        if (options) options.open = true;
    }, { capture: true, signal });
}

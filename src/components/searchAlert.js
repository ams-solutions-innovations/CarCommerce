// "Obvesti me po e-pošti": saving a search as an e-mail alert, the list of saved
// alerts in the profile, and the page behind the unsubscribe link of a mail.
import { openAutoHubDialog } from './autohub/dialog.js';
import {
    createSearchAlert, deleteSearchAlert, listSearchAlerts, searchAlertsEnabled, stopSearchAlert, updateSearchAlert,
} from '../services/searchAlertService.js';
import { alertQuery, hasAlertFilter } from '../lib/alertMatch.js';
import { showAuthGate } from '../utils/authGate.js';
import { showToast } from '../utils/toast.js';
import { failureText } from '../utils/errorMap.js';
import { escHtml } from '../utils/escHtml.js';
import { t } from '../core/i18n.js';

const words = (key, fallback) => escHtml(t(key, fallback));

// Refusals of the server are sentences for the person; failureText would replace them.
const said = error => ([400, 403, 404, 409].includes(error?.status) ? new Error(error.message) : error);

function entries(value) {
    try {
        const list = JSON.parse(value || '[]');
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

const vehicleName = vehicle => [vehicle.make, vehicle.model, vehicle.variant, vehicle.linija].filter(Boolean).join(' ');
const count = value => (Number.isFinite(Number(value)) ? Number(value).toLocaleString('sl-SI') : value);

function vehicleNames(params) {
    const picked = entries(params.get('vehicles')).map(vehicleName).filter(Boolean);
    if (picked.length) return picked.join(', ');
    return [params.get('make'), params.get('model')].filter(Boolean).join(' ').replaceAll(',', ', ');
}

/** The filters of a search in a few short lines. */
export function searchSummary(query) {
    const params = new URLSearchParams(query);
    const used = new Set(['cat', 'vtype', 'showNoPrice', 'includeCallForPrice', 'advanced', 'sort', 'vehicles', 'make', 'model']);
    const lines = [];
    const take = key => {
        used.add(key);
        return params.get(key) || '';
    };
    const range = (label, from, to, unit) => {
        const parts = [
            from && `${t('sa_from', 'od')} ${unit(from)}`,
            to && `${t('sa_to', 'do')} ${unit(to)}`,
        ].filter(Boolean);
        if (parts.length) lines.push([label, ...parts].filter(Boolean).join(' '));
    };

    const names = vehicleNames(params);
    if (names) lines.push(names);
    const excluded = entries(take('excludedVehicles')).map(vehicleName).filter(Boolean);
    if (excluded.length) lines.push(`${t('sa_without', 'brez')} ${excluded.join(', ')}`);
    range('', take('priceFrom'), take('priceTo'), value => `${count(value)} €`);
    range(t('sa_year', 'letnik'), take('yearFrom'), take('yearTo'), value => value);
    range('', take('mileageFrom'), take('mileageTo'), value => `${count(value)} km`);
    for (const key of ['fuel', 'transmission', 'bodyType', 'region']) {
        const value = take(key);
        if (value) lines.push(value.replaceAll(',', ', '));
    }
    const more = [...params].filter(([key, value]) => !used.has(key) && value && value !== '[]').length;
    if (more) lines.push(`${t('sa_more_filters', 'Drugi filtri')}: ${more}`);
    return lines;
}

function defaultName(query) {
    const names = vehicleNames(new URLSearchParams(query));
    return (names || t('ob_my_search', 'Moj izbor vozil')).slice(0, 80);
}

// A window closes when the person leaves the page it was opened on.
function routeSignal() {
    const route = new AbortController();
    document.addEventListener('beforeRouteChange', () => route.abort(), { once: true, signal: route.signal });
    return route.signal;
}

/** Asks for a name and saves the search as an alert; signs the person in first. */
export async function openSearchAlertDialog(source) {
    const query = alertQuery(source);
    if (!hasAlertFilter(query)) {
        showToast(t('sa_need_filter', 'Najprej izberite vsaj en filter, na primer znamko ali ceno.'), 'info');
        return;
    }
    try {
        await showAuthGate({
            icon: '✉️',
            title: t('sa_button', 'Obvesti me po e-pošti'),
            message: t('sa_sign_in', 'Prijavite se, da vam lahko pišemo o novih oglasih.'),
        });
    } catch {
        return;
    }
    openAutoHubDialog({
        title: words('sa_button', 'Obvesti me po e-pošti'),
        body: `<p>${words('sa_dialog_copy', 'Ko se pojavi oglas, ki ustreza tem filtrom, vam pošljemo e-pošto.')}</p>
            <ul class="ah-alert-summary">${searchSummary(query).map(line => `<li>${escHtml(line)}</li>`).join('')}</ul>
            <label class="ah-account-field">${words('sa_name', 'Ime obvestila')}<input name="name" required maxlength="80" value="${escHtml(defaultName(query))}"></label>`,
        submitLabel: words('sa_submit', 'Vklopi obvestilo'),
        signal: routeSignal(),
        onSubmit: async values => {
            const name = String(values.get('name')).trim() || defaultName(query);
            try {
                await createSearchAlert(name, query);
            } catch (error) {
                throw said(error);
            }
            showToast(t('sa_created', 'Obvestilo je vklopljeno. Uredite ga v profilu.'), 'check-circle');
        },
    });
}

/** The unsubscribe link only opens this window, so mail scanners switch nothing off. */
export function confirmSearchAlertStop(token) {
    openAutoHubDialog({
        title: words('sa_stop_title', 'Odjava od obvestila'),
        body: `<p>${words('sa_stop_copy', 'Za to iskanje vam ne bomo več pošiljali e-pošte. V profilu ga lahko spet vklopite.')}</p>`,
        submitLabel: words('sa_stop_submit', 'Izklopi obvestilo'),
        signal: routeSignal(),
        onSubmit: async () => {
            try {
                await stopSearchAlert(token);
            } catch (error) {
                throw said(error);
            }
            showToast(t('sa_stopped', 'Obvestilo je izklopljeno.'), 'check-circle');
        },
    });
}

function alertRow(alert) {
    return `<li class="ah-alert-row">
        <div class="ah-alert-about"><strong>${escHtml(alert.name)}</strong><span>${escHtml(searchSummary(alert.query).join(' · '))}</span></div>
        <label class="ah-product-switch">${words('sa_active', 'Vklopljeno')}<input type="checkbox" data-alert-toggle="${escHtml(alert.id)}" ${alert.active ? 'checked' : ''}></label>
        <div class="ah-actions">
            <a class="ah-pill" href="/oglasi?${escHtml(new URLSearchParams(alert.query).toString())}">${words('sa_open', 'Odpri')}</a>
            <button type="button" class="ah-pill" data-alert-rename="${escHtml(alert.id)}">${words('sa_rename', 'Preimenuj')}</button>
            <button type="button" class="ah-pill" data-alert-delete="${escHtml(alert.id)}">${words('sa_delete', 'Izbriši')}</button>
        </div>
    </li>`;
}

/** The list of alerts in the profile; stays empty where alerts are off. */
export async function mountSearchAlerts(host, signal) {
    if (!await searchAlertsEnabled() || signal.aborted || !host.isConnected) return;
    host.innerHTML = `<section class="ah-profile-settings-card">
        <h2>${words('sa_list_title', 'Obvestila po e-pošti')}</h2>
        <p class="ah-onboarding-note">${words('sa_list_copy', 'Ko se pojavi oglas, ki ustreza filtrom, vam pišemo na e-naslov računa. Imate lahko do 10 obvestil.')}</p>
        <div data-alert-list role="status">${words('ah_loading', 'Nalaganje …')}</div>
    </section>`;
    const list = host.querySelector('[data-alert-list]');
    let alerts = [];

    const draw = () => {
        list.removeAttribute('role');
        list.innerHTML = alerts.length
            ? `<ul class="ah-alert-list">${alerts.map(alertRow).join('')}</ul>`
            : `<p>${words('sa_empty', 'Še nimate obvestil. Na strani z oglasi nastavite filtre in izberite »Obvesti me po e-pošti«.')}</p>
                <a class="ah-pill" href="/oglasi">${words('sa_find', 'Poišči vozila')}</a>`;
    };
    const replace = saved => {
        alerts = alerts.map(alert => (alert.id === saved.id ? saved : alert));
        draw();
    };

    host.addEventListener('change', async event => {
        const input = event.target.closest('[data-alert-toggle]');
        if (!input) return;
        input.disabled = true;
        try {
            replace(await updateSearchAlert(input.dataset.alertToggle, { active: input.checked }));
        } catch (error) {
            input.checked = !input.checked;
            input.disabled = false;
            showToast(failureText(said(error)), 'alert-circle');
        }
    }, { signal });

    host.addEventListener('click', event => {
        const button = event.target.closest('button');
        const id = button?.dataset.alertRename || button?.dataset.alertDelete;
        const alert = id && alerts.find(item => item.id === id);
        if (!alert) return;
        if (button.dataset.alertRename) {
            openAutoHubDialog({
                title: words('sa_rename', 'Preimenuj'),
                body: `<label class="ah-account-field">${words('sa_name', 'Ime obvestila')}<input name="name" required maxlength="80" value="${escHtml(alert.name)}"></label>`,
                signal,
                onSubmit: async values => {
                    const name = String(values.get('name')).trim() || alert.name;
                    try {
                        replace(await updateSearchAlert(alert.id, { name }));
                    } catch (error) {
                        throw said(error);
                    }
                },
            });
            return;
        }
        openAutoHubDialog({
            title: words('sa_delete_title', 'Izbriši obvestilo'),
            body: `<p>${escHtml(alert.name)}</p>`,
            submitLabel: words('sa_delete', 'Izbriši'),
            signal,
            onSubmit: async () => {
                try {
                    await deleteSearchAlert(alert.id);
                } catch (error) {
                    throw said(error);
                }
                alerts = alerts.filter(item => item.id !== alert.id);
                draw();
            },
        });
    }, { signal });

    try {
        alerts = await listSearchAlerts();
        draw();
    } catch (error) {
        list.textContent = failureText(error);
    }
}

/**
 * Keeps the alert made by the introduction in step with its e-mail switch and
 * returns its id. "chosen" says whether the person picked anything to search for.
 * A failure is shown and does not stop the introduction.
 */
export async function syncIntroSearchAlert(choice) {
    try {
        return await keepIntroAlert(choice);
    } catch (error) {
        showToast(failureText(said(error)), 'alert-circle');
        return choice.id;
    }
}

async function keepIntroAlert({ id, wanted, chosen, name, query }) {
    if (!await searchAlertsEnabled() || (!wanted && !id)) return id;
    const known = id ? (await listSearchAlerts()).find(alert => alert.id === id) : null;
    if (!wanted) {
        if (known?.active) await updateSearchAlert(id, { active: false });
        return id;
    }
    if (!chosen) {
        showToast(t('sa_need_filter', 'Najprej izberite vsaj en filter, na primer znamko ali ceno.'), 'info');
        return id;
    }
    if (known) {
        await updateSearchAlert(id, { name, query, active: true });
        return id;
    }
    return (await createSearchAlert(name, query)).id;
}

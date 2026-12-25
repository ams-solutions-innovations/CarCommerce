// b2b-tire-hotel.js — Tire storage warehouse system (Hotel za gume)
import { mountB2BShell } from '../layouts/b2b-layout.js';
import { listTireStorage, saveTireStorage, deleteTireStorageItem } from '../services/b2bService.js';
import { hasRole } from '../core/b2bContext.js';
import { PLATFORM } from '../config/platform.js';
import { toggleDialog } from '../utils/dialogFocus.js';
import { notifyError, renderLoadError } from '../utils/b2bUi.js';
import { failureText } from '../utils/errorMap.js';

// MojaNavtika uses the same storage records for wintering and berths: the fields
// keep their stored names, the tyre-only ones are not shown.
const NAVTIKA = PLATFORM.id === 'navtika';
const W = NAVTIKA
    ? { title: 'Zimovanje / privez', denied: 'Zimovanje in privez sta namenjena marinam.', fresh: 'Nov vnos plovila', group: 'Plovilo', brand: 'Znamka in model', brandHint: 'npr. Bavaria Cruiser 34', size: 'Dolžina × širina (m)', sizeHint: 'npr. 10,35 × 3,42', season: 'Vrsta hrambe', label: 'Ime / registrska oznaka', labelHint: 'npr. Nautilus, KP-1234', col: 'Registrska oznaka', loc: 'Lokacija', rack: 'Pomol / hala', shelf: 'Vrsta', position: 'Mesto', search: 'Stranka, oznaka, znamka, mere…', icon: 'anchor' }
    : { title: 'Hotel za gume', denied: 'Hotel za gume je namenjen vulkanizerjem.', fresh: 'Nov vnos gum', group: 'Gume', brand: 'Znamka in model pnevmatike', brandHint: 'npr. Continental WinterContact TS 870', size: 'Dimenzija', sizeHint: 'npr. 205/55 R16', season: 'Sezona', label: 'Registrska / vozilo', labelHint: 'npr. LJ ABC-123, Škoda Octavia', col: 'Vozilo', loc: 'Lokacija v skladišču', rack: 'Regal', shelf: 'Polica', position: 'Pozicija', search: 'Stranka, registrska, znamka, dimenzija…', icon: 'circle-dot' };

const SEASON = [
    { key: 'summer',     label: NAVTIKA ? 'Poletni privez' : 'Letne' },
    { key: 'winter',     label: NAVTIKA ? 'Zimovanje' : 'Zimske' },
    { key: 'all_season', label: NAVTIKA ? 'Celoletna hramba' : 'Celoletne' },
];

export async function initB2bTireHotelPage() {
    const main = mountB2BShell({ activeRoute: '/b2b/hotel-gum', title: W.title });
    if (!main) return;
    if (!hasRole('vulcanizer')) {
        main.innerHTML = `<div class="b2b-empty"><p>${W.denied}</p></div>`;
        return;
    }

    main.innerHTML = `
        <div class="b2b-toolbar">
            <div class="b2b-filters">
                <input id="tireSearch" type="search" class="b2b-input" aria-label="Išči po hrambi" placeholder="${W.search}" style="min-width:290px;"/>
                <select id="tireStatusFilter" aria-label="Filtriraj po statusu" class="b2b-select">
                    <option value="stored">V hrambi</option>
                    <option value="picked_up">Prevzeto</option>
                    <option value="">Vse</option>
                </select>
            </div>
            <button id="addTireBtn" class="btn b2b-btn-primary"><i data-lucide="plus"></i> Nov vnos</button>
        </div>

        <div class="b2b-kpi-row" id="tireKpis"></div>

        <div id="tireContent" class="b2b-card b2b-card-flush">
            <div class="b2b-loading"><i data-lucide="loader"></i> Nalagam…</div>
        </div>

        <div id="tireDialog" class="b2b-dialog" hidden>
            <div class="b2b-dialog-card b2b-dialog-wide">
                <h3 id="tireDlgTitle">${W.fresh}</h3>
                <form id="tireForm" class="b2b-form">
                    <input type="hidden" name="id"/>
                    <fieldset>
                        <legend>Stranka</legend>
                        <div class="b2b-form-row">
                            <label>Ime in priimek<input name="customerName" required/></label>
                            <label>Telefon<input name="customerContact" required placeholder="+386…"/></label>
                        </div>
                        <label>${W.label}<input name="vehicleLabel" placeholder="${W.labelHint}"/></label>
                    </fieldset>

                    <fieldset>
                        <legend>${W.group}</legend>
                        <label>${W.brand}<input name="tireBrand" placeholder="${W.brandHint}"/></label>
                        <div class="b2b-form-row">
                            <label>${W.size}<input name="tireSize" required placeholder="${W.sizeHint}"/></label>
                            <label>${W.season}<select name="season">${SEASON.map(s => `<option value="${s.key}">${s.label}</option>`).join('')}</select></label>
                        </div>
                        ${NAVTIKA ? '' : `<div class="b2b-form-row">
                            <label>Število kosov<input name="quantity" type="number" min="1" max="8" value="4"/></label>
                            <label>DOT (teden/leto)<input name="dot" placeholder="npr. 2223"/></label>
                            <label>Globina (mm)<input name="treadDepth" type="number" step="0.5" min="0" max="15"/></label>
                        </div>
                        <label>Platišča?<select name="hasRims"><option value="false">Samo gume</option><option value="true">Z jeklenimi platišči</option><option value="alloy">Z alu platišči</option></select></label>`}
                    </fieldset>

                    <fieldset>
                        <legend>${W.loc}</legend>
                        <div class="b2b-form-row">
                            <label>${W.rack}<input name="rack" placeholder="A"/></label>
                            <label>${W.shelf}<input name="shelf" placeholder="3"/></label>
                            <label>${W.position}<input name="position" placeholder="12"/></label>
                        </div>
                    </fieldset>

                    <label>Opombe<textarea name="notes" rows="2"></textarea></label>

                    <p class="b2b-form-error" id="tireError" role="alert" hidden></p>
                    <div class="b2b-dialog-actions">
                        <button type="button" class="btn b2b-btn-secondary" id="tireCancel">Prekliči</button>
                        <button type="submit" class="btn b2b-btn-primary">Shrani</button>
                    </div>
                </form>
            </div>
        </div>
    `;
    if (window.lucide) window.lucide.createIcons();

    let _items = [];
    const dialog = toggleDialog(document.getElementById('tireDialog'));

    async function load() {
        const status = document.getElementById('tireStatusFilter').value;
        try {
            _items = await listTireStorage(status || undefined);
            render();
        } catch (err) {
            renderLoadError(document.getElementById('tireContent'), err, load);
        }
    }

    function render() {
        const term = (document.getElementById('tireSearch').value || '').toLowerCase();
        const filtered = _items.filter(i => !term
            || i.customerName?.toLowerCase().includes(term)
            || i.customerContact?.toLowerCase().includes(term)
            || i.tireBrand?.toLowerCase().includes(term)
            || i.tireSize?.toLowerCase().includes(term)
            || i.vehicleLabel?.toLowerCase().includes(term));

        // KPIs
        const stored = _items.filter(i => i.status === 'stored').length;
        const picked = _items.filter(i => i.status === 'picked_up').length;
        const seasonCounts = SEASON.map(s => ({
            ...s,
            count: _items.filter(i => i.status === 'stored' && i.season === s.key).length
        }));
        document.getElementById('tireKpis').innerHTML = `
            <div class="b2b-kpi"><div class="b2b-kpi-icon" style="background:#e0f2fe;color:#0284c7"><i data-lucide="archive"></i></div><div class="b2b-kpi-body"><div class="b2b-kpi-label">V hrambi</div><div class="b2b-kpi-value">${stored}</div></div></div>
            <div class="b2b-kpi"><div class="b2b-kpi-icon" style="background:#dcfce7;color:#16a34a"><i data-lucide="check"></i></div><div class="b2b-kpi-body"><div class="b2b-kpi-label">Prevzeto</div><div class="b2b-kpi-value">${picked}</div></div></div>
            ${seasonCounts.map(s => `<div class="b2b-kpi"><div class="b2b-kpi-icon" style="background:#fef3c7;color:#b45309"><i data-lucide="${W.icon}"></i></div><div class="b2b-kpi-body"><div class="b2b-kpi-label">${s.label}</div><div class="b2b-kpi-value">${s.count}</div></div></div>`).join('')}
        `;
        if (window.lucide) window.lucide.createIcons();

        const root = document.getElementById('tireContent');
        if (!filtered.length) {
            root.innerHTML = `<div class="b2b-empty"><i data-lucide="archive"></i><p>Ni zapisov.</p></div>`;
            if (window.lucide) window.lucide.createIcons();
            return;
        }
        root.innerHTML = `
            <table class="b2b-table">
                <thead>
                    <tr>
                        <th>Stranka</th>
                        <th>${W.col}</th>
                        <th>${W.group}</th>
                        <th>Lokacija</th>
                        <th>Status</th>
                        <th><span class="visually-hidden">Dejanja</span></th>
                    </tr>
                </thead>
                <tbody>
                    ${filtered.map(i => {
                        const loc = [i.storageLocation?.rack, i.storageLocation?.shelf, i.storageLocation?.position].filter(Boolean).join(' · ') || '—';
                        const seasonMeta = SEASON.find(s => s.key === i.season)?.label || '—';
                        return `
                        <tr class="${i.status === 'picked_up' ? 'b2b-row-faded' : ''}">
                            <td>
                                <div class="b2b-cell-primary">${esc(i.customerName)}</div>
                                <div class="b2b-cell-sub"><a href="tel:${esc(i.customerContact)}">${esc(i.customerContact)}</a></div>
                            </td>
                            <td>${esc(i.vehicleLabel || '—')}</td>
                            <td>
                                <div>${i.tireBrand ? `<strong>${esc(i.tireBrand)}</strong> · ` : ''}${esc(i.tireSize)}${NAVTIKA ? '' : ` · ${esc(i.quantity || 4)} kos`}</div>
                                <div class="b2b-cell-sub">${seasonMeta} ${i.dot ? '· DOT ' + esc(i.dot) : ''} ${i.treadDepth ? '· ' + Number(i.treadDepth).toLocaleString('sl-SI') + ' mm' : ''}</div>
                            </td>
                            <td><code class="b2b-code" style="white-space:nowrap;">${esc(loc)}</code></td>
                            <td>
                                ${i.status === 'stored'
                                    ? `<span class="b2b-pill" style="background:#e0f2fe;color:#075985;white-space:nowrap;">V hrambi</span>`
                                    : `<span class="b2b-pill" style="background:#dcfce7;color:#166534;">Prevzeto</span>`}
                            </td>
                            <td class="b2b-cell-actions">
                                ${i.status === 'stored'
                                    ? `<button class="b2b-icon-btn" data-pickup="${esc(i.id)}" title="Označi kot prevzeto" aria-label="Označi kot prevzeto: ${esc(i.customerName)}"><i data-lucide="check-circle"></i></button>`
                                    : `<button class="b2b-icon-btn" data-restore="${esc(i.id)}" title="Vrni v hrambo" aria-label="Vrni v hrambo: ${esc(i.customerName)}"><i data-lucide="rotate-ccw"></i></button>`}
                                <button class="b2b-icon-btn" data-edit="${esc(i.id)}" title="Uredi" aria-label="Uredi: ${esc(i.customerName)}"><i data-lucide="edit"></i></button>
                                <button class="b2b-icon-btn danger" data-del="${esc(i.id)}" title="Izbriši" aria-label="Izbriši: ${esc(i.customerName)}"><i data-lucide="trash-2"></i></button>
                            </td>
                        </tr>`;
                    }).join('')}
                </tbody>
            </table>`;

        root.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => {
            const it = _items.find(x => x.id === btn.dataset.edit);
            if (it) openDialog(it);
        }));
        root.querySelectorAll('[data-del]').forEach(btn => btn.addEventListener('click', async () => {
            if (!confirm('Izbrisati zapis?')) return;
            try { await deleteTireStorageItem(btn.dataset.del); await load(); }
            catch (e) { notifyError(e); }
        }));
        root.querySelectorAll('[data-pickup]').forEach(btn => btn.addEventListener('click', async () => {
            const it = _items.find(x => x.id === btn.dataset.pickup);
            if (!it) return;
            try { await saveTireStorage({ ...it, status: 'picked_up', pickedUpAt: new Date().toISOString() }); await load(); }
            catch (e) { notifyError(e); }
        }));
        root.querySelectorAll('[data-restore]').forEach(btn => btn.addEventListener('click', async () => {
            const it = _items.find(x => x.id === btn.dataset.restore);
            if (!it) return;
            try { await saveTireStorage({ ...it, status: 'stored', pickedUpAt: null }); await load(); }
            catch (e) { notifyError(e); }
        }));
        if (window.lucide) window.lucide.createIcons();
    }

    function openDialog(it) {
        const form = document.getElementById('tireForm');
        document.getElementById('tireDlgTitle').textContent = it ? 'Uredi vnos' : W.fresh;
        form.reset();
        form.id.value = it?.id || '';
        if (it) {
            form.customerName.value = it.customerName || '';
            form.customerContact.value = it.customerContact || '';
            form.vehicleLabel.value = it.vehicleLabel || '';
            if (form.tireBrand) form.tireBrand.value = it.tireBrand || '';
            form.tireSize.value = it.tireSize || '';
            form.season.value = it.season || 'summer';
            if (!NAVTIKA) {
                form.quantity.value = it.quantity || 4;
                form.dot.value = it.dot || '';
                form.treadDepth.value = it.treadDepth || '';
                form.hasRims.value = String(it.hasRims ?? 'false');
            }
            form.rack.value = it.storageLocation?.rack || '';
            form.shelf.value = it.storageLocation?.shelf || '';
            form.position.value = it.storageLocation?.position || '';
            form.notes.value = it.notes || '';
        }
        document.getElementById('tireError').hidden = true;
        dialog.open('[name="customerName"]');
    }

    document.getElementById('addTireBtn').addEventListener('click', () => openDialog());
    document.getElementById('tireCancel').addEventListener('click', dialog.close);
    document.getElementById('tireStatusFilter').addEventListener('change', load);
    document.getElementById('tireSearch').addEventListener('input', render);
    document.getElementById('tireForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const data = {
            id: fd.get('id') || undefined,
            customerName: fd.get('customerName').trim(),
            customerContact: fd.get('customerContact').trim(),
            vehicleLabel: fd.get('vehicleLabel').trim(),
            tireBrand: (fd.get('tireBrand') || '').trim(),
            tireSize: fd.get('tireSize').trim(),
            season: fd.get('season'),
            ...(NAVTIKA ? {} : {
                quantity: Number(fd.get('quantity')) || 4,
                dot: fd.get('dot').trim(),
                treadDepth: Number(fd.get('treadDepth')) || null,
                hasRims: fd.get('hasRims'),
            }),
            storageLocation: {
                rack: fd.get('rack').trim(),
                shelf: fd.get('shelf').trim(),
                position: fd.get('position').trim(),
            },
            notes: fd.get('notes').trim(),
            // Editing a picked-up record must not put it back into storage.
            status: _items.find(x => x.id === fd.get('id'))?.status || 'stored',
        };
        if (!data.id) delete data.id;
        try {
            await saveTireStorage(data);
            dialog.close();
            await load();
        } catch (err) {
            const errorEl = document.getElementById('tireError');
            errorEl.textContent = failureText(err);
            errorEl.hidden = false;
        }
    });

    load();
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

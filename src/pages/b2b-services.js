// b2b-services.js — CRUD for business services & pricing
import { mountB2BShell } from '../layouts/b2b-layout.js';
import { listServices, saveService, deleteService } from '../services/b2bService.js';
import { SERVICE_ICONS, findIcon, groupedIcons } from '../data/serviceIcons.js';
import { PLATFORM } from '../config/platform.js';
import { toggleDialog } from '../utils/dialogFocus.js';
import { notifyError, renderLoadError, servicePriceLabel as priceLabel } from '../utils/b2bUi.js';
import { failureText } from '../utils/errorMap.js';

const CATEGORIES = ['Servis', 'Pnevmatike', 'Diagnostika', 'Avtoličarstvo', 'Pranje', 'Splošno', 'Drugo'];
const CATEGORY_LABELS = { general: 'Splošno / Servis', GENERAL: 'Splošno / Servis' };

export async function initB2bServicesPage() {
    const main = mountB2BShell({ activeRoute: '/b2b/storitve', title: 'Storitve in cenik' });
    if (!main) return;

    main.innerHTML = `
        <div class="b2b-toolbar">
            <p class="b2b-hint">Storitve, ki jih tukaj vnesete, se samodejno prikažejo na vašem javnem profilu.</p>
            <button id="addServiceBtn" class="btn b2b-btn-primary"><i data-lucide="plus"></i> Nova storitev</button>
        </div>

        <div id="servicesContent" class="b2b-card b2b-card-flush">
            <div class="b2b-loading"><i data-lucide="loader"></i> Nalagam…</div>
        </div>

        <div id="serviceDialog" class="b2b-dialog" hidden>
            <div class="b2b-dialog-card b2b-dialog-wide">
                <h3 id="svcDlgTitle">Nova storitev</h3>
                <form id="svcForm" class="b2b-form">
                    <input type="hidden" name="id"/>
                    <input type="hidden" name="iconId"/>

                    <div class="b2b-field">
                        <span class="b2b-field-label" id="iconPickerCaption">Ikona</span>
                        <button type="button" id="iconPickerBtn" class="b2b-icon-pick-btn" aria-labelledby="iconPickerCaption iconPickLabel">
                            <span class="b2b-icon-pick-current" id="iconPickCurrent">
                                <i data-lucide="wrench"></i>
                            </span>
                            <span class="b2b-icon-pick-label" id="iconPickLabel">Izberi ikono…</span>
                            <i data-lucide="chevron-down" style="margin-left:auto;opacity:0.5;"></i>
                        </button>
                    </div>

                    <label>Ime storitve<input name="name" required placeholder="npr. ${PLATFORM.id === 'navtika' ? 'Servis izvenkrmnega motorja' : 'Menjava olja'}"/></label>

                    <div class="b2b-form-row">
                        <label>Kategorija<select name="category">${CATEGORIES.map(c => `<option>${c}</option>`).join('')}</select></label>
                        <label>Trajanje (min)<input name="duration" type="number" min="5" step="5" placeholder="npr. 30"/></label>
                    </div>
                    <div class="b2b-form-row">
                        <label>Cena (€)<input name="price" type="number" min="0" step="0.01" placeholder="npr. 49,90"/></label>
                        <label>Vrsta cene<select name="priceType"><option value="fixed">Fiksna</option><option value="from">Od …</option><option value="quote">Po ogledu</option></select></label>
                    </div>
                    <label>Opis (neobvezno)<textarea name="description" rows="3"></textarea></label>
                    <label class="b2b-check">
                        <input type="checkbox" name="active" checked/>
                        <span>Aktivna storitev (vidna na javnem profilu)</span>
                    </label>

                    <p class="b2b-form-error" id="svcError" role="alert" hidden></p>
                    <div class="b2b-dialog-actions">
                        <button type="button" class="btn b2b-btn-secondary" id="svcCancel">Prekliči</button>
                        <button type="submit" class="btn b2b-btn-primary">Shrani</button>
                    </div>
                </form>
            </div>
        </div>

        <!-- Icon picker dialog -->
        <div id="iconDialog" class="b2b-dialog" hidden>
            <div class="b2b-dialog-card b2b-dialog-wide">
                <h3>Izberi ikono</h3>
                <input type="text" id="iconSearch" class="b2b-input" aria-label="Išči ikono" placeholder="Išči ikono…" style="width:100%;margin-bottom:1rem;"/>
                <div id="iconGrid" class="b2b-icon-grid-wrap"></div>
                <div class="b2b-dialog-actions">
                    <button type="button" class="btn b2b-btn-secondary" id="iconDialogClose">Zapri</button>
                </div>
            </div>
        </div>
    `;
    if (window.lucide) window.lucide.createIcons();

    let _services = [];
    let _pickedIcon = null;
    const serviceDialog = toggleDialog(document.getElementById('serviceDialog'));
    const iconDialog = toggleDialog(document.getElementById('iconDialog'));
    const closeDialog = serviceDialog.close;
    const closeIconPicker = iconDialog.close;

    async function load() {
        try {
            _services = await listServices();
            render();
        } catch (err) {
            renderLoadError(document.getElementById('servicesContent'), err, load);
        }
    }

    function render() {
        const root = document.getElementById('servicesContent');
        if (_services.length === 0) {
            root.innerHTML = `<div class="b2b-empty"><i data-lucide="tag"></i><p>Še nimate storitev.</p><button class="btn b2b-btn-primary" id="emptyAdd">Dodaj prvo storitev</button></div>`;
            document.getElementById('emptyAdd').addEventListener('click', () => openDialog());
            if (window.lucide) window.lucide.createIcons();
            return;
        }

        const grouped = {};
        for (const s of _services) {
            const rawCat = s.category || 'Drugo';
            const c = CATEGORY_LABELS[rawCat] || rawCat;
            (grouped[c] = grouped[c] || []).push(s);
        }

        root.innerHTML = Object.entries(grouped).map(([cat, items]) => `
            <div class="b2b-group">
                <h3 class="b2b-group-title">${esc(cat)}</h3>
                <table class="b2b-table">
                    <thead><tr><th><span class="visually-hidden">Ikona</span></th><th>Ime</th><th>Trajanje</th><th>Cena</th><th>Status</th><th><span class="visually-hidden">Dejanja</span></th></tr></thead>
                    <tbody>
                        ${items.map(s => {
                            const isActive = s.active !== false;
                            return `
                            <tr class="${isActive ? '' : 'b2b-row-faded'}">
                                <td><div class="b2b-svc-icon"><i data-lucide="${esc(s.icon || 'wrench')}"></i></div></td>
                                <td>
                                    <div class="b2b-cell-primary">${esc(s.name)}</div>
                                    ${s.description ? `<div class="b2b-cell-sub">${esc(s.description)}</div>` : ''}
                                </td>
                                <td>${s.duration ? s.duration + ' min' : '—'}</td>
                                <td>${priceLabel(s)}</td>
                                <td>
                                    <button type="button" class="b2b-pill" data-toggle-active="${esc(s.id)}" aria-pressed="${isActive}" aria-label="${isActive ? 'Aktivna — izklopi' : 'Neaktivna — vklopi'}: ${esc(s.name)}" style="border:1px solid ${isActive ? '#bbf7d0' : '#fde68a'};background:${isActive ? '#dcfce7' : '#fef3c7'};color:${isActive ? '#166534' : '#92400e'};cursor:pointer;">
                                        ${isActive ? '✓ Aktivna' : 'Neaktivna (vklopi)'}
                                    </button>
                                </td>
                                <td class="b2b-cell-actions">
                                    <button class="b2b-icon-btn" data-edit="${esc(s.id)}" title="Uredi" aria-label="Uredi: ${esc(s.name)}"><i data-lucide="edit"></i></button>
                                    <button class="b2b-icon-btn danger" data-del="${esc(s.id)}" title="Izbriši" aria-label="Izbriši: ${esc(s.name)}"><i data-lucide="trash-2"></i></button>
                                </td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `).join('');

        root.querySelectorAll('[data-toggle-active]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const s = _services.find(x => x.id === btn.dataset.toggleActive);
                if (!s) return;
                btn.disabled = true;
                try {
                    await saveService({ ...s, active: s.active === false });
                    await load();
                } catch (e) {
                    notifyError(e);
                    btn.disabled = false;
                }
            });
        });

        root.querySelectorAll('[data-edit]').forEach(btn => {
            btn.addEventListener('click', () => {
                const s = _services.find(x => x.id === btn.dataset.edit);
                if (s) openDialog(s);
            });
        });
        root.querySelectorAll('[data-del]').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('Izbrisati to storitev?')) return;
                try { await deleteService(btn.dataset.del); await load(); }
                catch (e) { notifyError(e); }
            });
        });
        if (window.lucide) window.lucide.createIcons();
    }

    function setPickedIcon(iconPack) {
        _pickedIcon = iconPack;
        const form = document.getElementById('svcForm');
        form.iconId.value = iconPack?.id || '';
        const cur = document.getElementById('iconPickCurrent');
        const lbl = document.getElementById('iconPickLabel');
        if (iconPack) {
            cur.innerHTML = `<i data-lucide="${iconPack.icon}"></i>`;
            lbl.textContent = iconPack.name;
        } else {
            cur.innerHTML = `<i data-lucide="wrench"></i>`;
            lbl.textContent = 'Izberi ikono…';
        }
        if (window.lucide) window.lucide.createIcons();
    }

    function openDialog(service) {
        const form = document.getElementById('svcForm');
        document.getElementById('svcDlgTitle').textContent = service ? 'Uredi storitev' : 'Nova storitev';
        form.reset();
        form.id.value = service?.id || '';

        if (service) {
            form.name.value = service.name || '';
            const normCat = service.category === 'general' || service.category === 'GENERAL' ? 'Splošno' : service.category;
            form.category.value = CATEGORIES.includes(normCat) ? normCat : CATEGORIES[0];
            form.duration.value = service.duration || '';
            form.price.value = service.price ?? '';
            form.priceType.value = service.priceType || 'fixed';
            form.description.value = service.description || '';
            if (form.active) form.active.checked = service.active !== false;
            setPickedIcon(service.iconId ? findIcon(service.iconId) : null);
        } else {
            if (form.active) form.active.checked = true;
            setPickedIcon(null);
        }
        document.getElementById('svcError').hidden = true;
        serviceDialog.open('[name="name"]');
    }

    // ── Icon picker ────────────────────────────────────────────────────
    function openIconPicker() {
        renderIconGrid('');
        document.getElementById('iconSearch').value = '';
        iconDialog.open('#iconSearch');
    }
    function renderIconGrid(term) {
        const root = document.getElementById('iconGrid');
        const q = (term || '').toLowerCase().trim();
        const groups = groupedIcons();
        root.innerHTML = Object.entries(groups).map(([group, items]) => {
            const filtered = items.filter(i => !q
                || i.name.toLowerCase().includes(q)
                || i.icon.toLowerCase().includes(q));
            if (!filtered.length) return '';
            return `
                <div class="b2b-icon-grid-group">
                    <h4>${group}</h4>
                    <div class="b2b-icon-grid">
                        ${filtered.map(i => `
                            <button type="button" class="b2b-icon-tile ${_pickedIcon?.id === i.id ? 'active' : ''}" data-pick="${i.id}" title="${esc(i.name)}">
                                <i data-lucide="${esc(i.icon)}"></i>
                                <span>${esc(i.name)}</span>
                            </button>`).join('')}
                    </div>
                </div>`;
        }).join('') || `<p class="b2b-hint">Ni zadetkov za "${esc(term)}".</p>`;

        root.querySelectorAll('[data-pick]').forEach(btn => {
            btn.addEventListener('click', () => {
                setPickedIcon(findIcon(btn.dataset.pick));
                closeIconPicker();
            });
        });
        if (window.lucide) window.lucide.createIcons();
    }

    document.getElementById('iconPickerBtn').addEventListener('click', openIconPicker);
    document.getElementById('iconDialogClose').addEventListener('click', closeIconPicker);
    document.getElementById('iconSearch').addEventListener('input', (e) => renderIconGrid(e.target.value));

    document.getElementById('addServiceBtn').addEventListener('click', () => openDialog());
    document.getElementById('svcCancel').addEventListener('click', closeDialog);
    document.getElementById('svcForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const iconId = fd.get('iconId') || '';
        const iconPack = iconId ? findIcon(iconId) : null;
        const data = {
            id: fd.get('id') || undefined,
            name: fd.get('name').trim(),
            category: fd.get('category'),
            duration: Number(fd.get('duration')) || null,
            price: fd.get('priceType') === 'quote' ? null : Number(fd.get('price')),
            priceType: fd.get('priceType'),
            description: fd.get('description').trim(),
            active: fd.has('active'),
            iconId: iconPack?.id || '',
            icon: iconPack?.icon || 'wrench',
        };
        if (!data.id) delete data.id;
        try {
            await saveService(data);
            closeDialog();
            await load();
        } catch (err) {
            const errorEl = document.getElementById('svcError');
            errorEl.textContent = failureText(err);
            errorEl.hidden = false;
        }
    });

    load();
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

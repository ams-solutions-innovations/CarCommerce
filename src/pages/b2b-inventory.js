// b2b-inventory.js — Dealer inventory (drafts, in-prep, ready, listed)
import { mountB2BShell } from '../layouts/b2b-layout.js';
import { listInventory, saveInventoryItem, deleteInventoryItem } from '../services/b2bService.js';
import { hasRole } from '../core/b2bContext.js';
import { renderError } from '../utils/uiState.js';
import { failureText, mapError } from '../utils/errorMap.js';
import { PLATFORM } from '../config/platform.js';
import { toggleDialog } from '../utils/dialogFocus.js';
import { notifyError, plural } from '../utils/b2bUi.js';

// The same page serves both portals; only the wording differs.
const NAVTIKA = PLATFORM.id === 'navtika';
const W = NAVTIKA
    ? { title: 'Zaloga plovil', item: 'Plovilo', items: 'plovil', fresh: 'Novo plovilo', edit: 'Uredi plovilo', add: 'Dodaj plovilo', first: 'Dodaj prvo plovilo', remove: 'Izbrisati plovilo iz zaloge?', serial: 'Številka trupa (HIN)', serialShort: 'HIN', denied: 'Ta stran je namenjena prodajalcem plovil.', icon: 'ship' }
    : { title: 'Zaloga vozil', item: 'Vozilo', items: 'vozil', fresh: 'Novo vozilo', edit: 'Uredi vozilo', add: 'Dodaj vozilo', first: 'Dodaj prvo vozilo', remove: 'Izbrisati vozilo iz zaloge?', serial: 'VIN', serialShort: 'VIN', denied: 'Ta stran je namenjena avtohišam in preprodajalcem.', icon: 'car' };

const STATUSES = [
    { key: 'draft',   label: 'Osnutek',     color: '#4b5563', bg: '#f3f4f6' },
    { key: 'prep',    label: 'V pripravi',  color: '#b45309', bg: '#fffbeb' },
    { key: 'ready',   label: 'Pripravljeno', color: '#0f766e', bg: '#f0fdfa' },
    { key: 'listed',  label: 'Objavljeno',  color: '#2563eb', bg: '#eff6ff' },
    { key: 'sold',    label: 'Prodano',     color: '#15803d', bg: '#f0fdf4' },
];

export async function initB2bInventoryPage() {
    const main = mountB2BShell({ activeRoute: '/b2b/zaloga', title: W.title });
    if (!main) return;
    if (!hasRole('dealer')) {
        main.innerHTML = `<div class="b2b-empty"><p>${W.denied}</p></div>`;
        return;
    }

    main.innerHTML = `
        <div class="b2b-toolbar">
            <div class="b2b-filters">
                <input id="invSearch" type="search" class="b2b-input" aria-label="Išči po zalogi" placeholder="Išči po znamki, modelu ali ${W.serialShort}…" style="min-width:240px;"/>
                <select id="invStatusFilter" aria-label="Filtriraj po statusu" class="b2b-select">
                    <option value="">Vsi statusi</option>
                    ${STATUSES.map(s => `<option value="${s.key}">${s.label}</option>`).join('')}
                </select>
                <select id="invSort" aria-label="Razvrsti" class="b2b-select">
                    <option value="newest">Najnovejši vnosi</option>
                    <option value="oldest">Najdlje na zalogi</option>
                    <option value="price-desc">Ciljna cena: od višje</option>
                    <option value="price-asc">Ciljna cena: od nižje</option>
                </select>
            </div>
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                <a href="/novi-oglas" class="btn b2b-btn-secondary"><i data-lucide="${W.icon}"></i> Objavi javni oglas</a>
                <button id="addInvBtn" class="btn b2b-btn-primary"><i data-lucide="plus"></i> ${W.add}</button>
            </div>
        </div>

        <div class="b2b-kpi-row" id="invKpis"></div>

        <div id="invContent" class="b2b-card b2b-card-flush">
            <div class="b2b-loading"><i data-lucide="loader"></i> Nalagam zalogo…</div>
        </div>

        <div id="invDialog" class="b2b-dialog" hidden>
            <div class="b2b-dialog-card b2b-dialog-wide">
                <h3 id="invDlgTitle">${W.fresh}</h3>
                <form id="invForm" class="b2b-form">
                    <input type="hidden" name="id"/>
                    <div class="b2b-form-row">
                        <label>Znamka<input name="make" required/></label>
                        <label>Model<input name="model" required/></label>
                    </div>
                    <div class="b2b-form-row">
                        <label>${W.serial}<input name="vin" ${NAVTIKA ? 'maxlength="20" placeholder="npr. FR-BAV12345A020"' : 'maxlength="17" pattern="[A-Ha-hJ-Nj-nPpR-Zr-z0-9]{11,17}" title="11 do 17 črk in številk, brez I, O in Q" placeholder="17-mestna oznaka"'}/></label>
                        <label>Letnik<input name="year" type="number" min="1950" max="2099"/></label>
                    </div>
                    <div class="b2b-form-row">
                        <label>Nabavna cena (€)<input name="purchasePrice" type="number" min="0" step="1"/></label>
                        <label>Ciljna prodajna cena (€)<input name="expectedPrice" type="number" min="0" step="1"/></label>
                    </div>
                    <div class="b2b-form-row">
                        <label>Vir nakupa<input name="source" placeholder="Dražba / Uvoz DE / Od stranke"/></label>
                        <label>Status<select name="status">${STATUSES.map(s => `<option value="${s.key}">${s.label}</option>`).join('')}</select></label>
                    </div>
                    <label>Opombe<textarea name="notes" rows="3"></textarea></label>
                    <p class="b2b-form-error" id="invError" role="alert" hidden></p>
                    <div class="b2b-dialog-actions">
                        <button type="button" class="btn b2b-btn-secondary" id="invCancel">Prekliči</button>
                        <button type="submit" class="btn b2b-btn-primary">Shrani</button>
                    </div>
                </form>
            </div>
        </div>
    `;
    if (window.lucide) window.lucide.createIcons();

    let _items = [];
    const dialog = toggleDialog(document.getElementById('invDialog'));

    async function load() {
        const status = document.getElementById('invStatusFilter').value;
        try {
            _items = await listInventory(status || undefined);
            render();
        } catch (err) {
            renderError(document.getElementById('invContent'), { mapped: mapError(err), onRetry: load });
        }
    }

    function render() {
        // KPIs
        const byStatus = {};
        for (const s of STATUSES) byStatus[s.key] = 0;
        let totalInvested = 0, expectedRevenue = 0;
        for (const it of _items) {
            byStatus[it.status] = (byStatus[it.status] || 0) + 1;
            totalInvested += Number(it.purchasePrice) || 0;
            expectedRevenue += Number(it.expectedPrice) || 0;
        }
        document.getElementById('invKpis').innerHTML = `
            <div class="b2b-kpi"><div class="b2b-kpi-icon" style="background:#dbeafe;color:#2563eb"><i data-lucide="warehouse"></i></div><div class="b2b-kpi-body"><div class="b2b-kpi-label">Skupaj ${W.items}</div><div class="b2b-kpi-value">${_items.length}</div></div></div>
            <div class="b2b-kpi"><div class="b2b-kpi-icon" style="background:#fef3c7;color:#d97706"><i data-lucide="hammer"></i></div><div class="b2b-kpi-body"><div class="b2b-kpi-label">V pripravi</div><div class="b2b-kpi-value">${byStatus.prep || 0}</div></div></div>
            <div class="b2b-kpi"><div class="b2b-kpi-icon" style="background:#dcfce7;color:#16a34a"><i data-lucide="check-circle"></i></div><div class="b2b-kpi-body"><div class="b2b-kpi-label">Objavljeno</div><div class="b2b-kpi-value">${byStatus.listed || 0}</div></div></div>
            <div class="b2b-kpi"><div class="b2b-kpi-icon" style="background:#e0e7ff;color:#4f46e5"><i data-lucide="trending-up"></i></div><div class="b2b-kpi-body"><div class="b2b-kpi-label">Pričakovana marža</div><div class="b2b-kpi-value">${fmtEur(expectedRevenue - totalInvested)}</div></div></div>
        `;
        if (window.lucide) window.lucide.createIcons();

        const root = document.getElementById('invContent');
        const q = (document.getElementById('invSearch')?.value || '').trim().toLowerCase();
        const sortBy = document.getElementById('invSort')?.value || 'newest';
        const ts = (x) => Date.parse(x.created_at || x.createdAt || '') || 0;
        const visible = _items
            .filter(it => !q || `${it.make || ''} ${it.model || ''} ${it.vin || ''} ${it.source || ''}`.toLowerCase().includes(q))
            .sort((a, b) => {
                if (sortBy === 'oldest') return ts(a) - ts(b);
                if (sortBy === 'price-desc') return (Number(b.expectedPrice) || 0) - (Number(a.expectedPrice) || 0);
                if (sortBy === 'price-asc') return (Number(a.expectedPrice) || 0) - (Number(b.expectedPrice) || 0);
                return ts(b) - ts(a);
            });

        if (visible.length === 0) {
            root.innerHTML = `<div class="b2b-empty"><i data-lucide="warehouse"></i><p>${_items.length ? 'Ni zadetkov za iskani niz.' : 'Zaloga je trenutno prazna.'}</p>${!_items.length ? `<button type="button" class="btn b2b-btn-primary" id="invEmptyAdd"><i data-lucide="plus"></i> ${W.first}</button>` : ''}</div>`;
            document.getElementById('invEmptyAdd')?.addEventListener('click', () => openDialog());
            if (window.lucide) window.lucide.createIcons();
            return;
        }
        root.innerHTML = `
            <table class="b2b-table">
                <thead><tr><th>${W.item}</th><th>${W.serialShort}</th><th>Dni na zalogi</th><th>Nabava</th><th>Cilj</th><th>Marža</th><th>Status</th><th><span class="visually-hidden">Dejanja</span></th></tr></thead>
                <tbody>
                    ${visible.map(it => {
                        const margin = (Number(it.expectedPrice)||0) - (Number(it.purchasePrice)||0);
                        const meta = STATUSES.find(s => s.key === it.status) || STATUSES[0];
                        const createdMs = ts(it);
                        const days = createdMs ? Math.max(0, Math.floor((Date.now() - createdMs) / 86400000)) : null;
                        return `
                        <tr>
                            <td>
                                <div class="b2b-cell-primary">${esc(it.make)} ${esc(it.model)}</div>
                                <div class="b2b-cell-sub">${esc(it.year || '—')}${it.source ? ' · ' + esc(it.source) : ''}</div>
                            </td>
                            <td><code class="b2b-code">${esc(it.vin || '—')}</code></td>
                            <td>${days != null ? `${days} ${plural(days, 'dan', 'dneva', 'dnevi', 'dni')}` : '—'}</td>
                            <td>${it.purchasePrice ? fmtEur(it.purchasePrice) : '—'}</td>
                            <td>${it.expectedPrice ? fmtEur(it.expectedPrice) : '—'}</td>
                            <td class="${margin >= 0 ? 'b2b-money-pos' : 'b2b-money-neg'}">${it.purchasePrice && it.expectedPrice ? fmtEur(margin) : '—'}</td>
                            <td><span class="b2b-pill" style="background:${meta.bg};color:${meta.color};">${meta.label}</span></td>
                            <td class="b2b-cell-actions">
                                <button class="b2b-icon-btn" data-edit="${esc(it.id)}" title="Uredi" aria-label="Uredi: ${esc(it.make)} ${esc(it.model)}"><i data-lucide="edit"></i></button>
                                <button class="b2b-icon-btn danger" data-del="${esc(it.id)}" title="Izbriši" aria-label="Izbriši: ${esc(it.make)} ${esc(it.model)}"><i data-lucide="trash-2"></i></button>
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
            if (!confirm(W.remove)) return;
            try { await deleteInventoryItem(btn.dataset.del); await load(); }
            catch (e) { notifyError(e); }
        }));
        if (window.lucide) window.lucide.createIcons();
    }

    function openDialog(it) {
        const form = document.getElementById('invForm');
        document.getElementById('invDlgTitle').textContent = it ? W.edit : W.fresh;
        form.reset();
        form.id.value = it?.id || '';
        if (it) {
            for (const k of ['make','model','vin','year','purchasePrice','expectedPrice','source','status','notes']) {
                if (form[k]) form[k].value = it[k] ?? '';
            }
        } else {
            form.status.value = 'draft';
        }
        document.getElementById('invError').hidden = true;
        dialog.open('[name="make"]');
    }

    document.getElementById('addInvBtn').addEventListener('click', () => openDialog());
    document.getElementById('invCancel').addEventListener('click', dialog.close);
    document.getElementById('invStatusFilter').addEventListener('change', load);
    document.getElementById('invSearch').addEventListener('input', render);
    document.getElementById('invSort').addEventListener('change', render);
    document.getElementById('invForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const data = {
            id: fd.get('id') || undefined,
            make: fd.get('make').trim(),
            model: fd.get('model').trim(),
            vin: fd.get('vin').trim().toUpperCase(),
            year: Number(fd.get('year')) || null,
            purchasePrice: Number(fd.get('purchasePrice')) || 0,
            expectedPrice: Number(fd.get('expectedPrice')) || 0,
            source: fd.get('source').trim(),
            status: fd.get('status'),
            notes: fd.get('notes').trim(),
        };
        if (!data.id) delete data.id;
        try {
            await saveInventoryItem(data);
            dialog.close();
            await load();
        } catch (err) {
            const errorEl = document.getElementById('invError');
            errorEl.textContent = failureText(err);
            errorEl.hidden = false;
        }
    });

    load();
}

function fmtEur(n) {
    return new Intl.NumberFormat('sl-SI', { useGrouping: 'always', style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n || 0);
}
function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

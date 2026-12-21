// b2b-leads.js — Lead inbox CRM for dealers
import { mountB2BShell } from '../layouts/b2b-layout.js';
import { listLeads, updateLead } from '../services/b2bService.js';
import { hasRole } from '../core/b2bContext.js';

const LEAD_STATUS = [
    { key: 'new',       label: 'Novo',     color: '#2563eb', bg: '#eff6ff' },
    { key: 'contacted', label: 'Kontaktirano', color: '#d97706', bg: '#fffbeb' },
    { key: 'meeting',   label: 'Ogled dogovorjen', color: '#7c3aed', bg: '#f5f3ff' },
    { key: 'closed',    label: 'Zaključeno', color: '#16a34a', bg: '#f0fdf4' },
    { key: 'lost',      label: 'Izgubljeno', color: '#dc2626', bg: '#fef2f2' },
];

export async function initB2bLeadsPage() {
    const main = mountB2BShell({ activeRoute: '/b2b/leads', title: 'Povpraševanja' });
    if (!main) return;
    if (!hasRole('dealer')) {
        main.innerHTML = `<div class="b2b-empty"><p>Ta sekcija je namenjena avtohišam/preprodajalcem.</p></div>`;
        return;
    }

    main.innerHTML = `
        <div class="b2b-inbox" id="leadInboxGrid">
            <aside class="b2b-inbox-list">
                <div class="b2b-inbox-filters" style="display:grid;gap:0.5rem;">
                    <input id="leadSearch" type="search" class="b2b-search" placeholder="Išči po stranki ali vozilu…" style="width:100%;" />
                    <select id="leadStatusFilter" class="b2b-select" style="width:100%;">
                        <option value="">Vsi statusi</option>
                        ${LEAD_STATUS.map(s => `<option value="${s.key}">${s.label}</option>`).join('')}
                    </select>
                </div>
                <div id="leadList" class="b2b-inbox-items">
                    <div class="b2b-loading"><i data-lucide="loader"></i> Nalagam…</div>
                </div>
            </aside>
            <section class="b2b-inbox-detail" id="leadDetail">
                <div class="b2b-empty"><i data-lucide="inbox"></i><p>Izberite povpraševanje s seznama na levi.</p></div>
            </section>
        </div>
    `;
    if (window.lucide) window.lucide.createIcons();

    let _leads = [];
    let _selected = null;

    function formatLeadDate(l) {
        if (l.createdAt?.seconds) return new Date(l.createdAt.seconds * 1000).toLocaleString('sl-SI', { useGrouping: 'always' });
        const raw = l.created_at || l.createdAt;
        if (!raw) return '—';
        const parsed = new Date(raw);
        return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('sl-SI', { useGrouping: 'always' });
    }

    function filteredLeads() {
        const q = (document.getElementById('leadSearch')?.value || '').trim().toLowerCase();
        if (!q) return _leads;
        return _leads.filter(l =>
            [l.customerName, l.customerContact, l.vehicleLabel, l.vehicleId, l.message]
                .some(v => String(v || '').toLowerCase().includes(q))
        );
    }

    async function load() {
        const status = document.getElementById('leadStatusFilter').value;
        try {
            _leads = await listLeads(status || undefined);
            const visible = filteredLeads();
            renderList();
            if (visible.length && (!visible.some(x => x.id === _selected))) select(visible[0].id);
            else if (!visible.length) { _selected = null; renderDetail(); }
            else renderDetail();
        } catch (err) {
            document.getElementById('leadList').innerHTML = `<div class="b2b-empty"><p>Napaka: ${esc(err.message)}</p></div>`;
        }
    }

    function renderList() {
        const root = document.getElementById('leadList');
        const detailEl = document.getElementById('leadDetail');
        const gridEl = document.getElementById('leadInboxGrid');
        const status = document.getElementById('leadStatusFilter')?.value || '';
        const q = (document.getElementById('leadSearch')?.value || '').trim();
        const visible = filteredLeads();

        if (!visible.length) {
            const noLeadsAtAll = !_leads.length && !status && !q;
            if (detailEl && gridEl) {
                detailEl.style.display = noLeadsAtAll ? 'none' : '';
                gridEl.style.gridTemplateColumns = noLeadsAtAll ? '1fr' : '';
            }
            root.innerHTML = `<div class="b2b-empty">
                <i data-lucide="inbox"></i>
                <p>${noLeadsAtAll
                    ? 'Trenutno ni prejetih povpraševanj. Ko kupci pošljejo povpraševanje na vaših oglasih ali javnem profilu, se prikaže tukaj.'
                    : 'Ni povpraševanj za izbrani filter ali iskalni niz.'}</p>
                ${noLeadsAtAll ? '<a href="/novi-oglas" class="btn b2b-btn-secondary btn-sm"><i data-lucide="plus"></i> Objavi nov oglas</a>' : ''}
            </div>`;
            if (window.lucide) window.lucide.createIcons();
            return;
        }
        if (detailEl && gridEl) {
            detailEl.style.display = '';
            gridEl.style.gridTemplateColumns = '';
        }
        root.innerHTML = visible.map(l => {
            const meta = LEAD_STATUS.find(s => s.key === l.status) || LEAD_STATUS[0];
            return `
                <button class="b2b-inbox-item ${_selected === l.id ? 'active' : ''}" data-id="${l.id}">
                    <div class="b2b-inbox-item-head">
                        <span class="b2b-inbox-name">${esc(l.customerName || 'Anonimno')}</span>
                        <span class="b2b-pill" style="background:${meta.bg};color:${meta.color};">${meta.label}</span>
                    </div>
                    <div class="b2b-inbox-sub">${esc(l.vehicleLabel || l.vehicleId || '—')}</div>
                    <div class="b2b-inbox-preview">${esc((l.message || '').slice(0, 80))}</div>
                </button>`;
        }).join('');
        root.querySelectorAll('[data-id]').forEach(btn => btn.addEventListener('click', () => select(btn.dataset.id)));
    }

    function select(id) {
        _selected = id;
        renderList();
        renderDetail();
    }

    function renderDetail() {
        const root = document.getElementById('leadDetail');
        const l = filteredLeads().find(x => x.id === _selected);
        if (!l) {
            root.innerHTML = `<div class="b2b-empty"><i data-lucide="inbox"></i><p>Izberite povpraševanje s seznama na levi.</p></div>`;
            if (window.lucide) window.lucide.createIcons();
            return;
        }
        root.innerHTML = `
            <header class="b2b-inbox-head">
                <div>
                    <h3>${esc(l.customerName || 'Anonimno')}</h3>
                    <p class="b2b-cell-sub">${esc(l.customerContact || '—')}</p>
                </div>
                <select id="leadStatus" class="b2b-status-select">
                    ${LEAD_STATUS.map(s => `<option value="${s.key}" ${s.key === l.status ? 'selected' : ''}>${s.label}</option>`).join('')}
                </select>
            </header>

            <dl class="b2b-kv">
                <dt>Vozilo</dt><dd>${esc(l.vehicleLabel || l.vehicleId || '—')}</dd>
                <dt>Prejeto</dt><dd>${esc(formatLeadDate(l))}</dd>
            </dl>

            <div class="b2b-msg">
                <h4>Sporočilo stranke</h4>
                <p>${esc(l.message || '—')}</p>
            </div>

            <div class="b2b-reply">
                <h4>Hitri odgovor</h4>
                <textarea id="replyBox" rows="4" placeholder="Odgovor stranki…">${esc(l.replyDraft || '')}</textarea>
                <div class="b2b-dialog-actions">
                    <button class="btn b2b-btn-secondary" id="saveDraft">Shrani osnutek</button>
                    <a class="btn b2b-btn-primary" id="sendMail" href="mailto:${esc(l.customerContact || '')}?subject=Odgovor na vaše povpraševanje&body=" target="_blank"><i data-lucide="mail"></i> Pošlji po e-pošti</a>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();

        document.getElementById('leadStatus').addEventListener('change', async (e) => {
            try { await updateLead(l.id, { status: e.target.value }); await load(); }
            catch (err) { alert(err.message); }
        });
        document.getElementById('saveDraft').addEventListener('click', async () => {
            try { await updateLead(l.id, { replyDraft: document.getElementById('replyBox').value }); }
            catch (err) { alert(err.message); }
        });
        document.getElementById('sendMail').addEventListener('click', () => {
            const body = encodeURIComponent(document.getElementById('replyBox').value);
            document.getElementById('sendMail').href = `mailto:${l.customerContact || ''}?subject=Odgovor na vaše povpraševanje&body=${body}`;
        });
    }

    document.getElementById('leadStatusFilter').addEventListener('change', load);
    document.getElementById('leadSearch').addEventListener('input', () => {
        const visible = filteredLeads();
        if (visible.length && !visible.some(x => x.id === _selected)) _selected = visible[0].id;
        else if (!visible.length) _selected = null;
        renderList();
        renderDetail();
    });
    load();
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// b2b-leads.js — Inbox of inquiries sent from public business profiles
import { mountB2BShell } from '../layouts/b2b-layout.js';
import { listLeads, updateLead } from '../services/b2bService.js';
import { PLATFORM } from '../config/platform.js';
import { notify, notifyError, renderLoadError } from '../utils/b2bUi.js';

const LEAD_STATUS = [
    { key: 'new',       label: 'Novo',     color: '#2563eb', bg: '#eff6ff' },
    { key: 'contacted', label: 'Kontaktirano', color: '#b45309', bg: '#fffbeb' },
    { key: 'meeting',   label: 'Ogled dogovorjen', color: '#6d28d9', bg: '#f5f3ff' },
    { key: 'closed',    label: 'Zaključeno', color: '#15803d', bg: '#f0fdf4' },
    { key: 'lost',      label: 'Izgubljeno', color: '#b91c1c', bg: '#fef2f2' },
];

export async function initB2bLeadsPage() {
    const main = mountB2BShell({ activeRoute: '/b2b/leads', title: 'Povpraševanja' });
    if (!main) return;

    main.innerHTML = `
        <div class="b2b-inbox" id="leadInboxGrid">
            <aside class="b2b-inbox-list">
                <div class="b2b-inbox-filters" style="display:grid;gap:0.5rem;">
                    <input id="leadSearch" type="search" class="b2b-search" aria-label="Išči po povpraševanjih" placeholder="Išči po stranki ali ${PLATFORM.id === 'navtika' ? 'plovilu' : 'vozilu'}…" style="width:100%;" />
                    <select id="leadStatusFilter" aria-label="Filtriraj po statusu" class="b2b-select" style="width:100%;">
                        <option value="">Vsi statusi</option>
                        ${LEAD_STATUS.map(s => `<option value="${s.key}">${s.label}</option>`).join('')}
                    </select>
                </div>
                <div id="leadList" class="b2b-inbox-items">
                    <div class="b2b-loading"><i data-lucide="loader"></i> Nalagam…</div>
                </div>
            </aside>
            <section class="b2b-inbox-detail" id="leadDetail">
                <div class="b2b-empty"><i data-lucide="inbox"></i><p>Izberite povpraševanje s seznama.</p></div>
            </section>
        </div>
    `;
    if (window.lucide) window.lucide.createIcons();

    let _leads = [];
    let _selected = null;

    function formatLeadDate(l) {
        if (l.createdAt?.seconds) return new Date(l.createdAt.seconds * 1000).toLocaleString('sl-SI', { dateStyle: 'medium', timeStyle: 'short' });
        const raw = l.created_at || l.createdAt;
        if (!raw) return '—';
        const parsed = new Date(raw);
        return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('sl-SI', { dateStyle: 'medium', timeStyle: 'short' });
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
            renderLoadError(document.getElementById('leadList'), err, load);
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
                    ? 'Trenutno ni prejetih povpraševanj. Ko stranka pošlje povpraševanje z vašega javnega profila, se prikaže tukaj.'
                    : 'Ni povpraševanj za izbrani filter ali iskalni niz.'}</p>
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
                <button type="button" class="b2b-inbox-item ${_selected === l.id ? 'active' : ''}" ${_selected === l.id ? 'aria-current="true"' : ''} data-id="${esc(l.id)}">
                    <div class="b2b-inbox-item-head">
                        <span class="b2b-inbox-name">${esc(l.customerName || 'Anonimno')}</span>
                        <span class="b2b-pill" style="background:${meta.bg};color:${meta.color};">${meta.label}</span>
                    </div>
                    <div class="b2b-inbox-sub">${esc(l.vehicleLabel || l.vehicleId || formatLeadDate(l))}</div>
                    <div class="b2b-inbox-preview">${esc((l.message || '').slice(0, 80))}</div>
                </button>`;
        }).join('');
        root.querySelectorAll('[data-id]').forEach(btn => btn.addEventListener('click', () => { select(btn.dataset.id); showDetail(); }));
    }

    function select(id) {
        _selected = id;
        renderList();
        renderDetail();
    }

    // Under 1024px the detail sits below the list: bring it into view after a choice.
    function showDetail() {
        const detail = document.getElementById('leadDetail');
        if (!window.matchMedia('(max-width: 1024px)').matches) {
            document.querySelector(`#leadList [data-id="${CSS.escape(_selected)}"]`)?.focus();
            return;
        }
        detail.tabIndex = -1;
        detail.focus({ preventScroll: true });
        detail.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }

    function renderDetail() {
        const root = document.getElementById('leadDetail');
        const l = filteredLeads().find(x => x.id === _selected);
        if (!l) {
            root.innerHTML = `<div class="b2b-empty"><i data-lucide="inbox"></i><p>Izberite povpraševanje s seznama.</p></div>`;
            if (window.lucide) window.lucide.createIcons();
            return;
        }
        root.innerHTML = `
            <header class="b2b-inbox-head">
                <div>
                    <h3>${esc(l.customerName || 'Anonimno')}</h3>
                    <p class="b2b-cell-sub">${esc(l.customerContact || '—')}</p>
                </div>
                <select id="leadStatus" class="b2b-status-select" aria-label="Status povpraševanja">
                    ${LEAD_STATUS.map(s => `<option value="${s.key}" ${s.key === l.status ? 'selected' : ''}>${s.label}</option>`).join('')}
                </select>
            </header>

            <dl class="b2b-kv">
                ${l.vehicleLabel || l.vehicleId ? `<dt>${PLATFORM.id === 'navtika' ? 'Plovilo' : 'Vozilo'}</dt><dd>${esc(l.vehicleLabel || l.vehicleId)}</dd>` : ''}
                <dt>Prejeto</dt><dd>${esc(formatLeadDate(l))}</dd>
            </dl>

            <div class="b2b-msg">
                <h4>Sporočilo stranke</h4>
                <p>${esc(l.message || '—')}</p>
            </div>

            <div class="b2b-reply">
                <h4 id="replyTitle">Hitri odgovor</h4>
                <textarea id="replyBox" aria-labelledby="replyTitle" rows="4" placeholder="Odgovor stranki…">${esc(l.replyDraft || '')}</textarea>
                <div class="b2b-dialog-actions">
                    <button type="button" class="btn b2b-btn-secondary" id="saveDraft">Shrani osnutek</button>
                    ${l.contactEmail ? '<a class="btn b2b-btn-primary" id="sendMail" href="#"><i data-lucide="mail"></i> Pošlji po e-pošti</a>' : ''}
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();

        document.getElementById('leadStatus').addEventListener('change', async (e) => {
            try { await updateLead(l.id, { status: e.target.value }); await load(); }
            catch (err) { notifyError(err); e.target.value = l.status; }
        });
        document.getElementById('saveDraft').addEventListener('click', async () => {
            const btn = document.getElementById('saveDraft');
            const replyDraft = document.getElementById('replyBox').value;
            btn.disabled = true;
            try {
                await updateLead(l.id, { replyDraft });
                l.replyDraft = replyDraft;
                notify('Osnutek je shranjen.');
            } catch (err) { notifyError(err); }
            finally { btn.disabled = false; }
        });
        const mail = document.getElementById('sendMail');
        const updateMail = () => {
            if (mail) mail.href = `mailto:${encodeURIComponent(l.contactEmail)}?subject=${encodeURIComponent('Odgovor na vaše povpraševanje')}&body=${encodeURIComponent(document.getElementById('replyBox').value)}`;
        };
        updateMail();
        document.getElementById('replyBox').addEventListener('input', updateMail);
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

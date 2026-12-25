// b2b-reservations.js — Provider-side booking management
import { mountB2BShell } from '../layouts/b2b-layout.js';
import { listMyBookings, updateBookingStatus, confirmBookingSlot, blockSlot } from '../services/b2bService.js';
import { serviceLabels } from '../data/businesses.js';
import { openDialogFocus } from '../utils/dialogFocus.js';
import { formatEur, formatYmd, notifyError, renderLoadError } from '../utils/b2bUi.js';
import { failureText } from '../utils/errorMap.js';

// Booking services are stored as ids; show the human label when one is known.
const svcLabel = (id) => serviceLabels?.[id] || id;
const servicesText = (b) => Array.isArray(b.services) && b.services.length ? b.services.map(svcLabel).join(', ') : (b.serviceId ? svcLabel(b.serviceId) : '—');

const STATUS_META = {
    pending:   { label: 'Čaka potrditve', color: '#b45309', bg: '#fffbeb' },
    confirmed: { label: 'Potrjeno',       color: '#2563eb', bg: '#eff6ff' },
    completed: { label: 'Zaključeno',     color: '#15803d', bg: '#f0fdf4' },
    cancelled: { label: 'Preklicano',     color: '#b91c1c', bg: '#fef2f2' },
    blocked:   { label: 'Blokiran termin', color: '#4b5563', bg: '#f3f4f6' },
};

// The same steps the database allows.
const NEXT_STATUS = { pending: ['confirmed', 'cancelled'], confirmed: ['completed', 'cancelled'], blocked: ['cancelled'] };

export async function initB2bReservationsPage() {
    const main = mountB2BShell({ activeRoute: '/b2b/rezervacije', title: 'Rezervacije' });
    if (!main) return;

    const urlStatus = new URLSearchParams(location.search).get('status') || '';

    main.innerHTML = `
        <div id="panelBookings">
            <div class="b2b-toolbar">
                <div class="b2b-filters">
                    <select id="resStatusFilter" class="b2b-select" aria-label="Filtriraj po statusu">
                        <option value="">Vsi statusi</option>
                        ${Object.entries(STATUS_META).map(([k, v]) => `<option value="${k}" ${k === urlStatus ? 'selected' : ''}>${v.label}</option>`).join('')}
                    </select>
                    <div class="b2b-view-toggle" role="group" aria-label="Prikaz">
                        <button type="button" class="b2b-view-btn active" data-view="list" aria-pressed="true"><i data-lucide="list"></i> Seznam</button>
                        <button type="button" class="b2b-view-btn" data-view="calendar" aria-pressed="false"><i data-lucide="calendar"></i> Koledar</button>
                    </div>
                </div>
                <button id="blockSlotBtn" class="btn b2b-btn-secondary"><i data-lucide="ban"></i> Blokiraj termin</button>
            </div>
            <div id="resContent" class="b2b-card b2b-card-flush">
                <div class="b2b-loading"><i data-lucide="loader"></i> Nalagam rezervacije…</div>
            </div>
        </div>

    `;
    if (window.lucide) window.lucide.createIcons();

    let _all = [];
    let _view = 'list';

    async function load() {
        const statusEl = document.getElementById('resStatusFilter');
        const status = statusEl?.value || '';
        try {
            _all = await listMyBookings(status ? { status } : {});
            render();
        } catch (err) {
            renderLoadError(document.getElementById('resContent'), err, load);
        }
    }

    function render() {
        const root = document.getElementById('resContent');
        if (_view === 'calendar') {
            root.innerHTML = renderCalendar(_all);
            bindRowActions(root);
            if (window.lucide) window.lucide.createIcons();
            return;
        }
        if (_all.length === 0) {
            root.innerHTML = `<div class="b2b-empty">
                <i data-lucide="calendar-x"></i>
                <p>Ni rezervacij za izbran filter.</p>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;justify-content:center;">
                    <button type="button" class="btn b2b-btn-secondary btn-sm" data-switch-cal><i data-lucide="calendar"></i> Odpri 7-dnevni koledar</button>
                    <a href="/b2b/storitve" class="btn b2b-btn-secondary btn-sm"><i data-lucide="tags"></i> Preveri aktivne storitve</a>
                </div>
            </div>`;
            root.querySelector('[data-switch-cal]')?.addEventListener('click', () => {
                document.querySelector('.b2b-view-btn[data-view="calendar"]')?.click();
            });
            if (window.lucide) window.lucide.createIcons();
            return;
        }
        root.innerHTML = renderList(_all);
        bindRowActions(root);
        if (window.lucide) window.lucide.createIcons();
    }

    document.getElementById('resStatusFilter').addEventListener('change', load);
    document.querySelectorAll('.b2b-view-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.b2b-view-btn').forEach(b => {
                b.classList.toggle('active', b === btn);
                b.setAttribute('aria-pressed', String(b === btn));
            });
            _view = btn.dataset.view;
            render();
        });
    });
    document.getElementById('blockSlotBtn').addEventListener('click', () => openBlockDialog());

    load();

    function openBlockDialog(prefillDate = '') {
        document.getElementById('blockSlotModal')?.remove();
        const defaultDate = prefillDate || localYmd(new Date());
        document.body.insertAdjacentHTML('beforeend', `
            <div id="blockSlotModal" class="b2b-dialog">
                <form class="b2b-dialog-card b2b-form" novalidate>
                    <h3>Blokiraj termin</h3>
                    <label>Datum (obvezno)<input type="date" id="blockDateInput" value="${esc(defaultDate)}" required /></label>
                    <label>Ura (prazno za cel dan)<input type="time" id="blockTimeInput" /></label>
                    <label>Opomba<input type="text" id="blockReasonInput" placeholder="Npr. dopust ali polna delavnica" /></label>
                    <p class="b2b-form-error" id="blockSlotError" role="alert" hidden></p>
                    <div class="b2b-dialog-actions">
                        <button type="button" class="btn b2b-btn-secondary" id="cancelBlockBtn">Prekliči</button>
                        <button type="submit" class="btn b2b-btn-primary" id="confirmBlockBtn">Shrani blokado</button>
                    </div>
                </form>
            </div>`);

        const modal = document.getElementById('blockSlotModal');
        const errorEl = document.getElementById('blockSlotError');
        const showError = (msg) => { errorEl.textContent = msg; errorEl.hidden = false; };
        const close = () => { modal.remove(); release(); };
        const release = openDialogFocus(modal.firstElementChild, { onClose: close, label: 'Blokiraj termin' });
        modal.addEventListener('mousedown', (e) => { if (e.target === modal) close(); });
        document.getElementById('cancelBlockBtn').addEventListener('click', close);

        modal.querySelector('form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const date = document.getElementById('blockDateInput').value;
            const time = document.getElementById('blockTimeInput').value || 'cel dan';
            const reason = document.getElementById('blockReasonInput').value;

            errorEl.hidden = true;
            if (!date) { showError('Izberite datum.'); return; }

            const btn = document.getElementById('confirmBlockBtn');
            btn.disabled = true;
            btn.textContent = 'Shranjujem…';
            try {
                await blockSlot(date, time, reason);
                close();
                await load();
            } catch (err) {
                showError(failureText(err));
                btn.disabled = false;
                btn.textContent = 'Shrani blokado';
            }
        });
    }

    function bindRowActions(root) {
        root.querySelectorAll('[data-action="status"]').forEach(sel => {
            sel.addEventListener('change', async (e) => {
                const id = e.target.dataset.id;
                const newStatus = e.target.value;
                sel.disabled = true;
                try {
                    await updateBookingStatus(id, newStatus);
                    await load();
                } catch (err) {
                    notifyError(err);
                    // The change was not saved: show the stored status again.
                    sel.selectedIndex = 0;
                    sel.disabled = false;
                }
            });
        });

        root.querySelectorAll('[data-quick-block]').forEach(btn => {
            btn.addEventListener('click', () => openBlockDialog(btn.dataset.quickBlock));
        });

        root.querySelectorAll('[data-action="confirm-slot"]').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = btn.dataset.id;
                const date = btn.dataset.date;
                const time = btn.dataset.time;
                btn.disabled = true;
                btn.textContent = 'Potrjujem…';
                try {
                    await confirmBookingSlot(id, date, time);
                    await load();
                } catch (err) {
                    notifyError(err);
                    btn.disabled = false;
                    btn.textContent = `${formatYmd(date)} ob ${time}`;
                }
            });
        });
    }
}

function renderList(bookings) {
    return `
        <table class="b2b-table">
            <thead>
                <tr>
                    <th>Datum</th>
                    <th>Ura</th>
                    <th>Stranka</th>
                    <th>Storitev</th>
                    <th>Znesek</th>
                    <th>Status</th>
                    <th>Opomba</th>
                </tr>
            </thead>
            <tbody>
                ${bookings.map(b => rowHtml(b)).join('')}
            </tbody>
        </table>`;
}

function rowHtml(b) {
    const meta = STATUS_META[b.status] || { label: b.status, color: '#64748b', bg: '#f1f5f9' };
    const services = servicesText(b);
    const price = b.total_price !== undefined ? b.total_price : b.totalPrice;
    const priceStr = price ? 'od ' + formatEur(price) : '—';
    const slots = b.proposed_slots || b.proposedSlots || [];

    let dateCol = `<td style="white-space:nowrap;">${esc(formatYmd(b.date) || '—')}</td><td>${esc(b.time || '—')}</td>`;
    if (b.status === 'pending' && slots.length > 0) {
        dateCol = `<td colspan="2">
            <div style="display:flex;flex-wrap:wrap;gap:0.25rem;">
                ${slots.map(s => `
                    <button class="btn btn-sm b2b-btn-secondary" title="Potrdi ta termin" data-action="confirm-slot" data-id="${esc(b.id)}" data-date="${esc(s.date)}" data-time="${esc(s.time)}">
                        ${esc(formatYmd(s.date))} ob ${esc(s.time)}
                    </button>
                `).join('')}
            </div>
        </td>`;
    }

    return `
        <tr>
            ${dateCol}
            <td>
                <div class="b2b-cell-primary">${esc(b.customerName || b.customer_name || b.customerId || 'Anonimno')}</div>
                <div class="b2b-cell-sub">${esc(b.customerContact || '')}</div>
                <div class="b2b-cell-sub">${esc(b.vehicleLabel || '')}</div>
            </td>
            <td>${esc(services)}</td>
            <td style="white-space:nowrap;">${priceStr}</td>
            <td>
                <select class="b2b-status-select" data-action="status" data-id="${esc(b.id)}" aria-label="Stanje rezervacije" style="background:${meta.bg};color:${meta.color};">
                    ${[b.status, ...(NEXT_STATUS[b.status] || [])].map(k => `<option value="${esc(k)}">${esc(STATUS_META[k]?.label || k)}</option>`).join('')}
                </select>
            </td>
            <td>${b.notes ? `<span class="b2b-cell-sub">${esc(b.notes)}</span>` : ''}</td>
        </tr>`;
}

function localYmd(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatCalendarDay(ymdStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymdStr)) return esc(ymdStr);
    const [y, m, d] = ymdStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const label = dt.toLocaleDateString('sl-SI', { useGrouping: 'always', weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });
    return esc(label.charAt(0).toUpperCase() + label.slice(1));
}

function renderCalendar(bookings) {
    const grouped = {};
    for (let i = 0; i < 7; i++) {
        const dt = new Date();
        dt.setDate(dt.getDate() + i);
        grouped[localYmd(dt)] = [];
    }
    for (const b of bookings) {
        const d = b.date || 'nedoločen';
        (grouped[d] = grouped[d] || []).push(b);
    }
    const dates = Object.keys(grouped).sort();
    return `
        <div class="b2b-calendar">
            ${dates.map(d => {
                const dayBookings = grouped[d].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
                return `
                <div class="b2b-calendar-day">
                    <div class="b2b-calendar-date" style="display:flex;flex-direction:column;gap:0.35rem;">
                        <span>${formatCalendarDay(d)}</span>
                        ${/^\d{4}-\d{2}-\d{2}$/.test(d) ? `<button type="button" class="btn b2b-btn-secondary btn-sm" style="width:fit-content;" data-quick-block="${esc(d)}" aria-label="Blokiraj termin ${esc(formatYmd(d))}"><i data-lucide="ban"></i> Blokiraj</button>` : ''}
                    </div>
                    <div class="b2b-calendar-slots">
                        ${dayBookings.length ? dayBookings.map(b => {
                            const meta = STATUS_META[b.status] || { label: b.status, color: '#64748b', bg: '#f1f5f9' };
                            return `
                            <div class="b2b-cal-slot" style="border-left:4px solid ${meta.color};background:${meta.bg};color:#0f172a;">
                                <div><strong>${esc(b.time || 'cel dan')}</strong> · ${esc(b.customerName || b.customer_name || (b.status === 'blocked' ? (b.notes || 'Blokiran termin') : '—'))}</div>
                                <div class="b2b-cell-sub">${esc(servicesText(b) === '—' ? '' : servicesText(b))}</div>
                            </div>`;
                        }).join('') : `<div class="b2b-cell-sub" style="padding:0.35rem 0;">Prosto — ni rezervacij</div>`}
                    </div>
                </div>`;
            }).join('')}
        </div>
    `;
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

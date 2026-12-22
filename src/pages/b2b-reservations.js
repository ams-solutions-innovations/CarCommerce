// b2b-reservations.js — Provider-side booking management
import { mountB2BShell } from '../layouts/b2b-layout.js';
import { listMyBookings, updateBookingStatus, confirmBookingSlot, blockSlot } from '../services/b2bService.js';
import { serviceLabels } from '../data/businesses.js';

// Booking services are stored as ids; show the human label when one is known.
const svcLabel = (id) => serviceLabels?.[id] || id;
const servicesText = (b) => Array.isArray(b.services) && b.services.length ? b.services.map(svcLabel).join(', ') : (b.serviceId ? svcLabel(b.serviceId) : '—');

const STATUS_META = {
    pending:   { label: 'Čaka potrditve', color: '#d97706', bg: '#fffbeb' },
    confirmed: { label: 'Potrjeno',       color: '#2563eb', bg: '#eff6ff' },
    completed: { label: 'Zaključeno',     color: '#16a34a', bg: '#f0fdf4' },
    cancelled: { label: 'Preklicano',     color: '#dc2626', bg: '#fef2f2' },
    blocked:   { label: 'Blokiran termin', color: '#6b7280', bg: '#f3f4f6' },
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
                    <select id="resStatusFilter" class="b2b-select">
                        <option value="">Vsi statusi</option>
                        ${Object.entries(STATUS_META).map(([k, v]) => `<option value="${k}" ${k === urlStatus ? 'selected' : ''}>${v.label}</option>`).join('')}
                    </select>
                    <div class="b2b-view-toggle">
                        <button class="b2b-view-btn active" data-view="list"><i data-lucide="list"></i> Seznam</button>
                        <button class="b2b-view-btn" data-view="calendar"><i data-lucide="calendar"></i> Koledar</button>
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
            document.getElementById('resContent').innerHTML =
                `<div class="b2b-empty"><i data-lucide="alert-triangle"></i><p>Napaka: ${esc(err.message)}</p></div>`;
            if (window.lucide) window.lucide.createIcons();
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
            document.querySelectorAll('.b2b-view-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            _view = btn.dataset.view;
            render();
        });
    });
    document.getElementById('blockSlotBtn').addEventListener('click', () => openBlockDialog());

    load();

    function openBlockDialog(prefillDate = '') {
        document.getElementById('blockSlotModal')?.remove();
        const defaultDate = prefillDate || localYmd(new Date());
        const modalHtml = `
            <div id="blockSlotModal" style="position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(15,23,42,0.55);display:flex;align-items:center;justify-content:center;z-index:9999;padding:1rem;">
                <div class="b2b-card b2b-form" style="width:100%;max-width:420px;background:var(--b2b-card, #fff);color:var(--b2b-ink, #0f172a);padding:1.5rem;border-radius:0.85rem;box-shadow:0 20px 40px rgba(0,0,0,0.2);">
                    <h3 style="margin-top:0;margin-bottom:1rem;font-size:1.1rem;display:flex;align-items:center;gap:0.5rem;"><i data-lucide="ban" style="width:18px;height:18px;"></i>Blokiraj termin</h3>
                    <div style="margin-bottom:0.85rem;">
                        <label style="display:block;margin-bottom:0.25rem;font-size:0.85rem;font-weight:600;">Datum (obvezno)</label>
                        <input type="date" id="blockDateInput" value="${esc(defaultDate)}" />
                    </div>
                    <div style="margin-bottom:0.85rem;">
                        <label style="display:block;margin-bottom:0.25rem;font-size:0.85rem;font-weight:600;">Ura (prazno za cel dan)</label>
                        <input type="time" id="blockTimeInput" />
                    </div>
                    <div style="margin-bottom:1.35rem;">
                        <label style="display:block;margin-bottom:0.25rem;font-size:0.85rem;font-weight:600;">Opomba</label>
                        <input type="text" id="blockReasonInput" placeholder="Npr. Dopust ali polna delavnica" />
                    </div>
                    <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
                        <button type="button" class="btn b2b-btn-secondary" id="cancelBlockBtn">Prekliči</button>
                        <button type="button" class="btn b2b-btn-primary" id="confirmBlockBtn">Shrani blokado</button>
                    </div>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', modalHtml);
        if (window.lucide) window.lucide.createIcons();

        document.getElementById('cancelBlockBtn').addEventListener('click', () => {
            document.getElementById('blockSlotModal').remove();
        });

        document.getElementById('confirmBlockBtn').addEventListener('click', async () => {
            const date = document.getElementById('blockDateInput').value;
            const time = document.getElementById('blockTimeInput').value || 'cel dan';
            const reason = document.getElementById('blockReasonInput').value;

            if (!date) {
                alert('Datum je obvezen!');
                return;
            }

            const btn = document.getElementById('confirmBlockBtn');
            btn.disabled = true;
            btn.innerHTML = 'Shranjujem...';
            try {
                await blockSlot(date, time, reason);
                document.getElementById('blockSlotModal').remove();
                await load();
            } catch (err) {
                alert('Napaka: ' + err.message);
                btn.disabled = false;
                btn.innerHTML = 'Shrani blokado';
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
                    alert('Napaka: ' + err.message);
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
                btn.innerHTML = '<i data-lucide="loader"></i> Potrjujem...';
                if (window.lucide) window.lucide.createIcons();
                try {
                    await confirmBookingSlot(id, date, time);
                    await load();
                } catch (err) {
                    alert('Napaka pri potrjevanju: ' + err.message);
                    btn.disabled = false;
                    btn.innerHTML = `${esc(date)} ob ${esc(time)}`;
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
    const priceStr = price ? 'od ' + esc(price) + ' €' : '—';
    const slots = b.proposed_slots || b.proposedSlots || [];

    let dateCol = `<td>${esc(b.date || '—')}</td><td>${esc(b.time || '—')}</td>`;
    if (b.status === 'pending' && slots.length > 0) {
        dateCol = `<td colspan="2">
            <div style="display:flex;flex-wrap:wrap;gap:0.25rem;">
                ${slots.map(s => `
                    <button class="btn btn-sm b2b-btn-secondary" style="font-size:0.75rem;padding:0.25rem 0.5rem;" data-action="confirm-slot" data-id="${esc(b.id)}" data-date="${esc(s.date)}" data-time="${esc(s.time)}">
                        ${esc(s.date)} ob ${esc(s.time)}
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
            <td>${priceStr}</td>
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
                        ${/^\d{4}-\d{2}-\d{2}$/.test(d) ? `<button type="button" class="btn b2b-btn-secondary btn-sm" style="width:fit-content;font-size:0.72rem;padding:0.2rem 0.5rem;" data-quick-block="${esc(d)}"><i data-lucide="ban" style="width:12px;height:12px;"></i> Blokiraj</button>` : ''}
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

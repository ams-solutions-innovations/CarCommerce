// Additions to the auction board while auctions are switched on, and the page
// behind the unsubscribe link in alert e-mails (that one works either way).
import { PLATFORM } from '../config/platform.js';
import { fetchStatic } from '../core/staticFiles.js';
import { escHtml } from '../utils/escHtml.js';
import {
    fetchAuctions, getAuctionAlert, normalizeAuctionRow, setAuctionAlert, stopAuctionAlert,
} from '../services/auctionService.js';
import { normalizeListingRow } from '../services/listingService.js';

const INTERESTS = [
    ['', 'Vsa vozila'], ['avto', 'Avtomobili'], ['moto', 'Motorji'], ['gospodarska', 'Gospodarska vozila'],
    ['prosti-cas', 'Prosti čas'], ['mehanizacija', 'Mehanizacija'],
];

/** A page with a button, so mail scanners that open links change nothing. */
export function showUnsubscribe(host) {
    const token = new URLSearchParams(location.search).get('odjava');
    if (!token || !host) return;
    host.insertAdjacentHTML('afterbegin', `<section class="az-msg az-split" data-unsubscribe style="margin:16px 0">
        <span role="status">Ali se želite odjaviti od e-poštnih obvestil o novih dražbah?</span><button type="button" class="pill">Odjavi me</button></section>`);
    const box = host.querySelector('[data-unsubscribe]');
    box.querySelector('button').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
            await stopAuctionAlert(token);
            box.querySelector('span').textContent = 'Obvestila o novih dražbah so izklopljena.';
            button.remove();
            history.replaceState(history.state, '', location.pathname);
        } catch {
            box.querySelector('span').textContent = 'Odjava ni uspela. Poskusite znova.';
            button.disabled = false;
        }
    });
}

export async function loadLiveRows() {
    return (await fetchAuctions(PLATFORM.id)).filter(item => item.listing).map(item => {
        const listing = normalizeListingRow(item.listing);
        return { listing: { ...listing, seller: listing.contact?.name || 'Prodajalec' }, auction: normalizeAuctionRow(item) };
    });
}

/** The boats portal has only a notice of its own; it shares the board's markup. */
export async function sharedBoard(notice) {
    const response = await fetchStatic('views/drazbe.html');
    const holder = document.createElement('div');
    holder.innerHTML = await response.text();
    const board = holder.querySelector('.drazbe-board-page');
    board.querySelector('h1').firstChild.textContent = 'Dražbe plovil ';
    if (notice.isConnected) notice.replaceWith(board);
    return board;
}

/** Removes controls without data behind them. Runs before the board is shown. */
export function prepareLiveControls(board, { payments }) {
    const note = board.querySelector('p[role="note"]');
    note.style.flexBasis = '100%';
    note.innerHTML = `${payments === 'test' ? '<span class="az-bd az-test">TEST</span> Testno okolje, plačila se ne zaračunajo. ' : ''}<a class="pill" href="/novi-oglas?vrsta=drazba" style="text-decoration:none">Objavi dražbo</a>`;
    for (const id of ['statusChipsGroup', 'priceHistogram', 'swReserveMet', 'swBinding']) {
        const control = board.querySelector(`#${id}`);
        (control?.closest('.az-tg') ?? (id === 'statusChipsGroup' ? control?.closest('.sec') : control))?.remove();
    }
    board.querySelectorAll('#timeRemainingChipsGroup .ct').forEach(count => count.remove());
    board.querySelectorAll('#timeRemainingChipsGroup .chip').forEach(chip => chip.classList.remove('on'));
    if (PLATFORM.id === 'navtika') {
        board.querySelector('#vehicleTypeSegment').closest('.sec').remove();
        board.querySelector('a[href="/iskanje-drazbe"]').closest('.sec').remove();
    }
    for (const [id, value] of [['sidebarPriceFrom', 0], ['sidebarPriceTo', 250000], ['sidebarYearFrom', 2000], ['sidebarYearTo', 2026]]) board.querySelector(`#${id}`).value = value;
    board.querySelector('#brandChipsWrapper').textContent = '';
}

/** Offers the brands that exist and, to a signed-in visitor, e-mail alerts. */
export async function prepareLiveBoard(board, rows) {
    const brands = [...new Set(rows.map(row => row.listing.make).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'sl'));
    board.querySelector('#brandChipsWrapper').innerHTML = brands.map(brand =>
        `<button type="button" class="bchip off" data-brand="${escHtml(brand)}" style="--rgb:37,99,235;cursor:pointer">${escHtml(brand)}</button>`).join('');
    await window.__authReady;
    if (!window.__currentUser || !board.isConnected) return;
    let alert;
    try { alert = await getAuctionAlert(PLATFORM.id); } catch { return; }
    board.querySelector('#auctionTypeCardsGroup').insertAdjacentHTML('beforebegin', `<form class="az-alert" data-auction-alert style="margin-top:18px">
        <b>E-pošta ob novi dražbi</b>
        ${PLATFORM.id === 'avto' ? `<select name="interest" aria-label="Vrsta vozil">${INTERESTS.map(([value, label]) => `<option value="${value}" ${alert.interest === value ? 'selected' : ''}>${label}</option>`).join('')}</select>` : ''}
        <button type="submit" class="pill"></button><span role="status"></span></form>`);
    const form = board.querySelector('[data-auction-alert]');
    const button = form.querySelector('button');
    const status = form.querySelector('[role="status"]');
    const label = () => { button.textContent = alert.active ? 'Izklopi obvestila' : 'Obveščaj me'; };
    label();
    const save = async active => {
        button.disabled = true;
        status.textContent = '';
        try {
            alert = await setAuctionAlert({ platform: PLATFORM.id, active, interest: form.elements.interest?.value ?? '' });
            status.textContent = active ? 'Obvestila so vključena.' : 'Obvestila so izklopljena.';
        } catch (error) {
            status.textContent = error.message;
        }
        button.disabled = false;
        label();
    };
    form.addEventListener('submit', event => { event.preventDefault(); void save(!alert.active); });
    form.elements.interest?.addEventListener('change', () => { if (alert.active) void save(true); });
}

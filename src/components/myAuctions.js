// "Moje dražbe" and "Moje ponudbe" for the dashboards of both portals.
import { fetchMyAuctions } from '../services/auctionService.js';
import { escHtml } from '../utils/escHtml.js';
import { auctionMode, bidsLabel, eur } from '../utils/auctionView.js';

const day = value => new Date(value).toLocaleString('sl-SI', { dateStyle: 'medium', timeStyle: 'short' });

/** [label, tone, detail] of one auction as its seller or bidder sees it. */
function summary(auction) {
    const me = auction.viewer;
    const mode = auctionMode(auction, new Date(auction.server_time).getTime());
    const owes = me.payment?.status === 'pending';
    if (mode === 'payment') return ['Čaka na plačilo', 'pre', `Plačajte objavo do ${day(me.payment_due_at)}`];
    if (mode === 'expired') return ['Ni objavljena', 'pre', 'Objava ni bila plačana. Poskusite znova.'];
    if (mode === 'cancelled') return ['Preklicana', 'ca', me.cancel_reason || ''];
    if (mode === 'closing') return ['Se zaključuje', 'pre', 'Rezultat bo kmalu znan'];
    if (mode === 'ended') {
        if (me.is_winner) return ['Zmagali ste', 'bi', `${eur(auction.final_price)}${owes ? ' · plačajte kupčevo premijo' : ''}`];
        if (me.is_seller) return auction.sold ? ['Prodano', 'bi', `${eur(auction.final_price)} · kontakt kupca je na strani dražbe`] : ['Ni prodano', 'ca', `Končana ${day(auction.ended_at)}`];
        return ['Končana', 'ca', `Vaša ponudba: ${eur(me.own_bid)}`];
    }
    const until = `do ${day(auction.ends_at)}`;
    if (me.is_seller) return ['Aktivna', 'liv', `${bidsLabel(me.bid_count)}${auction.sealed ? '' : ` · ${eur(auction.current_bid)}`} · ${until}`];
    if (auction.sealed) return ['Tiha dražba', 'sil', `Vaša ponudba: ${eur(me.own_bid)} · ${until}`];
    return me.is_leading ? ['Vodite', 'bi', `${eur(me.own_bid)} · ${until}`] : ['Presegli so vas', 'pre', `Najvišja: ${eur(auction.current_bid)} · ${until}`];
}

const row = auction => {
    const [label, tone, detail] = summary(auction);
    return `<a class="az-mine-row" href="/drazba?id=${encodeURIComponent(auction.id)}"><span><b>${escHtml(auction.listing?.title || 'Dražba')}</b><small>${escHtml(detail)}</small></span>
        ${auction.is_test ? '<span class="az-bd az-test">TEST</span>' : ''}<span class="az-bd ${tone}">${label}</span></a>`;
};

export async function mountMyAuctions(host, { signal } = {}) {
    host.innerHTML = '<p role="status">Nalaganje dražb …</p>';
    try {
        const { selling, bidding } = await fetchMyAuctions();
        if (signal?.aborted || !host.isConnected) return;
        host.innerHTML = `
            <h2>Moje dražbe</h2><div class="az-mine">${selling.map(row).join('') || '<p class="az-empty">Nimate še dražb. <a href="/novi-oglas?vrsta=drazba">Objavite dražbo</a></p>'}</div>
            <h2 style="margin-top:28px">Moje ponudbe</h2><div class="az-mine">${bidding.map(row).join('') || '<p class="az-empty">Niste še oddali ponudbe. <a href="/drazbe">Poglejte dražbe</a></p>'}</div>`;
    } catch {
        if (signal?.aborted || !host.isConnected) return;
        host.innerHTML = '<p class="az-msg err" role="alert">Dražb trenutno ni mogoče naložiti. <button type="button" class="pill">Poskusi znova</button></p>';
        host.querySelector('button').addEventListener('click', () => mountMyAuctions(host, { signal }));
    }
}

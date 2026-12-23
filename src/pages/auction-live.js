// Auction page while auctions are switched on. Loaded by auction-listing.js only
// when the API says so. The server decides everything; this page shows its answer,
// refreshes it (Realtime signal plus polling) and sends the visitor's actions.
import { PLATFORM } from '../config/platform.js';
import { fetchStatic } from '../core/staticFiles.js';
import { currentUser } from '../lib/currentUser.js';
import { escHtml } from '../utils/escHtml.js';
import { showToast } from '../utils/toast.js';
import { auctionMode, bidsLabel, countdown, eur, parseEuro, pollDelay } from '../utils/auctionView.js';
import {
    buildAuctionContract, contractScenario, contractSignature, contractWidgetHtml,
    generateContractPdf, isContractComplete, mountContractWidget,
} from '../utils/auctionContract.js';
import {
    calcBuyerPremium, cancelAuction, fetchAuction, fetchAuctions, getAuctionConfig, normalizeBidRow,
    payAuction, placeBid, setAuctionNotifications, watchAuction,
} from '../services/auctionService.js';
import { normalizeListingRow } from '../services/listingService.js';
import { hydrateFacts, hydrateGallery, hydrateHeaderAndBreadcrumbs, hydratePriceChart } from './auction-listing.js';

const $ = id => document.getElementById(id);
const svg = name => `<svg class="i" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const banner = (tone, icon, title, text) => `<div class="az-st ${tone}" data-auction-state><span class="ic">${svg(icon)}</span><div><b>${title}</b>${text}</div></div>`;
const dateTime = value => new Date(value).toLocaleString('sl-SI', { dateStyle: 'medium', timeStyle: 'short' });
const BID_SENT = 'Ponudba je oddana.';
const TYPES = {
    live: ['liv', 'eye', 'Živa dražba'],
    prebid: ['pre', 'clock', 'Pred-dražba'],
    silent: ['sil', 'lockk', 'Tiha dražba'],
};

let stop = null;

export async function initLiveAuction(id) {
    stop?.();
    const page = new AbortController();
    const { signal } = page;
    stop = () => page.abort();
    document.addEventListener('beforeRouteChange', stop, { once: true, signal });

    const root = document.querySelector('.auction-detail-page');
    if (!root) return;
    root.setAttribute('aria-busy', 'true');
    await window.__authReady;

    const { payments } = await getAuctionConfig();
    const query = new URLSearchParams(location.search);
    let returned = query.get('placilo'); // uspeh | preklic, set by Stripe's return address
    const returnedAt = Date.now();
    let auction = null;
    let listing = null;
    let offset = 0;
    let painted = '';
    let shownMode = '';
    let timer = null;
    let failed = false;
    let busy = false;
    let request = 0;

    const now = () => Date.now() + offset;
    const mode = () => auctionMode(auction, now());
    const paymentDone = () => ['paid', 'test'].includes(auction?.viewer?.payment?.status);
    const waitingForPayment = () => returned === 'uspeh' && !!auction?.viewer?.payment && !paymentDone() && Date.now() - returnedAt < 90_000;

    try {
        accept(await fetchAuction(id));
    } catch (error) {
        if (signal.aborted) return;
        const missing = error.status === 404 || error.status === 400;
        root.innerHTML = `<div role="alert"><h1>Dražbe ni mogoče prikazati</h1><p>${missing
            ? 'Dražba ne obstaja ali vam ni na voljo. Če je vaša, se prijavite.' : 'Preverite povezavo ali poskusite znova pozneje.'}</p><a href="/drazbe">Nazaj na dražbe</a></div>`;
        root.removeAttribute('aria-busy');
        return;
    }
    if (signal.aborted) return;
    listing = auction.listing ? normalizeListingRow(auction.listing) : { title: 'Dražba', make: 'Dražba' };

    const shell = PLATFORM.id === 'navtika' ? await sharedMarkup() : root;
    if (signal.aborted) return;
    if (shell !== root) root.replaceWith(shell);
    shell.removeAttribute('aria-busy');
    prepareMarkup();
    hydrateHeaderAndBreadcrumbs(listing);
    hydrateGallery(listing);
    if (document.querySelectorAll('#aucThumbnailsGrid .az-th').length < 2) {
        for (const field of ['aucThumbnailsGrid', 'aucPrevPhotoBtn', 'aucNextPhotoBtn']) $(field).remove();
    }
    hydrateFacts(listing);
    hydrateSeller();
    hydrateSimilar();
    paint();

    const box = $('aucBiddingBox');
    box.addEventListener('click', onClick, { signal });
    box.addEventListener('input', onInput, { signal });
    box.addEventListener('change', onChange, { signal });
    box.addEventListener('submit', event => { event.preventDefault(); void openCommitment(); }, { signal });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); }, { signal });
    // Coming back from Stripe's page with the browser's Back button.
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); }, { signal });

    const unwatch = watchAuction(id, () => void refresh());
    const clock = setInterval(tick, 1000);
    signal.addEventListener('abort', () => { unwatch(); clearInterval(clock); clearTimeout(timer); });
    schedule();

    // ── State ────────────────────────────────────────────────────────────────

    function accept(next) {
        const extended = auction && mode() === 'open' && next.status === 'active' && next.ends_at > auction.ends_at;
        auction = next;
        offset = new Date(next.server_time).getTime() - Date.now();
        if (extended) showToast('Dražba je podaljšana za 2 minuti.', 'timer');
    }

    async function refresh() {
        clearTimeout(timer);
        const mine = ++request;
        try {
            const next = await fetchAuction(id);
            if (signal.aborted || mine !== request) return;
            failed = false;
            accept(next);
        } catch {
            if (signal.aborted || mine !== request) return;
            failed = true;
        }
        paint();
        schedule();
    }

    function schedule() {
        clearTimeout(timer);
        if (signal.aborted) return;
        const delay = pollDelay(mode(), countdown(auction.ends_at, now()).left, waitingForPayment());
        if (delay) timer = setTimeout(() => { if (document.hidden) schedule(); else void refresh(); }, delay);
    }

    /** Sends one action at a time and shows what the server answered. */
    async function act(button, work) {
        if (busy) return false;
        busy = true;
        request++; // An older refresh must not overwrite this answer.
        if (button) button.disabled = true;
        try {
            const next = await work();
            if (signal.aborted) return false;
            if (next?.server_time) accept(next);
            busy = false;
            paint(true);
            return true;
        } catch (error) {
            busy = false;
            if (signal.aborted) return false;
            if (button?.isConnected) button.disabled = false;
            say(error.status === 429 ? 'Preveč poskusov. Počakajte minuto in poskusite znova.' : error.message);
            return false;
        } finally {
            schedule();
        }
    }

    function say(message, tone = 'err') {
        const line = $('aucMessage');
        if (!line) return;
        line.textContent = message;
        line.className = `az-msg ${tone}`;
        line.hidden = !message;
    }

    // ── Painting ─────────────────────────────────────────────────────────────

    function paint(force = false) {
        const key = JSON.stringify([{ ...auction, server_time: null }, mode(), failed, returned, waitingForPayment()]);
        if (!force && key === painted) return;
        painted = key;
        shownMode = mode();
        const box = $('aucBiddingBox');
        const keep = Object.fromEntries(['aucBidInput', 'aucThresholdInput'].map(field => [field, $(field)?.value]));
        const focused = box.contains(document.activeElement) ? document.activeElement.id : '';
        const message = $('aucMessage');
        const spoken = !force && message && !message.hidden ? [message.textContent, message.classList.contains('ok') ? 'ok' : 'err'] : null;

        box.innerHTML = boxHtml();
        // Keep what was typed, unless a new bid has made it too low.
        if ($('aucBidInput') && !force && (focused === 'aucBidInput' || parseEuro(keep.aucBidInput) >= auction.minimum_bid)) $('aucBidInput').value = keep.aucBidInput;
        if (keep.aucThresholdInput && $('aucThresholdInput')) $('aucThresholdInput').value = keep.aucThresholdInput;
        if (focused) $(focused)?.focus();
        // Someone else bid since: the confirmation would contradict the banner.
        if (spoken && !(spoken[0] === BID_SENT && !auction.viewer?.is_leading && !auction.sealed)) say(...spoken);
        fees();
        tick();
        paintBids();
    }

    function tick() {
        if (!auction) return;
        const current = mode();
        const left = countdown(auction.ends_at, now());
        for (const [field, part] of [['tileDays', 'days'], ['tileHours', 'hours'], ['tileMins', 'mins'], ['tileSecs', 'secs']]) {
            if ($(field)) $(field).textContent = String(left[part]).padStart(2, '0');
        }
        $('aucCountdownTiles')?.classList.toggle('hot', current === 'open' && left.left < 120_000);
        if (current !== shownMode) { paint(); schedule(); }
    }

    function paintBids() {
        const bids = auction.bids.map(normalizeBidRow);
        $('aucTabBidsCount').textContent = auction.sealed ? '' : auction.bid_count;
        $('aucHistoryHeaderStats').textContent = auction.sealed ? 'Skrito' : bidsLabel(auction.bid_count);
        $('aucBidHistoryList').innerHTML = auction.sealed
            ? '<p class="az-empty">Pri tihi dražbi zneski in število ponudb niso javni.</p>'
            : bids.map((bid, index) => `
                <div class="az-bh ${index ? '' : 'top'}">
                    <span class="av" aria-hidden="true">${escHtml(bid.bidderName.replace(/\D/g, '') || '–')}</span>
                    <div class="nm">${escHtml(bid.isMine ? 'Vi' : bid.bidderName)}${index ? '' : ' <span class="bgx lead">najvišja</span>'}<div class="tm">${dateTime(bid.createdAt.toMillis())}</div></div>
                    <b class="am num">${eur(bid.amountEur)}</b>
                </div>`).join('') || '<p class="az-empty">Ni prikazanih ponudb.</p>';
        const chart = $('sec-potek');
        chart.hidden = auction.sealed || !bids.length;
        if (!chart.hidden) {
            hydratePriceChart({ startPriceEur: auction.starting_bid, currentBidEur: auction.current_bid },
                [{ amountEur: auction.starting_bid }, ...bids.slice().reverse()], 'Izklicna cena');
        }
    }

    function boxHtml() {
        const me = auction.viewer;
        const current = mode();
        const [tone, icon, label] = TYPES[auction.auction_type] ?? TYPES.live;
        const running = current === 'open' || current === 'closing';
        return `
            <div class="az-row">
                <span class="az-bd ${tone}">${svg(icon)} ${label}</span>
                <span class="az-bd bi">${svg('check')} Obvezna prodaja</span>
                ${auction.cash_allowed ? `<span class="az-bd ca">${svg('wallet')} Gotovina</span>` : ''}
                ${auction.is_test || payments === 'test' ? '<span class="az-bd az-test" data-auction-test>TEST</span>' : ''}
            </div>
            ${auction.is_test ? '<p class="az-small">Testna dražba: plačila niso bila zaračunana in ponudbe niso prave.</p>' : ''}
            <div aria-live="polite">${stateHtml(current, me)}</div>
            ${failed ? '<p class="az-msg err" role="status">Povezava s strežnikom ni uspela. Prikazano je zadnje znano stanje.</p>' : ''}
            ${running ? tilesHtml(current) : ''}
            ${priceHtml(current)}
            <p id="aucMessage" class="az-msg" role="alert" hidden></p>
            ${actionsHtml(current, me)}`;
    }

    function tilesHtml(current) {
        return `<div id="aucTilesSection">
            <div class="az-tiles" id="aucCountdownTiles" role="timer" aria-label="Čas do zaključka">
                <div><b id="tileDays">00</b><span>DAN</span></div><div><b id="tileHours">00</b><span>UR</span></div>
                <div><b id="tileMins">00</b><span>MIN</span></div><div><b id="tileSecs">00</b><span>SEK</span></div>
            </div>
            <p class="az-small az-split"><span>${current === 'closing' ? 'zaključujemo dražbo …' : 'do zaključka dražbe'}</span><span id="aucEndFullDate">${dateTime(auction.ends_at)}</span></p>
            ${auction.auction_type === 'prebid' ? `<p class="az-small">${auction.current_phase === 'live'
                ? 'Poteka živa faza: ponudba v zadnjih 2 minutah podaljša dražbo.' : `Živa faza se začne ${dateTime(auction.prebid_ends_at)}.`}</p>` : ''}
        </div>`;
    }

    function priceHtml(current) {
        const start = `<span>Izklicna: <b id="aucStartPriceStat">${eur(auction.starting_bid)}</b></span>`;
        if (auction.sealed) {
            return `<div><div class="az-lbl">${auction.final_price ? 'Končna cena' : 'Ponudbe so skrite'}</div>
                <div class="az-bg" id="aucCurrentPriceText">${auction.final_price ? eur(auction.final_price) : 'Skrito'}</div><div class="az-s">${start}</div></div>`;
        }
        const label = auction.final_price ? 'Končna cena' : !auction.has_bids ? 'Izklicna cena' : current === 'open' ? 'Trenutna ponudba' : 'Najvišja ponudba';
        return `<div><div class="az-lbl">${label}</div>
            <div class="az-bg" id="aucCurrentPriceText">${eur(auction.final_price ?? auction.current_bid ?? auction.starting_bid)}</div>
            <div class="az-s"><span>${svg('gavel')}<b id="aucBidsCountStat">${bidsLabel(auction.bid_count)}</b></span>${start}</div></div>`;
    }

    function stateHtml(current, me) {
        const pay = me?.payment;
        if (returned === 'preklic' && pay && !paymentDone()) {
            return banner('bad', 'info', 'Plačilo ni bilo opravljeno', 'Nič ni bilo zaračunano. Poskusite lahko znova.');
        }
        if (returned === 'uspeh' && pay && !paymentDone()) {
            return waitingForPayment()
                ? banner('nt', 'clock', 'Potrjujemo plačilo …', 'Čakamo na potrditev ponudnika plačil. Stran se osveži sama.')
                : banner('bad', 'info', 'Potrditve plačila še nismo prejeli', 'Če ste plačali, bo dražba posodobljena takoj, ko potrditev prispe. Ne plačujte dvakrat.');
        }
        if (current === 'payment') return banner('pre', 'wallet', 'Dražba čaka na plačilo objave', `Javno bo vidna po plačilu, takrat začne teči ${auction.duration_days} dni. Plačajte do ${dateTime(me.payment_due_at)}.`);
        if (current === 'expired') return banner('nt', 'info', 'Dražba ni bila objavljena', 'Objava ni bila plačana pravočasno. Plačate jo lahko zdaj in dražba se začne.');
        if (current === 'cancelled') return banner('nt', 'info', 'Dražba je preklicana', me?.cancel_reason ? escHtml(me.cancel_reason) : 'Ponudbe ne veljajo več.');
        if (current === 'closing') return banner('hot', 'clock', 'Dražba se zaključuje', 'Ponudb ne sprejemamo več. Rezultat bo znan čez nekaj trenutkov.');
        if (current === 'ended') {
            if (!auction.sold) {
                return banner('nt', 'gavel', 'Dražba je končana brez prodaje', me?.is_seller && me.bid_count > 0
                    ? 'Najvišja ponudba ni dosegla minimalne cene.' : me?.own_bid ? 'Vaša ponudba vas ne zavezuje več.' : '');
            }
            if (me?.is_winner) return banner('ok', 'check2', 'Zmagali ste na dražbi', `Končna cena je ${eur(auction.final_price)}. Kupnino uredite neposredno s prodajalcem.`);
            if (me?.is_seller) return banner('ok', 'check2', 'Vozilo je prodano', `Končna cena je ${eur(auction.final_price)}. Dogovorite se s kupcem za plačilo in prevzem.`);
            return banner('nt', 'gavel', 'Dražba je zaključena', auction.sealed ? 'Vozilo je prodano.' : `Prodano za ${eur(auction.final_price)}.${me?.own_bid ? ' Vaša ponudba ni bila najvišja.' : ''}`);
        }
        if (me?.is_seller) return banner('nt', 'eye', 'To je vaša dražba', me.bid_count ? `Prejeli ste ${bidsLabel(me.bid_count)}. Dražbe s ponudbami ni mogoče preklicati.` : 'Ponudb še ni.');
        if (me?.own_bid && auction.sealed) return banner('sil', 'lockk', `Vaša ponudba: ${eur(me.own_bid)}`, 'Izid bo znan po zaključku dražbe.');
        if (me?.is_leading) return banner('ok', 'check2', 'Vodite dražbo', `Vaša ponudba ${eur(me.own_bid)} je trenutno najvišja.`);
        if (me?.own_bid) return banner('bad', 'info', 'Nekdo je ponudil več', `Vaša zadnja ponudba je ${eur(me.own_bid)}. Najnižja nova ponudba je ${eur(auction.minimum_bid)}.`);
        return '';
    }

    function payHtml(flow, label) {
        const pay = auction.viewer.payment;
        const test = payments === 'test';
        return `
            <div class="az-fee"><div class="t"><span>${flow === 'listing_fee' ? 'Objava dražbe' : 'Kupčeva premija (3 %)'}</span><b>${eur(pay?.amount)}</b></div>
                <small>${test ? 'TEST: plačilo se samo zabeleži, denar se ne zaračuna.' : 'Plačate na varni strani ponudnika Stripe. Podatkov o kartici ne vidimo in ne hranimo.'}</small></div>
            <button type="button" class="btn-cta" data-pay="${flow}" ${payments === 'unavailable' ? 'disabled' : ''}>${svg('wallet')} ${payments === 'unavailable'
                ? 'Plačila trenutno niso na voljo' : test ? `${label} (test)` : label}</button>`;
    }

    function contactHtml(title, contact) {
        if (!contact) return '';
        return `<section class="az-contact"><b>${title}</b>
            ${contact.name ? `<span>${escHtml(contact.name)}</span>` : ''}
            ${contact.phone ? `<a href="tel:${escHtml(contact.phone.replace(/[^\d+]/g, ''))}">${escHtml(contact.phone)}</a>` : ''}
            ${contact.email ? `<a href="mailto:${escHtml(contact.email)}">${escHtml(contact.email)}</a>` : ''}</section>`;
    }

    function actionsHtml(current, me) {
        const cancel = `<button type="button" class="pill az-wide" data-cancel>Prekliči dražbo</button>`;
        const contract = `<button type="button" class="pill az-wide" data-contract>${svg('file')} Prenesi pogodbo (PDF)</button>`;
        if (current === 'payment' || current === 'expired') {
            return waitingForPayment() ? '' : payHtml('listing_fee', 'Plačaj in objavi') + cancel;
        }
        if (current === 'ended' && auction.sold && me?.is_winner) {
            const settled = { paid: 'Kupčeva premija je plačana.', test: 'Kupčeva premija je zabeležena kot testno plačilo (nič ni bilo zaračunano).', refunded: 'Kupčeva premija je bila vrnjena.' }[me.payment?.status];
            return `${contactHtml('Kontakt prodajalca', me.contact)}
                ${settled ? `<p class="az-msg ok" data-premium-state>${settled}</p>` : me.payment && !waitingForPayment() ? payHtml('premium_only', 'Plačaj premijo') : ''}${contract}`;
        }
        if (current === 'ended' && auction.sold && me?.is_seller) return contactHtml('Kontakt kupca', me.contact) + contract;
        if (current !== 'open') return current === 'closing' ? '' : '<a class="pill az-wide" href="/drazbe">Poglej druge dražbe</a>';
        if (me?.is_seller) {
            return `${me.reserve_price ? `<p class="az-small">Minimalna prodajna cena (vidite jo samo vi): <b>${eur(me.reserve_price)}</b></p>` : ''}${me.bid_count ? '' : cancel}`;
        }
        if (!me) return `<a class="btn-cta" href="/prijava?next=${encodeURIComponent(`/drazba?id=${id}`)}" data-sign-in>${svg('gavel')} Prijavite se za oddajo ponudbe</a><p class="az-small">Ponudbe lahko oddajo prijavljeni uporabniki s potrjenim e-naslovom.</p>`;
        return `
            <form id="aucBidForm" class="az-form" novalidate>
                <label class="az-split" for="aucBidInput"><b>Vaša ponudba</b><small id="aucBidHint">najmanj ${eur(auction.minimum_bid)}</small></label>
                <div class="az-in"><input id="aucBidInput" inputmode="decimal" autocomplete="off" aria-describedby="aucBidHint" value="${Number(auction.minimum_bid).toLocaleString('sl-SI', { useGrouping: 'always', maximumFractionDigits: 2 })}"><b aria-hidden="true">€</b></div>
                <div class="az-qs">${[0, 100, 500, 1000].map(step => `<button type="button" data-step="${step}">${step ? `+${step.toLocaleString('sl-SI', { useGrouping: 'always' })} €` : 'Najmanj'}</button>`).join('')}</div>
                <button type="submit" class="btn-cta" id="aucSubmitBidBtn">${svg('gavel')} <span>Oddaj ponudbo</span></button>
            </form>
            <div class="az-fee">
                <div><span>Vaša ponudba</span><b id="aucFeePrice"></b></div>
                <div><span>Kupčeva premija <small>(3 %)</small></span><b id="aucFeePremium"></b></div>
                <div class="t"><span>Skupaj ob zmagi</span><b id="aucFeeTotal"></b></div>
                <small>Kupnino plačate neposredno prodajalcu, premijo pa platformi po zmagi.</small>
            </div>
            ${auction.sealed ? '' : `<div class="az-snip">${svg('shieldck')}<span>Ponudba v zadnjih 2 minutah podaljša dražbo za 2 minuti.</span></div>`}
            <fieldset class="az-notify"><legend>Obvestila po e-pošti</legend>
                ${auction.sealed ? '' : switchHtml('aucNotifyOutbid', 'Ko nekdo ponudi več', me.notify_outbid)}
                ${switchHtml('aucNotifyEnding', '24 ur in 1 uro pred koncem', me.notify_ending)}
                ${auction.sealed ? '' : `<div class="az-nt"><label for="aucThresholdInput">Ko cena doseže</label><span class="fld"><input id="aucThresholdInput" inputmode="decimal" autocomplete="off" placeholder="znesek" value="${me.threshold ?? ''}"> €</span></div>`}
                <button type="button" class="pill" id="aucSaveNotify">Shrani obvestila</button>
            </fieldset>`;
    }

    function switchHtml(field, label, on) {
        return `<label class="az-nt" for="${field}"><span>${label}</span><input type="checkbox" id="${field}" ${on ? 'checked' : ''}></label>`;
    }

    function fees() {
        if (!$('aucFeePrice')) return;
        const amount = parseEuro($('aucBidInput').value) ?? 0;
        const premium = calcBuyerPremium(amount);
        $('aucFeePrice').textContent = eur(amount);
        $('aucFeePremium').textContent = eur(premium);
        $('aucFeeTotal').textContent = eur(amount + premium);
    }

    // ── Actions ──────────────────────────────────────────────────────────────

    function onInput(event) {
        if (event.target.id === 'aucBidInput') { fees(); say(''); }
    }

    function onChange(event) {
        if (['aucNotifyOutbid', 'aucNotifyEnding'].includes(event.target.id)) void saveNotifications();
    }

    function onClick(event) {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.dataset.step) {
            const amount = Number(auction.minimum_bid) + Number(button.dataset.step);
            $('aucBidInput').value = amount.toLocaleString('sl-SI', { useGrouping: 'always', maximumFractionDigits: 2 });
            fees();
            say('');
        } else if (button.dataset.pay) {
            returned = null;
            void act(button, () => payAuction(id, button.dataset.pay));
        } else if (button.hasAttribute('data-cancel')) {
            confirmCancel();
        } else if (button.hasAttribute('data-contract')) {
            void generateContractPdf(contractFor(auction.viewer.is_seller ? 'seller' : 'buyer', auction.final_price));
        } else if (button.id === 'aucSaveNotify') {
            void saveNotifications(button);
        }
    }

    async function saveNotifications(button) {
        const text = $('aucThresholdInput')?.value.trim() ?? '';
        const threshold = text ? parseEuro(text) : null;
        if (text && !threshold) return say('Vpišite veljaven znesek za obvestilo.');
        const body = { outbid: $('aucNotifyOutbid')?.checked ?? false, ending: $('aucNotifyEnding').checked, threshold };
        const typed = $('aucBidInput').value;
        if (await act(button, () => setAuctionNotifications(id, body))) {
            if ($('aucBidInput')) { $('aucBidInput').value = typed; fees(); }
            say('Obvestila so shranjena.', 'ok');
        }
    }

    function contractFor(party, finalPriceEur) {
        return buildAuctionContract({
            scenario: contractScenario({ cashAllowed: auction.cash_allowed }), party, finalPriceEur,
            vehicle: { title: listing.title, year: listing.year, vin: listing.vin },
        });
    }

    function confirmCancel() {
        const dialog = openDialog('Prekliči dražbo', `
            <p>Dražbe po preklicu ni mogoče ponovno odpreti.${auction.status === 'active' ? ' Plačane objave ne vrnemo samodejno.' : ''}</p>
            <div class="az-actions"><button type="button" class="pill" data-close>Nazaj</button><button type="submit" class="btn-blue">Prekliči dražbo</button></div>`);
        dialog.querySelector('form').addEventListener('submit', async event => {
            event.preventDefault();
            dialog.close();
            await act(null, () => cancelAuction(id));
        });
    }

    /** The bidder reads the binding contract, signs it once and confirms each bid. */
    async function openCommitment() {
        const amount = parseEuro($('aucBidInput').value);
        if (!amount) return say('Vpišite veljaven znesek.');
        if (amount < auction.minimum_bid) return say(`Ponudba mora biti vsaj ${eur(auction.minimum_bid)}.`);
        const user = currentUser() ?? window.__currentUser;
        if (user && !user.email_confirmed_at) return say('Pred oddajo ponudbe potrdite svoj e-naslov.');
        const signed = !!auction.viewer.accepted_at;
        const contract = contractFor('buyer');
        const dialog = openDialog('Zaveza k nakupu', `
            <p>Z oddajo ponudbe se zavezujete, da boste vozilo kupili po tej ceni, če ob zaključku dražbe zmagate.</p>
            <p class="az-amount"><span>Vaša ponudba</span><b class="num" id="modalCommitmentAmount">${eur(amount)}</b></p>
            <details class="az-contract"><summary>Preberi pogodbo</summary><div tabindex="0"><b>${escHtml(contract.title)}</b>${contract.lines.filter(Boolean).map(line => `<p>${escHtml(line)}</p>`).join('')}</div></details>
            ${signed ? '' : contractWidgetHtml({ party: 'buyer', title: 'Podpis', body: 'Sliko podpisa izbrišemo po koncu dražbe.' })}
            <label class="az-cb"><input type="checkbox" id="commitmentAgreementCheck"><span>Strinjam se z zavezujočo pogodbo in kupčevo premijo 3 % (${eur(calcBuyerPremium(amount))}).</span></label>
            <p class="az-msg err" role="alert" data-error hidden></p>
            <div class="az-actions"><button type="button" class="pill" data-close>Prekliči</button><button type="submit" class="btn-blue" id="confirmCommitmentBtn" disabled>Potrdi ponudbo</button></div>`);
        const confirm = dialog.querySelector('#confirmCommitmentBtn');
        const agree = dialog.querySelector('#commitmentAgreementCheck');
        let answer = null;
        const check = () => { confirm.disabled = !agree.checked || (!signed && !isContractComplete(answer)); };
        agree.addEventListener('change', check);
        dialog.querySelector('form').addEventListener('submit', async event => {
            event.preventDefault();
            if (confirm.disabled || busy) return;
            confirm.disabled = true;
            const error = dialog.querySelector('[data-error]');
            error.hidden = true;
            busy = true;
            request++;
            try {
                const next = await placeBid(id, {
                    amount, accepted: true, ...(signed ? {} : { signature: contractSignature(answer) }),
                });
                busy = false;
                if (signal.aborted) return;
                accept(next);
                dialog.close();
                paint(true);
                say(BID_SENT, 'ok');
                schedule();
            } catch (failure) {
                busy = false;
                if (signal.aborted) return;
                error.textContent = failure.status === 429 ? 'Preveč poskusov. Počakajte minuto in poskusite znova.' : failure.message;
                error.hidden = false;
                check();
                void refresh(); // Somebody may have bid in the meantime.
            }
        });
        if (!signed) await mountContractWidget(dialog.querySelector('.ac-contract'), contract, value => { answer = value; check(); });
    }

    function openDialog(title, body) {
        const dialog = document.createElement('dialog');
        dialog.className = 'az-dialog';
        dialog.setAttribute('aria-labelledby', 'azDialogTitle');
        dialog.innerHTML = `<form class="az-md"><div class="az-split"><h3 id="azDialogTitle">${title}</h3><button type="button" class="ibtn" data-close aria-label="Zapri">${svg('x')}</button></div>${body}</form>`;
        document.body.append(dialog);
        dialog.addEventListener('click', event => { if (event.target === dialog || event.target.closest('[data-close]')) dialog.close(); });
        dialog.addEventListener('close', () => dialog.remove());
        signal.addEventListener('abort', () => dialog.close(), { once: true });
        dialog.showModal();
        return dialog;
    }

    // ── Page parts around the bidding box ────────────────────────────────────

    async function sharedMarkup() {
        const response = await fetchStatic('views/auction-listing.html');
        const holder = document.createElement('div');
        holder.innerHTML = await response.text();
        return holder.querySelector('.auction-detail-page');
    }

    /** The shared page is a design prototype: drop what no real data stands behind. */
    function prepareMarkup() {
        for (const field of ['aucToastBanner', 'aucReserveBadge', 'aucDeltaPill', 'aucViewSeg', 'aucFullscreenBtn', 'aucCommitmentBackdrop', 'aucExpandBidsBtn']) $(field)?.remove();
        $('aucStatWatchers')?.closest('.card')?.remove();
        document.querySelector('#sec-podatki h2 + span')?.remove();
        document.querySelector('[aria-label="Galerija"] span')?.remove();
        $('aucBiddingBox').closest('aside').parentElement.classList.add('az-live-columns');
        for (const field of ['aucTitleCard', 'aucBiddingBox']) $(field).classList.add('az-first');
        $('aucBidHistoryList').classList.add('az-hist');
        document.querySelector('#sec-ponudbe h2 + p').textContent = 'Ponudniki so označeni s številkami. Seznam se osvežuje sproti.';
        document.querySelector('#sec-potek p').textContent = 'Zadnje oddane ponudbe od izklicne cene naprej.';
        document.querySelector('.tab[href="#sec-pregled"]').href = '#aucTitleCard';
        document.querySelector('.tab[href="#sec-prodajalec"]').href = '#aucDealerCard';
        const terms = [...document.querySelectorAll('#sec-pogoji .az-cd')];
        terms[1].querySelector('p').textContent = auction.cash_allowed ? 'Kupnino lahko plačate z gotovino ob prevzemu vozila.' : 'Prodajalec gotovine ne sprejema.';
        terms[1].querySelector('.rt').textContent = auction.cash_allowed ? 'Da' : 'Ne';
        terms[0].querySelector('p').textContent = 'Ponudba in prodaja sta zavezujoči. Pogodbo potrdita prodajalec ob objavi in ponudnik ob ponudbi.';
        terms[2].querySelector('b').textContent = 'Kupčeva premija';
        terms[2].querySelector('p').textContent = 'Zmagovalec plača platformi 3 % končne cene. Kupnino vozila uredi neposredno s prodajalcem, platforma je ne prejme in ne hrani.';
        terms[2].querySelector('.rt').textContent = '3 %';
        terms[3].querySelector('p').textContent = 'Kontakta prodajalca in zmagovalca si izmenjata po prodaji. Pred ponudbo preverite opis in fotografije.';
        terms[3].querySelector('b').textContent = 'Kontakt in prevzem';
        terms[3].querySelector('.rt').textContent = 'Po prodaji';
        const answers = [
            'Če imate vključeno obvestilo, prejmete e-pošto. Oddate lahko novo, višjo ponudbo.',
            'Pri pred-dražbi najprej zbiramo javne ponudbe, zadnji 2 uri pa poteka živa faza z zaščito pred ponudbami v zadnjem trenutku.',
            'Kupnino in prevzem uredita s prodajalcem neposredno po pogodbi. Premijo 3 % plačate platformi na spletu po zmagi.',
            'Vsaka ponudba v zadnjih 2 minutah podaljša dražbo za 2 minuti. Pri tihi dražbi podaljšanja ni.',
        ];
        const questions = document.querySelectorAll('.auction-detail-page aside details');
        questions[1].querySelector('summary').firstChild.textContent = 'Kaj je pred-dražba? ';
        questions.forEach((item, index) => { item.querySelector('p').textContent = answers[index]; });
        $('sec-podatki').insertAdjacentHTML('afterend', listing.description
            ? `<section class="card az-about" aria-label="Opis"><h2 class="h3">Opis</h2><p>${escHtml(listing.description)}</p></section>` : '');
    }

    function hydrateSeller() {
        const card = $('aucDealerCard');
        const name = listing.contact?.name || 'Prodajalec';
        const place = [listing.location?.region, listing.location?.country].filter(Boolean).join(', ');
        $('aucDealerInitials').textContent = name.charAt(0).toUpperCase();
        $('aucDealerName').textContent = name;
        $('aucDealerAddress').textContent = place || 'Kraj ni naveden';
        card.querySelector('[href="#i-clock"]')?.closest('div').remove();
        card.querySelector('a[href="/oglasi"]')?.remove();
        card.querySelector('a[href="#"]').href = '/kontakt';
    }

    async function hydrateSimilar() {
        const grid = $('aucSimilarGrid');
        const section = grid.closest('section');
        section.hidden = true;
        const others = (await fetchAuctions(PLATFORM.id).catch(() => [])).filter(item => item.id !== id && item.listing).slice(0, 3);
        if (signal.aborted || !others.length) return;
        section.hidden = false;
        grid.innerHTML = others.map(item => {
            const car = normalizeListingRow(item.listing);
            const image = car.images.exterior[0];
            return `<a class="card az-mini" href="/drazba?id=${encodeURIComponent(item.id)}">${image ? `<img src="${escHtml(image)}" alt="" loading="lazy">` : ''}
                <span><b>${escHtml(car.title)}</b><small>${item.sealed ? 'Izklicna' : item.has_bids ? 'Trenutna' : 'Izklicna'}: ${eur(item.current_bid ?? item.starting_bid)}</small></span></a>`;
        }).join('');
    }
}

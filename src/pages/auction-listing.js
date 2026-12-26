// Auction page. While auctions are on, auction-live.js runs it; this module holds the
// parts both share (title, photos, facts, bids, terms, seller) and the read-only page
// shown while auctions are off.

import { escHtml } from '../utils/escHtml.js';
import { endsAtMillis } from '../utils/countdown.js';
import { AUCTION_TYPES, bidsLabel, countdown, eur } from '../utils/auctionView.js';
import { boatFactRows, cabinsAndBerths, engineMountLabel, enginePowerLabel, formatMetres, hullMaterialLabel } from '../utils/boatUi.js';
import { choiceLabel, driveLabel, monthLabel, originLabel, ownersLabel, usageLabel, warrantyLabel } from '../utils/listingFacts.js';
import { formatHp, fuelLabel } from '../utils/listingUtils.js';
import { isMarineListing, vehicleName } from '../lib/listingDisplay.js';
import { COUNTRIES } from '../data/locationData.js';
import { TOW_BARS } from '../data/listingCategories.js';
import { getListingById } from '../services/listingService.js';
import { calcBuyerPremium, getAuction, getAuctionConfig, getBids } from '../services/auctionService.js';
import { sampleAuctionCars, sampleAuctionState } from '../data/sampleAuctions.js';
import { PLATFORM } from '../config/platform.js';
import { navigateTo } from '../router.js';

let _timerInterval = null;
let _activePhotoIndex = 0;
let _allPhotos = [];
let _sigPadState = { isDrawing: false, hasSignature: false };

function cleanup() {
    if (_timerInterval) { clearInterval(_timerInterval); _timerInterval = null; }
}
document.addEventListener('beforeRouteChange', cleanup);

const byId = id => document.getElementById(id);
const setText = (id, text) => { const el = byId(id); if (el) el.textContent = text; };
const dateTime = value => new Date(value).toLocaleString('sl-SI', { dateStyle: 'medium', timeStyle: 'short' });

export async function initAuctionListingPage() {
    cleanup();

    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get('id');
    const stateOverride = import.meta.env.DEV ? params.get('state') : null;

    // Everything below is the read-only page shown while auctions are off.
    if (requestedId && !sampleAuctionState[requestedId] && (await getAuctionConfig()).enabled) {
        const { initLiveAuction } = await import('./auction-live.js');
        return initLiveAuction(requestedId);
    }

    // 1. Resolve listing data from the API or development samples
    let listing = null;
    let auctionData = null;
    let bidsData = [];

    try {
        if (requestedId) listing = await getListingById(requestedId);
    } catch {
        // Fallback to sample data
    }

    if (!listing) {
        listing = sampleAuctionCars.find(c => c.id === requestedId);
    }

    if (!listing) {
        const page = document.querySelector('.auction-detail-page');
        if (page) {
            page.innerHTML = '<div role="alert"><h1>Dražbe ni mogoče prikazati</h1><p>Preverite povezavo ali poskusite znova pozneje.</p><a href="/drazbe">Nazaj na dražbe</a></div>';
        }
        return;
    }

    auctionData = await getAuction(listing.id);
    if (!auctionData || !endsAtMillis(auctionData.endsAt)) {
        const page = document.querySelector('.auction-detail-page');
        if (page) page.innerHTML = '<div role="alert"><h1>Dražbe ni mogoče prikazati</h1><p>Preverite povezavo ali poskusite znova pozneje.</p><a href="/drazbe">Nazaj na dražbe</a></div>';
        return;
    }
    bidsData = await getBids(listing.id);

    // 2. Hydrate UI elements
    hydrateHeaderAndBreadcrumbs(listing);
    hydrateGallery(listing);
    hydrateFacts(listing);
    hydrateBids({
        sealed: auctionData.auctionType === 'silent', count: auctionData.bidCount, bids: bidsData,
        startPriceEur: auctionData.startPriceEur, currentBidEur: auctionData.currentBidEur,
    });
    hydrateTermsAndSeller(listing, auctionData.cashAllowed);
    hydrateBiddingBox(auctionData);
    hydrateSignatureModal(auctionData);
    hydrateSimilarAndNewsletter(listing);

    // 3. Handle state override if requested (e.g. ?state=1..9)
    if (stateOverride && sampleAuctionState[listing.id]) {
        applyAuctionState(Number(stateOverride), auctionData, listing);
    }
}

// ── Header & Breadcrumbs ──────────────────────────────────────────────────────
export function hydrateHeaderAndBreadcrumbs(listing) {
    const makeEl = document.getElementById('aucBreadcrumbMake');
    const modelEl = document.getElementById('aucBreadcrumbModel');
    if (makeEl) makeEl.textContent = listing.make || 'Vozilo';
    if (modelEl) modelEl.textContent = vehicleName({ make: listing.make, model: listing.model }) || listing.title || '';

    const backBtn = document.getElementById('aucBackToBoardBtn');
    if (backBtn) {
        backBtn.onclick = (e) => {
            e.preventDefault();
            navigateTo('/drazbe');
        };
    }

    const titleEl = document.getElementById('aucHeaderTitle');
    const subEl = document.getElementById('aucHeaderSubtitle');
    const logoEl = document.getElementById('aucHeaderBrandLogo');

    const fullTitle = vehicleName(listing) || listing.title || 'Dražba';
    if (titleEl) titleEl.textContent = fullTitle;
    if (subEl) subEl.textContent = listing.subtitle || listing.trim || [listing.year, listing.engine, listing.transmission].filter(Boolean).join(' · ');
    if (logoEl && listing.brandLogo) {
        logoEl.src = listing.brandLogo;
        logoEl.alt = listing.make || '';
    }

    document.title = `${fullTitle} — Dražba — ${PLATFORM.brandName}`;
}

// ── Photo Gallery ─────────────────────────────────────────────────────────────
export function hydrateGallery(listing) {
    const mainImg = document.getElementById('aucMainImg');
    const curIdxEl = document.getElementById('aucCurrentPhotoIdx');
    const totalEl = document.getElementById('aucTotalPhotos');
    const thumbGrid = document.getElementById('aucThumbnailsGrid');
    const prevBtn = document.getElementById('aucPrevPhotoBtn');
    const nextBtn = document.getElementById('aucNextPhotoBtn');

    let photos = [];
    if (Array.isArray(listing.images)) {
        photos = [...listing.images];
    } else if (listing.images && typeof listing.images === 'object') {
        photos = [...(listing.images.exterior || []), ...(listing.images.interior || [])];
    } else if (listing.imageUrl || listing.image) {
        photos = [listing.imageUrl || listing.image];
    }

    _allPhotos = photos;
    _activePhotoIndex = 0;

    const updatePhoto = (idx) => {
        if (!_allPhotos.length) return;
        _activePhotoIndex = (idx + _allPhotos.length) % _allPhotos.length;
        if (mainImg) mainImg.src = _allPhotos[_activePhotoIndex];
        if (curIdxEl) curIdxEl.textContent = _activePhotoIndex + 1;
        if (totalEl) totalEl.textContent = _allPhotos.length;

        if (thumbGrid) {
            thumbGrid.querySelectorAll('.az-th').forEach((th, i) => {
                th.classList.toggle('active', i === _activePhotoIndex);
            });
        }
    };

    if (curIdxEl) curIdxEl.textContent = _allPhotos.length ? 1 : 0;
    if (totalEl) totalEl.textContent = _allPhotos.length;
    if (curIdxEl) curIdxEl.parentElement.hidden = !_allPhotos.length;
    for (const button of [prevBtn, nextBtn]) if (button) button.hidden = _allPhotos.length < 2;
    if (mainImg) {
        mainImg.hidden = !_allPhotos.length;
        if (_allPhotos[0]) mainImg.src = _allPhotos[0];
        else mainImg.removeAttribute('src');
        const stage = mainImg.parentElement;
        stage.querySelector('[data-no-photos]')?.remove();
        if (!_allPhotos.length) stage.insertAdjacentHTML('beforeend', '<div data-no-photos style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#c3d4f3;font-weight:600"><svg class="i" style="width:56px;height:56px;stroke-width:1.2"><use href="#i-car"></use></svg>Brez fotografij</div>');
    }

    if (prevBtn) prevBtn.onclick = () => updatePhoto(_activePhotoIndex - 1);
    if (nextBtn) nextBtn.onclick = () => updatePhoto(_activePhotoIndex + 1);

    if (thumbGrid) {
        thumbGrid.innerHTML = _allPhotos.map((src, i) => `
            <button class="az-th ${i === 0 ? 'active' : ''}" type="button" aria-label="Fotografija ${i + 1}">
                <img src="${escHtml(src)}" alt="Sličica ${i + 1}" style="width:100%;height:100%;object-fit:cover;border-radius:12px;">
            </button>
        `).join('');

        thumbGrid.querySelectorAll('.az-th').forEach((th, i) => {
            th.onclick = () => updatePhoto(i);
        });
    }
}

// ── Facts ────────────────────────────────────────────────────────────────────
/** What a buyer looks for first, [icon, label, value]; a boat is described by other things than a car. */
function factsOf(l) {
    if (isMarineListing(l)) return [
        ['expand', 'Dolžina', formatMetres(l.lengthM)],
        ['expand', 'Širina', formatMetres(l.beamM)],
        ['cal', 'Leto izdelave', l.year],
        ['clock', 'Ure motorja', usageLabel(l)],
        ['zap', 'Moč motorja', enginePowerLabel(l)],
        ['fuel', 'Gorivo', fuelLabel(l.fuel)],
        ['wheel', 'Pogon', engineMountLabel(l)],
        ['users', 'Kabine in ležišča', l.cabins || l.berths ? cabinsAndBerths(l.cabins, l.berths) : ''],
        ['box', 'Material trupa', hullMaterialLabel(l)],
        ...boatFactRows(l).map(([label, value]) => ['box', label, value]),
    ];
    const usage = usageLabel(l);
    const registered = monthLabel(l.firstRegistration || l.registrationDate);
    const displacement = Number(l.engineCc || l.displacement);
    return [
        ['gauge', usage.endsWith(' h') ? 'Obratovalne ure' : 'Prevoženi kilometri', usage],
        ['zap', 'Moč motorja', l.powerKw ? `${l.powerKw} kW (${formatHp(l.powerKw)})` : ''],
        ['fuel', 'Gorivo', fuelLabel(l.fuel)],
        ['cal', registered ? 'Prva registracija' : 'Letnik', registered || l.year],
        ['gear', 'Menjalnik', l.transmission],
        ['cog', 'Oblika motorja', l.engineConfig || l.engineLayout || l.engineType],
        ['usercheck', 'Prejšnji lastniki', ownersLabel(l)],
        ['wheel', 'Pogon', driveLabel(l)],
        ['box', 'Delovna prostornina', displacement ? `${displacement.toLocaleString('sl-SI', { useGrouping: 'always' })} cm³` : ''],
        ['box', 'Vlečna kljuka', choiceLabel(TOW_BARS, l.trailerCoupling)],
        ['cal', 'Poreklo', originLabel(l)],
        ['check', 'Garancija', warrantyLabel(l)],
    ];
}

export function hydrateFacts(listing) {
    const container = byId('aucFactsContainer');
    if (!container) return;
    container.innerHTML = factsOf(listing).filter(([, , value]) => value).map(([icon, label, value]) => `
        <div class="fact">
            <span class="ic"><svg class="i"><use href="#i-${icon}"></use></svg></span>
            <div>
                <span class="l">${escHtml(label)}</span>
                <b>${escHtml(String(value))}</b>
            </div>
        </div>
    `).join('');
}

// ── Terms & seller ───────────────────────────────────────────────────────────
export function hydrateTermsAndSeller(listing, cashAllowed) {
    setText('condCashDesc', cashAllowed ? 'Kupnino lahko plačate z gotovino ob prevzemu vozila.' : 'Prodajalec gotovine ne sprejema.');
    setText('condCashVal', cashAllowed ? 'Da' : 'Ne');
    const name = listing.contact?.name || 'Prodajalec';
    const { region, country } = listing.location ?? {};
    setText('aucDealerInitials', name.charAt(0).toUpperCase());
    setText('aucDealerName', name);
    setText('aucDealerAddress', [region, COUNTRIES.find(({ code }) => code === country)?.label || country].filter(Boolean).join(', ') || 'Kraj ni naveden');
    if (listing.description) {
        byId('sec-podatki')?.insertAdjacentHTML('afterend', `<section class="card az-about" aria-label="Opis"><h2 class="h3">Opis</h2><p>${escHtml(listing.description)}</p></section>`);
    }
}

// ── Bids & price chart ───────────────────────────────────────────────────────
/** A silent auction shows neither the amounts nor their number. */
export function hydrateBids({ sealed, count, bids, startPriceEur, currentBidEur }) {
    const list = byId('aucBidHistoryList');
    if (!list) return;
    setText('aucTabBidsCount', sealed ? '' : count);
    setText('aucHistoryHeaderStats', sealed ? 'Skrito' : bidsLabel(count));
    list.innerHTML = sealed
        ? '<p class="az-empty">Pri tihi dražbi zneski in število ponudb niso javni.</p>'
        : bids.map((bid, index) => {
            const at = endsAtMillis(bid.createdAt);
            return `
            <div class="az-bh ${index ? '' : 'top'}">
                <span class="av" aria-hidden="true">${escHtml(bid.bidderName.replace(/\D/g, '') || '–')}</span>
                <div class="nm">${escHtml(bid.isMine ? 'Vi' : bid.bidderName)}${index ? '' : ' <span class="bgx lead">najvišja</span>'}<div class="tm">${at ? dateTime(at) : ''}</div></div>
                <b class="am num">${eur(bid.amountEur)}</b>
            </div>`;
        }).join('') || '<p class="az-empty">Ni prikazanih ponudb.</p>';
    const hidden = sealed || !bids.length;
    byId('sec-potek').hidden = hidden;
    document.querySelector('.tab[href="#sec-potek"]').hidden = hidden;
    if (!hidden) drawPriceChart(startPriceEur, currentBidEur, [startPriceEur, ...bids.map(bid => bid.amountEur).reverse()]);
}

function drawPriceChart(startPrice, currentPrice, amounts) {
    const wrap = byId('aucPriceChartSvgWrap');
    if (!wrap) return;
    const delta = currentPrice - startPrice;
    const share = (delta / (startPrice || 1) * 100).toLocaleString('sl-SI', { useGrouping: 'always', maximumFractionDigits: 1 });
    setText('aucDeltaPill', `+${eur(delta)} (+${share} %)`);

    const minVal = Math.min(startPrice, ...amounts) * 0.95;
    const maxVal = Math.max(currentPrice, ...amounts) * 1.05;
    const range = maxVal - minVal || 1;

    const width = Math.min(wrap.clientWidth || 640, 640);
    const height = 220;
    const padX = width < 500 ? 10 : 40;
    const padY = 30;

    const points = amounts.map((amount, idx) => {
        const x = padX + (idx / (amounts.length - 1 || 1)) * (width - 2 * padX);
        const y = height - padY - ((amount - minVal) / range) * (height - 2 * padY);
        return { x, y, amount };
    });

    const dLine = points.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`, '');
    const dArea = `${dLine} L ${points[points.length - 1].x.toFixed(1)} ${height - padY} L ${points[0].x.toFixed(1)} ${height - padY} Z`;

    const reserveY = height - padY - ((startPrice - minVal) / range) * (height - 2 * padY);

    wrap.innerHTML = `
        <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;overflow:visible;" class="az-chart-svg">
            <defs>
                <linearGradient id="azPriceGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#2563eb" stop-opacity="0.28"></stop>
                    <stop offset="100%" stop-color="#2563eb" stop-opacity="0.0"></stop>
                </linearGradient>
            </defs>

            <!-- Horizontal Grid lines -->
            <line x1="${padX}" y1="${padY}" x2="${width - padX}" y2="${padY}" style="stroke:var(--az-line)" stroke-dasharray="3 3"></line>
            <line x1="${padX}" y1="${(padY + height - padY) / 2}" x2="${width - padX}" y2="${(padY + height - padY) / 2}" style="stroke:var(--az-line)" stroke-dasharray="3 3"></line>
            <line x1="${padX}" y1="${height - padY}" x2="${width - padX}" y2="${height - padY}" style="stroke:var(--az-line)"></line>

            <!-- Reserve Price Line -->
            <line x1="${padX}" y1="${reserveY.toFixed(1)}" x2="${width - padX}" y2="${reserveY.toFixed(1)}" style="stroke:var(--az-good)" stroke-width="1.5" stroke-dasharray="4 4"></line>
            <text x="${width - padX - 8}" y="${(reserveY + 14).toFixed(1)}" text-anchor="end" style="fill:var(--az-good)" font-size="11" font-weight="700">Izklicna cena: ${startPrice.toLocaleString('sl-SI', { useGrouping: 'always' })} €</text>

            <!-- Area & Line -->
            <path d="${dArea}" fill="url(#azPriceGrad)"></path>
            <path d="${dLine}" fill="none" stroke="#2563eb" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path>

            <!-- Interactive Bid Points -->
            ${points.map((p, i) => `
                <g class="chart-pt" tabindex="0">
                    <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="6" fill="#fff" stroke="#2563eb" stroke-width="3"></circle>
                    <title>${i ? `Ponudba ${i}` : 'Izklicna cena'}: ${eur(p.amount)}</title>
                </g>
            `).join('')}
        </svg>
    `;
}

// ── State and price while auctions are off ───────────────────────────────────
function hydrateBiddingBox(auction) {
    if (!byId('aucBiddingBox')) return; // MojaNavtika shows a short notice instead.
    const icon = name => `<svg class="i"><use href="#i-${name}"></use></svg>`;
    const sealed = auction.auctionType === 'silent';
    const endsAt = endsAtMillis(auction.endsAt);
    const ended = auction.status !== 'active' || endsAt <= Date.now();
    const startPrice = auction.startPriceEur;
    const bid = sealed ? 0 : auction.currentBidEur; // 0 = no bids yet
    const [tone, symbol, label] = AUCTION_TYPES[auction.auctionType] ?? AUCTION_TYPES.live;

    byId('aucBadges').innerHTML = `<span class="az-bd ${tone}">${icon(symbol)} ${label}</span><span class="az-bd bi">${icon('check')} Obvezna prodaja</span>${
        auction.cashAllowed ? `<span class="az-bd ca">${icon('wallet')} Gotovina</span>` : ''}`;
    setText('aucPriceLabel', auction.finalPriceEur ? 'Končna cena' : sealed ? 'Ponudbe so skrite' : !bid ? 'Izklicna cena' : ended ? 'Najvišja ponudba' : 'Trenutna ponudba');
    setText('aucCurrentPriceText', auction.finalPriceEur || !sealed ? eur(auction.finalPriceEur || bid || startPrice) : 'Skrito');
    setText('aucBidsCountStat', sealed ? '' : bidsLabel(auction.bidCount));
    byId('aucBidsCount').hidden = sealed;
    setText('aucStartPriceStat', eur(startPrice));

    clearInterval(_timerInterval);
    byId('aucTilesSection').hidden = ended;
    byId('aucOffer').style.display = ended ? 'none' : 'flex';
    if (ended) {
        const banner = byId('aucStateBannerContainer');
        banner.innerHTML = `<div class="az-st nt"><span class="ic">${icon('gavel')}</span><div><b>Dražba je zaključena</b>${auction.sold === false ? 'Vozilo ni bilo prodano.' : ''}</div></div>`;
        banner.style.display = 'block';
        return;
    }

    const tick = () => {
        const left = countdown(endsAt);
        if (!left.left) { hydrateBiddingBox(auction); return; }
        for (const [id, part] of [['tileDays', 'days'], ['tileHours', 'hours'], ['tileMins', 'mins'], ['tileSecs', 'secs']]) {
            setText(id, String(left[part]).padStart(2, '0'));
        }
    };
    _timerInterval = setInterval(tick, 1000);
    tick();
    setText('aucEndFullDate', dateTime(endsAt));
    byId('aucSnip').hidden = sealed;

    // What a bid would cost in total; nothing can be sent from here.
    const offer = step => {
        const amount = (bid || startPrice) + (step || (bid ? 50 : 0));
        setText('aucBidInputDisplay', eur(amount));
        setText('aucFeePrice', eur(amount));
        setText('aucFeePremium', eur(calcBuyerPremium(amount)));
        setText('aucFeeTotal', eur(amount + calcBuyerPremium(amount)));
    };
    const steps = [...byId('aucQuickSteps').querySelectorAll('button')];
    steps.forEach(button => {
        button.onclick = () => {
            steps.forEach(other => other.classList.toggle('on', other === button));
            offer(Number(button.dataset.step));
        };
    });
    offer(0);
}

// ── Digital Signature Modal (#signatureCanvas) ────────────────────────────────
function hydrateSignatureModal(auction) {
    const backdrop = document.getElementById('aucCommitmentBackdrop');
    const closeBtn = document.getElementById('closeCommitmentModalBtn');
    const cancelBtn = document.getElementById('cancelCommitmentBtn');
    const canvas = document.getElementById('signatureCanvas');
    const clearBtn = document.getElementById('clearSignatureBtn');
    const agreeCheck = document.getElementById('commitmentAgreementCheck');
    const confirmBtn = document.getElementById('confirmCommitmentBtn');

    if (!backdrop || !canvas) return;

    const closeModal = () => {
        backdrop.style.display = 'none';
    };

    if (closeBtn) closeBtn.onclick = closeModal;
    if (cancelBtn) cancelBtn.onclick = closeModal;
    backdrop.onclick = (e) => {
        if (e.target === backdrop) closeModal();
    };

    // Canvas digital signature drawing
    const ctx = canvas.getContext('2d');
    const initCanvas = () => {
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * 2;
        canvas.height = rect.height * 2;
        ctx.scale(2, 2);
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#0f172a';
    };

    setTimeout(initCanvas, 50);

    const getPos = (e) => {
        const r = canvas.getBoundingClientRect();
        return {
            x: e.clientX - r.left,
            y: e.clientY - r.top
        };
    };

    canvas.onpointerdown = (e) => {
        _sigPadState.isDrawing = true;
        _sigPadState.hasSignature = true;
        const pos = getPos(e);
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
    };

    canvas.onpointermove = (e) => {
        if (!_sigPadState.isDrawing) return;
        const pos = getPos(e);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
    };

    const stopDrawing = () => {
        _sigPadState.isDrawing = false;
        checkValid();
    };

    canvas.onpointerup = stopDrawing;
    canvas.onpointercancel = stopDrawing;

    if (clearBtn) {
        clearBtn.onclick = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            _sigPadState.hasSignature = false;
            checkValid();
        };
    }

    const checkValid = () => {
        if (confirmBtn) {
            confirmBtn.disabled = !agreeCheck.checked;
        }
    };

    if (agreeCheck) {
        agreeCheck.onchange = checkValid;
    }

    if (confirmBtn) confirmBtn.onclick = closeModal;

    // Tab switcher (Finger Sign vs Print PDF)
    const tabFinger = document.getElementById('tabFingerSign');
    const tabPdf = document.getElementById('tabPrintPdf');
    const secFinger = document.getElementById('fingerSignSection');
    const secPdf = document.getElementById('printPdfSection');

    if (tabFinger && tabPdf && secFinger && secPdf) {
        tabFinger.onclick = () => {
            tabFinger.classList.add('on');
            tabPdf.classList.remove('on');
            secFinger.style.display = 'block';
            secPdf.style.display = 'none';
        };
        tabPdf.onclick = () => {
            tabPdf.classList.add('on');
            tabFinger.classList.remove('on');
            secFinger.style.display = 'none';
            secPdf.style.display = 'block';
        };
    }
}

// ── 9 Dynamic Auction States (from DrazbaStanja.dc.html) ──────────────────────
export function applyAuctionState(stateNum, auction, listing) {
    const bannerContainer = document.getElementById('aucStateBannerContainer');
    const curPriceText = document.getElementById('aucCurrentPriceText');
    const toast = document.getElementById('aucToastBanner');
    const tilesSec = document.getElementById('aucTilesSection');

    if (!bannerContainer) return;

    switch (stateNum) {
        case 1: // Vodite dražbo (ok)
            bannerContainer.innerHTML = `
                <div class="az-st ok">
                    <span class="ic"><svg class="i"><use href="#i-check2"></use></svg></span>
                    <div>
                        <b>Vodite dražbo</b>
                        Vaša ponudba (${eur(auction.currentBidEur)}) je trenutno najvišja. Če vas nekdo prehiti, vas takoj obvestimo.
                    </div>
                </div>
            `;
            bannerContainer.style.display = 'block';
            break;

        case 2: // Prehiteni ste (bad)
            bannerContainer.innerHTML = `
                <div class="az-st bad">
                    <span class="ic"><svg class="i"><use href="#i-info"></use></svg></span>
                    <div>
                        <b>Prehiteni ste!</b>
                        Drug ponudnik je ponudil ${eur(Number(auction.currentBidEur || 187500) + 500)}. Ponudite znova, da ohranite prednost.
                    </div>
                </div>
            `;
            bannerContainer.style.display = 'block';
            break;

        case 3: // Zadnje minute (hot)
            bannerContainer.innerHTML = `
                <div class="az-st hot">
                    <span class="ic"><svg class="i"><use href="#i-bolt"></use></svg></span>
                    <div>
                        <b>Zadnje minute!</b>
                        Zaščita pred sniperji je aktivna: vsaka nova ponudba podaljša dražbo za 2 minuti.
                    </div>
                </div>
            `;
            bannerContainer.style.display = 'block';
            if (toast) toast.style.display = 'flex';
            if (tilesSec) tilesSec.classList.add('hot');
            break;

        case 4: // Pred-dražba (pre)
            bannerContainer.innerHTML = `
                <div class="az-st pre">
                    <span class="ic"><svg class="i"><use href="#i-clock"></use></svg></span>
                    <div>
                        <b>Faza predponudb</b>
                        Oddane ponudbe določijo izhodišče za živo dražbo, ki se začne čez 2 dni.
                    </div>
                </div>
            `;
            bannerContainer.style.display = 'block';
            break;

        case 5: // Tiha dražba (sil)
            bannerContainer.innerHTML = `
                <div class="az-st sil">
                    <span class="ic"><svg class="i"><use href="#i-lockk"></use></svg></span>
                    <div>
                        <b>Ponudbe so skrite</b>
                        Zneski in minimalna cena ostanejo skriti do zaključka dražbe.
                    </div>
                </div>
            `;
            bannerContainer.style.display = 'block';
            if (curPriceText) curPriceText.textContent = 'Skrito do zaključka';
            break;

        case 6: { // Modal Zaveza k nakupu
            const modal = document.getElementById('aucCommitmentBackdrop');
            if (modal) modal.style.display = 'flex';
            break;
        }

        case 7: // Ponudba oddana
            bannerContainer.innerHTML = `
                <div class="az-st ok">
                    <span class="ic"><svg class="i"><use href="#i-check"></use></svg></span>
                    <div>
                        <b>Ponudba uspešno zabeležena</b>
                        Zaveza je bila elektronsko podpisana in posredovana sistemu.
                    </div>
                </div>
            `;
            bannerContainer.style.display = 'block';
            break;

        case 8: // Zmagali ste
            bannerContainer.innerHTML = `
                <div class="az-win" style="background:#e6f6f2;border:2px solid #0f766e;border-radius:20px;padding:20px;margin-bottom:16px;">
                    <div style="display:flex;align-items:center;gap:12px">
                        <span style="font-size:28px">🏆</span>
                        <div>
                            <b style="font-size:18px;color:#0b5c53;display:block">Čestitamo! Zmagali ste na dražbi!</b>
                            <span style="font-size:13px;color:#047857">Končna cena: ${eur(auction.currentBidEur)}. Za prevzem imate na voljo 48 ur.</span>
                        </div>
                    </div>
                    <div style="margin-top:14px;display:flex;gap:10px">
                        <button class="btn-cta" style="flex:1"><svg class="i"><use href="#i-wallet"></use></svg> Plačaj varščino / premijo</button>
                        <button class="pill"><svg class="i"><use href="#i-file"></use></svg> Pogodba (PDF)</button>
                    </div>
                </div>
            `;
            bannerContainer.style.display = 'block';
            break;

        case 9: // Dražba zaključena (nt)
            bannerContainer.innerHTML = `
                <div class="az-st nt">
                    <span class="ic"><svg class="i"><use href="#i-gavel"></use></svg></span>
                    <div>
                        <b>Dražba je zaključena</b>
                        Vozilo je bilo prodano za ${eur(auction.currentBidEur)}.
                    </div>
                </div>
            `;
            bannerContainer.style.display = 'block';
            break;

        default:
            bannerContainer.style.display = 'none';
            break;
    }
}

// ── Similar Auctions & Newsletter ─────────────────────────────────────────────
function hydrateSimilarAndNewsletter(listing) {
    const similarGrid = document.getElementById('aucSimilarGrid');
    if (similarGrid && sampleAuctionCars.length) {
        similarGrid.closest('section').hidden = false;
        const similars = sampleAuctionCars
            .filter(c => c.id !== listing.id)
            .slice(0, 3);

        similarGrid.innerHTML = similars.map(sim => `
            <article class="card lc" style="cursor:pointer;" onclick="window.navigateTo('/drazba?id=${sim.id}')">
                <div style="display:flex;gap:14px;align-items:center;width:100%">
                    <img src="${sim.imageUrl || sim.image || './assets/45527f0a5c14414fcd8e75ff183204db.jpg'}" alt="${sim.title}" style="width:96px;height:68px;object-fit:cover;border-radius:12px;flex:none;">
                    <div style="flex:1;min-width:0">
                        <b style="font-size:15px;color:#0f172a;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${sim.title}</b>
                        <span style="font-size:12.5px;color:#64748b;">${sim.year || 2022} · ${sim.mileage ? sim.mileage.toLocaleString('sl-SI', { useGrouping: 'always' }) : '25.000'} km</span>
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:4px">
                            <b class="num" style="color:#2563eb;font-size:15px;">${eur(sim.price || 85000)}</b>
                            <span class="az-bd liv" style="font-size:10px;padding:2px 8px;">V ŽIVO</span>
                        </div>
                    </div>
                </div>
            </article>
        `).join('');
    }

}

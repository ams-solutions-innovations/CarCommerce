// Pure helpers for the auction pages (no DOM, no network).

/** auction_type → [badge class, icon, label] */
export const AUCTION_TYPES = {
    live: ['liv', 'eye', 'Živa dražba'],
    prebid: ['pre', 'clock', 'Pred-dražba'],
    silent: ['sil', 'lockk', 'Tiha dražba'],
};

export const eur = value => (Number(value) || 0).toLocaleString('sl-SI', {
    useGrouping: 'always', minimumFractionDigits: Number(value) % 1 ? 2 : 0, maximumFractionDigits: 2,
}) + ' €';

/** "12.500", "12500,50", "12 500 €" → number; anything else → null. */
export function parseEuro(text) {
    let value = String(text ?? '').replace(/[\s€]/g, '');
    if (value.includes(',')) value = value.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g, '');
    return /^\d+(\.\d{1,2})?$/.test(value) ? Number(value) : null;
}

/** Which of the page's states applies, by the server's clock. */
export function auctionMode(auction, now = Date.now()) {
    if (auction.status === 'awaiting_payment') return 'payment';
    if (auction.status !== 'active') return auction.status; // ended | expired | cancelled
    return new Date(auction.ends_at).getTime() > now ? 'open' : 'closing';
}

export function countdown(until, now = Date.now()) {
    const left = Math.max(0, new Date(until).getTime() - now);
    return {
        left,
        days: Math.floor(left / 86_400_000),
        hours: Math.floor(left / 3_600_000) % 24,
        mins: Math.floor(left / 60_000) % 60,
        secs: Math.floor(left / 1000) % 60,
    };
}

/** How long to wait before asking the server again; null = no need. */
export function pollDelay(mode, left, waitingForPayment) {
    if (waitingForPayment) return 2500;
    if (mode === 'closing') return 3000;
    if (mode === 'open') return left < 180_000 ? 5000 : 15_000;
    return null;
}

/** 1 ponudba, 2 ponudbi, 3–4 ponudbe, 5+ ponudb */
export function bidsLabel(count) {
    const n = Number(count) || 0;
    const rest = n % 100;
    return `${n} ${rest === 1 ? 'ponudba' : rest === 2 ? 'ponudbi' : rest === 3 || rest === 4 ? 'ponudbe' : 'ponudb'}`;
}

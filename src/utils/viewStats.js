// The card stays hidden until the API returns recorded numbers. Sample
// listings and outages therefore show nothing instead of an estimate.
export function showListingViews(listingId, stats, root = document) {
    if (!stats || !['today', 'week', 'total'].every(key => Number.isInteger(stats[key]))) return false;
    const card = [...root.querySelectorAll('[data-view-stats]')].find(item => item.dataset.viewStats === listingId);
    if (!card) return false;
    const format = new Intl.NumberFormat('sl-SI', { useGrouping: 'always' });
    for (const node of card.querySelectorAll('[data-views]')) node.textContent = format.format(stats[node.dataset.views]);
    card.style.removeProperty('display');
    return true;
}

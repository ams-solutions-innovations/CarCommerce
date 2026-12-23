import { getCurrentLang } from '../core/i18n.js';

const labels = {
    listings: { sl: ['oglas', 'oglasa', 'oglasi', 'oglasov'], en: ['listing', 'listings'] },
    savedListings: { sl: ['shranjen oglas', 'shranjena oglasa', 'shranjeni oglasi', 'shranjenih oglasov'], en: ['saved listing', 'saved listings'] },
    selectedListings: { sl: ['izbran oglas', 'izbrana oglasa', 'izbrani oglasi', 'izbranih oglasov'], en: ['listing selected', 'listings selected'] },
    folders: { sl: ['mapa', 'mapi', 'mape', 'map'], en: ['folder', 'folders'] },
    products: { sl: ['izdelek', 'izdelka', 'izdelki', 'izdelkov'], en: ['product', 'products'] },
    showProducts: { sl: ['izdelek', 'izdelka', 'izdelke', 'izdelkov'], en: ['product', 'products'] },
    offers: { sl: ['ponudba', 'ponudbi', 'ponudbe', 'ponudb'], en: ['offer', 'offers'] },
    shops: { sl: ['trgovina', 'trgovini', 'trgovine', 'trgovin'], en: ['shop', 'shops'] },
    vehicles: { sl: ['vozilo', 'vozili', 'vozila', 'vozil'], en: ['vehicle', 'vehicles'] },
};

export function countLabel(count, kind, lang = getCurrentLang()) {
    const forms = labels[kind];
    if (lang === 'en') return `${count} ${forms.en[count === 1 ? 0 : 1]}`;
    const remainder = count % 100;
    const index = remainder === 1 ? 0 : remainder === 2 ? 1 : remainder === 3 || remainder === 4 ? 2 : 3;
    return `${count} ${forms.sl[index]}`;
}

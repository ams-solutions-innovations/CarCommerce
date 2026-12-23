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
    results: { sl: ['rezultat', 'rezultata', 'rezultati', 'rezultatov'], en: ['result', 'results'] },
    reviews: { sl: ['ocena', 'oceni', 'ocene', 'ocen'], en: ['review', 'reviews'] },
    partners: { sl: ['partner', 'partnerja', 'partnerji', 'partnerjev'], en: ['partner', 'partners'] },
    standardEquipment: { sl: ['standardna postavka', 'standardni postavki', 'standardne postavke', 'standardnih postavk'], en: ['standard item', 'standard items'] },
    extraEquipment: { sl: ['dodatna', 'dodatni', 'dodatne', 'dodatnih'], en: ['extra', 'extras'] },
    comparableListings: { sl: ['primerljiv oglas', 'primerljiva oglasa', 'primerljivi oglasi', 'primerljivih oglasov'], en: ['comparable listing', 'comparable listings'] },
    years: { sl: ['leto', 'leti', 'leta', 'let'], en: ['year', 'years'] },
    vehicles: { sl: ['vozilo', 'vozili', 'vozila', 'vozil'], en: ['vehicle', 'vehicles'] },
};

export function countLabel(count, kind, lang = getCurrentLang()) {
    const forms = labels[kind];
    if (lang === 'en') return `${count} ${forms.en[count === 1 ? 0 : 1]}`;
    const remainder = count % 100;
    const index = remainder === 1 ? 0 : remainder === 2 ? 1 : remainder === 3 || remainder === 4 ? 2 : 3;
    return `${count} ${forms.sl[index]}`;
}

/** A number with a fixed count of decimals and the separator of the language: 4,7 or 4.7. */
export function decimalLabel(value, digits = 1, lang = getCurrentLang()) {
    return Number(value).toLocaleString(lang === 'en' ? 'en-GB' : 'sl-SI', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

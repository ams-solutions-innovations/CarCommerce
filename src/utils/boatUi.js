import { getCurrentLang, t } from '../core/i18n.js';
import { bodyTypeLabel } from './listingFacts.js';
import { boatFactsFor } from '../data/listingCategories.js';
import { kwToHp } from './listingUtils.js';

const locale = () => (getCurrentLang() === 'sl' ? 'sl-SI' : 'en-GB');

/** 10.35 -> "10,35 m" (Slovenian decimal comma). */
export function formatMetres(value) {
    const number = Number(value);
    return number > 0 ? `${number.toLocaleString(locale(), { maximumFractionDigits: 2 })} m` : '';
}

/** Whole number with thousands separators. */
export function formatCount(value) {
    return Math.round(Number(value)).toLocaleString(getCurrentLang() === 'sl' ? 'sl-SI' : 'en-GB', { useGrouping: 'always' });
}

/** New listings store engineHoursUsed, older rows engineHours. Null = not stated. */
export function engineHoursOf(listing) {
    const value = listing?.engineHours ?? listing?.engineHoursUsed;
    return value === null || value === undefined || value === '' || Number.isNaN(Number(value)) ? null : Number(value);
}

/** The maker of the engine, where the listing states it. An outboard motor is the engine itself. */
export const engineMakeOf = listing => listing.engineMake || listing.engineBrand
    || (listing.itemType === 'motor' || listing.category === 'izvenkrmni-motorji' ? listing.make : '') || '';

/** "190 KM", or "" when the listing does not state the engine power. */
export function enginePowerLabel(listing) {
    const power = listing.enginePowerHp || listing.powerHp || kwToHp(listing.enginePowerKw || listing.powerKw);
    return power ? `${formatCount(power)} ${getCurrentLang() === 'sl' ? 'KM' : 'HP'}` : '';
}

/** "2 kabini / 4 ležišča" from whichever values the seller entered. */
export function cabinsAndBerths(cabins, berths) {
    const sl = getCurrentLang() === 'sl';
    const count = (n, slForms, en) => {
        const value = Number(n);
        if (!(value > 0)) return '';
        if (!sl) return `${value} ${value === 1 ? en : `${en}s`}`;
        const rest = value % 100;
        return `${value} ${slForms[rest === 1 ? 0 : rest === 2 ? 1 : rest === 3 || rest === 4 ? 2 : 3]}`;
    };
    return [
        count(cabins, ['kabina', 'kabini', 'kabine', 'kabin'], 'cabin'),
        count(berths, ['ležišče', 'ležišči', 'ležišča', 'ležišč'], 'berth'),
    ].filter(Boolean).join(' / ') || t('navtika_no_data', 'Ni podatka');
}

// [Slovenian, English]
const KINDS = {
    colni: ['Čoln', 'Boat'], jadrnice: ['Jadrnica', 'Sailboat'], gumenjaki: ['Gumenjak', 'RIB / Inflatable'],
    'jet-ski': ['Jet-ski', 'Jet-Ski'], 'izvenkrmni-motorji': ['Izvenkrmni motor', 'Outboard Engine'], oprema: ['Oprema', 'Equipment'],
};
const TYPES = {
    'motorni-coln': ['Motorni čoln', 'Motorboat'], jahte: ['Jahta', 'Yacht'], jadrnica: ['Jadrnica', 'Sailboat'],
    katamaran: ['Katamaran', 'Catamaran'], rib: ['RIB', 'RIB'], 'mehki-gumenjak': ['Mehki gumenjak', 'Inflatable'],
    enotrupci: ['Enotrupna', 'Monohull'], sportni: ['Športni', 'Sport'], 'dnevni-cruiser': ['Dnevni cruiser', 'Day Cruiser'],
};
const MOUNTS = {
    izvenkrmni: ['Izvenkrmni', 'Outboard'], krmni: ['Krmni', 'Sterndrive'], 'stern drive': ['Krmni', 'Sterndrive'],
    notranji: ['Notranji', 'Inboard'], jadrni: ['Jadrni', 'Saildrive'], saildrive: ['Saildrive', 'Saildrive'], potisnik: ['Potisnik', 'Pod drive'],
    'električni': ['Električni', 'Electric'], jadra: ['Samo jadra', 'Sails only'],
};
const HULLS = {
    stekloplastika: ['Stekloplastika', 'Fiberglass'], 'grp (stekloplastika)': ['Stekloplastika', 'Fiberglass'],
    aluminij: ['Aluminij', 'Aluminum'], jeklo: ['Jeklo', 'Steel'], les: ['Les', 'Wood'], pvc: ['PVC', 'PVC'], politeh: ['Politeh', 'Polytec'],
    carbon: ['Karbon', 'Carbon'], 'guma (napihljivo)': ['Guma (napihljivo)', 'Rubber (inflatable)'], drugi: ['Drugo', 'Other'],
    'aluminij (rib)': ['Aluminij (RIB)', 'Aluminum (RIB)'], 'grp (rib)': ['Stekloplastika (RIB)', 'Fiberglass (RIB)'],
};
const inLanguage = (labels, value) => labels[String(value || '').toLowerCase()]?.[getCurrentLang() === 'sl' ? 0 : 1];

/** "Čoln (Kabinski čoln)". Outboard motors are filed by power, which every page shows anyway. */
export function vesselTypeLabel(listing) {
    const kind = inLanguage(KINDS, listing.category) || listing.category || '';
    const stored = listing.category === 'izvenkrmni-motorji' ? '' : listing.bodyType || listing.subcategory;
    const type = inLanguage(TYPES, stored) || bodyTypeLabel(stored).replace(/ \(.*\)$/, '');
    return type && type !== kind ? `${kind} (${type})` : kind;
}

/** How the engine is mounted; new listings call it driveSystem. */
export function engineMountLabel(listing) {
    const mount = listing.engineMountType || listing.driveSystem || '';
    return inLanguage(MOUNTS, mount) || mount;
}

export const hullMaterialLabel = listing => inLanguage(HULLS, listing.hullMaterial) || listing.hullMaterial || '';

/** [label, value] of what the seller answered about this type of vessel. `engine` narrows it to one form step. */
export function boatFactRows(listing, engine) {
    const sl = getCurrentLang() === 'sl';
    return boatFactsFor(listing.category).filter(fact => engine === undefined || Boolean(fact.engine) === engine).map(fact => {
        const value = listing[fact.key];
        if (fact.check) return value === true && [fact.label[sl ? 0 : 1], sl ? 'Da' : 'Yes'];
        if (value === '' || value === null || value === undefined) return false;
        const option = fact.options?.find(([stored]) => stored === String(value));
        return [fact.label[sl ? 0 : 1], option ? option[sl ? 1 : 2] : String(value)];
    }).filter(Boolean);
}

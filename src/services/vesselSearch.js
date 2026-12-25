// Which boats and outboard motors match the filters in the address of the results page,
// and how those filters are named.
// The form, the search and older rows each have their own words for the same thing
// ("Stern Drive" and "krmni"), so both sides are compared after `plain` or a function
// below. A listing that does not state a value passes an upper limit, never a lower one.
import { askingPrice, isMarineListing } from '../lib/listingDisplay.js';
import { vesselGroup } from '../data/listingCategories.js';
import { getEquipmentLabel } from '../data/equipment.js';
import { KW_TO_KM } from '../utils/listingUtils.js';
import { engineHoursOf, engineMakeOf } from '../utils/boatUi.js';
import { bodyTypeLabel, conditionOf } from '../utils/listingFacts.js';
import { t } from '../core/i18n.js';

const plain = value => String(value ?? '').trim().toLowerCase();
/** "Dizel,Bencin" from the address as a list. */
export const listed = value => String(value ?? '').split(',').map(part => part.trim()).filter(Boolean);

const fuel = value => plain(value).replace(/^bencin.*|^petrol$/, 'bencin').replace(/^ele[ck]tr.*/, 'elektrika');
const mount = value => ({ 'stern drive': 'krmni', saildrive: 'jadrni' })[plain(value)] || plain(value);
const hull = value => plain(value).replace(/.*(grp|stekloplast).*/, 'grp').replace(/^alumin.*/, 'aluminij').replace(/^(pvc|hypalon|guma).*/, 'pvc');
const condition = value => plain(value).replace(/^razstavno.*/, 'razstavno');
const mountOf = listing => listing.engineMountType || listing.driveSystem;
// The form does not insist on the maker of the engine; sellers often name it in the title.
const hasEngine = (listing, make) => (engineMakeOf(listing) ? plain(engineMakeOf(listing)) === plain(make)
    : ` ${plain(listing.title)} `.includes(` ${plain(make)} `));

// Filter: [what the listing states, its words]. One of the chosen values has to match.
const CHOICES = {
    condition: [conditionOf, condition],
    fuel: [listing => listing.fuel, fuel],
    engineMount: [mountOf, mount],
    hull: [listing => listing.hullMaterial, hull],
    sellerType: [listing => listing.sellerType || 'private', value => plain(value).replace('dealer', 'business')],
    region: [listing => (listing.location?.country === 'HR' ? 'Hrvaška' : listing.location?.region), plain],
};

// The advanced search offers these, but no field of the listing form answers them yet.
// A listing that says nothing therefore still shows, and the page tells the buyer so.
const flag = value => (value === null || value === undefined ? '' : value ? '1' : '0');
const UNASKED = {
    ce: ['CE kategorija', listing => listing.ceCategory],
    maxPersonsFrom: ['Oseb vsaj', listing => listing.maxPersons],
    euVatPaid: ['EU DDV plačan', listing => flag(listing.euVatPaid)],
    withTrailer: ['Prikolica vključena', listing => flag(listing.withTrailer)],
    stroke: ['Takt motorja', listing => listing.stroke || /[24]-taktni/.exec(listing.fuel)?.[0] || (fuel(listing.fuel) === 'elektrika' ? 'električni' : '')],
    shaft: ['Dolžina noge', listing => listing.shaftLength],
    startType: ['Zagon motorja', listing => listing.startType],
    controlType: ['Upravljanje', listing => listing.controlType],
    trimType: ['Trim / nagib', listing => listing.trimType],
    keelType: ['Kobilica', listing => listing.keelType],
    mainsailType: ['Glavno jadro', listing => listing.mainsailType],
    tubeMaterial: ['Tubusi', listing => listing.tubeMaterial || /^(PVC|Hypalon)$/.exec(listing.hullMaterial)?.[0]],
    floorType: ['Dno', listing => listing.floorType || ({ 'GRP (RIB)': 'RIB_GRP', 'Aluminij (RIB)': 'Aluminij' })[listing.hullMaterial]],
    jetSkiSeats: ['Sedeži', listing => listing.jetSkiSeats || listing.seats],
    supercharged: ['Polnjenje motorja', listing => listing.supercharged],
};

const powerOf = listing => listing.enginePowerHp || listing.powerHp || (listing.enginePowerKw || listing.powerKw || 0) * KW_TO_KM;
const RANGES = {
    length: listing => listing.lengthM,
    beam: listing => listing.beamM,
    draft: listing => listing.draughtM ?? listing.draftM,
    power: listing => Math.round(powerOf(listing)),
    engineHours: engineHoursOf,
    berths: listing => listing.berths,
    cabins: listing => listing.cabins,
};

const limit = (params, name) => Number(String(params.get(name) || '').replace(',', '.')) || 0;
const within = (value, from, to) => (value === null || value === undefined || value === '' ? !from : (!from || value >= from) && (!to || value <= to));

/** `vehicles` or `excludedVehicles` from the address: up to a few { make, model, variant }. */
export function vehicleList(params, name) {
    try {
        const value = JSON.parse(params.get(name) || '[]');
        return Array.isArray(value) ? value.filter(vehicle => vehicle && typeof vehicle === 'object') : [];
    } catch {
        return [];
    }
}
const describes = listing => ({ make, model, variant }) => (!make || listing.make === make) && (!model || listing.model === model)
    && (!variant || [listing.variant, listing.title, listing.subtitle].some(text => plain(text).includes(plain(variant))));

/** Which offers the buyer wants to see: boats for sale unless the address says otherwise. */
export function offersIn(params) {
    const rental = params.get('najem') === '1';
    return { rental, sale: params.get('prodaja') === '1' || !(params.has('prodaja') || params.has('najem')) };
}

export function matchesVessel(listing, params) {
    if (!isMarineListing(listing) || listing.entryType === 'auction') return false;
    const offers = offersIn(params);
    if (!(listing.isRental ? offers.rental : offers.sale)) return false;
    if (params.get('cat') && listing.category !== params.get('cat')) return false;

    const types = [listing.bodyType, listing.subcategory, vesselGroup(listing.bodyType)];
    for (const name of ['sub', 'vtype']) {
        if (params.get(name) && !listed(params.get(name)).some(type => types.includes(type))) return false;
    }

    const isIt = describes(listing);
    if (vehicleList(params, 'excludedVehicles').some(isIt)) return false;
    const wanted = vehicleList(params, 'vehicles');
    if (wanted.length) {
        if (!wanted.some(isIt)) return false;
    } else {
        for (const name of ['make', 'model']) {
            if (params.get(name) && !listed(params.get(name)).includes(listing[name])) return false;
        }
        if (!isIt({ variant: params.get('variant') })) return false;
    }

    for (const [name, [stated, words]] of Object.entries(CHOICES)) {
        if (params.get(name) && !listed(params.get(name)).some(value => words(value) === words(stated(listing)))) return false;
    }
    if (params.get('engineMake') && !listed(params.get('engineMake')).some(make => hasEngine(listing, make))) return false;
    for (const [name, [, stated]] of Object.entries(UNASKED)) {
        const value = plain(stated(listing));
        if (!params.get(name) || !value) continue;
        const matches = /(From|To)$/.test(name) ? within(Number(value), name.endsWith('From') && limit(params, name), name.endsWith('To') && limit(params, name))
            : listed(params.get(name)).some(choice => plain(choice) === value);
        if (!matches) return false;
    }

    for (const [name, value] of Object.entries(RANGES)) {
        if (!within(value(listing), limit(params, `${name}From`), limit(params, `${name}To`))) return false;
    }
    if (listing.year && !within(Number(listing.year), limit(params, 'yearFrom'), limit(params, 'yearTo'))) return false;
    const price = askingPrice(listing);
    const priced = limit(params, 'priceFrom') || limit(params, 'priceTo');
    if (priced && !(price && within(price, limit(params, 'priceFrom'), limit(params, 'priceTo')))) return false;

    const engines = listing.fuel === 'Brez motorja' ? 0 : Number(listing.engineCount);
    if (params.get('engineCount') && !listed(params.get('engineCount')).some(count => (count === '3+' ? engines >= 3 : engines === Number(count)))) return false;
    return listed(params.get('extraEquipment')).every(item => (listing.equipment || []).includes(item));
}

export function sortVessels(listings, order) {
    const by = {
        'price-asc': (a, b) => (askingPrice(a) || Infinity) - (askingPrice(b) || Infinity),
        'price-desc': (a, b) => askingPrice(b) - askingPrice(a),
        'year-desc': (a, b) => (Number(b.year) || 0) - (Number(a.year) || 0),
        'length-asc': (a, b) => (a.lengthM || Infinity) - (b.lengthM || Infinity),
    }[order];
    return by ? [...listings].sort((a, b) => by(a, b) || 0) : listings;
}

// ── Names of the filters that have no field in the sidebar ───────────────────
const NAMES = {
    sub: 'Vrsta', condition: 'Stanje', beamFrom: 'Širina od (m)', beamTo: 'Širina do (m)', draftTo: 'Ugrez do (m)',
    engineCount: 'Število motorjev', extraEquipment: '', vehicles: '', excludedVehicles: 'Brez',
    ...Object.fromEntries(Object.entries(UNASKED).map(([name, [label]]) => [name, label])),
};
const WORDS = {
    razstavno: 'razstavno / testno', rocni: 'ročni', elektricni: 'električni', rocka: 'ročka', daljinsko: 'daljinsko / volan', powertrim: 'Power Trim',
    dvizna: 'dvižna', klasicno: 'klasično', navijalnojambor: 'navijalno v jambor', navijalnobum: 'navijalno v bum',
    rib_grp: 'trdo (stekloplastika)', zlozljivo: 'zložljivo / zračno', naletna: 'naletna zavora', brez: 'brez zavor',
};
const isYesNo = name => name === 'euVatPaid' || name === 'withTrailer';

/** One value of a filter, as the buyer reads it. */
export function filterValueLabel(name, value) {
    if (name === 'vtype' || name === 'sub') return bodyTypeLabel(value);
    if (name === 'extraEquipment') return t(getEquipmentLabel(value), value);
    if (/(From|To)$/.test(name) && Number(value)) return Number(value).toLocaleString('sl-SI', { useGrouping: 'always' });
    return WORDS[plain(value)] || value;
}

/**
 * Filters in the address that the sidebar cannot show, one entry per chosen value:
 * { name, rest, label, unasked }. `rest` is what stays of the filter without it.
 */
export function extraFilters(params) {
    return Object.keys(NAMES).flatMap(name => {
        const json = /vehicles/i.test(name);
        const values = json ? vehicleList(params, name) : listed(params.get(name));
        return values.map((value, index) => {
            const others = values.filter((_, i) => i !== index);
            const text = json ? [value.make, value.model, value.variant].filter(Boolean).join(' ') : filterValueLabel(name, value);
            return {
                name,
                rest: !others.length ? '' : json ? JSON.stringify(others) : others.join(','),
                label: isYesNo(name) ? NAMES[name] : [NAMES[name], text].filter(Boolean).join(': '),
                unasked: name in UNASKED,
            };
        });
    });
}

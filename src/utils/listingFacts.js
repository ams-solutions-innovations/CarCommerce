// What a listing says about itself, in the reader's language. Listing pages, result
// cards and the comparison show only what the seller entered: an unknown value
// gives '' (or no row) and the page leaves it out.
import { t } from '../core/i18n.js';
import { CONDITIONS, MOTO_DRIVES, ORIGINS, bodyTypeKey, isUnpoweredTrailer } from '../data/listingCategories.js';
import { askingPrice, isBusinessListing, isMarineListing, previousOwnersOf } from '../lib/listingDisplay.js';

const number = value => Number(value).toLocaleString('sl-SI', { useGrouping: 'always', maximumFractionDigits: 2 });
/** False for tyres, parts and gear, which have facts of their own (see itemFacts). */
export const isVehicle = listing => !['part', 'tire', 'oprema'].includes(listing.itemType);

/** Vehicles are compared with vehicles, tyres with tyres. */
export const sameKind = (one, other) => isVehicle(one) ? isVehicle(other) : one.itemType === other.itemType;

// Rows from before the current form.
const OLD_CONDITIONS = { Used: 'Rabljeno', New: 'Novo', new: 'Novo', 'Novo vozilo': 'Novo' };

/** The condition in the form's words. */
export const conditionOf = listing => OLD_CONDITIONS[listing.condition] || listing.condition || (listing.isNew === true ? 'Novo' : '');

export function conditionLabel(listing) {
    const value = conditionOf(listing);
    const key = CONDITIONS.find(([stored]) => stored === value)?.[1];
    return key ? t(key, value) : value;
}

/** The words for a stored answer, from the same [value, key] pairs that the form offers. */
export function choiceLabel(pairs, value) {
    const key = pairs.find(([stored]) => stored === value)?.[1];
    return key ? t(key, value) : value || '';
}
export const originLabel = listing => choiceLabel(ORIGINS, listing.origin);
/** Which wheels a car drives; for a motorcycle, chain, belt or shaft. */
export const driveLabel = listing => choiceLabel(MOTO_DRIVES, listing.motoDrivetrain) || listing.driveType || listing.drivetrain || '';

/** "12 mes., tovarniška"; '' when the seller only said that there is one. */
export const warrantyDetails = listing => [
    Number(listing.warrantyMonths) > 0 && t('cl_warranty_months_short', '{count} mes.').replace('{count}', listing.warrantyMonths),
    listing.factoryWarranty && t('cl_warranty_factory_short', 'tovarniška'),
].filter(Boolean).join(', ');

/** The warranty as one fact; '' when the seller did not state any. */
export const warrantyLabel = listing => listing.warrantyIncluded ? warrantyDetails(listing) || t('cl_val_yes', 'Da') : '';

/** "Šport tourer" for SportniTourer; a type the form does not know stays as stored. */
export function bodyTypeLabel(value) {
    const key = bodyTypeKey(value);
    const text = key ? t(key, value) : String(value || '');
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The company's name on cards. A person's name is shown only on the listing itself. */
export function sellerLabel(listing) {
    if (!isBusinessListing(listing)) return t('private_seller', 'Zasebni prodajalec');
    const named = typeof listing.seller === 'object' ? listing.seller?.name || listing.seller?.companyName : listing.seller;
    return listing.dealerDetails?.companyName || named || listing.contact?.name || t('company', 'Podjetje');
}

/** The seller chooses 1 to 5, where 5 stands for five or more. */
export function ownersLabel(listing) {
    const count = previousOwnersOf(listing);
    if (!count) return '';
    return count >= 5 ? t('cl_owner_5plus', '5 ali več') : t(`cl_owner_${count}`, `${count}. lastnik`);
}

/** "12.900 €", or that the seller tells the price on request. */
export function formatPrice(value, callForPrice) {
    const amount = typeof value === 'number' ? value : parseFloat(String(value).replace(/[^0-9.]/g, ''));
    if (callForPrice || !(amount > 0)) return t('cl_label_call_for_price', 'Cena na vpogled');
    return new Intl.NumberFormat('sl-SI', { useGrouping: 'always', style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(amount);
}

/** "/ kos" for tyres, which are priced by the piece; '' for everything else. */
export const priceUnit = listing => listing.itemType === 'tire' && askingPrice(listing) ? t('ap_per_piece', '/ kos') : '';

/** "Komplet 4×", what the price of several tyres together is called. */
export const setOf = count => t('ap_set_count', 'Komplet {count}×').replace('{count}', count);

const rentalPrices = listing => listing.isRental && listing.rentalPricing || {};

/** The price on cards and at the top of a listing; a rental is priced by the week or day. */
export function priceLabel(listing) {
    const { perWeek, perDay } = rentalPrices(listing);
    if (perWeek) return `${formatPrice(perWeek)} / ${t('navtika_week', 'teden')}`;
    if (perDay) return `${formatPrice(perDay)} / ${t('navtika_day', 'dan')}`;
    return [formatPrice(askingPrice(listing), listing.callForPrice), priceUnit(listing)].filter(Boolean).join(' ');
}

/** [label, value] rows with everything the owner entered about the rental. */
export function rentalFacts(listing) {
    const { perDay, perWeek, deposit, minDays } = rentalPrices(listing);
    return [
        [t('cl_rent_per_day', 'Cena / dan'), perDay && formatPrice(perDay)],
        [t('cl_rent_per_week', 'Cena / teden'), perWeek && formatPrice(perWeek)],
        [t('cl_rent_deposit', 'Varščina'), typeof deposit === 'number' && `${number(deposit)} €`],
        [t('cl_rent_min_days', 'Min. dni'), minDays],
    ].filter(([, value]) => value);
}

/** Kilometres, or operating hours for machines and boats. Trailers have neither. */
export function usageLabel(listing) {
    // Older rows of cars hold 0 in engineHoursUsed, which only boats fill in.
    const hours = listing.engineHours ?? (isMarineListing(listing) ? listing.engineHoursUsed : listing.engineHoursUsed || null);
    if (hours !== null && hours !== undefined && hours !== '') return `${number(hours)} h`;
    if (!isVehicle(listing) || isMarineListing(listing) || listing.category === 'mehanizacija' || isUnpoweredTrailer(listing)) return '';
    const km = listing.mileageKm ?? listing.mileage;
    return typeof km === 'number' ? `${number(km)} km` : km || '';
}

/** "2020-05" → "05/2020" */
export const monthLabel = value => String(value || '').replace(/^(\d{4})-(\d{2})$/, '$2/$1');

/** The price of all the tyres together and the terms the seller ticked next to the price. */
export function priceTerms(listing) {
    const priced = !listing.callForPrice;
    const pieces = priceUnit(listing) ? Number(listing.tireCount) : 0;
    return [
        pieces > 1 && `${setOf(pieces)}: ${formatPrice(askingPrice(listing) * pieces)}`,
        priced && listing.priceNegotiable && t('cl_label_negotiable', 'Cena po dogovoru'),
        priced && listing.priceIsFinal && t('cl_label_final_price', 'Cena je fiksna'),
        priced && listing.priceInclVat && t('cl_label_vat', 'Cena vključuje DDV (za podjetja)'),
        (listing.leaseAvailable || listing.leasingConditions) && t('cl_label_lease', 'Možnost financiranja'),
        listing.warrantyIncluded && [t('cl_label_warranty', 'Vključena garancija / jamstvo'), warrantyDetails(listing)].filter(Boolean).join(': '),
        listing.tradeInAccepted && t('cl_label_trade_in', 'Možnost menjave (staro za novo)'),
    ].filter(Boolean);
}

/** [label, value] rows for a part, tyres or riding gear; none for a vehicle. */
export function itemFacts(listing) {
    if (isVehicle(listing)) return [];
    const fits = listing.vehicleApplication || {};
    const season = { letne: ['gd_season_summer', 'Letne'], zimske: ['gd_season_winter', 'Zimske'], celoletne: ['gd_season_allseason', 'Celoletne'] }[listing.tireSeason];
    return [
        [t('gd_part_type', 'Vrsta dela'), listing.partTypeLabel],
        [t('gd_eq_type', 'Vrsta'), listing.equipmentTypeLabel],
        [t('gd_tire_size', 'Dimenzija'), listing.tireSize],
        [t('gd_season', 'Sezona'), season && t(...season)],
        [t('gd_tire_count', 'Število kosov'), listing.itemType === 'tire' && listing.tireCount],
        [t('gd_tread_depth', 'Globina profila (mm)'), listing.treadDepthMm && number(listing.treadDepthMm)],
        [t('gd_dot_year', 'DOT leto'), listing.dotYear],
        [t('gd_eq_size', 'Velikost'), listing.equipmentSize],
        [t('gd_part_brand', 'Znamka / proizvajalec'), listing.brand],
        [t('gd_oem_number', 'OEM številka'), listing.oemNumber],
        [t('gd_compatibility', 'Združljivost'), [fits.make, fits.model, [fits.yearFrom, fits.yearTo].filter(Boolean).join('–')].filter(Boolean).join(' ')],
    ].filter(([, value]) => value);
}

/** [label, value] rows for the fields that only some vehicle types have (payload, axles, berths …). */
export async function categoryFacts(listing) {
    const entered = Object.entries(listing.specs || {}).filter(([key, value]) => key !== 'towingKg' && value !== null && value !== '');
    if (!entered.length) return [];
    // The definitions are large and most listings do not need them.
    const { DIMENSION_FIELD_DEFS } = await import('../data/categoryFilters.js');
    const fields = Object.values(DIMENSION_FIELD_DEFS);
    return entered.map(([key, value]) => {
        const field = fields.find(({ listingKey }) => listingKey === key);
        if (!field) return null;
        const option = field.options?.find(({ value: stored }) => stored === String(value));
        const text = option ? option.label : `${typeof value === 'number' ? number(value) : value}${field.unit ? ` ${field.unit}` : ''}`;
        // Search asks for "payload from", a listing states the payload.
        return [field.label.replace(/ od$/, ''), text];
    }).filter(Boolean);
}

// The listing form keeps what the seller types, the stored listing keeps numbers
// and flags. Publishing, editing and reopening a listing all translate through
// this file, so a field the form asks for cannot get lost on one of those paths.
// tests/unit/listing-draft.test.js takes every field of emptyDraft() there and back.
import { ALL_EQUIPMENT_VALUES } from '../data/equipment.js';
import { BOAT_FACTS, boatFactsFor, isUnpoweredTrailer } from '../data/listingCategories.js';
import { normalizeBodyType } from '../utils/bodyType.js';
import { vehicleName } from './listingDisplay.js';
import { checkedText } from './validation.js';

/** Value of the form's "not in the list" choices; the seller types the name instead. */
export const NOT_LISTED = '__custom__';

/** Everything the listing form collects, with its starting values. */
export const emptyDraft = () => ({
    currentStep: 0,
    entryType: 'classic',           // 'classic' | 'auction' (dražba)
    // Auction (dražba) setup — AutoHub model
    auctionType: 'live',            // 'silent' | 'prebid' | 'live'
    durationDays: 7,                // 7 (free) | 10 (4,99 €)
    bindingContract: false,         // "Obvezna prodaja" (49,99 €)
    cashAllowed: false,             // gotovinsko plačilo ob prevzemu (samo z obvezno prodajo)
    startPriceEur: '',
    reservePriceEur: '',            // samo pri tihi (silent) dražbi
    sellerContract: null,           // { type:'sign'|'print', signatureData:string|null }
    category: 'avto',
    subcategory: '',
    bodyType: '',
    // Item kind: 'vehicle' (default) | 'part' | 'tire'
    itemType: 'vehicle',
    vehicleCategory: '',
    // Parts
    partGroup: '', partType: '', partTypeLabel: '', oemNumber: '', brand: '',
    vehicleApplication: { make: '', model: '', yearFrom: '', yearTo: '' },
    // Moto equipment (itemType === 'oprema')
    equipmentGroup: '', equipmentType: '', equipmentTypeLabel: '', equipmentSize: '',
    // Tires
    tireSize: '', tireWidth: '', tireAspect: '', tireRim: '',
    tireSeason: '', treadDepthMm: '', dotYear: '', tireCount: '',
    make: '', model: '', variant: '', linija: '', year: '', mileageKm: '', engineHours: '',
    vin: '',
    color: '', colorType: 'solid', doorsCount: '', seatsCount: '',
    condition: 'Rabljeno', firstRegistration: '',
    previousOwnersCount: '',        // '1' … '5', where 5 stands for five or more
    origin: '',                     // country code, see ORIGINS
    fuel: '', hybridType: null, transmission: '', driveType: '', motoDrivetrain: '',
    engineCc: '', engineConfig: '', powerKw: '', co2: '', emissionClass: '',
    fuelL100kmCombined: '', fuelL100kmCity: '', fuelL100kmHighway: '',
    batteryKwh: '', rangeKm: '', batteryHealth: '', consumptionKwh100: '', chargeAcKw: '', chargeDcKw: '', chargeTimeMinutes: '', connectors: [], towingKg: '', trailerCoupling: '', a2Eligible: false,
    // Navtika-specific fields
    engineHoursUsed: '', lengthM: '', beamM: '', draughtM: '',
    hullMaterial: '', engineCount: '1', engineBrand: '', driveSystem: '', maxSpeedKn: '',
    fuelTankL: '', waterTankL: '', cabins: '', berths: '',
    ...Object.fromEntries(BOAT_FACTS.map(fact => [fact.key, fact.check ? false : ''])),
    specs: {},
    equipment: [],
    customEquipment: [],  // [{category, value}] — user-submitted, brand-specific
    _customLinija: '',    // raw text when user picks "+ Dodaj lastno linijo"
    // Navtika custom taxonomy (when not found in plovila JSON)
    _customMake: '',      // free-text brand for navtika
    _customModel: '',     // free-text model for navtika
    _customVrsta: '',     // free-text vessel type when not in category list
    exhaustBrand: '',
    exhaustType: '',
    _exteriorFiles: [],
    _exteriorUrls: [],
    _interiorFiles: [],
    _interiorUrls: [],
    coverIndex: 0,
    description: '',
    priceEur: '', salePriceEur: null, priceNegotiable: false, priceInclVat: false, leaseAvailable: false, callForPrice: false, priceIsFinal: false,
    warrantyIncluded: false, warrantyMonths: '', factoryWarranty: false, tradeInAccepted: false,
    // Sale vs rental (rental = charter on MojaNavtika). Drives rentalPricing.
    listingType: 'sale',
    rentalPricing: { perDay: '', perWeek: '', deposit: '', minDays: '' },
    sellerType: 'private',
    sellerNote: '',
    businessHours: {},
    leasingConditions: '',
    location: { country: '', region: '' },
    contact: { name: '', phone: '', showPhone: false, email: '' },
    promotionTier: 'free',
});

/** A number the seller typed, or null when the field was left blank. */
const stated = value => {
    if (value === '' || value === null || value === undefined) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};
/** The same for fields where zero is not a meaningful answer. */
const positive = value => stated(value) || null;
const typed = value => value === null || value === undefined ? '' : String(value);
const typedUnlessZero = value => Number(value) ? String(value) : '';
const list = value => Array.isArray(value) ? value : [];

/** The title buyers see. The API wants at least ten characters, so short names get context. */
export function listingTitle(draft) {
    const itemType = draft.itemType || 'vehicle';
    let title = itemType === 'tire'
        ? `${draft.brand || ''} ${draft.tireSize || ''}`.trim() || 'Pnevmatike'
        : itemType === 'part'
            ? `${draft.brand || ''} ${draft.partTypeLabel || draft.partType || ''}`.trim() || 'Avtodel'
            : itemType === 'oprema'
                ? `${draft.brand || ''} ${draft.equipmentTypeLabel || draft.equipmentType || ''}`.trim() || 'Moto oprema'
                : vehicleName(draft);

    // Short real model names (e.g. VW ID.3) need context, not arbitrary padding.
    if (title.length < 10 && draft.year) title += ' ' + draft.year;
    if (title.length < 10) title += ' · ' + (draft.category || draft.vehicleCategory || itemType);
    return title;
}

export const BOAT_CATEGORIES = ['colni', 'jadrnice', 'gumenjaki', 'jet-ski', 'izvenkrmni-motorji'];
const FIELD_NAMES = {
    priceEur: 'cena', make: 'znamka', model: 'model', fuel: 'gorivo ali pogon', lengthM: 'dolžina',
    partType: 'vrsta dela', tireSize: 'dimenzija', tireSeason: 'sezona', equipmentType: 'vrsta opreme', vehicleCategory: 'vrsta vozila',
};

function textProblem(value, min, max, name) {
    try {
        checkedText(value, min, max, name);
        return '';
    } catch {
        const { length } = String(value ?? '').trim();
        return length < min || length > max ? `${name} mora imeti od ${min} do ${max} znakov.` : `${name} vsebuje nedovoljene znake (emoji ali oznake HTML).`;
    }
}

/** Everything the server would refuse in a draft, in words for the seller. Empty when it can be published. */
export function draftProblems(draft) {
    const itemType = draft.itemType || 'vehicle';
    const required = {
        vehicle: !BOAT_CATEGORIES.includes(draft.category) ? ['priceEur', 'make', 'model', ...(isUnpoweredTrailer(draft) ? [] : ['fuel'])]
            : draft.category === 'izvenkrmni-motorji' ? ['priceEur', 'make', 'fuel'] : ['priceEur', 'make', 'fuel', 'lengthM'],
        part: ['priceEur', 'partType', 'vehicleCategory'],
        tire: ['priceEur', 'tireSize', 'tireSeason', 'vehicleCategory'],
        oprema: ['priceEur', 'equipmentType', 'vehicleCategory'],
    };
    const missing = (required[itemType] || required.vehicle)
        .filter(key => key === 'priceEur' ? !(Number(draft.priceEur) > 0 || draft.callForPrice) : !draft[key]);
    const phone = draft.contact?.phone || '';
    const phoneNeeded = draft.contact?.showPhone && !(/^\+?[0-9 ()/-]+$/.test(phone) && /^\d{7,15}$/.test(phone.replace(/\D/g, '')));
    return [
        missing.length ? `Manjkajo obvezni podatki: ${missing.map(key => FIELD_NAMES[key]).join(', ')}.` : '',
        textProblem(listingTitle(draft), 10, 120, 'Naslov'),
        textProblem(draft.description, 30, 5000, 'Opis'),
        phoneNeeded ? 'Telefonska številka mora imeti od 7 do 15 števk.' : '',
    ].filter(Boolean);
}

/** What the API receives for a draft; a new and an edited listing are described the same way. */
export function listingBody(draft, images, sellerName) {
    const details = listingDetails(draft, { sellerName });
    return {
        title: listingTitle(draft),
        description: draft.description || '',
        brand: draft.make || draft.brand || undefined,
        model: draft.model || undefined,
        year: Number(draft.year) || (details.itemType === 'vehicle' ? new Date().getFullYear() : undefined),
        price: details.priceEur,
        images: [...images.exterior, ...images.interior],
        data: { ...details, images },
    };
}

/** Form → stored listing details (the `data` column). Photos are added by listingBody(). */
export function listingDetails(draft, { sellerName = '' } = {}) {
    const itemType = draft.itemType || 'vehicle';
    const isAuction = draft.entryType === 'auction';
    const isRental = draft.listingType === 'rental';
    const consumption = positive(draft.fuelL100kmCombined);
    const customLine = (draft._customLinija || '').trim();
    return {
        itemType,
        vin: draft.vin || '',
        vehicleCategory: draft.vehicleCategory || (itemType === 'vehicle' ? (draft.category || 'avto') : ''),
        category: itemType === 'vehicle' ? (draft.category || 'avto') : (draft.vehicleCategory || 'avto'),
        subcategory: draft.subcategory || '',
        bodyType: draft.bodyType || draft.subcategory || '',
        listingType: isRental ? 'rental' : 'sale',
        isRental,
        rentalPricing: isRental ? {
            perDay: positive(draft.rentalPricing?.perDay),
            perWeek: positive(draft.rentalPricing?.perWeek),
            deposit: stated(draft.rentalPricing?.deposit),
            minDays: positive(draft.rentalPricing?.minDays),
        } : null,
        entryType: draft.entryType || 'classic',
        make: draft.make || '',
        model: draft.model || '',
        variant: draft.variant || '',
        // Pages and filters read one name, whether it was chosen or typed.
        linija: customLine || (draft.linija === NOT_LISTED ? '' : draft.linija) || '',
        mileageKm: Number(draft.mileageKm) || 0,
        color: draft.color || '',
        colorType: draft.colorType || 'solid',
        doorsCount: Number(draft.doorsCount) || 0,
        seatsCount: Number(draft.seatsCount) || 0,
        condition: draft.condition || 'Rabljeno',
        firstRegistration: draft.firstRegistration || '',
        // Drafts saved before 24 December 2026 hold '1st owner' … '5 or more'.
        previousOwnersCount: positive(Number.parseInt(draft.previousOwnersCount, 10)),
        origin: draft.origin || '',
        customMake: draft._customMake ? draft._customMake.trim() : null,
        customModel: draft._customModel ? draft._customModel.trim() : null,
        customVrsta: draft._customVrsta ? draft._customVrsta.trim() : null,
        customLinija: customLine || null,
        engineHours: stated(draft.engineHours),
        engineHoursUsed: stated(draft.engineHoursUsed),
        specs: draft.specs && typeof draft.specs === 'object' && Object.keys(draft.specs).length ? draft.specs : null,
        lengthM: positive(draft.lengthM),
        beamM: positive(draft.beamM),
        draughtM: positive(draft.draughtM),
        hullMaterial: draft.hullMaterial || '',
        engineCount: positive(draft.engineCount),
        driveSystem: draft.driveSystem || '',
        engineBrand: draft.engineBrand || '',
        maxSpeedKn: positive(draft.maxSpeedKn),
        fuelTankL: positive(draft.fuelTankL),
        waterTankL: positive(draft.waterTankL),
        cabins: stated(draft.cabins),
        berths: stated(draft.berths),
        // Only what this type of vessel is asked; an emptied answer has to be stored as empty.
        ...Object.fromEntries(boatFactsFor(draft.category).map(fact => [fact.key,
            fact.check ? draft[fact.key] === true : fact.number ? positive(draft[fact.key]) : draft[fact.key] || ''])),
        fuel: draft.fuel || '',
        hybridType: draft.hybridType || null,
        transmission: draft.transmission || '',
        driveType: draft.driveType || '',
        motoDrivetrain: draft.motoDrivetrain || '',
        engineCc: Number(draft.engineCc) || 0,
        engineConfig: draft.engineConfig || '',
        powerKw: Number(draft.powerKw) || 0,
        co2: Number(draft.co2) || 0,
        emissionClass: draft.emissionClass || '',
        // Pages read either name; editing must not leave the old value under the other one.
        fuelL100km: consumption,
        fuelL100kmCombined: consumption,
        fuelL100kmCity: positive(draft.fuelL100kmCity),
        fuelL100kmHighway: positive(draft.fuelL100kmHighway),
        batteryKwh: positive(draft.batteryKwh),
        rangeKm: positive(draft.rangeKm),
        batteryHealth: positive(draft.batteryHealth),
        consumptionKwh100: positive(draft.consumptionKwh100),
        chargeAcKw: positive(draft.chargeAcKw),
        chargeDcKw: positive(draft.chargeDcKw),
        chargeTimeMinutes: positive(draft.chargeTimeMinutes),
        connectors: list(draft.connectors),
        connector: list(draft.connectors)[0] || null,
        towingKg: positive(draft.towingKg),
        trailerCoupling: draft.trailerCoupling || '',
        a2Eligible: draft.a2Eligible === true,
        partGroup: draft.partGroup || '',
        partType: draft.partType || '',
        partTypeLabel: draft.partTypeLabel || '',
        oemNumber: draft.oemNumber || '',
        brand: draft.brand || '',
        vehicleApplication: draft.vehicleApplication ? {
            make: draft.vehicleApplication.make || '',
            model: draft.vehicleApplication.model || '',
            yearFrom: draft.vehicleApplication.yearFrom || null,
            yearTo: draft.vehicleApplication.yearTo || null,
        } : null,
        equipmentGroup: draft.equipmentGroup || '',
        equipmentType: draft.equipmentType || '',
        equipmentTypeLabel: draft.equipmentTypeLabel || '',
        equipmentSize: draft.equipmentSize || '',
        tireSize: draft.tireSize || '',
        tireWidth: positive(draft.tireWidth),
        tireAspect: positive(draft.tireAspect),
        tireRim: positive(draft.tireRim),
        tireSeason: draft.tireSeason || '',
        treadDepthMm: positive(draft.treadDepthMm),
        dotYear: draft.dotYear || '',
        tireCount: positive(draft.tireCount),
        equipment: list(draft.equipment).filter(value => value && ALL_EQUIPMENT_VALUES.includes(value)),
        customEquipment: list(draft.customEquipment).filter(item => item && item.value && item.category),
        exhaustBrand: draft.exhaustBrand || null,
        exhaustType: draft.exhaustType || null,
        coverIndex: draft.coverIndex || 0,
        priceEur: isAuction
            ? (Number(draft.startPriceEur) || Number(draft.priceEur) || 0)
            : (Number(draft.priceEur) || 0),
        salePriceEur: positive(draft.salePriceEur),
        callForPrice: draft.callForPrice || false,
        priceNegotiable: draft.priceNegotiable || false,
        priceIsFinal: draft.priceIsFinal || false,
        priceInclVat: draft.priceInclVat || false,
        leaseAvailable: draft.leaseAvailable || false,
        leasingConditions: draft.leasingConditions || '',
        warrantyIncluded: draft.warrantyIncluded || false,
        warrantyMonths: draft.warrantyIncluded ? positive(draft.warrantyMonths) : null,
        factoryWarranty: Boolean(draft.warrantyIncluded && draft.factoryWarranty),
        tradeInAccepted: draft.tradeInAccepted || false,
        sellerType: draft.sellerType || 'private',
        sellerNote: draft.sellerNote || '',
        businessHours: draft.businessHours && Object.keys(draft.businessHours).length ? draft.businessHours : null,
        location: {
            country: draft.location?.country || '',
            region: draft.location?.region || '',
            ...(draft.location?.city?.trim() ? { city: draft.location.city.trim() } : {}),
            lat: draft.location?.lat || null,
            lng: draft.location?.lng || null,
        },
        contact: {
            name: draft.contact?.name || sellerName,
            // An auction's phone is stored privately and given to the winner after the sale.
            ...(draft.contact?.showPhone === true || (isAuction && draft.contact?.phone) ? { phone: draft.contact.phone } : {}),
            showPhone: draft.contact?.showPhone === true,
            showEmail: false,
        },
        // Legacy compat fields
        mileage: Number(draft.mileageKm) || 0,
        power: Number(draft.powerKw) || 0,
    };
}

// The car form calls petrol "Petrol", the boat form "Bencin".
const formFuel = listing => listing.fuel === 'Bencin' && listing.platform !== 'navtika' ? 'Petrol' : listing.fuel || '';

/** Stored listing → form, for editing. Only what the form can change is returned. */
export function draftFromListing(listing) {
    const l = listing || {};
    const vehicle = (l.itemType || 'vehicle') === 'vehicle';
    return {
        entryType: l.entryType || 'classic',
        itemType: l.itemType || 'vehicle',
        category: l.category || 'avto',
        subcategory: l.subcategory || '',
        bodyType: normalizeBodyType(l.bodyType),
        // The seller chose it; the catalogue must not replace it when the form opens.
        _bodyTypeManual: Boolean(l.bodyType),
        vehicleCategory: l.vehicleCategory || '',
        // Vehicle basics
        // A part's brand is stored in the same column as a vehicle's make.
        make: vehicle ? l.make || '' : '',
        model: l.model || '',
        variant: l.variant || '',
        vin: l.vin || '',
        linija: l.customLinija || l.linija === NOT_LISTED ? '' : l.linija || '',
        _customLinija: l.customLinija || '',
        _customMake: l.customMake || '',
        _customModel: l.customModel || '',
        _customVrsta: l.customVrsta || '',
        year: typedUnlessZero(l.year),
        mileageKm: typed(l.mileageKm ?? l.mileage),
        engineHours: typed(l.engineHours),
        color: l.color || '',
        colorType: l.colorType || 'solid',
        doorsCount: typedUnlessZero(l.doorsCount),
        seatsCount: typedUnlessZero(l.seatsCount),
        condition: l.condition === 'Used' ? 'Rabljeno' : l.condition || 'Rabljeno',
        firstRegistration: l.firstRegistration || '',
        previousOwnersCount: typedUnlessZero(l.previousOwnersCount),
        origin: l.origin || '',
        // Drivetrain
        fuel: formFuel(l),
        hybridType: l.hybridType || null,
        transmission: l.transmission || '',
        driveType: l.driveType || '',
        motoDrivetrain: l.motoDrivetrain || '',
        engineCc: typedUnlessZero(l.engineCc),
        engineConfig: l.engineConfig || '',
        powerKw: typedUnlessZero(l.powerKw),
        co2: typedUnlessZero(l.co2),
        emissionClass: l.emissionClass || '',
        fuelL100kmCombined: typedUnlessZero(l.fuelL100kmCombined || l.fuelL100km),
        fuelL100kmCity: typedUnlessZero(l.fuelL100kmCity),
        fuelL100kmHighway: typedUnlessZero(l.fuelL100kmHighway),
        batteryKwh: typedUnlessZero(l.batteryKwh),
        rangeKm: typedUnlessZero(l.rangeKm),
        batteryHealth: typedUnlessZero(l.batteryHealth),
        consumptionKwh100: typedUnlessZero(l.consumptionKwh100),
        chargeAcKw: typedUnlessZero(l.chargeAcKw),
        chargeDcKw: typedUnlessZero(l.chargeDcKw),
        chargeTimeMinutes: typedUnlessZero(l.chargeTimeMinutes),
        connectors: Array.isArray(l.connectors) ? l.connectors : String(l.connector || '').split(',').map(v => v.trim()).filter(Boolean),
        towingKg: typedUnlessZero(l.towingKg),
        trailerCoupling: l.trailerCoupling || '',
        a2Eligible: l.a2Eligible === true,
        // Navtika
        engineHoursUsed: typed(l.engineHoursUsed),
        lengthM: typedUnlessZero(l.lengthM),
        beamM: typedUnlessZero(l.beamM),
        draughtM: typedUnlessZero(l.draughtM),
        hullMaterial: l.hullMaterial || '',
        engineCount: typedUnlessZero(l.engineCount) || '1',
        engineBrand: l.engineBrand || '',
        driveSystem: l.driveSystem || '',
        maxSpeedKn: typedUnlessZero(l.maxSpeedKn),
        fuelTankL: typedUnlessZero(l.fuelTankL),
        waterTankL: typedUnlessZero(l.waterTankL),
        cabins: typed(l.cabins),
        berths: typed(l.berths),
        ...Object.fromEntries(BOAT_FACTS.map(fact => [fact.key, fact.check ? l[fact.key] === true : typed(l[fact.key])])),
        // Parts
        partGroup: l.partGroup || '',
        partType: l.partType || '',
        partTypeLabel: l.partTypeLabel || '',
        oemNumber: l.oemNumber || '',
        brand: vehicle ? '' : l.brand || '',
        vehicleApplication: {
            make: l.vehicleApplication?.make || '', model: l.vehicleApplication?.model || '',
            yearFrom: l.vehicleApplication?.yearFrom || '', yearTo: l.vehicleApplication?.yearTo || '',
        },
        equipmentGroup: l.equipmentGroup || '',
        equipmentType: l.equipmentType || '',
        equipmentTypeLabel: l.equipmentTypeLabel || '',
        equipmentSize: l.equipmentSize || '',
        // Tires
        tireSize: l.tireSize || '',
        tireWidth: typedUnlessZero(l.tireWidth),
        tireAspect: typedUnlessZero(l.tireAspect),
        tireRim: typedUnlessZero(l.tireRim),
        tireSeason: l.tireSeason || '',
        treadDepthMm: typedUnlessZero(l.treadDepthMm),
        dotYear: typed(l.dotYear),
        tireCount: typedUnlessZero(l.tireCount),
        // Equipment & category specs
        specs: { ...(l.specs || {}) },
        equipment: list(l.equipment),
        customEquipment: list(l.customEquipment),
        exhaustBrand: l.exhaustBrand || '',
        exhaustType: l.exhaustType || '',
        // Media — keep existing image URLs, no files (user must re-upload to change)
        _exteriorFiles: [],
        _exteriorUrls: [...list(l.images?.exterior)],
        _interiorFiles: [],
        _interiorUrls: [...list(l.images?.interior)],
        coverIndex: l.coverIndex || 0,
        description: l.description || '',
        // Price
        priceEur: typedUnlessZero(l.priceEur || l.price),
        salePriceEur: typedUnlessZero(l.salePriceEur) || null,
        priceNegotiable: l.priceNegotiable || false,
        priceInclVat: l.priceInclVat || false,
        leaseAvailable: l.leaseAvailable || false,
        leasingConditions: l.leasingConditions || '',
        callForPrice: l.callForPrice || false,
        priceIsFinal: l.priceIsFinal || false,
        warrantyIncluded: l.warrantyIncluded || false,
        warrantyMonths: typedUnlessZero(l.warrantyMonths),
        factoryWarranty: l.factoryWarranty === true,
        tradeInAccepted: l.tradeInAccepted || false,
        listingType: l.listingType || (l.isRental ? 'rental' : 'sale'),
        rentalPricing: {
            perDay: typedUnlessZero(l.rentalPricing?.perDay), perWeek: typedUnlessZero(l.rentalPricing?.perWeek),
            deposit: typed(l.rentalPricing?.deposit), minDays: typedUnlessZero(l.rentalPricing?.minDays),
        },
        // Seller
        sellerType: l.sellerType || 'private',
        sellerNote: l.sellerNote || '',
        businessHours: l.businessHours || {},
        location: { ...(l.location || {}), country: l.location?.country || '', region: l.location?.region || '' },
        contact: { name: l.contact?.name || '', phone: l.contact?.phone || '', showPhone: l.contact?.showPhone === true, email: '' },
        // Promotion — keep existing tier but don't change it via the wizard
        promotionTier: l.promotion?.tier || 'free',
    };
}

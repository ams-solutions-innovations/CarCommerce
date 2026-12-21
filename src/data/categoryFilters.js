// ═══════════════════════════════════════════════════════════════════════════════
// Category filter schema — Carcommerce & MojaNavtika
//
// Single source of truth for EVERY vehicle category, subcategory, and body type:
//   - which sections & sub-fields are visible (no cruise control on trailers!)
//   - odometer unit (km | hours | km_or_hours | km_and_hours | none)
//   - year label (1. registracija vs Leto izdelave)
//   - allowed fuels, engine configs, condition options, warranty toggles
//   - category-specific dimension, weight, capacity, and technical filters
//   - matching equipment category list (equipment.js)
//
// Consumed by: advanced-search.js, advancedSearchFilters.js, oglasi.js,
//              advanced-search.navtika.js, advanced-search-rental.js,
//              create-listing.js.
// ═══════════════════════════════════════════════════════════════════════════════

import { COMMERCIAL_FUEL_MAP } from './searchRelevance.js';

// ── Engine configurations ─────────────────────────────────────────────────────
export const AVTO_ENGINE_CONFIGS = new Set([
    'V-Engine', 'Inline', 'Boxer', 'W-Engine', 'Rotary', 'Electric',
    'I3', 'I4', 'I5', 'I6', 'R3', 'R4', 'R5', 'R6',
    'Boxer-4', 'Boxer-6', 'V6', 'V8', 'V10', 'V12', 'W12', 'W16',
]);

// Leisure motorized vehicles (avtodom / bivalni kombi): inline + V6/V8 + electric
// (includes both legacy I* codes and redesigned Inline/R*/V-Engine parent+child values).
export const LEISURE_ENGINE_CONFIGS = new Set([
    'Inline', 'V-Engine', 'Electric',
    'I3', 'I4', 'I5', 'I6', 'R3', 'R4', 'R5', 'R6', 'V6', 'V8', 'V10',
]);

export const LEISURE_FUELS = new Set([
    'Dizel', 'Petrol', 'Elektrika', 'Hibrid', 'LPG', 'CNG',
]);

// Leisure body types with their own engine (towed caravans, mobile homes, and
// tent trailers have NO engine, NO odometer, NO airbags, NO cruise control).
export const LEISURE_MOTORIZED = ['Avtodom', 'SnemljivBivalnik'];

// ── Commercial vrsta → default odometer unit ──────────────────────────────────
export const COMMERCIAL_ODOMETER = {
    Dostavna:         'km',
    Tovorna:          'km',
    TovornePrikolice: 'none',
    Avtobus:          'km',
    Gradbena:         'hours',
    Kmetijska:        'hours',
    Gozdarska:        'hours',
    Komunalna:        'km_and_hours',
    Vilicarji:        'hours',
    Interventna:      'km',
    Letaliska:        'hours',
    Kamnolom:         'hours',
    Zimska:           'hours',
};

// ── Sub-type classification sets (for mixed vrste & moto groups) ──────────────
export const MOTO_OFFROAD_TRACK_TYPES = new Set(['Cross', 'Motokros', 'Trial', 'Minimoto']);
export const MOTO_SCOOTER_TYPES = new Set(['Skuter', 'Moped']);
export const MOTO_ELECTRIC_TYPES = new Set(['EVozila', 'EMoto', 'EMoped', 'ESkiro', 'EKolo']);

export const COMMERCIAL_CARGO_TRICYCLE = new Set(['Kargo tricikel (Zadnja milja)']);
export const COMMERCIAL_PORT_MACHINES = new Set([
    'Terminalni traktor',
    'Portalni dvigalni prenašalec (Straddle Carrier)',
    'Samovozni modularni transporter',
    'Pristaniški AGV',
]);
export const COMMERCIAL_REEFER_TRAILERS = new Set([
    'Prikolica (Hladilna)',
    'Polprikolica hlajena (reefer)',
]);
export const COMMERCIAL_ROAD_CONSTRUCTION = new Set([
    'Tovornjak mešalec betona',
    'Tovornjak z betonsko črpalko',
    'Avtodvigalo (Mobile Crane)',
    'Avtokošara (Aerial Work Platform)',
]);
export const COMMERCIAL_AGRI_TRAILERS = new Set([
    'Traktorska prikolica',
    'Traktorska prikolica (kiper)',
    'Traktorska prikolica (razsuti tovor)',
    'Traktorska prikolica (za bale)',
]);
export const COMMERCIAL_AGRI_IMPLEMENTS = new Set([
    'Kosilnica', 'Mulčar', 'Plug', 'Brane', 'Freza', 'Predsetvenik', 'Sejalnica',
    'Sadilna tehnika', 'Škropilnica', 'Dognojevalec', 'Trosilec', 'Cisterna',
    'Cisterna za prevoz', 'Balirka', 'Ovijalka za bale', 'Obračalnik', 'Zgrabljalnik',
    'Samonakladalka', 'Nakladalec', 'Nosilec', 'Izkopalnik', 'Izkopalnik/Okopalnik',
    'Česalnik', 'Mešalnica krmil', 'Odjemalec silaže', 'Šrotar', 'Cepilnik/Drobilnik',
    'Stroj za sortiranje krompirja', 'Stroj za kompostiranje',
    'Stroj za vinograd (trsna košilnica)', 'Stroj za vinograd (trsna kosilnica)',
    'Traktorski plato',
]);
export const COMMERCIAL_FORESTRY_IMPLEMENTS = new Set([
    'Gozdarski vitel', 'Dvigalo', 'Drobilec', 'Stroj za sekance',
]);
export const COMMERCIAL_FORESTRY_CHIPPERS = new Set(['Drobilec', 'Stroj za sekance']);
export const COMMERCIAL_MUNICIPAL_IMPLEMENTS = new Set(['Snežni plug (za Unimog)']);
export const COMMERCIAL_WINTER_IMPLEMENTS = new Set(['Posipalec soli (samostojni)']);

// ═══════════════════════════════════════════════════════════════════════════════
// Dimension, weight, capacity & technical spec field catalog
// Used by: advanced-search rendering, advancedSearchFilters matching,
//          oglasi active filter chips, and create-listing spec inputs.
// ═══════════════════════════════════════════════════════════════════════════════
export const DIMENSION_FIELD_DEFS = {
    // ── Weights & loads ──
    gvwKg: {
        id: 'gvwKg', type: 'range', label: 'Največja dovoljena masa (NDM)',
        shortLabel: 'NDM', icon: '#i-gauge', unit: 'kg',
        paramFrom: 'gvwFrom', paramTo: 'gvwTo', listingKey: 'gvwKg',
        placeholderFrom: 'npr. 750', placeholderTo: 'npr. 3500', step: 50,
        presets: [
            { label: 'do 750 kg (lahka)', from: '', to: '750' },
            { label: 'do 3.500 kg (B izpit)', from: '', to: '3500' },
            { label: 'nad 3.500 kg (C)', from: '3501', to: '' },
        ],
    },
    payloadKg: {
        id: 'payloadKg', type: 'range', label: 'Nosilnost (koristni tovor)',
        shortLabel: 'Nosilnost', icon: '#i-sliders', unit: 'kg',
        paramFrom: 'payloadFrom', paramTo: 'payloadTo', listingKey: 'payloadKg',
        placeholderFrom: 'npr. 500', placeholderTo: 'Brez omejitve', step: 50,
    },
    curbWeightKg: {
        id: 'curbWeightKg', type: 'range', label: 'Lastna masa',
        shortLabel: 'Masa', icon: '#i-gauge', unit: 'kg',
        paramFrom: 'weightFrom', paramTo: 'weightTo', listingKey: 'curbWeightKg',
        placeholderFrom: '0', placeholderTo: 'npr. 1500', step: 10,
    },
    workingWeightT: {
        id: 'workingWeightT', type: 'range', label: 'Delovna teža',
        shortLabel: 'Delovna teža', icon: '#i-gauge', unit: 't',
        paramFrom: 'workingWeightFrom', paramTo: 'workingWeightTo', listingKey: 'workingWeightT',
        placeholderFrom: 'npr. 1.5', placeholderTo: 'npr. 25', step: 0.1,
    },
    towingKg: {
        id: 'towingKg', type: 'min', label: 'Vlečna zmogljivost od',
        shortLabel: 'Vleka od', icon: '#i-sliders', unit: 'kg',
        param: 'towingKgFrom', listingKey: 'towingKg',
        placeholder: 'npr. 1500', step: 50,
    },

    // ── Physical dimensions ──
    lengthM: {
        id: 'lengthM', type: 'range', label: 'Dolžina',
        shortLabel: 'Dolžina', icon: '#i-sliders', unit: 'm',
        paramFrom: 'lengthFrom', paramTo: 'lengthTo', listingKey: 'lengthM',
        placeholderFrom: 'npr. 3.0', placeholderTo: 'npr. 13.6', step: 0.1,
    },
    widthM: {
        id: 'widthM', type: 'range', label: 'Širina',
        shortLabel: 'Širina', icon: '#i-sliders', unit: 'm',
        paramFrom: 'widthFrom', paramTo: 'widthTo', listingKey: 'widthM',
        placeholderFrom: 'npr. 1.5', placeholderTo: 'npr. 2.55', step: 0.05,
    },
    heightM: {
        id: 'heightM', type: 'range', label: 'Višina',
        shortLabel: 'Višina', icon: '#i-sliders', unit: 'm',
        paramFrom: 'heightFrom', paramTo: 'heightTo', listingKey: 'heightM',
        placeholderFrom: 'npr. 1.8', placeholderTo: 'npr. 4.0', step: 0.1,
    },
    areaM2: {
        id: 'areaM2', type: 'range', label: 'Površina',
        shortLabel: 'Površina', icon: '#i-sliders', unit: 'm²',
        paramFrom: 'areaFrom', paramTo: 'areaTo', listingKey: 'areaM2',
        placeholderFrom: 'npr. 24', placeholderTo: 'npr. 50', step: 1,
    },
    cargoVolumeM3: {
        id: 'cargoVolumeM3', type: 'range', label: 'Prostornina tovornega prostora / nadgradnje',
        shortLabel: 'Volumen', icon: '#i-sliders', unit: 'm³',
        paramFrom: 'cargoVolumeFrom', paramTo: 'cargoVolumeTo', listingKey: 'cargoVolumeM3',
        placeholderFrom: 'npr. 6', placeholderTo: 'Brez omejitve', step: 0.5,
    },
    tankVolumeL: {
        id: 'tankVolumeL', type: 'range', label: 'Prostornina rezervoarja / cisterne',
        shortLabel: 'Cisterna', icon: '#i-droplet', unit: 'L',
        paramFrom: 'tankVolumeFrom', paramTo: 'tankVolumeTo', listingKey: 'tankVolumeL',
        placeholderFrom: 'npr. 500', placeholderTo: 'Brez omejitve', step: 50,
    },
    euroPallets: {
        id: 'euroPallets', type: 'min', label: 'Število evropalet od',
        shortLabel: 'Evropalete od', icon: '#i-sliders', unit: 'palet',
        param: 'euroPalletsFrom', listingKey: 'euroPallets',
        placeholder: 'npr. 4', step: 1,
    },

    // ── Vans / Trucks / Trailers ──
    vanLengthClass: {
        id: 'vanLengthClass', type: 'chips', label: 'Dolžina furgona (L)',
        shortLabel: 'Dolžina', icon: '#nv-truck', param: 'vanLengthClass', listingKey: 'vanLengthClass',
        options: [
            { value: 'L1', label: 'L1 (kratki)' },
            { value: 'L2', label: 'L2 (srednji)' },
            { value: 'L3', label: 'L3 (dolgi)' },
            { value: 'L4', label: 'L4 (ekstra dolgi)' },
        ],
    },
    vanHeightClass: {
        id: 'vanHeightClass', type: 'chips', label: 'Višina furgona (H)',
        shortLabel: 'Višina', icon: '#nv-truck', param: 'vanHeightClass', listingKey: 'vanHeightClass',
        options: [
            { value: 'H1', label: 'H1 (nizki)' },
            { value: 'H2', label: 'H2 (srednji)' },
            { value: 'H3', label: 'H3 (visoki)' },
        ],
    },
    cargoDoors: {
        id: 'cargoDoors', type: 'chips', label: 'Tovorna vrata',
        shortLabel: 'Tovorna vrata', icon: '#nv-truck', param: 'cargoDoors', listingKey: 'cargoDoors',
        options: [
            { value: 'StranskaDrsna1', label: '1× stranska drsna' },
            { value: 'StranskaDrsna2', label: '2× stranska drsna' },
            { value: 'ZadnjaKrilna', label: 'Zadnja krilna vrata' },
            { value: 'DviznaVrata', label: 'Dvižna vrata / rolo' },
        ],
    },
    trailerCouplingClass: {
        id: 'trailerCouplingClass', type: 'chips', label: 'Razred / tip priklopa',
        shortLabel: 'Tip priklopa', icon: '#i-gear', param: 'trailerCouplingClass', listingKey: 'trailerCouplingClass',
        options: [
            { value: 'Lahka750', label: 'Lahka (do 750 kg)' },
            { value: 'Avto3500', label: 'Avtomobilska (751–3.500 kg)' },
            { value: 'TovornaOko', label: 'Tovorna prikolica (priklopno oko)' },
            { value: 'Polprikolica', label: 'Polprikolica (sedlo / kingpin)' },
        ],
    },
    axles: {
        id: 'axles', type: 'chips', label: 'Število osi',
        shortLabel: 'Osi', icon: '#i-gear', param: 'axles', listingKey: 'axles',
        options: [
            { value: '1', label: '1 os' },
            { value: '2', label: '2 osi' },
            { value: '3', label: '3 osi' },
            { value: '4+', label: '4+ osi' },
        ],
    },
    axleConfig: {
        id: 'axleConfig', type: 'chips', label: 'Konfiguracija osi / pogona',
        shortLabel: 'Osna konf.', icon: '#i-gear', param: 'axleConfig', listingKey: 'axleConfig',
        options: [
            { value: '4x2', label: '4×2' },
            { value: '4x4', label: '4×4' },
            { value: '6x2', label: '6×2' },
            { value: '6x4', label: '6×4' },
            { value: '6x6', label: '6×6' },
            { value: '8x4', label: '8×4' },
            { value: '8x6', label: '8×6' },
            { value: '8x8', label: '8×8' },
            { value: 'Gosenice', label: 'Gosenice' },
        ],
    },
    brakeType: {
        id: 'brakeType', type: 'chips', label: 'Zavorni sistem',
        shortLabel: 'Zavore', icon: '#i-shield', param: 'brakeType', listingKey: 'brakeType',
        options: [
            { value: 'Brez', label: 'Brez zavor' },
            { value: 'Naletna', label: 'Naletna zavora' },
            { value: 'Hidravlicne', label: 'Hidravlične zavore' },
            { value: 'Zracne', label: 'Zračne zavore (ABS / EBS)' },
            { value: 'Disk', label: 'Disk zavore' },
            { value: 'Bobnaste', label: 'Bobnaste zavore' },
        ],
    },
    suspensionType: {
        id: 'suspensionType', type: 'chips', label: 'Vzmetenje',
        shortLabel: 'Vzmetenje', icon: '#i-sliders', param: 'suspensionType', listingKey: 'suspensionType',
        options: [
            { value: 'Zracno', label: 'Zračno vzmetenje' },
            { value: 'Listnato', label: 'Listnato vzmetenje' },
            { value: 'ListnatoZracno', label: 'Listnato–zračno' },
            { value: 'Torzijska', label: 'Torzijska os' },
        ],
    },
    truckCabType: {
        id: 'truckCabType', type: 'chips', label: 'Tip kabine',
        shortLabel: 'Kabina', icon: '#nv-truck', param: 'truckCabType', listingKey: 'truckCabType',
        options: [
            { value: 'Dnevna', label: 'Dnevna (kratka)' },
            { value: 'Spalna1', label: 'Spalna (1 ležišče)' },
            { value: 'Spalna2', label: 'Visoka spalna (2 ležišči)' },
            { value: 'Dvojna', label: 'Dvojna kabina (posadka)' },
        ],
    },
    tipperType: {
        id: 'tipperType', type: 'chips', label: 'Kiper / prekucnik',
        shortLabel: 'Kiper', icon: '#nv-truck', param: 'tipperType', listingKey: 'tipperType',
        options: [
            { value: '1stranski', label: '1-stranski (nazaj)' },
            { value: '3stranski', label: '3-stranski kiper' },
            { value: 'Brez', label: 'Brez kiperja' },
        ],
    },
    reeferHoursMax: {
        id: 'reeferHoursMax', type: 'max', label: 'Ure hladilnega agregata do',
        shortLabel: 'Ure agregata do', icon: '#i-clock', unit: 'h',
        param: 'reeferHoursTo', listingKey: 'reeferHours',
        placeholder: 'npr. 5000', step: 100,
    },

    // ── Buses ──
    standingCapacityFrom: {
        id: 'standingCapacityFrom', type: 'min', label: 'Število stojišč od',
        shortLabel: 'Stojišča od', icon: '#i-sliders', unit: '',
        param: 'standingFrom', listingKey: 'standingCapacity',
        placeholder: 'npr. 20', step: 5,
    },
    busFeatures: {
        id: 'busFeatures', type: 'chips', label: 'Dostopnost in razred avtobusa',
        shortLabel: 'Avtobus', icon: '#i-info', param: 'busAccess', listingKey: 'busAccess',
        options: [
            { value: 'LowFloor', label: 'Nizkopodni (Low-floor)' },
            { value: 'Wheelchair', label: 'Klančina / dvigalo za invalide' },
            { value: '3Star', label: '3★ turistični' },
            { value: '4Star', label: '4★ turistični' },
            { value: '5Star', label: '5★ luksuzni' },
        ],
    },

    // ── Machinery: Construction / Forklifts / Agriculture / Forestry / Quarry / Winter ──
    undercarriage: {
        id: 'undercarriage', type: 'chips', label: 'Podvozje / mobilnost',
        shortLabel: 'Podvozje', icon: '#i-gear', param: 'undercarriage', listingKey: 'undercarriage',
        options: [
            { value: 'GumijasteGosenice', label: 'Gumijaste gosenice' },
            { value: 'JekleneGosenice', label: 'Jeklene gosenice' },
            { value: 'Kolesni', label: 'Kolesni' },
            { value: 'Stacionaren', label: 'Stacionaren' },
        ],
    },
    liftCapacityKg: {
        id: 'liftCapacityKg', type: 'range', label: 'Nosilnost dviga',
        shortLabel: 'Nosilnost dviga', icon: '#i-sliders', unit: 'kg',
        paramFrom: 'liftCapacityFrom', paramTo: 'liftCapacityTo', listingKey: 'liftCapacityKg',
        placeholderFrom: 'npr. 1500', placeholderTo: 'npr. 5000', step: 100,
    },
    liftHeightM: {
        id: 'liftHeightM', type: 'range', label: 'Višina dviga',
        shortLabel: 'Višina dviga', icon: '#i-sliders', unit: 'm',
        paramFrom: 'liftHeightFrom', paramTo: 'liftHeightTo', listingKey: 'liftHeightM',
        placeholderFrom: 'npr. 3.3', placeholderTo: 'npr. 12', step: 0.1,
    },
    collapsedHeightM: {
        id: 'collapsedHeightM', type: 'max', label: 'Gradbena (zložena) višina do',
        shortLabel: 'Gradb. višina do', icon: '#i-sliders', unit: 'm',
        param: 'collapsedHeightTo', listingKey: 'collapsedHeightM',
        placeholder: 'npr. 2.15', step: 0.05,
    },
    mastType: {
        id: 'mastType', type: 'chips', label: 'Tip jambora',
        shortLabel: 'Jambor', icon: '#i-sliders', param: 'mastType', listingKey: 'mastType',
        options: [
            { value: 'Simplex', label: 'Simplex' },
            { value: 'Duplex', label: 'Duplex' },
            { value: 'Triplex', label: 'Triplex' },
            { value: 'ProstiDvig', label: 'S prostim dvigom' },
        ],
    },
    forkLengthMm: {
        id: 'forkLengthMm', type: 'min', label: 'Dolžina vilic od',
        shortLabel: 'Vilice od', icon: '#i-sliders', unit: 'mm',
        param: 'forkLengthFrom', listingKey: 'forkLengthMm',
        placeholder: 'npr. 1200', step: 50,
    },
    forkliftBattery: {
        id: 'forkliftBattery', type: 'chips', label: 'Baterija in pnevmatike',
        shortLabel: 'Baterija/gume', icon: '#i-battery', param: 'forkliftSpec', listingKey: 'forkliftSpec',
        options: [
            { value: 'LiIon', label: 'Li-Ion baterija' },
            { value: 'Svincena', label: 'Svinčena baterija' },
            { value: 'PolnaGuma', label: 'Polna guma (SE)' },
            { value: 'Neoznacujoce', label: 'Bele neoznačujoče' },
            { value: 'Pnevmatske', label: 'Pnevmatske / terenske' },
        ],
    },
    workingHeightM: {
        id: 'workingHeightM', type: 'range', label: 'Delovna višina / doseg',
        shortLabel: 'Delovna višina', icon: '#i-sliders', unit: 'm',
        paramFrom: 'workingHeightFrom', paramTo: 'workingHeightTo', listingKey: 'workingHeightM',
        placeholderFrom: 'npr. 8', placeholderTo: 'npr. 30', step: 0.5,
    },
    digDepthM: {
        id: 'digDepthM', type: 'min', label: 'Globina kopanja od',
        shortLabel: 'Globina kopanja', icon: '#i-sliders', unit: 'm',
        param: 'digDepthFrom', listingKey: 'digDepthM',
        placeholder: 'npr. 2.5', step: 0.1,
    },
    workingWidthM: {
        id: 'workingWidthM', type: 'range', label: 'Delovna širina',
        shortLabel: 'Delovna širina', icon: '#i-sliders', unit: 'm',
        paramFrom: 'workingWidthFrom', paramTo: 'workingWidthTo', listingKey: 'workingWidthM',
        placeholderFrom: 'npr. 1.8', placeholderTo: 'npr. 6.0', step: 0.1,
    },
    requiredPowerHp: {
        id: 'requiredPowerHp', type: 'range', label: 'Zahtevana moč traktorja',
        shortLabel: 'Potr. moč traktorja', icon: '#i-zap', unit: 'KM',
        paramFrom: 'reqPowerFrom', paramTo: 'reqPowerTo', listingKey: 'requiredPowerHp',
        placeholderFrom: 'npr. 50', placeholderTo: 'npr. 150', step: 5,
    },
    hitchType: {
        id: 'hitchType', type: 'chips', label: 'Način priklopa',
        shortLabel: 'Priklop', icon: '#i-gear', param: 'hitchType', listingKey: 'hitchType',
        options: [
            { value: '3Tockovni', label: 'Zadnji 3-točkovni' },
            { value: 'Sprednji', label: 'Sprednji priklop' },
            { value: 'Vlecen', label: 'Vlečen (oko / K80)' },
            { value: 'Nakladalnik', label: 'Na čelni nakladalnik (Euro/SMS)' },
            { value: 'DIN', label: 'Komunalna plošča DIN' },
            { value: 'Stacionaren', label: 'Stacionaren' },
        ],
    },
    ptoDrive: {
        id: 'ptoDrive', type: 'chips', label: 'Pogon priključka',
        shortLabel: 'Pogon priključka', icon: '#i-engine', param: 'ptoDrive', listingKey: 'ptoDrive',
        options: [
            { value: 'PTO', label: 'Kardan (PTO)' },
            { value: 'Hidravlicni', label: 'Hidravlični' },
            { value: 'Elektricni', label: 'Električni (230V/400V)' },
            { value: 'LastniMotor', label: 'Lastni motor' },
            { value: 'Brez', label: 'Brez pogona (vlečen)' },
        ],
    },
    maxSpeedKmh: {
        id: 'maxSpeedKmh', type: 'chips', label: 'Največja hitrost',
        shortLabel: 'Hitrost', icon: '#i-gauge', param: 'maxSpeedKmh', listingKey: 'maxSpeedKmh',
        options: [
            { value: '25', label: '25 km/h' },
            { value: '30', label: '30 km/h' },
            { value: '40', label: '40 km/h' },
            { value: '50', label: '50 km/h' },
            { value: '60+', label: '60+ km/h' },
        ],
    },
    tractorTransmission: {
        id: 'tractorTransmission', type: 'chips', label: 'Menjalnik traktorja',
        shortLabel: 'Menjalnik', icon: '#i-gear', param: 'tractorTransmission', listingKey: 'tractorTransmission',
        options: [
            { value: 'Mehanski', label: 'Mehanski' },
            { value: 'Powershift', label: 'Powershift' },
            { value: 'CVT', label: 'Brezstopenjski (CVT / Vario)' },
            { value: 'Hidrostatski', label: 'Hidrostatski' },
        ],
    },
    furrows: {
        id: 'furrows', type: 'chips', label: 'Število brazd (plug)',
        shortLabel: 'Brazde', icon: '#i-sliders', param: 'furrows', listingKey: 'furrows',
        options: [
            { value: '2', label: '2 brazdi' },
            { value: '3', label: '3 brazde' },
            { value: '4', label: '4 brazde' },
            { value: '5+', label: '5+ brazd' },
        ],
    },
    winchPullT: {
        id: 'winchPullT', type: 'range', label: 'Vlečna / potisna sila',
        shortLabel: 'Vlečna sila', icon: '#i-zap', unit: 't',
        paramFrom: 'winchPullFrom', paramTo: 'winchPullTo', listingKey: 'winchPullT',
        placeholderFrom: 'npr. 4', placeholderTo: 'npr. 12', step: 0.5,
    },
    reachM: {
        id: 'reachM', type: 'min', label: 'Doseg dvigala / roke od',
        shortLabel: 'Doseg od', icon: '#i-sliders', unit: 'm',
        param: 'reachFrom', listingKey: 'reachM',
        placeholder: 'npr. 6.5', step: 0.5,
    },
    maxLogDiameterCm: {
        id: 'maxLogDiameterCm', type: 'min', label: 'Maks. premer lesa / veje od',
        shortLabel: 'Premer lesa', icon: '#i-sliders', unit: 'cm',
        param: 'maxLogDiameterFrom', listingKey: 'maxLogDiameterCm',
        placeholder: 'npr. 25', step: 5,
    },
    throughputTh: {
        id: 'throughputTh', type: 'min', label: 'Zmogljivost od',
        shortLabel: 'Zmogljivost', icon: '#i-gauge', unit: 't/h',
        param: 'throughputFrom', listingKey: 'throughputTh',
        placeholder: 'npr. 150', step: 10,
    },
    crusherType: {
        id: 'crusherType', type: 'chips', label: 'Tip drobilca / sejalnika',
        shortLabel: 'Tip stroja', icon: '#i-wrench', param: 'crusherType', listingKey: 'crusherType',
        options: [
            { value: 'Celjustni', label: 'Čeljustni drobilec' },
            { value: 'Udarni', label: 'Udarni drobilec' },
            { value: 'Stozcasti', label: 'Stožčasti drobilec' },
            { value: '2Frakcije', label: 'Sejalnik 2 frakciji' },
            { value: '3Frakcije', label: 'Sejalnik 3 frakcije' },
            { value: '4+Frakcij', label: 'Sejalnik 4+ frakcij' },
        ],
    },
    armorClass: {
        id: 'armorClass', type: 'chips', label: 'Stopnja zaščite (oklepna)',
        shortLabel: 'Oklep', icon: '#i-shield', param: 'armorClass', listingKey: 'armorClass',
        options: [
            { value: 'B4', label: 'B4' },
            { value: 'B6', label: 'B6 / VR7' },
            { value: 'B7', label: 'B7 / VR9–VR10' },
        ],
    },

    // ── Leisure: Motorhomes, Caravans, Mobile Homes, Camper Vans, Tent Trailers ──
    camperBodyType: {
        id: 'camperBodyType', type: 'chips', label: 'Tip nadgradnje',
        shortLabel: 'Nadgradnja', icon: '#nv-tent', param: 'camperBodyType', listingKey: 'camperBodyType',
        options: [
            { value: 'Integriran', label: 'Integriran' },
            { value: 'Polintegriran', label: 'Polintegriran' },
            { value: 'Alkoven', label: 'Alkoven' },
            { value: 'VanKombi', label: 'Bivalni kombi (Van)' },
            { value: '4x4Ekspedicijski', label: '4×4 Ekspedicijski' },
            { value: 'PickupBox', label: 'Snemljiv bivalnik (pick-up)' },
        ],
    },
    berths: {
        id: 'berths', type: 'range', label: 'Število ležišč',
        shortLabel: 'Ležišča', icon: '#i-armchair', unit: '',
        paramFrom: 'berthsFrom', paramTo: 'berthsTo', listingKey: 'berths',
        placeholderFrom: 'npr. 2', placeholderTo: 'npr. 6', step: 1,
    },
    bedLayout: {
        id: 'bedLayout', type: 'chips', label: 'Postavitev postelj',
        shortLabel: 'Postelje', icon: '#i-armchair', param: 'bedLayout', listingKey: 'bedLayout',
        options: [
            { value: 'Loceni', label: 'Ločeni postelji' },
            { value: 'Francoska', label: 'Francoska postelja' },
            { value: 'Otocna', label: 'Otočna / kraljeva' },
            { value: 'Precna', label: 'Prečna postelja' },
            { value: 'Spustna', label: 'Spustna / dvižna' },
            { value: 'Pograd', label: 'Pograd' },
            { value: 'Alkoven', label: 'Alkoven' },
        ],
    },
    heatingType: {
        id: 'heatingType', type: 'chips', label: 'Vrsta bivalnega ogrevanja',
        shortLabel: 'Ogrevanje', icon: '#i-wind', param: 'heatingType', listingKey: 'heatingType',
        options: [
            { value: 'TrumaPlin', label: 'Plinsko (Truma)' },
            { value: 'DizelWebasto', label: 'Dizelsko (Webasto / Truma D)' },
            { value: 'AldeVodno', label: 'Vodno centralno (Alde)' },
            { value: 'Talno', label: 'Talno gretje' },
        ],
    },
    caravanUsage: {
        id: 'caravanUsage', type: 'chips', label: 'Registracija / uporaba',
        shortLabel: 'Uporaba', icon: '#i-pin', param: 'caravanUsage', listingKey: 'caravanUsage',
        options: [
            { value: 'Vozna', label: 'Vozna / registrirana' },
            { value: 'Pavsalna', label: 'Pavšalna (stacionarna v kampu)' },
        ],
    },
    bedrooms: {
        id: 'bedrooms', type: 'chips', label: 'Število spalnic',
        shortLabel: 'Spalnice', icon: '#i-armchair', param: 'bedrooms', listingKey: 'bedrooms',
        options: [
            { value: '1', label: '1 spalnica' },
            { value: '2', label: '2 spalnici' },
            { value: '3+', label: '3+ spalnice' },
        ],
    },
    bathrooms: {
        id: 'bathrooms', type: 'chips', label: 'Število kopalnic',
        shortLabel: 'Kopalnice', icon: '#i-droplet', param: 'bathrooms', listingKey: 'bathrooms',
        options: [
            { value: '1', label: '1 kopalnica' },
            { value: '2+', label: '2+ kopalnici' },
        ],
    },
    insulation: {
        id: 'insulation', type: 'chips', label: 'Izolacija in lokacija',
        shortLabel: 'Hišica', icon: '#nv-tent', param: 'mobileHomeSpec', listingKey: 'mobileHomeSpec',
        options: [
            { value: 'Sezonska', label: 'Sezonska (poletna)' },
            { value: 'Celoletna', label: 'Celoletna (zimska izolacija)' },
            { value: 'ZaOdvoz', label: 'Samo hišica (za odvoz)' },
            { value: 'SParcelo', label: 'S parcelo / v kampu' },
            { value: 'Terasa', label: 'Terasa vključena' },
        ],
    },
    tentTrailerType: {
        id: 'tentTrailerType', type: 'chips', label: 'Tip šotorske prikolice',
        shortLabel: 'Tip šotorske', icon: '#nv-tent', param: 'tentTrailerType', listingKey: 'tentTrailerType',
        options: [
            { value: 'Platnena', label: 'Klasična platnena' },
            { value: 'Trdostenska', label: 'Trdostenska zložljiva (A-frame)' },
            { value: 'OffRoad', label: 'Terenska (Off-road)' },
        ],
    },

    // ── Moto & Light EV & ATV/UTV/Snowmobile/Kart & Pickup ──
    seatHeightMaxMm: {
        id: 'seatHeightMaxMm', type: 'max', label: 'Višina sedeža do',
        shortLabel: 'Višina sedeža do', icon: '#i-sliders', unit: 'mm',
        param: 'seatHeightTo', listingKey: 'seatHeightMm',
        placeholder: 'npr. 820', step: 10,
    },
    motoLicense: {
        id: 'motoLicense', type: 'chips', label: 'Izpitna kategorija',
        shortLabel: 'Izpit', icon: '#i-shield', param: 'licenseCategory', listingKey: 'licenseCategory',
        options: [
            { value: 'AM', label: 'AM (do 50 ccm / 45 km/h)' },
            { value: 'A1', label: 'A1 / koda 125 (do 11 kW)' },
            { value: 'A2', label: 'A2 (do 35 kW)' },
            { value: 'A', label: 'A (neomejeno)' },
            { value: 'B', label: 'B kategorija' },
        ],
    },
    speedLimit: {
        id: 'speedLimit', type: 'chips', label: 'Največja hitrost / razred',
        shortLabel: 'Hitrost', icon: '#i-gauge', param: 'speedLimit', listingKey: 'speedLimit',
        options: [
            { value: '25', label: 'do 25 km/h (brez registracije)' },
            { value: '45', label: 'do 45 km/h (AM)' },
            { value: '45+', label: 'nad 45 km/h' },
        ],
    },
    offroadSpec: {
        id: 'offroadSpec', type: 'chips', label: 'Homologacija in vžig',
        shortLabel: 'Teren', icon: '#nv-bike', param: 'offroadSpec', listingKey: 'offroadSpec',
        options: [
            { value: 'Homologiran', label: 'Cestna homologacija (registracija)' },
            { value: 'BrezHomologacije', label: 'Samo za progo / teren' },
            { value: 'EStart', label: 'Električni vžig (E-start)' },
            { value: 'Kickstart', label: 'Nožni vžig (Kickstart)' },
            { value: 'Otroski', label: 'Otroški (50–85 ccm)' },
        ],
    },
    snowmobileType: {
        id: 'snowmobileType', type: 'chips', label: 'Tip motornih sani',
        shortLabel: 'Tip sani', icon: '#i-wind', param: 'snowmobileType', listingKey: 'snowmobileType',
        options: [
            { value: 'Gorske', label: 'Gorske (Mountain)' },
            { value: 'Potovalne', label: 'Potovalne (Touring)' },
            { value: 'Sportne', label: 'Športne (Trail)' },
            { value: 'Delovne', label: 'Delovne (Utility)' },
            { value: 'Otroske', label: 'Otroške' },
        ],
    },
    trackLengthIn: {
        id: 'trackLengthIn', type: 'range', label: 'Dolžina gosenice',
        shortLabel: 'Gosenica', icon: '#i-sliders', unit: '"',
        paramFrom: 'trackLengthFrom', paramTo: 'trackLengthTo', listingKey: 'trackLengthIn',
        placeholderFrom: 'npr. 129', placeholderTo: 'npr. 165', step: 1,
    },
    eVehicleSubType: {
        id: 'eVehicleSubType', type: 'chips', label: 'Vrsta e-vozila',
        shortLabel: 'E-vozilo', icon: '#i-zap', param: 'eVehicleSubType', listingKey: 'eVehicleSubType',
        options: [
            { value: 'EMoto', label: 'Električni motocikel' },
            { value: 'EMoped', label: 'Električni moped / skuter' },
            { value: 'EKolo', label: 'E-kolo (E-Bike)' },
            { value: 'ESkiro', label: 'Električni skiro' },
        ],
    },
    lightEvPowerW: {
        id: 'lightEvPowerW', type: 'range', label: 'Moč motorja (W)',
        shortLabel: 'Moč (W)', icon: '#i-zap', unit: 'W',
        paramFrom: 'powerWFrom', paramTo: 'powerWTo', listingKey: 'powerW',
        placeholderFrom: 'npr. 250', placeholderTo: 'npr. 3000', step: 50,
    },
    batteryWh: {
        id: 'batteryWh', type: 'min', label: 'Kapaciteta baterije od (Wh)',
        shortLabel: 'Baterija od', icon: '#i-battery', unit: 'Wh',
        param: 'batteryWhFrom', listingKey: 'batteryWh',
        placeholder: 'npr. 500', step: 50,
    },
    quadDrive: {
        id: 'quadDrive', type: 'chips', label: 'Pogon in homologacija',
        shortLabel: 'Pogon/homol.', icon: '#i-gear', param: 'quadSpec', listingKey: 'quadSpec',
        options: [
            { value: '2x4', label: '2×4' },
            { value: '4x4', label: '4×4' },
            { value: 'DiffLock', label: 'Zapora diferenciala' },
            { value: 'T3b', label: 'Homologacija T3b (traktor)' },
            { value: 'L7e', label: 'Homologacija L7e (B izpit)' },
            { value: 'BrezHomologacije', label: 'Brez homologacije' },
        ],
    },
    utvCabType: {
        id: 'utvCabType', type: 'chips', label: 'Kabina in keson (UTV)',
        shortLabel: 'UTV kabina', icon: '#nv-car', param: 'utvCab', listingKey: 'utvCab',
        options: [
            { value: 'Odprta', label: 'Odprta (ROPS kletka)' },
            { value: 'Polkabina', label: 'Polkabina (vetrobran + streha)' },
            { value: 'Zaprta', label: 'Zaprta kabina z vrati' },
            { value: 'Ogrevana', label: 'Ogrevanje / klima kabine' },
            { value: 'Kiper', label: 'Prekucni keson (kiper)' },
        ],
    },
    trikeLayout: {
        id: 'trikeLayout', type: 'chips', label: 'Razporeditev koles in izpit',
        shortLabel: 'Trikolesnik', icon: '#nv-bike', param: 'trikeSpec', listingKey: 'trikeSpec',
        options: [
            { value: '2Spredaj', label: '2 spredaj + 1 zadaj (L5e)' },
            { value: '1Spredaj', label: '1 spredaj + 2 zadaj (Trike)' },
            { value: 'BIzpit', label: 'Vožnja z B kategorijo' },
        ],
    },
    kartClass: {
        id: 'kartClass', type: 'chips', label: 'Razred gokarta',
        shortLabel: 'Razred', icon: '#i-gauge', param: 'kartClass', listingKey: 'kartClass',
        options: [
            { value: 'Bambino', label: 'Otroški / Bambino' },
            { value: 'Mini', label: 'Mini' },
            { value: 'Junior', label: 'Junior' },
            { value: 'Senior', label: 'Senior' },
            { value: 'DD2', label: 'DD2' },
            { value: 'KZ', label: 'KZ (menjalnik)' },
            { value: 'RentHobi', label: 'Rent / Hobi' },
        ],
    },
    pickupSpec: {
        id: 'pickupSpec', type: 'chips', label: 'Kabina in keson (Pick-up)',
        shortLabel: 'Pick-up', icon: '#nv-truck', param: 'pickupSpec', listingKey: 'pickupSpec',
        options: [
            { value: 'SingleCab', label: 'Enojna kabina (Single Cab)' },
            { value: 'ExtraCab', label: 'Podaljšana (Extra Cab)' },
            { value: 'DoubleCab', label: 'Dvojna kabina (Double Cab)' },
            { value: 'Hardtop', label: 'Hardtop nadgradnja' },
            { value: 'Roleta', label: 'Pokrov / roleta kesona' },
        ],
    },
    cabrioRoof: {
        id: 'cabrioRoof', type: 'chips', label: 'Tip strehe (Kabriolet)',
        shortLabel: 'Streha', icon: '#nv-car', param: 'cabrioRoof', listingKey: 'cabrioRoof',
        options: [
            { value: 'Mehka', label: 'Mehka / platnena streha' },
            { value: 'Trda', label: 'Trda zložljiva streha' },
            { value: 'Targa', label: 'Targa' },
        ],
    },
};

// ── Base spec defaults ────────────────────────────────────────────────────────
const DEFAULT_CONDITIONS = ['Novo', 'Rabljeno', 'Razstavno', 'DnevnaRegistracija', 'Starodobnik'];
const MACHINERY_CONDITIONS = ['Novo', 'Rabljeno', 'Razstavno'];

const DEFAULT_EXTERIOR = { visible: false, doors: false, towBar: false, towingKg: false };
const DEFAULT_INTERIOR = { visible: false, seats: false, upholstery: false, ac: false, parking: false, airbags: false, cruise: false };
const DEFAULT_WARRANTY = { visible: true, serviceBook: true, warranty: true, nonSmoker: false, firstOwner: true, slovenianOrigin: true, garaged: false };

export const CATEGORY_FILTER_SPEC = {
    avto: {
        profileId: 'avto',
        odometer: 'km',
        yearLabel: '1. registracija',
        conditions: DEFAULT_CONDITIONS,
        engineConfigs: null,
        fuels: null,
        showEngine: true,
        engineFields: {
            fuel: true, power: true, displacement: true, transmission: true,
            consumption: true, euro: true, engineConfig: true, drivetrain: true,
            motoA2: false, motoEngine: false, evMode: 'car',
        },
        color: { visible: true, paintwork: true },
        exterior: { visible: true, doors: true, towBar: true, towingKg: true },
        interior: { visible: true, seats: { min: 1, max: 9 }, upholstery: true, ac: true, parking: true, airbags: true, cruise: true },
        warranty: { visible: true, serviceBook: true, warranty: true, nonSmoker: true, firstOwner: true, slovenianOrigin: true, garaged: true },
        dimensionFields: [],
        equipmentCategories: ['avto'],
    },
    moto: {
        profileId: 'moto_road',
        odometer: 'km',
        yearLabel: '1. registracija',
        conditions: DEFAULT_CONDITIONS,
        engineConfigs: 'none',
        fuels: 'motoFaceted',
        showEngine: true,
        engineFields: {
            fuel: false, power: true, displacement: true, transmission: true,
            consumption: false, euro: false, engineConfig: false, drivetrain: false,
            motoA2: true, motoEngine: true, motoStroke: true, motoCylinders: true,
            motoDrivetrain: true, evMode: 'moto',
        },
        color: { visible: true, paintwork: true },
        exterior: { ...DEFAULT_EXTERIOR },
        interior: { ...DEFAULT_INTERIOR },
        warranty: { visible: true, serviceBook: true, warranty: true, nonSmoker: false, firstOwner: true, slovenianOrigin: true, garaged: true },
        dimensionFields: ['seatHeightMaxMm', 'curbWeightKg', 'motoLicense'],
        equipmentCategories: ['moto'],
    },
    gospodarska: {
        profileId: 'gospodarska_root',
        odometer: 'km',
        yearLabel: '1. registracija',
        conditions: MACHINERY_CONDITIONS,
        engineConfigs: 'none',
        fuels: 'byVrsta',
        showEngine: true,
        engineFields: {
            fuel: true, power: true, displacement: false, transmission: false,
            consumption: false, euro: true, engineConfig: false, drivetrain: false,
            motoA2: false, motoEngine: false, evMode: 'car',
        },
        color: { visible: true, paintwork: false },
        exterior: { ...DEFAULT_EXTERIOR },
        interior: { ...DEFAULT_INTERIOR },
        warranty: { ...DEFAULT_WARRANTY },
        dimensionFields: [],
        equipmentCategories: ['gospodarska'],
    },
    'prosti-cas': {
        profileId: 'prosti_cas_avtodom',
        odometer: 'km',
        yearLabel: '1. registracija',
        conditions: DEFAULT_CONDITIONS,
        engineConfigs: LEISURE_ENGINE_CONFIGS,
        fuels: LEISURE_FUELS,
        showEngine: true,
        engineFields: {
            fuel: true, power: true, displacement: true, transmission: true,
            consumption: true, euro: true, engineConfig: true, drivetrain: true,
            motoA2: false, motoEngine: false, evMode: 'car',
        },
        color: { visible: true, paintwork: false },
        exterior: { visible: true, doors: false, towBar: true, towingKg: true },
        interior: { visible: true, seats: { min: 2, max: 7 }, upholstery: false, ac: true, parking: true, airbags: true, cruise: true },
        warranty: { visible: true, serviceBook: true, warranty: true, nonSmoker: true, firstOwner: true, slovenianOrigin: true, garaged: true },
        dimensionFields: ['camperBodyType', 'gvwKg', 'payloadKg', 'lengthM', 'heightM', 'berths', 'bedLayout', 'heatingType'],
        equipmentCategories: ['prosti_cas_avtodom'],
    },
};

function cloneSpec(base) {
    return {
        ...base,
        conditions: [...(base.conditions || DEFAULT_CONDITIONS)],
        engineFields: { ...(base.engineFields || {}) },
        color: { ...(base.color || { visible: true, paintwork: false }) },
        exterior: { ...(base.exterior || DEFAULT_EXTERIOR) },
        interior: { ...(base.interior || DEFAULT_INTERIOR) },
        warranty: { ...(base.warranty || DEFAULT_WARRANTY) },
        dimensionFields: [...(base.dimensionFields || [])],
        equipmentCategories: [...(base.equipmentCategories || [])],
    };
}

// ── Resolve concrete spec for Carcommerce tabs, vrste & subtypes ──────────────
export function resolveFilterSpec(activeTab, vrstaKey = '', selectedSubtypes = []) {
    const tab = activeTab === 'motor' ? 'moto' : (activeTab || 'avto');
    const subs = Array.isArray(selectedSubtypes)
        ? selectedSubtypes.filter(Boolean)
        : String(selectedSubtypes || '').split(',').map(s => s.trim()).filter(Boolean);
    const hasSub = (setOrVal) => typeof setOrVal === 'string'
        ? subs.includes(setOrVal)
        : subs.some(s => setOrVal.has(s));
    const allSubsIn = (set) => subs.length > 0 && subs.every(s => set.has(s));

    // ── 1. AVTOMOBILI ────────────────────────────────────────────────────────
    if (tab === 'avto') {
        const spec = cloneSpec(CATEGORY_FILTER_SPEC.avto);
        if (hasSub('Pick-up')) {
            spec.dimensionFields.push('pickupSpec', 'payloadKg');
        }
        if (hasSub('Kabriolet')) {
            spec.dimensionFields.push('cabrioRoof');
        }
        return spec;
    }

    // ── 2. MOTORNA KOLESA (21 tipov → 9 profilov) ────────────────────────────
    if (tab === 'moto') {
        const spec = cloneSpec(CATEGORY_FILTER_SPEC.moto);
        if (!subs.length) return spec;

        if (allSubsIn(MOTO_ELECTRIC_TYPES)) {
            spec.profileId = 'moto_ev';
            spec.yearLabel = 'Leto izdelave / 1. reg.';
            spec.engineFields = {
                ...spec.engineFields,
                power: true, displacement: false, transmission: false,
                motoA2: false, motoEngine: false, motoStroke: false,
                motoCylinders: false, motoDrivetrain: false, evMode: 'light_ev',
            };
            spec.dimensionFields = ['eVehicleSubType', 'lightEvPowerW', 'batteryWh', 'speedLimit', 'curbWeightKg', 'payloadKg'];
            spec.equipmentCategories = ['moto_ev'];
            spec.warranty.garaged = false;
            return spec;
        }

        if (allSubsIn(new Set(['Gocart']))) {
            spec.profileId = 'moto_gocart';
            spec.odometer = 'hours';
            spec.yearLabel = 'Leto izdelave';
            spec.conditions = MACHINERY_CONDITIONS;
            spec.engineFields = {
                ...spec.engineFields,
                power: true, displacement: true, transmission: false,
                motoA2: false, motoEngine: true, motoStroke: true,
                motoCylinders: false, motoDrivetrain: false, evMode: 'none',
            };
            spec.dimensionFields = ['kartClass', 'curbWeightKg'];
            spec.equipmentCategories = ['gokart'];
            spec.warranty = { visible: true, serviceBook: false, warranty: true, nonSmoker: false, firstOwner: true, slovenianOrigin: false, garaged: false };
            return spec;
        }

        if (allSubsIn(new Set(['MotorneSani']))) {
            spec.profileId = 'moto_snowmobile';
            spec.odometer = 'km_or_hours';
            spec.yearLabel = 'Leto izdelave';
            spec.conditions = MACHINERY_CONDITIONS;
            spec.engineFields = {
                ...spec.engineFields,
                power: true, displacement: true, transmission: false,
                motoA2: false, motoEngine: true, motoStroke: true,
                motoCylinders: true, motoDrivetrain: false, evMode: 'none',
            };
            spec.dimensionFields = ['snowmobileType', 'trackLengthIn', 'curbWeightKg'];
            spec.equipmentCategories = ['motorne_sani'];
            return spec;
        }

        if (allSubsIn(new Set(['ATV']))) {
            spec.profileId = 'moto_atv';
            spec.odometer = 'km_or_hours';
            spec.yearLabel = '1. registracija / Letnik';
            spec.engineFields = {
                ...spec.engineFields,
                power: true, displacement: true, transmission: true,
                motoA2: false, motoEngine: true, motoStroke: true,
                motoCylinders: false, motoDrivetrain: false, evMode: 'none',
            };
            spec.dimensionFields = ['quadDrive', 'towingKg', 'curbWeightKg'];
            spec.equipmentCategories = ['atv_utv'];
            return spec;
        }

        if (allSubsIn(new Set(['UTV']))) {
            spec.profileId = 'moto_utv';
            spec.odometer = 'km_or_hours';
            spec.yearLabel = '1. registracija / Letnik';
            spec.fuels = new Set(['Petrol', 'Dizel', 'Elektrika']);
            spec.engineFields = {
                ...spec.engineFields,
                fuel: true, power: true, displacement: true, transmission: true,
                motoA2: false, motoEngine: false, motoStroke: false,
                motoCylinders: false, motoDrivetrain: false, evMode: 'moto',
            };
            spec.dimensionFields = ['quadDrive', 'utvCabType', 'payloadKg', 'towingKg'];
            spec.equipmentCategories = ['atv_utv'];
            return spec;
        }

        if (allSubsIn(new Set(['Trikolesnik']))) {
            spec.profileId = 'moto_trike';
            spec.dimensionFields = ['trikeLayout', 'seatHeightMaxMm', 'curbWeightKg'];
            return spec;
        }

        if (allSubsIn(MOTO_OFFROAD_TRACK_TYPES)) {
            spec.profileId = 'moto_offroad';
            spec.odometer = 'hours';
            spec.yearLabel = 'Leto izdelave';
            spec.conditions = MACHINERY_CONDITIONS;
            spec.engineFields = {
                ...spec.engineFields,
                motoA2: false, motoDrivetrain: false,
            };
            spec.dimensionFields = ['offroadSpec', 'seatHeightMaxMm', 'curbWeightKg'];
            spec.equipmentCategories = ['moto_offroad'];
            return spec;
        }

        if (allSubsIn(new Set(['Enduro']))) {
            spec.profileId = 'moto_enduro';
            spec.odometer = 'km_or_hours';
            spec.dimensionFields = ['offroadSpec', 'seatHeightMaxMm', 'curbWeightKg', 'motoLicense'];
            spec.equipmentCategories = ['moto', 'moto_offroad'];
            return spec;
        }

        if (allSubsIn(MOTO_SCOOTER_TYPES)) {
            spec.profileId = 'moto_scooter';
            const mopedOnly = allSubsIn(new Set(['Moped']));
            spec.engineFields = {
                ...spec.engineFields,
                motoA2: !mopedOnly,
                motoCylinders: !mopedOnly,
                motoDrivetrain: false,
            };
            spec.dimensionFields = mopedOnly
                ? ['speedLimit', 'seatHeightMaxMm', 'curbWeightKg']
                : ['motoLicense', 'speedLimit', 'seatHeightMaxMm', 'curbWeightKg'];
            spec.equipmentCategories = ['moto_scooter'];
            return spec;
        }

        // Mixed selection containing ATV/UTV/Enduro/etc.: keep hours option if offroad/quad
        if (hasSub(MOTO_OFFROAD_TRACK_TYPES) || hasSub('Enduro') || hasSub('ATV') || hasSub('UTV') || hasSub('MotorneSani')) {
            spec.odometer = 'km_or_hours';
        }
        return spec;
    }

    // ── 3. GOSPODARSKA VOZILA IN MEHANIZACIJA (vseh 13 vrst!) ────────────────
    if (tab === 'gospodarska') {
        const spec = cloneSpec(CATEGORY_FILTER_SPEC.gospodarska);
        if (!vrstaKey) {
            spec.odometer = 'none';
            spec.fuels = null;
            return spec;
        }

        const allowedFuels = COMMERCIAL_FUEL_MAP[vrstaKey];
        spec.fuels = allowedFuels ? new Set(allowedFuels) : null;
        spec.odometer = COMMERCIAL_ODOMETER[vrstaKey] || 'km';
        spec.showEngine = !allowedFuels || allowedFuels.length > 0;

        switch (vrstaKey) {
            case 'Dostavna': {
                if (allSubsIn(COMMERCIAL_CARGO_TRICYCLE)) {
                    spec.profileId = 'dostavna_tricikel';
                    spec.odometer = 'km';
                    spec.yearLabel = 'Leto izdelave';
                    spec.fuels = new Set(['Elektrika']);
                    spec.engineFields = {
                        fuel: false, power: true, displacement: false, transmission: false,
                        consumption: false, euro: false, engineConfig: false, drivetrain: false,
                        motoA2: false, motoEngine: false, evMode: 'light_ev',
                    };
                    spec.dimensionFields = ['payloadKg', 'cargoVolumeM3', 'lightEvPowerW', 'batteryWh'];
                    spec.equipmentCategories = ['moto_ev'];
                    return spec;
                }
                spec.profileId = 'dostavna';
                spec.conditions = DEFAULT_CONDITIONS;
                spec.engineFields = {
                    fuel: true, power: true, displacement: true, transmission: true,
                    consumption: true, euro: true, engineConfig: false, drivetrain: true,
                    motoA2: false, motoEngine: false, evMode: 'car',
                };
                spec.exterior = { visible: true, doors: false, towBar: true, towingKg: true };
                spec.interior = { visible: true, seats: { min: 2, max: 9 }, upholstery: false, ac: true, parking: true, airbags: false, cruise: true };
                spec.dimensionFields = ['vanLengthClass', 'vanHeightClass', 'gvwKg', 'payloadKg', 'cargoVolumeM3', 'lengthM', 'euroPallets', 'cargoDoors'];
                spec.equipmentCategories = ['gospodarska_dostavna'];
                return spec;
            }

            case 'Tovorna': {
                const isPortMachine = allSubsIn(COMMERCIAL_PORT_MACHINES);
                spec.profileId = isPortMachine ? 'tovorna_pristaniska' : 'tovorna';
                spec.odometer = isPortMachine ? 'hours' : 'km';
                spec.yearLabel = isPortMachine ? 'Leto izdelave' : '1. registracija';
                spec.engineFields = {
                    fuel: true, power: true, displacement: !isPortMachine, transmission: !isPortMachine,
                    consumption: false, euro: !isPortMachine, engineConfig: false, drivetrain: false,
                    motoA2: false, motoEngine: false, evMode: 'car',
                };
                spec.interior = isPortMachine
                    ? { ...DEFAULT_INTERIOR }
                    : { visible: true, seats: false, upholstery: false, ac: true, parking: false, airbags: false, cruise: true };
                spec.dimensionFields = isPortMachine
                    ? ['workingWeightT', 'payloadKg', 'liftCapacityKg']
                    : ['gvwKg', 'payloadKg', 'axleConfig', 'axles', 'suspensionType', 'truckCabType', 'lengthM', 'widthM', 'heightM', 'cargoVolumeM3', 'euroPallets'];
                spec.equipmentCategories = ['gospodarska_tovorna'];
                return spec;
            }

            case 'TovornePrikolice': {
                spec.profileId = 'tovorne_prikolice';
                spec.odometer = 'none';
                spec.showEngine = false;
                spec.fuels = new Set();
                spec.color = { visible: true, paintwork: false };
                spec.exterior = { ...DEFAULT_EXTERIOR };
                spec.interior = { ...DEFAULT_INTERIOR };
                spec.warranty = { visible: true, serviceBook: false, warranty: true, nonSmoker: false, firstOwner: true, slovenianOrigin: true, garaged: false };
                spec.dimensionFields = [
                    'trailerCouplingClass', 'gvwKg', 'payloadKg', 'curbWeightKg',
                    'lengthM', 'widthM', 'heightM', 'cargoVolumeM3', 'euroPallets',
                    'axles', 'brakeType', 'suspensionType',
                ];
                if (hasSub(COMMERCIAL_REEFER_TRAILERS)) {
                    spec.dimensionFields.push('reeferHoursMax');
                }
                spec.equipmentCategories = ['prikolice'];
                return spec;
            }

            case 'Avtobus': {
                spec.profileId = 'avtobus';
                spec.odometer = 'km';
                spec.engineFields = {
                    fuel: true, power: true, displacement: true, transmission: true,
                    consumption: false, euro: true, engineConfig: false, drivetrain: false,
                    motoA2: false, motoEngine: false, evMode: 'car',
                };
                spec.interior = { visible: true, seats: { min: 9, max: 90 }, upholstery: false, ac: true, parking: false, airbags: false, cruise: true };
                spec.dimensionFields = ['standingCapacityFrom', 'lengthM', 'heightM', 'axles', 'busFeatures'];
                spec.equipmentCategories = ['avtobusi'];
                return spec;
            }

            case 'Gradbena': {
                const isRoad = hasSub(COMMERCIAL_ROAD_CONSTRUCTION);
                spec.profileId = 'gradbena';
                spec.odometer = isRoad ? 'km_and_hours' : 'hours';
                spec.yearLabel = isRoad ? '1. registracija / Letnik' : 'Leto izdelave';
                spec.engineFields = {
                    fuel: true, power: true, displacement: false, transmission: isRoad,
                    consumption: false, euro: true, engineConfig: false, drivetrain: false,
                    motoA2: false, motoEngine: false, evMode: 'none',
                };
                spec.color = { visible: false, paintwork: false };
                spec.dimensionFields = ['workingWeightT', 'undercarriage', 'liftCapacityKg', 'workingHeightM', 'digDepthM', 'cargoVolumeM3'];
                spec.equipmentCategories = ['mehanizacija_gradbena'];
                return spec;
            }

            case 'Kmetijska': {
                if (allSubsIn(COMMERCIAL_AGRI_TRAILERS)) {
                    spec.profileId = 'kmetijska_prikolice';
                    spec.odometer = 'none';
                    spec.yearLabel = 'Leto izdelave / 1. reg.';
                    spec.showEngine = false;
                    spec.fuels = new Set();
                    spec.color = { visible: false, paintwork: false };
                    spec.warranty = { visible: true, serviceBook: false, warranty: true, nonSmoker: false, firstOwner: true, slovenianOrigin: true, garaged: false };
                    spec.dimensionFields = ['gvwKg', 'payloadKg', 'cargoVolumeM3', 'lengthM', 'widthM', 'axles', 'tipperType', 'brakeType', 'maxSpeedKmh'];
                    spec.equipmentCategories = ['traktorske_prikolice'];
                    return spec;
                }
                if (allSubsIn(COMMERCIAL_AGRI_IMPLEMENTS)) {
                    spec.profileId = 'kmetijska_prikljucki';
                    spec.odometer = 'none';
                    spec.yearLabel = 'Leto izdelave';
                    spec.showEngine = false;
                    spec.fuels = new Set();
                    spec.color = { visible: false, paintwork: false };
                    spec.warranty = { visible: true, serviceBook: false, warranty: true, nonSmoker: false, firstOwner: true, slovenianOrigin: true, garaged: false };
                    spec.dimensionFields = ['workingWidthM', 'requiredPowerHp', 'hitchType', 'ptoDrive', 'curbWeightKg', 'tankVolumeL'];
                    if (hasSub('Plug')) spec.dimensionFields.push('furrows');
                    spec.equipmentCategories = ['kmetijski_prikljucki'];
                    return spec;
                }
                spec.profileId = 'kmetijska_samovozna';
                spec.odometer = 'hours';
                spec.yearLabel = 'Leto izdelave / 1. reg.';
                spec.engineFields = {
                    fuel: true, power: true, displacement: false, transmission: false,
                    consumption: false, euro: true, engineConfig: false, drivetrain: false,
                    motoA2: false, motoEngine: false, evMode: 'none',
                };
                spec.color = { visible: false, paintwork: false };
                spec.dimensionFields = ['tractorTransmission', 'maxSpeedKmh', 'axleConfig', 'workingWidthM', 'curbWeightKg'];
                spec.equipmentCategories = ['mehanizacija'];
                return spec;
            }

            case 'Gozdarska': {
                const isImplement = allSubsIn(COMMERCIAL_FORESTRY_IMPLEMENTS);
                const isChipper = hasSub(COMMERCIAL_FORESTRY_CHIPPERS);
                spec.profileId = isImplement ? 'gozdarska_prikljucki' : 'gozdarska';
                spec.odometer = isImplement && !isChipper ? 'none' : 'hours';
                spec.yearLabel = 'Leto izdelave';
                spec.showEngine = !isImplement || isChipper;
                if (!spec.showEngine) spec.fuels = new Set();
                spec.engineFields = {
                    fuel: spec.showEngine, power: spec.showEngine, displacement: false, transmission: false,
                    consumption: false, euro: false, engineConfig: false, drivetrain: false,
                    motoA2: false, motoEngine: false, evMode: 'none',
                };
                spec.color = { visible: false, paintwork: false };
                spec.dimensionFields = isImplement
                    ? ['winchPullT', 'reachM', 'maxLogDiameterCm', 'ptoDrive', 'requiredPowerHp']
                    : ['workingWeightT', 'payloadKg', 'axleConfig', 'reachM', 'winchPullT', 'maxLogDiameterCm'];
                spec.equipmentCategories = ['mehanizacija_gozdarska'];
                return spec;
            }

            case 'Komunalna': {
                if (allSubsIn(COMMERCIAL_MUNICIPAL_IMPLEMENTS)) {
                    spec.profileId = 'komunalna_prikljucek';
                    spec.odometer = 'none';
                    spec.yearLabel = 'Leto izdelave';
                    spec.showEngine = false;
                    spec.fuels = new Set();
                    spec.color = { visible: false, paintwork: false };
                    spec.dimensionFields = ['workingWidthM', 'hitchType', 'curbWeightKg'];
                    spec.equipmentCategories = ['komunalna'];
                    return spec;
                }
                spec.profileId = 'komunalna';
                spec.odometer = 'km_and_hours';
                spec.engineFields = {
                    fuel: true, power: true, displacement: false, transmission: true,
                    consumption: false, euro: true, engineConfig: false, drivetrain: false,
                    motoA2: false, motoEngine: false, evMode: 'car',
                };
                spec.interior = { visible: true, seats: false, upholstery: false, ac: true, parking: false, airbags: false, cruise: true };
                spec.dimensionFields = ['gvwKg', 'payloadKg', 'axleConfig', 'cargoVolumeM3', 'tankVolumeL', 'workingWidthM'];
                spec.equipmentCategories = ['komunalna'];
                return spec;
            }

            case 'Vilicarji': {
                spec.profileId = 'vilicarji';
                spec.odometer = 'hours';
                spec.yearLabel = 'Leto izdelave';
                spec.engineFields = {
                    fuel: true, power: true, displacement: false, transmission: false,
                    consumption: false, euro: false, engineConfig: false, drivetrain: false,
                    motoA2: false, motoEngine: false, evMode: 'none',
                };
                spec.color = { visible: false, paintwork: false };
                spec.dimensionFields = ['liftCapacityKg', 'liftHeightM', 'collapsedHeightM', 'mastType', 'forkLengthMm', 'forkliftBattery'];
                spec.equipmentCategories = ['vilicarji'];
                return spec;
            }

            case 'Interventna': {
                const isAtv = allSubsIn(new Set(['Reševalni ATV (urgentni)']));
                spec.profileId = 'interventna';
                spec.odometer = isAtv ? 'hours' : 'km';
                spec.engineFields = {
                    fuel: true, power: true, displacement: true, transmission: true,
                    consumption: false, euro: !isAtv, engineConfig: false, drivetrain: true,
                    motoA2: false, motoEngine: false, evMode: 'car',
                };
                spec.exterior = isAtv ? { ...DEFAULT_EXTERIOR } : { visible: true, doors: false, towBar: true, towingKg: true };
                spec.interior = isAtv
                    ? { ...DEFAULT_INTERIOR }
                    : { visible: true, seats: { min: 1, max: 9 }, upholstery: false, ac: true, parking: true, airbags: false, cruise: true };
                spec.dimensionFields = ['gvwKg', 'payloadKg', 'heightM', 'workingHeightM', 'armorClass'];
                spec.equipmentCategories = ['interventna'];
                return spec;
            }

            case 'Letaliska': {
                spec.profileId = 'letaliska';
                spec.odometer = 'hours';
                spec.yearLabel = 'Leto izdelave';
                spec.engineFields = {
                    fuel: true, power: true, displacement: false, transmission: false,
                    consumption: false, euro: false, engineConfig: false, drivetrain: false,
                    motoA2: false, motoEngine: false, evMode: 'none',
                };
                spec.color = { visible: false, paintwork: false };
                spec.dimensionFields = ['workingHeightM', 'winchPullT', 'tankVolumeL', 'payloadKg', 'axleConfig'];
                spec.equipmentCategories = ['letaliska'];
                return spec;
            }

            case 'Kamnolom': {
                spec.profileId = 'kamnolom';
                spec.odometer = 'hours';
                spec.yearLabel = 'Leto izdelave';
                spec.engineFields = {
                    fuel: true, power: true, displacement: false, transmission: false,
                    consumption: false, euro: false, engineConfig: false, drivetrain: false,
                    motoA2: false, motoEngine: false, evMode: 'none',
                };
                spec.color = { visible: false, paintwork: false };
                spec.dimensionFields = ['workingWeightT', 'throughputTh', 'undercarriage', 'crusherType'];
                spec.equipmentCategories = ['kamnolom'];
                return spec;
            }

            case 'Zimska': {
                const isSpreader = allSubsIn(COMMERCIAL_WINTER_IMPLEMENTS);
                spec.profileId = isSpreader ? 'zimska_posipalec' : 'zimska';
                spec.odometer = isSpreader ? 'none' : 'hours';
                spec.yearLabel = 'Leto izdelave';
                spec.showEngine = !isSpreader;
                if (isSpreader) spec.fuels = new Set();
                spec.engineFields = {
                    fuel: !isSpreader, power: !isSpreader, displacement: false, transmission: false,
                    consumption: false, euro: false, engineConfig: false, drivetrain: false,
                    motoA2: false, motoEngine: false, evMode: 'none',
                };
                spec.color = { visible: false, paintwork: false };
                spec.dimensionFields = isSpreader
                    ? ['tankVolumeL', 'workingWidthM', 'hitchType', 'ptoDrive']
                    : ['workingWidthM', 'workingWeightT', 'winchPullT'];
                spec.equipmentCategories = ['zimska'];
                return spec;
            }

            default:
                return spec;
        }
    }

    // ── 4. PROSTI ČAS (vseh 5 kategorij!) ────────────────────────────────────
    if (tab === 'prosti-cas') {
        const spec = cloneSpec(CATEGORY_FILTER_SPEC['prosti-cas']);
        if (!subs.length) return spec;

        if (allSubsIn(new Set(['PocitniiskaPrikolica']))) {
            spec.profileId = 'prosti_cas_prikolica';
            spec.odometer = 'none';
            spec.yearLabel = '1. registracija / Letnik';
            spec.conditions = MACHINERY_CONDITIONS;
            spec.showEngine = false;
            spec.fuels = new Set();
            spec.color = { visible: true, paintwork: false };
            spec.exterior = { ...DEFAULT_EXTERIOR };
            spec.interior = { ...DEFAULT_INTERIOR };
            spec.warranty = { visible: true, serviceBook: true, warranty: true, nonSmoker: true, firstOwner: true, slovenianOrigin: true, garaged: true };
            spec.dimensionFields = ['gvwKg', 'curbWeightKg', 'payloadKg', 'lengthM', 'widthM', 'axles', 'berths', 'bedLayout', 'heatingType', 'caravanUsage'];
            spec.equipmentCategories = ['prosti_cas_prikolica'];
            return spec;
        }

        if (allSubsIn(new Set(['MobilnaHisica']))) {
            spec.profileId = 'prosti_cas_hisica';
            spec.odometer = 'none';
            spec.yearLabel = 'Leto izdelave';
            spec.conditions = MACHINERY_CONDITIONS;
            spec.showEngine = false;
            spec.fuels = new Set();
            spec.color = { visible: false, paintwork: false };
            spec.exterior = { ...DEFAULT_EXTERIOR };
            spec.interior = { ...DEFAULT_INTERIOR };
            spec.warranty = { visible: true, serviceBook: false, warranty: true, nonSmoker: true, firstOwner: true, slovenianOrigin: false, garaged: false };
            spec.dimensionFields = ['lengthM', 'widthM', 'areaM2', 'bedrooms', 'berths', 'bathrooms', 'insulation'];
            spec.equipmentCategories = ['prosti_cas_hisica'];
            return spec;
        }

        if (allSubsIn(new Set(['SotorskaPrikolica']))) {
            spec.profileId = 'prosti_cas_sotorska';
            spec.odometer = 'none';
            spec.yearLabel = '1. registracija / Letnik';
            spec.conditions = MACHINERY_CONDITIONS;
            spec.showEngine = false;
            spec.fuels = new Set();
            spec.color = { visible: false, paintwork: false };
            spec.exterior = { ...DEFAULT_EXTERIOR };
            spec.interior = { ...DEFAULT_INTERIOR };
            spec.warranty = { visible: true, serviceBook: false, warranty: true, nonSmoker: true, firstOwner: true, slovenianOrigin: true, garaged: true };
            spec.dimensionFields = ['gvwKg', 'brakeType', 'berths', 'lengthM', 'areaM2', 'tentTrailerType'];
            spec.equipmentCategories = ['prosti_cas_sotorska'];
            return spec;
        }

        if (allSubsIn(new Set(['SnemljivBivalnik']))) {
            spec.profileId = 'prosti_cas_bivalnik';
            spec.dimensionFields = ['camperBodyType', 'gvwKg', 'payloadKg', 'lengthM', 'heightM', 'berths', 'heatingType'];
            spec.equipmentCategories = ['prosti_cas_avtodom'];
            return spec;
        }

        // Mixed selection in leisure: hide engine only if ALL selected are non-motorized
        const hasMotor = subs.some(s => LEISURE_MOTORIZED.includes(s));
        spec.showEngine = hasMotor;
        spec.odometer = hasMotor ? 'km' : 'none';
        if (!hasMotor) {
            spec.exterior = { ...DEFAULT_EXTERIOR };
            spec.interior = { ...DEFAULT_INTERIOR };
            spec.dimensionFields = ['gvwKg', 'lengthM', 'widthM', 'berths'];
            spec.equipmentCategories = ['prosti_cas_prikolica'];
        }
        return spec;
    }

    return cloneSpec(CATEGORY_FILTER_SPEC.avto);
}

// ── MojaNavtika filter spec (all 6 categories!) ───────────────────────────────
export function resolveNavtikaFilterSpec(catSlug, selectedSubtypes = []) {
    const subs = Array.isArray(selectedSubtypes)
        ? selectedSubtypes.filter(Boolean)
        : String(selectedSubtypes || '').split(',').map(s => s.trim()).filter(Boolean);
    const isSoftInflatable = subs.length > 0 && subs.every(s => ['TrdoDno', 'Zlozljiv', 'RibBrezKonzole'].includes(s));

    switch (catSlug) {
        case 'colni':
            return {
                profileId: 'navtika_colni',
                showRentalToggle: true,
                showLength: true, showBeamDraft: true,
                showEngineAccordion: true, showEngineHours: true, showEngineMake: true,
                showEngineMount: true, allowSailOption: false, showOutboardFields: false,
                showHullAccordion: true, showCabinsBerths: true, hullMaterials: 'vessel',
                showSailFields: false, showInflatableFields: false, showJetSkiFields: false,
                showTrailerFields: false, showEquipmentAccordion: true,
                equipmentCategories: ['colni'],
            };
        case 'jadrnice':
            return {
                profileId: 'navtika_jadrnice',
                showRentalToggle: true,
                showLength: true, showBeamDraft: true,
                showEngineAccordion: true, showEngineHours: true, showEngineMake: true,
                showEngineMount: true, allowSailOption: !subs.every(s => s === 'MotorniKatamaran') || subs.length === 0,
                showOutboardFields: false,
                showHullAccordion: true, showCabinsBerths: true, hullMaterials: 'vessel',
                showSailFields: subs.length === 0 || !subs.every(s => s === 'MotorniKatamaran'),
                showInflatableFields: false, showJetSkiFields: false,
                showTrailerFields: false, showEquipmentAccordion: true,
                equipmentCategories: ['jadrnice'],
            };
        case 'gumenjaki':
            return {
                profileId: 'navtika_gumenjaki',
                showRentalToggle: true,
                showLength: true, showBeamDraft: false,
                showEngineAccordion: true, showEngineHours: true, showEngineMake: true,
                showEngineMount: false, allowSailOption: false, showOutboardFields: false,
                showHullAccordion: true, showCabinsBerths: !isSoftInflatable, hullMaterials: 'inflatable',
                showSailFields: false, showInflatableFields: true, showJetSkiFields: false,
                showTrailerFields: false, showEquipmentAccordion: true,
                equipmentCategories: ['navtika_gumenjak'],
            };
        case 'jet-ski':
            return {
                profileId: 'navtika_jetski',
                showRentalToggle: true,
                showLength: false, showBeamDraft: false,
                showEngineAccordion: true, showEngineHours: true, showEngineMake: false,
                showEngineMount: false, allowSailOption: false, showOutboardFields: false,
                showHullAccordion: false, showCabinsBerths: false, hullMaterials: 'none',
                showSailFields: false, showInflatableFields: false, showJetSkiFields: true,
                showTrailerFields: false, showEquipmentAccordion: true,
                equipmentCategories: ['navtika_jetski'],
            };
        case 'izvenkrmni-motorji':
            return {
                profileId: 'navtika_motorji',
                showRentalToggle: false,
                showLength: false, showBeamDraft: false,
                showEngineAccordion: true, showEngineHours: true, showEngineMake: false,
                showEngineMount: false, allowSailOption: false, showOutboardFields: true,
                showHullAccordion: false, showCabinsBerths: false, hullMaterials: 'none',
                showSailFields: false, showInflatableFields: false, showJetSkiFields: false,
                showTrailerFields: false, showEquipmentAccordion: false,
                equipmentCategories: [],
            };
        case 'oprema':
            return {
                profileId: 'navtika_oprema',
                showRentalToggle: false,
                showLength: false, showBeamDraft: false,
                showEngineAccordion: false, showEngineHours: false, showEngineMake: false,
                showEngineMount: false, allowSailOption: false, showOutboardFields: false,
                showHullAccordion: false, showCabinsBerths: false, hullMaterials: 'none',
                showSailFields: false, showInflatableFields: false, showJetSkiFields: false,
                showTrailerFields: subs.includes('PrikoliceZaPlovila'),
                showEquipmentAccordion: false,
                equipmentCategories: [],
            };
        default:
            return resolveNavtikaFilterSpec('colni');
    }
}

// ── Rental search filter spec ─────────────────────────────────────────────────
export function resolveRentalFilterSpec(catTab) {
    const tab = catTab || '';
    return {
        showSeats: tab !== 'moto',
        showCamperAccordion: tab === '' || tab === 'pocitniska',
        showVanSpecs: tab === 'gospodarska',
        showMotoSpecs: tab === 'moto',
        showCarTravelGear: tab !== 'moto',
        showChildSeatAndRoofBox: tab === '' || tab === 'avto' || tab === 'potniski-kombi',
        showAllWheelDrive: tab !== 'moto',
    };
}

// ── Active filter chip formatter for oglasi.js ────────────────────────────────
export function formatSpecChipLabel(key, val) {
    const num = Number(val);
    const fmt = (n) => (Number.isFinite(n) ? n.toLocaleString('sl-SI', { useGrouping: 'always' }) : val);
    if (key === 'emissionClass') return val;
    if (key === 'engineHoursFrom') return `Delovne ure od ${fmt(num)} h`;
    if (key === 'engineHoursTo') return `Delovne ure do ${fmt(num)} h`;
    if (key === 'batteryHealthFrom') return `Zdravje baterije od ${val} %`;
    if (key === 'chargeTimeTo') return `Polnjenje do ${val} min`;
    for (const def of Object.values(DIMENSION_FIELD_DEFS)) {
        const u = def.unit ? ` ${def.unit}` : '';
        if (def.type === 'range') {
            if (key === def.paramFrom) return `${def.shortLabel} od ${fmt(num)}${u}`;
            if (key === def.paramTo) return `${def.shortLabel} do ${fmt(num)}${u}`;
        } else if (def.type === 'min' && key === def.param) {
            return `${def.shortLabel} ${fmt(num)}${u}`;
        } else if (def.type === 'max' && key === def.param) {
            return `${def.shortLabel} ${fmt(num)}${u}`;
        } else if (def.type === 'chips' && key === def.param) {
            const opt = def.options?.find(o => o.value === val);
            return opt ? `${def.shortLabel}: ${opt.label}` : `${def.shortLabel}: ${val}`;
        }
    }
    return null;
}

// ── Create-listing helper: which spec fields to collect for a category/bodyType ─
export function getCreateListingSpecFields(category, bodyType) {
    const cat = category || 'avto';
    const bt = bodyType || '';
    if (cat === 'avto') {
        if (bt === 'Pick-up') return ['pickupSpec', 'payloadKg'];
        if (bt === 'Kabriolet') return ['cabrioRoof'];
        return [];
    }
    if (cat === 'moto') {
        if (MOTO_ELECTRIC_TYPES.has(bt)) return ['eVehicleSubType', 'lightEvPowerW', 'batteryWh', 'speedLimit', 'curbWeightKg'];
        if (bt === 'Gocart') return ['kartClass', 'curbWeightKg'];
        if (bt === 'MotorneSani') return ['snowmobileType', 'trackLengthIn', 'curbWeightKg'];
        if (bt === 'ATV' || bt === 'atv_utv') return ['quadDrive', 'towingKg', 'curbWeightKg'];
        if (bt === 'UTV') return ['quadDrive', 'utvCabType', 'payloadKg', 'towingKg'];
        if (MOTO_OFFROAD_TRACK_TYPES.has(bt) || bt === 'Enduro') return ['offroadSpec', 'seatHeightMaxMm', 'curbWeightKg'];
        if (MOTO_SCOOTER_TYPES.has(bt)) return ['motoLicense', 'speedLimit', 'seatHeightMaxMm', 'curbWeightKg'];
        return ['motoLicense', 'seatHeightMaxMm', 'curbWeightKg'];
    }
    if (cat === 'gospodarska') {
        if (bt === 'cl_sub_prikolice' || bt === 'TovornePrikolice') {
            return ['trailerCouplingClass', 'gvwKg', 'payloadKg', 'curbWeightKg', 'lengthM', 'widthM', 'heightM', 'axles', 'brakeType', 'suspensionType'];
        }
        if (bt === 'cl_sub_dostavna' || bt === 'Dostavna') {
            return ['vanLengthClass', 'vanHeightClass', 'gvwKg', 'payloadKg', 'cargoVolumeM3', 'lengthM', 'euroPallets', 'cargoDoors'];
        }
        if (bt === 'cl_sub_tovorna' || bt === 'Tovorna') {
            return ['gvwKg', 'payloadKg', 'axleConfig', 'axles', 'suspensionType', 'truckCabType', 'lengthM', 'cargoVolumeM3'];
        }
        if (bt === 'cl_sub_avtobus' || bt === 'Avtobus') {
            return ['standingCapacityFrom', 'lengthM', 'axles', 'busFeatures'];
        }
        return ['gvwKg', 'payloadKg', 'lengthM', 'widthM', 'heightM', 'axles'];
    }
    if (cat === 'mehanizacija') {
        if (bt === 'cl_sub_forklifts' || bt === 'Vilicarji') {
            return ['liftCapacityKg', 'liftHeightM', 'collapsedHeightM', 'mastType', 'forkLengthMm', 'forkliftBattery'];
        }
        if (bt === 'cl_sub_construction' || bt === 'Gradbena') {
            return ['workingWeightT', 'undercarriage', 'liftCapacityKg', 'workingHeightM', 'digDepthM'];
        }
        if (bt === 'cl_sub_agricultural' || bt === 'Kmetijska') {
            return ['tractorTransmission', 'maxSpeedKmh', 'workingWidthM', 'requiredPowerHp', 'hitchType', 'ptoDrive'];
        }
        if (bt === 'cl_sub_municipal' || bt === 'Komunalna') {
            return ['gvwKg', 'payloadKg', 'cargoVolumeM3', 'workingWidthM'];
        }
        return ['workingWeightT', 'workingWidthM', 'liftCapacityKg', 'workingHeightM'];
    }
    if (cat === 'prosti-cas') {
        if (bt === 'cl_sub_pocitniska' || bt === 'PocitniiskaPrikolica') {
            return ['gvwKg', 'curbWeightKg', 'payloadKg', 'lengthM', 'widthM', 'axles', 'berths', 'bedLayout', 'heatingType', 'caravanUsage'];
        }
        if (bt === 'cl_sub_mobilna' || bt === 'MobilnaHisica') {
            return ['lengthM', 'widthM', 'areaM2', 'bedrooms', 'berths', 'bathrooms', 'insulation'];
        }
        if (bt === 'cl_sub_sotorska' || bt === 'SotorskaPrikolica') {
            return ['gvwKg', 'brakeType', 'berths', 'lengthM', 'areaM2', 'tentTrailerType'];
        }
        return ['camperBodyType', 'gvwKg', 'payloadKg', 'lengthM', 'heightM', 'berths', 'bedLayout', 'heatingType'];
    }
    return [];
}

// True when this resolved spec measures usage in operating hours (machinery / offroad).
export const usesHours = (spec) => Boolean(spec && (spec.odometer === 'hours' || spec.odometer === 'km_and_hours' || spec.odometer === 'km_or_hours'));

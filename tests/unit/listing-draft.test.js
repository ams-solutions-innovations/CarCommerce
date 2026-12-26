import test from 'node:test';
import assert from 'node:assert/strict';
import { draftFromListing, emptyDraft, listingBody, listingTitle, NOT_LISTED } from '../../src/lib/listingDraft.js';

const photo = name => `https://img.example.invalid/${name}.webp`;

// What the form holds for every kind of listing. Inputs give text, switches give flags.
const examples = {
    car: {
        category: 'avto', subcategory: 'Terensko', bodyType: 'Terensko', vehicleCategory: 'avto',
        make: 'Toyota', model: 'RAV4', variant: '2.5 Hybrid', linija: 'Executive', year: '2019', mileageKm: '110000',
        vin: 'JTMRWRFV00D000000', color: 'Modra', colorType: 'metallic', doorsCount: '5', seatsCount: '7',
        condition: 'Novo', firstRegistration: '2020-05', previousOwnersCount: '5', origin: 'DE',
        fuel: 'Hibrid', hybridType: 'PlugIn', transmission: 'Avtomatski', driveType: '4x4', engineCc: '2487', engineConfig: 'R4',
        powerKw: '103', co2: '137', emissionClass: 'Euro 6', fuelL100kmCombined: '5.7', fuelL100kmCity: '6.1', fuelL100kmHighway: '5.2',
        batteryKwh: '18.1', rangeKm: '75', batteryHealth: '96', consumptionKwh100: '16.6', chargeAcKw: '6.6', chargeDcKw: '50',
        chargeTimeMinutes: '150', connectors: ['Type 2', 'CCS'], towingKg: '1500', trailerCoupling: 'Snemljiva',
        equipment: ['ABS'], customEquipment: [{ category: 'Safety', value: 'Ščit' }], exhaustBrand: 'Akrapovič', exhaustType: 'Slip-on',
        priceEur: '31900', salePriceEur: '29900', priceIsFinal: true, priceInclVat: true, leaseAvailable: true,
        leasingConditions: 'Polog 20 %', warrantyIncluded: true, warrantyMonths: '24', factoryWarranty: true, tradeInAccepted: true,
        sellerType: 'business', sellerNote: 'Kličite popoldne.', businessHours: { mon: { from: '09:00', to: '17:00' } },
    },
    motorcycle: {
        category: 'moto', bodyType: 'NakedBike', vehicleCategory: 'moto', make: 'Yamaha', model: 'MT-07', _customLinija: 'Posebna izvedba',
        year: '2021', mileageKm: '0', fuel: 'Petrol', powerKw: '35', motoDrivetrain: 'veriga', a2Eligible: true, priceEur: '6900', priceNegotiable: true,
    },
    machine: {
        category: 'mehanizacija', bodyType: 'Gradbena', vehicleCategory: 'mehanizacija', make: 'JCB', model: '3CX', year: '2015', mileageKm: '0',
        engineHours: '4200', fuel: 'Dizel', powerKw: '68', callForPrice: true,
    },
    boat: {
        category: 'colni', bodyType: 'Kabinski', vehicleCategory: 'colni', make: 'Lastna znamka', model: 'Lasten model', _customMake: 'Lastna znamka',
        _customModel: 'Lasten model', _customVrsta: 'Pasara', year: '2008', mileageKm: '0', engineHoursUsed: '0', lengthM: '6.4', beamM: '2.3',
        draughtM: '0.4', hullMaterial: 'Poliester', engineCount: '2', engineBrand: 'Yamaha', driveSystem: 'Os', maxSpeedKn: '28', fuelTankL: '180',
        waterTankL: '60', cabins: '0', berths: '2', specs: { shape: 'V' }, fuel: 'Bencin', powerKw: '110', priceEur: '18500',
        listingType: 'rental', rentalPricing: { perDay: '150', perWeek: '900', deposit: '0', minDays: '3' },
        ceCategory: 'B', maxPersons: '8', euVatPaid: true, withTrailer: true,
    },
    sailboat: {
        category: 'jadrnice', bodyType: 'Enotrupna', vehicleCategory: 'colni', make: 'Elan', model: '210', year: '2012', mileageKm: '0',
        lengthM: '6.5', fuel: 'Brez motorja', keelType: 'Dvizna', mainsailType: 'NavijalnoBum', priceEur: '9500',
    },
    inflatable: {
        category: 'gumenjaki', bodyType: 'RibKonzola', vehicleCategory: 'colni', make: 'Zodiac', model: 'Pro 5', year: '2019', mileageKm: '0',
        lengthM: '5', fuel: 'Bencin', tubeMaterial: 'Hypalon', floorType: 'RIB_GRP', priceEur: '15000',
    },
    jetSki: {
        category: 'jet-ski', bodyType: 'SedeciJetSki', vehicleCategory: 'colni', make: 'Yamaha', model: 'FX', year: '2020', mileageKm: '0',
        fuel: 'Bencin (4-taktni)', powerKw: '132', jetSkiSeats: '3', supercharged: 'Kompresor', priceEur: '11000',
    },
    outboard: {
        category: 'izvenkrmni-motorji', bodyType: '50-150', vehicleCategory: 'colni', make: 'Yamaha', model: 'F100', year: '2018', mileageKm: '0',
        fuel: 'Bencin', powerKw: '74', stroke: '4-taktni', shaftLength: 'XL', startType: 'Elektricni', controlType: 'Daljinsko', trimType: 'PowerTrim', priceEur: '5200',
    },
    part: {
        itemType: 'part', category: 'avto', vehicleCategory: 'avto', partGroup: 'brakes', partType: 'disc', partTypeLabel: 'Zavorni disk',
        oemNumber: '1K0615301AA', brand: 'Brembo', vehicleApplication: { make: 'Audi', model: 'A4', yearFrom: '2008', yearTo: '2015' },
        year: '2024', mileageKm: '0', priceEur: '89',
    },
    tire: {
        itemType: 'tire', category: 'avto', vehicleCategory: 'avto', brand: 'Michelin', tireSize: '205/55 R16', tireWidth: '205', tireAspect: '55',
        tireRim: '16', tireSeason: 'winter', treadDepthMm: '6.5', dotYear: '2322', tireCount: '4', year: '2024', mileageKm: '0', priceEur: '240',
    },
    gear: {
        itemType: 'oprema', category: 'moto', vehicleCategory: 'moto', brand: 'Shoei', equipmentGroup: 'helmets', equipmentType: 'fullface',
        equipmentTypeLabel: 'Integralna čelada', equipmentSize: 'M', year: '2024', mileageKm: '0', priceEur: '320',
    },
};
const everyExample = {
    description: 'Lepo ohranjeno, redno servisirano in pripravljeno na ogled.',
    _exteriorUrls: [photo('spredaj'), photo('zadaj')], _interiorUrls: [photo('sedeži')], coverIndex: 1,
    location: { country: 'SI', region: 'Osrednjeslovenska', city: 'Domžale', lat: null, lng: null },
    contact: { name: 'Oseba Test', phone: '+386 40 000 000', showPhone: true, email: '' },
};
// Belongs to the visit, to an auction (which cannot be edited) or to the order for a paid placement.
const notStored = ['currentStep', 'entryType', 'auctionType', 'durationDays', 'bindingContract', 'cashAllowed', 'startPriceEur', 'reservePriceEur',
    'sellerContract', '_exteriorFiles', '_interiorFiles', 'promotionTier'];

/** The listing as pages get it after the API stored it: columns win over the details. */
const publish = (draft, platform) => {
    const row = JSON.parse(JSON.stringify(listingBody(draft, { exterior: draft._exteriorUrls, interior: draft._interiorUrls }, 'Ime računa')));
    return {
        ...row.data, platform, title: row.title, description: row.description, year: row.year, priceEur: row.price, price: row.price,
        make: row.brand ?? row.data.make, brand: row.brand ?? row.data.brand, model: row.model ?? row.data.model,
    };
};
const draftOf = name => ({ ...emptyDraft(), ...everyExample, ...examples[name] });
const platformOf = name => (['colni', 'jadrnice', 'gumenjaki', 'jet-ski', 'izvenkrmni-motorji'].includes(examples[name].category) && !examples[name].itemType ? 'navtika' : 'avto');
const asText = value => JSON.stringify(value, (key, inner) => typeof inner === 'number' ? String(inner) : inner);

for (const name of Object.keys(examples)) {
    test(`editing a published listing shows everything the seller entered: ${name}`, () => {
        const draft = draftOf(name);
        const reopened = { ...emptyDraft(), ...draftFromListing(publish(draft, platformOf(name))) };
        for (const field of Object.keys(emptyDraft()).filter(key => !notStored.includes(key))) {
            assert.equal(asText(reopened[field]), asText(draft[field]), field);
        }
    });

    test(`saving an edited listing without a change stores the same: ${name}`, () => {
        const platform = platformOf(name);
        const first = publish(draftOf(name), platform);
        assert.deepEqual(publish({ ...emptyDraft(), ...draftFromListing(first) }, platform), first);
    });
}

test('the examples use every field the form has', () => {
    const blank = emptyDraft();
    const unused = Object.keys(blank).filter(field => !notStored.includes(field)
        && Object.keys(examples).every(name => asText(draftOf(name)[field]) === asText(blank[field])));
    assert.deepEqual(unused, []);
});

test('a blank field is stored as unknown, zero as zero', () => {
    const boat = draftOf('boat');
    const details = publish({ ...boat, draughtM: '', berths: '', waterTankL: '' }, 'navtika');
    assert.deepEqual([details.draughtM, details.berths, details.waterTankL], [null, null, null]);
    assert.deepEqual([details.cabins, details.engineHoursUsed, details.rentalPricing.deposit], [0, 0, 0]);
});

test('listings and drafts saved before the change still open', () => {
    assert.equal(draftFromListing({ itemType: 'vehicle', fuel: 'Bencin', condition: 'Used', mileage: 1200, fuelL100km: 6.4 }).fuel, 'Petrol');
    const old = draftFromListing({ platform: 'navtika', fuel: 'Bencin', condition: 'Used', mileage: 1200, fuelL100km: 6.4, linija: NOT_LISTED, connector: 'Type 2, CCS' });
    assert.deepEqual([old.fuel, old.condition, old.mileageKm, old.fuelL100kmCombined, old.linija, old.connectors],
        ['Bencin', 'Rabljeno', '1200', '6.4', '', ['Type 2', 'CCS']]);
    assert.equal(publish({ ...draftOf('car'), previousOwnersCount: '2nd owner' }).previousOwnersCount, 2);
    assert.equal(publish({ ...draftOf('car'), previousOwnersCount: '5 or more' }).previousOwnersCount, 5);
    assert.equal(publish({ ...draftOf('car'), linija: NOT_LISTED }).linija, '');
});

test('a tyre without a year is not published with the current one', () => {
    const nothing = { exterior: [], interior: [] };
    assert.equal(listingBody({ itemType: 'tire', brand: 'Michelin', tireSize: '205/55 R16' }, nothing).year, undefined);
    assert.equal(listingBody({ itemType: 'vehicle', make: 'Audi', model: 'A4', year: '2019' }, nothing).year, 2019);
});

test('a hidden phone number is not part of a published listing', () => {
    const hidden = publish({ ...draftOf('car'), contact: { name: 'Oseba', phone: '+386 40 000 000', showPhone: false } });
    assert.ok(!JSON.stringify(hidden).includes('000 000'));
});

test('a title has at least ten characters and does not repeat the model', () => {
    assert.equal(listingTitle({ make: 'VW', model: 'ID.3', variant: 'ID.3', year: '2022', category: 'avto' }), 'VW ID.3 2022');
    assert.equal(listingTitle({ make: 'Mercedes-Benz', model: 'GLC', variant: 'GLC 220 d', category: 'avto' }), 'Mercedes-Benz GLC 220 d');
    assert.equal(listingTitle({ make: 'VW', model: 'Up', year: '2022', category: 'avto' }), 'VW Up 2022');
    assert.equal(listingTitle({ make: 'VW', model: 'Up', category: 'avto' }), 'VW Up · avto');
    assert.equal(listingTitle({ itemType: 'tire', brand: 'Michelin', tireSize: '205/55 R16' }), 'Michelin 205/55 R16');
    assert.equal(listingTitle({ itemType: 'part', brand: 'Brembo', partTypeLabel: 'Zavorni disk' }), 'Brembo Zavorni disk');
});

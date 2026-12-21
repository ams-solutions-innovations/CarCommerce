import test from 'node:test';
import assert from 'node:assert/strict';
import {
    resolveFilterSpec,
    resolveNavtikaFilterSpec,
    resolveRentalFilterSpec,
    formatSpecChipLabel,
    DIMENSION_FIELD_DEFS,
} from '../../src/data/categoryFilters.js';
import { getEquipmentForCategory } from '../../src/data/equipment.js';
import { COMMERCIAL_TAXONOMY } from '../../src/data/commercialTaxonomy.js';
import { matchesAdvancedSearch } from '../../src/services/advancedSearchFilters.js';

function equipmentValues(cats) {
    return new Set(getEquipmentForCategory(cats).flatMap(g => g.items.map(i => i.value)));
}

test('Avto: car body types show full car filters + Pickup & Cabrio add domain specs', () => {
    const base = resolveFilterSpec('avto', '', []);
    assert.equal(base.odometer, 'km');
    assert.equal(base.showEngine, true);
    assert.equal(base.exterior.doors, true);
    assert.equal(base.interior.cruise, true);
    assert.equal(base.interior.airbags, true);
    assert.equal(base.warranty.nonSmoker, true);
    assert.deepEqual(base.dimensionFields, []);

    const pickup = resolveFilterSpec('avto', '', ['Pick-up']);
    assert.ok(pickup.dimensionFields.includes('pickupSpec'));
    assert.ok(pickup.dimensionFields.includes('payloadKg'));

    const cabrio = resolveFilterSpec('avto', '', ['Kabriolet']);
    assert.ok(cabrio.dimensionFields.includes('cabrioRoof'));

    const eq = equipmentValues(base.equipmentCategories);
    assert.ok(eq.has('Taxi'));
    assert.ok(eq.has('CruiseControl'));
});

test('TovornePrikolice (trailers): NO engine, NO odometer, NO cruise control/airbags/doors/NonSmoker; HAS length, GVW, payload, axles, brakes & trailer equipment', () => {
    const spec = resolveFilterSpec('gospodarska', 'TovornePrikolice', []);
    assert.equal(spec.showEngine, false);
    assert.equal(spec.odometer, 'none');
    assert.equal(spec.exterior.visible, false);
    assert.equal(spec.interior.visible, false);
    assert.equal(spec.interior.cruise, false);
    assert.equal(spec.interior.airbags, false);
    assert.equal(spec.warranty.nonSmoker, false);

    for (const f of ['trailerCouplingClass', 'gvwKg', 'payloadKg', 'curbWeightKg', 'lengthM', 'widthM', 'heightM', 'axles', 'brakeType', 'suspensionType']) {
        assert.ok(spec.dimensionFields.includes(f), `trailer spec missing ${f}`);
    }

    const eq = equipmentValues(spec.equipmentCategories);
    assert.ok(eq.has('TrailerLoadingRamps'));
    assert.ok(eq.has('TrailerABS'));
    assert.ok(!eq.has('CruiseControlC'), 'trailer must not have truck cruise control');
    assert.ok(!eq.has('SleeperCab'), 'trailer must not have sleeper cab');
    assert.ok(!eq.has('Taxi'), 'trailer must not have Taxi');
    assert.ok(!eq.has('NonSmoking'), 'trailer must not have NonSmoking');

    const reefer = resolveFilterSpec('gospodarska', 'TovornePrikolice', ['Polprikolica hlajena (reefer)']);
    assert.ok(reefer.dimensionFields.includes('reeferHoursMax'));
});

test('Every single one of the 13 commercial vrste resolves clean specs and non-empty domain equipment with zero car-only leaks', () => {
    assert.equal(COMMERCIAL_TAXONOMY.length, 13);
    for (const vrsta of COMMERCIAL_TAXONOMY) {
        const spec = resolveFilterSpec('gospodarska', vrsta.key, []);
        assert.ok(spec.dimensionFields.length > 0, `${vrsta.key} should expose domain dimension/capacity fields`);
        const eq = equipmentValues(spec.equipmentCategories);
        assert.ok(eq.size > 0, `${vrsta.key} should have equipment items`);
        assert.ok(!eq.has('Taxi'), `${vrsta.key} must not show Taxi`);
        assert.ok(!eq.has('DrivingSchool'), `${vrsta.key} must not show DrivingSchool`);
        assert.ok(!eq.has('Kadilski'), `${vrsta.key} must not show Kadilski`);
        assert.equal(spec.exterior.doors, false, `${vrsta.key} must not show car door groups 2/3-6/7`);
        assert.equal(spec.interior.upholstery, false, `${vrsta.key} must not show Alcantara/Velur`);
        assert.equal(spec.warranty.nonSmoker, false, `${vrsta.key} must not show NonSmoker`);
    }

    // Spot-check critical commercial sub-profiles:
    const bus = resolveFilterSpec('gospodarska', 'Avtobus', []);
    assert.deepEqual(bus.interior.seats, { min: 9, max: 90 });
    assert.ok(bus.dimensionFields.includes('standingCapacityFrom'));

    const forklift = resolveFilterSpec('gospodarska', 'Vilicarji', []);
    assert.equal(forklift.odometer, 'hours');
    assert.equal(forklift.interior.visible, false);
    assert.ok(forklift.dimensionFields.includes('liftCapacityKg'));
    assert.ok(forklift.dimensionFields.includes('liftHeightM'));
    assert.ok(forklift.dimensionFields.includes('mastType'));

    const plow = resolveFilterSpec('gospodarska', 'Kmetijska', ['Plug']);
    assert.equal(plow.showEngine, false);
    assert.equal(plow.odometer, 'none');
    assert.ok(plow.dimensionFields.includes('workingWidthM'));
    assert.ok(plow.dimensionFields.includes('requiredPowerHp'));
    assert.ok(plow.dimensionFields.includes('furrows'));

    const agriTrailer = resolveFilterSpec('gospodarska', 'Kmetijska', ['Traktorska prikolica (kiper)']);
    assert.equal(agriTrailer.showEngine, false);
    assert.equal(agriTrailer.odometer, 'none');
    assert.ok(agriTrailer.dimensionFields.includes('tipperType'));

    const tractor = resolveFilterSpec('gospodarska', 'Kmetijska', ['Traktor']);
    assert.equal(tractor.showEngine, true);
    assert.equal(tractor.odometer, 'hours');
    assert.ok(tractor.dimensionFields.includes('tractorTransmission'));

    const crane = resolveFilterSpec('gospodarska', 'Gradbena', ['Avtodvigalo (Mobile Crane)']);
    assert.equal(crane.odometer, 'km_and_hours');

    const winch = resolveFilterSpec('gospodarska', 'Gozdarska', ['Gozdarski vitel']);
    assert.equal(winch.showEngine, false);
    assert.equal(winch.odometer, 'none');

    const spreader = resolveFilterSpec('gospodarska', 'Zimska', ['Posipalec soli (samostojni)']);
    assert.equal(spreader.showEngine, false);
    assert.equal(spreader.odometer, 'none');
});

test('Prosti čas: all 5 types distinguish motorized campers vs towed caravans / mobile homes / tent trailers', () => {
    const motorhome = resolveFilterSpec('prosti-cas', '', ['Avtodom']);
    assert.equal(motorhome.showEngine, true);
    assert.equal(motorhome.odometer, 'km');
    assert.equal(motorhome.exterior.doors, false);
    assert.deepEqual(motorhome.interior.seats, { min: 2, max: 7 });
    assert.ok(motorhome.dimensionFields.includes('berths'));
    assert.ok(motorhome.dimensionFields.includes('gvwKg'));

    const caravan = resolveFilterSpec('prosti-cas', '', ['PocitniiskaPrikolica']);
    assert.equal(caravan.showEngine, false);
    assert.equal(caravan.odometer, 'none');
    assert.equal(caravan.interior.visible, false);
    assert.equal(caravan.exterior.visible, false);
    assert.ok(caravan.dimensionFields.includes('gvwKg'));
    assert.ok(caravan.dimensionFields.includes('lengthM'));
    assert.ok(caravan.dimensionFields.includes('axles'));
    assert.ok(caravan.dimensionFields.includes('berths'));
    assert.ok(!equipmentValues(caravan.equipmentCategories).has('ReversingCameraL'));
    assert.ok(equipmentValues(caravan.equipmentCategories).has('MoverL'));

    const mobileHome = resolveFilterSpec('prosti-cas', '', ['MobilnaHisica']);
    assert.equal(mobileHome.showEngine, false);
    assert.equal(mobileHome.odometer, 'none');
    assert.equal(mobileHome.color.visible, false);
    assert.ok(mobileHome.dimensionFields.includes('areaM2'));
    assert.ok(mobileHome.dimensionFields.includes('bedrooms'));
    assert.ok(!equipmentValues(mobileHome.equipmentCategories).has('MoverL'));

    const tentTrailer = resolveFilterSpec('prosti-cas', '', ['SotorskaPrikolica']);
    assert.equal(tentTrailer.showEngine, false);
    assert.equal(tentTrailer.odometer, 'none');
    assert.ok(tentTrailer.dimensionFields.includes('tentTrailerType'));
});

test('Moto: 9 functional profiles (road, offroad, enduro, scooter, snowmobile, EV, ATV, UTV, gokart)', () => {
    const ev = resolveFilterSpec('moto', '', ['EVozila']);
    assert.equal(ev.engineFields.evMode, 'light_ev');
    assert.equal(ev.engineFields.displacement, false);
    assert.equal(ev.engineFields.motoA2, false);
    assert.ok(ev.dimensionFields.includes('lightEvPowerW'));
    assert.ok(ev.dimensionFields.includes('batteryWh'));

    const cross = resolveFilterSpec('moto', '', ['Cross']);
    assert.equal(cross.odometer, 'hours');
    assert.equal(cross.engineFields.motoA2, false);
    assert.ok(cross.dimensionFields.includes('offroadSpec'));

    const sled = resolveFilterSpec('moto', '', ['MotorneSani']);
    assert.equal(sled.odometer, 'km_or_hours');
    assert.ok(sled.dimensionFields.includes('trackLengthIn'));
    assert.ok(equipmentValues(sled.equipmentCategories).has('HeatedThumb'));

    const atv = resolveFilterSpec('moto', '', ['ATV']);
    assert.equal(atv.odometer, 'km_or_hours');
    assert.ok(atv.dimensionFields.includes('quadDrive'));

    const utv = resolveFilterSpec('moto', '', ['UTV']);
    assert.equal(utv.engineFields.fuel, true);
    assert.ok(utv.dimensionFields.includes('utvCabType'));

    const kart = resolveFilterSpec('moto', '', ['Gocart']);
    assert.equal(kart.odometer, 'hours');
    assert.ok(kart.dimensionFields.includes('kartClass'));
});

test('MojaNavtika: all 6 categories hide irrelevant sections and expose domain fields', () => {
    const jetski = resolveNavtikaFilterSpec('jet-ski');
    assert.equal(jetski.showHullAccordion, false);
    assert.equal(jetski.showCabinsBerths, false);
    assert.equal(jetski.showEngineMake, false);
    assert.equal(jetski.showJetSkiFields, true);
    const jsEq = equipmentValues(jetski.equipmentCategories);
    assert.ok(jsEq.has('ibr_brake'));
    assert.ok(!jsEq.has('dishwasher'), 'jet-ski must not show yacht dishwasher');

    const outboard = resolveNavtikaFilterSpec('izvenkrmni-motorji');
    assert.equal(outboard.showEngineAccordion, true);
    assert.equal(outboard.showEngineHours, true, 'outboard engines MUST show engineHoursTo');
    assert.equal(outboard.showOutboardFields, true);
    assert.equal(outboard.showHullAccordion, false);

    const oprema = resolveNavtikaFilterSpec('oprema');
    assert.equal(oprema.showEngineAccordion, false, 'oprema must not show Motor in pogon');
    assert.equal(oprema.showTrailerFields, false);

    const boatTrailer = resolveNavtikaFilterSpec('oprema', ['PrikoliceZaPlovila']);
    assert.equal(boatTrailer.showEngineAccordion, false);
    assert.equal(boatTrailer.showTrailerFields, true);

    const sail = resolveNavtikaFilterSpec('jadrnice');
    assert.equal(sail.showSailFields, true);
    assert.ok(equipmentValues(sail.equipmentCategories).has('furling_mainsail'));

    const rib = resolveNavtikaFilterSpec('gumenjaki');
    assert.equal(rib.showInflatableFields, true);
    assert.ok(!equipmentValues(rib.equipmentCategories).has('washing_machine'));
});

test('Rental filter spec hides seats/car-gear on moto and camper accordion on non-campers', () => {
    const moto = resolveRentalFilterSpec('moto');
    assert.equal(moto.showSeats, false);
    assert.equal(moto.showCamperAccordion, false);
    assert.equal(moto.showMotoSpecs, true);
    assert.equal(moto.showChildSeatAndRoofBox, false);

    const van = resolveRentalFilterSpec('gospodarska');
    assert.equal(van.showVanSpecs, true);
    assert.equal(van.showCamperAccordion, false);
    assert.equal(van.showChildSeatAndRoofBox, false);

    const camper = resolveRentalFilterSpec('pocitniska');
    assert.equal(camper.showCamperAccordion, true);
    assert.equal(camper.showChildSeatAndRoofBox, false);
});

test('matchesAdvancedSearch filters accurately on new dimension, weight, axle, brake & emissionClass params', () => {
    const trailerA = {
        id: 'tr1', category: 'gospodarska', bodyType: 'Prikolica', priceEur: 2800, year: 2022,
        specs: { gvwKg: 2700, payloadKg: 2100, lengthM: 4.5, widthM: 2.0, axles: '2', brakeType: 'Naletna' },
        equipment: ['TrailerLoadingRamps', 'TrailerWinch'],
    };
    const trailerB = {
        id: 'tr2', category: 'gospodarska', bodyType: 'Prikolica', priceEur: 1200, year: 2020,
        specs: { gvwKg: 750, payloadKg: 550, lengthM: 2.5, widthM: 1.3, axles: '1', brakeType: 'Brez' },
        equipment: ['TrailerJockeyWheel'],
    };

    const p1 = new URLSearchParams({ cat: 'gospodarska', gvwFrom: '2000', gvwTo: '3500', lengthFrom: '4', axles: '2', brakeType: 'Naletna' });
    assert.equal(matchesAdvancedSearch(trailerA, p1), true);
    assert.equal(matchesAdvancedSearch(trailerB, p1), false);

    const p2 = new URLSearchParams({ cat: 'gospodarska', gvwTo: '750', brakeType: 'Brez' });
    assert.equal(matchesAdvancedSearch(trailerA, p2), false);
    assert.equal(matchesAdvancedSearch(trailerB, p2), true);

    const carEuro6 = { id: 'c1', category: 'avto', fuel: 'Dizel', emissionClass: 'Euro 6d', priceEur: 18000, year: 2021 };
    assert.equal(matchesAdvancedSearch(carEuro6, new URLSearchParams({ cat: 'avto', emissionClass: 'Euro 6d' })), true);
    assert.equal(matchesAdvancedSearch(carEuro6, new URLSearchParams({ cat: 'avto', emissionClass: 'Euro 4' })), false);

    assert.equal(formatSpecChipLabel('gvwTo', '12000'), 'NDM do 12.000 kg');
    assert.equal(formatSpecChipLabel('gvwTo', '3500'), `NDM do ${(3500).toLocaleString('sl-SI', { useGrouping: 'always' })} kg`);
    assert.equal(formatSpecChipLabel('lengthFrom', '4.5'), 'Dolžina od 4,5 m');
    assert.equal(formatSpecChipLabel('brakeType', 'Naletna'), 'Zavore: Naletna zavora');
    assert.ok(Object.keys(DIMENSION_FIELD_DEFS).length >= 35);
});

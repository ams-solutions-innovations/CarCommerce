// The advanced form and results use the same URL contract and matching rules.
import { parseFormattedNumber } from '../utils/inputFormatters.js';
import { normalizeBodyType } from '../utils/bodyType.js';
import { previousOwnersOf } from '../lib/listingDisplay.js';
import { COMMERCIAL_BY_KEY } from '../data/commercialTaxonomy.js';
import { isNearTown } from '../data/towns.js';
import { DIMENSION_FIELD_DEFS, MOTO_ELECTRIC_TYPES } from '../data/categoryFilters.js';
import { motoCylindersOf } from '../data/searchRelevance.js';

const list=(params,key)=>params.getAll(key).flatMap(value=>value.split(',')).filter(Boolean);
const number = (params, key, fallback = 0) => {
    const raw = params.get(key);
    if (!raw) return fallback;
    const value = /price|mileage/i.test(key) ? parseFormattedNumber(raw) : Number(raw.replace(',', '.'));
    return Number.isFinite(value) ? value : fallback;
};
const array=(params,key)=>{try{const value=JSON.parse(params.get(key)||'[]');return Array.isArray(value)?value.filter(item=>item&&typeof item==='object'&&!Array.isArray(item)).slice(0,20):[];}catch{return [];}};
export function normalizeSearchFuel(value) {
    const key = String(value ?? '').trim().toLowerCase();
    const labels = { petrol: 'Bencin', gasoline: 'Bencin', bencin: 'Bencin', diesel: 'Dizel', dizel: 'Dizel',
        electric: 'Elektrika', elektrika: 'Elektrika', električno: 'Elektrika', ev: 'Elektrika',
        hybrid: 'Hibrid', hibrid: 'Hibrid', 'plug-in hybrid': 'Priključni hibrid',
        'plug-in hibrid': 'Priključni hibrid', 'priključni hibrid': 'Priključni hibrid', phev: 'Priključni hibrid',
        'mild hybrid': 'Blagi hibrid', mhev: 'Blagi hibrid', 'blagi hibrid': 'Blagi hibrid',
        'full hybrid': 'Hibrid', hev: 'Hibrid', 'klasični hibrid': 'Hibrid',
        // The kinds of hybrid as the listing form stores them.
        plugin: 'Priključni hibrid', mildhibrid: 'Blagi hibrid', petrolhybrid: 'Hibrid', dizelhibrid: 'Hibrid' };
    return Object.hasOwn(labels, key) ? labels[key] : String(value ?? '').trim();
}

const electricBodyTypes = MOTO_ELECTRIC_TYPES;
const hybridFuels = new Set(['Hibrid', 'Priključni hibrid', 'Blagi hibrid']);
const engineFamilies = { 'V-Engine': /^V\d/, Inline: /^[RI]\d/, Boxer: /^Boxer-/, 'W-Engine': /^W\d/ };

export function listingSearchFuel(car) {
    const fuel = normalizeSearchFuel(car.fuel);
    if (electricBodyTypes.has(car.bodyType) || electricBodyTypes.has(car.vehicleType)) return 'Elektrika';
    if (fuel !== 'Hibrid') return fuel;
    const subtype = normalizeSearchFuel(car.hybridType);
    if (hybridFuels.has(subtype)) return subtype;
    const description = `${car.variant || ''} ${car.subtitle || ''} ${car.title || ''}`;
    if (/\b(?:plug[ -]?in|phev)\b/i.test(description)) return 'Priključni hibrid';
    if (/\b(?:mild[ -]?hybrid|mhev)\b/i.test(description)) return 'Blagi hibrid';
    return fuel;
}

// A seller states the engine of a hybrid only for a full hybrid. The others carry it in their name: TDI, 300 de, 520d.
const DIESEL_NAME = /\b(?:dizel|diesel|tdi|cdi|hdi|bluehdi|dci|crdi|d-?4d|multijet|d[56]|\d{3}\s?de?)\b/i;
function hybridRunsOn(car, engine) {
    const stated = String(car.hybridType || '').match(/^(petrol|bencin|dizel|diesel)/i)?.[0];
    const diesel = stated ? /^d/i.test(stated) : DIESEL_NAME.test(`${car.fuel} ${car.variant || ''} ${car.subtitle || ''} ${car.title || ''}`);
    return diesel === /^dizel/i.test(engine);
}

// Conditions in the words of the listing form, of older listings and of older addresses.
const CONDITION_NAMES = { Used: 'Rabljeno', New: 'Novo', 'Novo vozilo': 'Novo', 'Razstavno vozilo': 'Razstavno', 'Testno vozilo': 'Razstavno' };
// The colours that the filter names; "Drugo" stands for all the others.
const LISTED_COLORS = new Set(['bela', 'črna', 'siva', 'srebrna', 'modra', 'rdeča', 'zelena', 'rumena', 'rjava', 'zlata', 'oranžna']);

// Until 26 December 2026 the search offered choices that no listing can hold, and named some
// differently from the listing form. Saved links and searches may still carry them.
const NOT_RECORDED = {
    condition: ['DnevnaRegistracija'], history: ['Garaged', 'NonSmoker'], fuel: ['EREV', 'Etanol'], interior: ['DelnoUsnje', 'Blago', 'Velur'],
    ac: ['Brez', 'Ročna', 'Avtomatska1'], features: ['IMU', 'LinkedBraking'], stroke: ['2T', '4T'], engineStroke: ['2T', '4T'], engineType: ['Drugo'],
};
const RENAMED = {
    features: { AntiWheelie: 'WheelieControl' }, exhaustType: { SlipOn: 'slip-on', FullSystem: 'full-system' },
    connector: { Tesla: 'Tesla (NACS)' }, chargingPlug: { Tesla: 'Tesla (NACS)' },
};

export function normalizeSearchParams(params) {
    const normalized = new URLSearchParams();
    for (const [key, value] of params) {
        if (!NOT_RECORDED[key] && !RENAMED[key]) { normalized.append(key, value); continue; }
        const kept = value.split(',').filter(item => !NOT_RECORDED[key]?.includes(item)).map(item => RENAMED[key]?.[item] || item);
        if (kept.some(Boolean) || !value) normalized.append(key, kept.join(','));
    }
    params = normalized;
    if (params.has('condition')) normalized.set('condition', [...new Set(list(params, 'condition').map(value => CONDITION_NAMES[value] || value))].join(','));
    const fuels = [...new Set(list(params, 'fuel').map(normalizeSearchFuel))];
    if (fuels.length) normalized.set('fuel', fuels.join(','));
    const plugIn = fuels.includes('Priključni hibrid') ||
        list(params, 'hybridType').some(value => normalizeSearchFuel(value) === 'Priključni hibrid');
    if (plugIn && !fuels.includes('Elektrika') && normalized.has('rangeKmFrom') && !normalized.has('phevRangeKmFrom')) {
        normalized.set('phevRangeKmFrom', normalized.get('rangeKmFrom'));
        normalized.delete('rangeKmFrom');
    }
    if (!normalized.has('city')) normalized.delete('radius');
    if (normalized.has('chargingPlug') && !normalized.has('connector')) {
        normalized.set('connector', normalized.get('chargingPlug'));
    }
    normalized.delete('chargingPlug');
    if (!normalized.has('bodyType') && normalized.has('bodyTypes')) normalized.set('bodyType', normalized.get('bodyTypes'));
    normalized.delete('bodyTypes');
    return normalized;
}

const category=value=>['motor','moto'].includes(value)?'moto':value;
// The search offers machinery (diggers, tractors, forklifts) among commercial vehicles.
const isCommercial = value => value === 'gospodarska' || value === 'mehanizacija';
export const inCategory = (listed, wanted) => category(listed) === category(wanted) || (wanted === 'gospodarska' && isCommercial(listed));
const bodyType = value => normalizeBodyType(value).toLowerCase();
const CAR_BODIES = new Set(['limuzina', 'terensko', 'karavan', 'kombilimuzina', 'kabriolet', 'coupe', 'enoprostorec', 'pick-up', 'sportni', 'kombi']);
const numeric=value=>typeof value==='number'?value:Number(String(value).trim().replace(/[^\d.,]/g,'').replace(/\.(?=\d{3}\b)/g,'').replace(',','.'));
// Choices of the search form that sellers enter as equipment.
const RECORDED_AS = {
    parking: { Spredaj: ['ParkSensorFront'], Zadaj: ['ParkSensorRear'], Kamera: ['RearCamera', 'Camera360', 'Camera3D'], Samodejno: ['AutoParking', 'MemoryParking', 'RemoteParking'] },
    airbags: { Sprednje: ['AirbagDriver', 'AirbagPassenger'], Stranske: ['AirbagSide'], Zavesa: ['AirbagCurtain'], Kolenske: ['AirbagKnee'] },
    cruiseControl: { Tempomat: ['CruiseControl', 'AdaptiveCruise', 'AdaptiveCruiseStopGo', 'PredictiveCruise'], ACC: ['AdaptiveCruise', 'AdaptiveCruiseStopGo', 'PredictiveCruise'] },
    interior: { Usnje: ['Leather'], Alcantara: ['Alcantara'] },
    ac: { Avtomatska2: ['Climate2Zone'], 'Avtomatska3+': ['Climate3Zone', 'Climate4Zone'] },
};
// A seller who states the kind of tow bar has one.
const equipment=car=>new Set([...(Array.isArray(car.features)?car.features:[]),...(Array.isArray(car.equipment)?car.equipment:[]),...(car.trailerCoupling?['TowBar']:[])]);

// Canonical model alias equivalences between catalog (English) and listings (Slovenian)
const MODEL_ALIAS_GROUPS = [
    ['Series 1', 'Serija 1', '1 Series'],
    ['Series 2', 'Serija 2', '2 Series'],
    ['Series 3', 'Serija 3', '3 Series'],
    ['Series 4', 'Serija 4', '4 Series'],
    ['Series 5', 'Serija 5', '5 Series'],
    ['Series 6', 'Serija 6', '6 Series'],
    ['Series 7', 'Serija 7', '7 Series'],
    ['Series 8', 'Serija 8', '8 Series'],
    ['A-Class', 'A-Razred', 'Razred A'],
    ['B-Class', 'B-Razred', 'Razred B'],
    ['C-Class', 'C-Razred', 'Razred C'],
    ['E-Class', 'E-Razred', 'Razred E'],
    ['S-Class', 'S-Razred', 'Razred S'],
    ['G-Class', 'G-Razred', 'Razred G'],
    ['V-Class', 'V-Razred', 'Razred V'],
    ['RS 3', 'RS3'],
    ['RS 4', 'RS4'],
    ['RS 5', 'RS5'],
    ['RS 6', 'RS6'],
    ['RS 7', 'RS7'],
];

export function getEquivalentModels(modelName) {
    if (!modelName) return [];
    const norm = modelName.trim().toLowerCase();
    for (const group of MODEL_ALIAS_GROUPS) {
        if (group.some(m => m.toLowerCase() === norm)) {
            return group;
        }
    }
    return [modelName.trim()];
}

export function modelsMatch(carModel, filterModel) {
    if (!carModel || !filterModel) return false;
    if (carModel === filterModel) return true;
    const eq = getEquivalentModels(filterModel).map(m => m.toLowerCase());
    return eq.includes(carModel.trim().toLowerCase());
}

export function makesMatch(carMake, filterMake) {
    if (!carMake || !filterMake) return false;
    if (carMake === filterMake) return true;
    const c = carMake.trim().toLowerCase();
    const f = filterMake.trim().toLowerCase();
    if (c === f) return true;
    if ((c === 'bmw motorrad' && f === 'bmw') || (c === 'bmw' && f === 'bmw motorrad')) return true;
    if ((c === 'vw' && f === 'volkswagen') || (c === 'volkswagen' && f === 'vw')) return true;
    return false;
}

export function variantsMatch(car, filterVariant) {
    if (!filterVariant) return true;
    const vLower = filterVariant.trim().toLowerCase();
    const carVariant = (car.variant || '').toLowerCase();
    const titleStr = (car.title || '').toLowerCase();
    const subtitleStr = (car.subtitle || '').toLowerCase();
    const bodyStr = (car.bodyType || '').toLowerCase();
    const segStr = (car.segment || '').toLowerCase();

    if (carVariant && (carVariant === vLower || carVariant.includes(vLower) || vLower.includes(carVariant))) {
        return true;
    }
    if (titleStr.includes(vLower) || subtitleStr.includes(vLower)) {
        return true;
    }
    // Check body-style variant synonyms (e.g. "Astra Karavan" <-> "Sports Tourer", "Hatchback" <-> "Kombilimuzina")
    if (vLower.includes('karavan') || vLower.includes('sports tourer') || vLower.includes('touring') || vLower.includes('avant') || vLower.includes('variant') || vLower.includes('combi')) {
        if (bodyStr === 'karavan' || segStr.includes('wagon') || segStr.includes('karavan') || titleStr.includes('sports tourer') || titleStr.includes('touring') || titleStr.includes('avant') || subtitleStr.includes('sports tourer') || subtitleStr.includes('touring') || subtitleStr.includes('avant')) {
            return true;
        }
    }
    if (vLower.includes('hatchback') || vLower.includes('kombilimuzina')) {
        if (bodyStr === 'kombilimuzina' || segStr.includes('hatchback') || segStr.includes('kombilimuzina')) {
            return true;
        }
    }
    if (vLower.includes('limuzina') || vLower.includes('sedan') || vLower.includes('grand sport') || vLower.includes('limousine')) {
        if (bodyStr === 'limuzina' || segStr.includes('sedan') || segStr.includes('limuzina') || titleStr.includes('grand sport') || subtitleStr.includes('grand sport')) {
            return true;
        }
    }
    if (vLower.includes('cabrio') || vLower.includes('kabriolet')) {
        if (bodyStr === 'kabriolet' || segStr.includes('convertible') || segStr.includes('cabrio')) {
            return true;
        }
    }
    if (vLower.includes('coupe') || vLower.includes('gtc')) {
        if (bodyStr === 'coupe' || segStr.includes('coupe')) {
            return true;
        }
    }
    return false;
}

export function matchesSearchBodyType(car, type, electric = listingSearchFuel(car) === 'Elektrika') {
    const cat = category(car.category);
    if (!type) return true;
    if (type === 'Damaged') return car.isDamaged || car.condition === 'Poškodovano' || car.damaged === 'only';
    if (type === 'Oldtimer') return car.condition === 'Starodobnik' || (car.year && parseInt(car.year, 10) < 1995);
    if (type === 'EVozila') return electric;

    // Exact matching for bodyType or vehicleType
    if (bodyType(car.bodyType) === bodyType(type) || bodyType(car.vehicleType) === bodyType(type)) return true;

    // The listing form once offered both as one choice.
    if (type === 'UTV' && car.bodyType === 'atv_utv') return true;

    // Heuristic matching for cars (only if cat is avto/car or empty)
    if (cat === 'avto' || cat === 'car' || !cat) {
        const seg = (car.segment || '').toLowerCase();
        const title = (car.title || '').toLowerCase();
        const typeLower = type.toLowerCase();
        if (typeLower === 'limuzina') {
            return seg.includes('sedan') || seg.includes('limuzina');
        } else if (typeLower === 'kombilimuzina') {
            return seg.includes('hatchback') || seg.includes('kombilimuzina');
        } else if (typeLower === 'karavan') {
            return seg.includes('wagon') || seg.includes('karavan') || title.includes('avant') || title.includes('touring') || title.includes('sports tourer') || title.includes('karavan');
        } else if (typeLower === 'terensko' || typeLower === 'suv') {
            return seg.includes('suv') || seg.includes('terensko') || seg.includes('crossover');
        } else if (typeLower === 'enoprostorec') {
            return seg.includes('minivan') || seg.includes('enoprostorec') || seg.includes('mpv');
        } else if (typeLower === 'coupe') {
            return seg.includes('coupe') || title.includes('coupe');
        } else if (typeLower === 'kabriolet') {
            return seg.includes('convertible') || seg.includes('cabriolet') || seg.includes('kabriolet') || title.includes('cabrio') || title.includes('kabriolet');
        } else if (typeLower === 'sportni' || typeLower === 'športni') {
            return seg.includes('sport') || seg.includes('coupe') || title.includes('sport');
        } else if (typeLower === 'pick-up') {
            return seg.includes('pick') || seg.includes('pickup') || title.includes('pick') || title.includes('pickup');
        } else if (typeLower === 'kombi' || typeLower === 'dostavnik') {
            return seg.includes('kombi') || seg.includes('dostav') || seg.includes('van');
        } else if (typeLower === 'drugo') {
            const commonSegs = ['sedan', 'limuzina', 'hatchback', 'kombilimuzina', 'wagon', 'karavan', 'minivan', 'enoprostorec', 'mpv', 'suv', 'terensko', 'crossover', 'coupe', 'convertible', 'cabriolet', 'kabriolet', 'sport', 'pick', 'kombi', 'dostav', 'van'];
            return !CAR_BODIES.has(bodyType(car.bodyType || car.vehicleType)) && !commonSegs.some(s => seg.includes(s));
        }
    }

    // Heuristic matching for commercial vehicles (gospodarska)
    if (isCommercial(cat)) {
        const seg = (car.segment || '').toLowerCase();
        const typeLower = type.toLowerCase();

        // Match main Vrste
        if (typeLower === 'dostavna' && (seg.includes('dostav') || seg.includes('van'))) return true;
        if (typeLower === 'tovorna' && (seg.includes('tovorn') || seg.includes('truck') || seg.includes('lorry'))) return true;
        if (typeLower === 'tovorneprikolice' && (seg.includes('prikolic') || seg.includes('trailer'))) return true;
        if (typeLower === 'avtobus' && (seg.includes('avtobus') || seg.includes('bus') || seg.includes('coach'))) return true;
        if (typeLower === 'gradbena' && seg.includes('gradben')) return true;
        if (typeLower === 'kmetijska' && seg.includes('kmetijsk')) return true;
        if (typeLower === 'gozdarska' && seg.includes('gozdarsk')) return true;
        if (typeLower === 'komunalna' && seg.includes('komunaln')) return true;
        if (typeLower === 'vilicarji' && (seg.includes('viličar') || seg.includes('forklift'))) return true;
        if (typeLower === 'interventna' && seg.includes('interventn')) return true;
        if (typeLower === 'letaliska' && seg.includes('letališk')) return true;
        if (typeLower === 'kamnolom' && seg.includes('kamnolom')) return true;
        if (typeLower === 'zimska' && seg.includes('zimsk')) return true;

        // Commercial parent-child taxonomy expansion
        const commVrsta = COMMERCIAL_BY_KEY[type];
        if (commVrsta) {
            return commVrsta.categories.some(catObj => {
                const catVal = typeof catObj === 'object' ? catObj.value : catObj;
                return car.bodyType === catVal || car.vehicleType === catVal;
            });
        }
        // Sellers choose only the group: a listing under "Tovorna" may well be a "Vlačilec".
        return Boolean(COMMERCIAL_BY_KEY[normalizeBodyType(car.bodyType)]?.categories.some(({ value }) => value === type));
    }

    return false;
}

export function serializeAdvancedForm(form,{activeTab,vehicles=[],excludedVehicles=[],cylFilters=[],powerUnit='kw'}){
    const params=new URLSearchParams();
    const grouped=new Map();
    const fields=new Map();
    for(const field of form.elements){if(!field.name)continue;const values=fields.get(field.name)||[];values.push(field);fields.set(field.name,values);}
    const visibilityGroups = '[hidden], .adv-accordion, .car-only-field, .moto-only-field, .ah-electric-filters, label.chip, #hybridTypeGroup, .fg, .trow, [data-spec-field], [data-warranty-field]';
    const visible = field => {
        for (let group = field.closest(visibilityGroups); group; group = group.parentElement?.closest(visibilityGroups)) {
            if (group.hidden || group.style.display === 'none') return false;
        }
        return true;
    };
    for(const [key,value] of new FormData(form)){
        if(!String(value).trim()||['cat','make','model','variant','linija'].includes(key)&&vehicles.length)continue;
        // Equipment names occur in both car and motorcycle sections. Match the
        // successful control by value and category, rather than the last name.
        const field=fields.get(key)?.find(el=>el.value===String(value)&&!el.disabled&&(!['checkbox','radio'].includes(el.type)||el.checked)&&visible(el));
        if(!field)continue;
        const values=grouped.get(key)||[];if(!values.includes(String(value)))values.push(String(value));grouped.set(key,values);
    }
    for(const [key,values] of grouped)params.set(key,values.join(','));
    for(const key of ['priceFrom','priceTo','startPriceFrom','startPriceTo','bidPriceFrom','bidPriceTo','mileageFrom','mileageTo','engineHoursFrom','engineHoursTo'])if(params.has(key))params.set(key,String(parseFormattedNumber(params.get(key))));
    for(const key of ['powerFrom','powerTo'])if(params.has(key))params.set(key,String(powerUnit==='km'?Math.round(Number(params.get(key))/1.35962):Number(params.get(key))));
    params.set('cat',activeTab);params.set('advanced','1');
    if (['avto', 'moto'].includes(activeTab)) params.delete('vtype');
    if(vehicles.length)params.set('vehicles',JSON.stringify(vehicles));
    if(excludedVehicles.length)params.set('excludedVehicles',JSON.stringify(excludedVehicles));
    if (activeTab === 'moto' && !form.querySelector('[data-moto-combustion]')?.hidden && cylFilters.length) {
        params.set('cylFilters', JSON.stringify(cylFilters));
        params.delete('cylinders');
        params.delete('cylinderLayout');
    }
    if (params.get('damaged') === 'all') params.delete('damaged');
    return normalizeSearchParams(params);
}

export function matchesVehicleOffer(listing, params) {
    if (listing.entryType === 'auction') return false;
    const rental = listing.isRental || listing.listingType === 'rental';
    if (Boolean(rental) !== (params.get('najem') === '1')) return false;
    if (params.has('seller') && listing.ownerId !== params.get('seller')) return false;
    return matchesAdvancedSearch(listing, params);
}

export function matchesAdvancedSearch(car,params){
    const actualFuel = listingSearchFuel(car);
    const electric = actualFuel === 'Elektrika';
    const plugIn = actualFuel === 'Priključni hibrid';
    const hybrid = hybridFuels.has(actualFuel);
    car={...car,condition:CONDITION_NAMES[car.condition]||car.condition,engineHours:car.engineHours??car.engineHoursUsed,displacementCc:car.displacementCc??car.engineCc,seats:car.seats??car.seatsCount,drivetrain:car.drivetrain||String(car.driveType||'').split(' ')[0],paintwork:car.paintwork||({solid:'Navadna',metallic:'Metallic',pearl:'Pearl',matte:'Mat'})[car.colorType],fuelL100kmCombined:car.fuelL100kmCombined??car.fuelL100km,sellerType:!car.sellerType||car.sellerType==='private'?'private':'dealer'};
    if(car.itemType&&car.itemType!=='vehicle')return false;
    if(params.get('cat')&&!inCategory(car.category,params.get('cat')))return false;
    const matchesVehicle = vehicle =>
        (!vehicle.make || makesMatch(car.make, vehicle.make)) &&
        (!vehicle.model || modelsMatch(car.model, vehicle.model)) &&
        variantsMatch(car, vehicle.variant) &&
        (!(vehicle.linija || vehicle.line) || (car.linija || car.line) === (vehicle.linija || vehicle.line));
    if(array(params,'excludedVehicles').some(matchesVehicle))return false;
    const vehicles=array(params,'vehicles');
    const dropdown = ['make', 'model', 'variant', 'linija', 'line'].filter(key => params.has(key));
    const matchesDropdown = dropdown.length && dropdown.every(key =>
        list(params, key).some(value => matchesVehicle({ [key]: value })));
    if ((vehicles.length || dropdown.length) && !matchesDropdown && !vehicles.some(matchesVehicle)) return false;
    const body=list(params,'bodyType');
    if (body.length && !body.some(value => matchesSearchBodyType(car, value, electric))) return false;
    const price=Number(car.salePriceEur||car.priceEur||car.priceRaw)||0;
    if(car.callForPrice||!price){if(params.get('showNoPrice')==='false'||((params.has('priceFrom')||params.has('priceTo'))&&params.get('includeCallForPrice')!=='1'))return false;}
    else if(price<number(params,'priceFrom')||price>number(params,'priceTo',Infinity))return false;
    const ranges=[['year','yearFrom','yearTo'],['mileageKm','mileageFrom','mileageTo'],['engineHours','engineHoursFrom','engineHoursTo'],['powerKw','powerFrom','powerTo'],['displacement','displacementFrom','displacementTo'],['seats','seatsFrom','seatsTo']];
    for(const [key,from,to] of ranges){if(!params.has(from)&&!params.has(to)||key==='displacement'&&electric)continue;const raw=key==='mileageKm'?car.mileageKm??car.mileage:key==='displacement'?car.displacementCc??car.displacement:car[key];if(raw==null||raw===''||numeric(raw)<number(params,from)||numeric(raw)>number(params,to,Infinity))return false;}
    const doorGroups=list(params,'doors');if(doorGroups.length&&!doorGroups.some(value=>value===String(car.doors)||value.split('/').includes(String(car.doorsCount))))return false;
    const fields={condition:'condition',transmission:'transmission',drivetrain:'drivetrain',driveType:'drivetrain',motoDrivetrain:'motoDrivetrain',color:'color',paintwork:'paintwork',trailerCoupling:'trailerCoupling',exhaustBrand:'exhaustBrand',exhaustType:'exhaustType'};
    for(const [key,field] of Object.entries(fields)){
        if (key === 'transmission' && electric) continue;
        const values=list(params,key);
        let actual = car[field] ?? '';
        if (key === 'motoDrivetrain') actual ||= car.drivetrain || '';
        if (key === 'color' && values.includes('Drugo') && actual && !LISTED_COLORS.has(actual.toLowerCase())) continue;
        if (key === 'transmission') actual = ({ Manual: 'Ročni', Automatic: 'Avtomatski' })[actual] || actual;
        const driveCode = value => ({ '4x4': 'awd', spredaj: 'fwd', zadaj: 'rwd' })[value.toLowerCase()] || value.toLowerCase();
        const valueKey = value => ['drivetrain', 'driveType'].includes(key) ? driveCode(value) : value.toLowerCase();
        if(values.length&&!values.some(value=>valueKey(value)===valueKey(String(actual ?? ''))))return false;
    }
    const selectedConfigs = [...list(params, 'engineConfig'), ...list(params, 'engineType')];
    const engineConfigs = selectedConfigs.filter(value => !engineFamilies[value] || !selectedConfigs.some(child => engineFamilies[value].test(child)));
    if(engineConfigs.length && (!electric || engineConfigs.includes('Electric'))){
        const carLayout=[car.engineLayout, car.engineConfig, car.engineType, car.engine_code, car.subtitle, car.variant, car.title].filter(Boolean).join(' ').toLowerCase();
        const matchesCfg=engineConfigs.some(cfg=>{
            const c=cfg.toLowerCase();
            if(c==='v-engine'||c==='v-motor')return /\bv(?:\d|[-\s]motor)/.test(carLayout);
            if(c==='inline'||c==='vrstni')return /\b[ri]\d|vrstni|inline|\btdi|\btsi/.test(carLayout);
            if(c==='boxer'||c==='bokser')return carLayout.includes('boxer')||carLayout.includes('bokser')||/\bb[246]\b/.test(carLayout);
            if(c==='enovaljni')return /\bi1\b|enovalj/.test(carLayout);
            if(c==='w-engine'||c==='w-motor')return carLayout.includes('w12')||carLayout.includes('w16')||carLayout.includes('w-');
            if(c==='rotary'||c==='wankel')return carLayout.includes('rotary')||carLayout.includes('wankel');
            if(c==='electric')return carLayout.includes('elektr')||car.fuel==='Elektrika'||car.fuel==='Electric';
            if(c==='hybrid')return hybrid||carLayout.includes('hybrid')||carLayout.includes('hibrid');
            if(c.startsWith('v'))return carLayout.includes(c);
            if(c.startsWith('r'))return carLayout.includes(c)||carLayout.includes('i'+c.slice(1));
            if(c.startsWith('boxer-'))return carLayout.includes(c)||carLayout.includes('b'+c.slice(6));
            return carLayout.includes(c);
        });
        if(!matchesCfg)return false;
    }
    const fuels=list(params,'fuel').map(normalizeSearchFuel);
    // The sidebar offers the kind and the engine of a hybrid as fuels. Each of them narrows "Hibrid".
    const hybridKinds = fuels.filter(value => value === 'Priključni hibrid' || value === 'Blagi hibrid');
    const hybridFuel = fuels.filter(value => value === 'Bencin hibrid' || value === 'Dizel hibrid');
    if (fuels.length && !(hybrid
        ? (hybridKinds.length ? hybridKinds.includes(actualFuel) : hybridFuel.length || fuels.includes('Hibrid')) && (!hybridFuel.length || hybridFuel.some(value => hybridRunsOn(car, value)))
        : fuels.includes(actualFuel))) return false;
    const hybridTypes=list(params,'hybridType');
    if(hybridTypes.length && hybrid){
        const carHType=((car.hybridType||'')+' '+(car.subtitle||'')+' '+(car.variant||'')+' '+(car.title||'')).toLowerCase();
        const matchesHType=hybridTypes.some(ht=>{
            const htl=ht.toLowerCase();
            if(htl.includes('plug-in')||htl.includes('phev'))return plugIn;
            if(htl.includes('blagi')||htl.includes('mhev'))return actualFuel==='Blagi hibrid';
            if(htl.includes('klasični')||htl.includes('hev'))return actualFuel==='Hibrid';
            return carHType.includes(htl);
        });
        if(!matchesHType)return false;
    }
    const hybridEngines=list(params,'hybridEngine');
    if (hybridEngines.length && hybrid && !hybridEngines.some(value => hybridRunsOn(car, value))) return false;
    const damaged=car.isDamaged||car.damaged==='only'||car.condition==='Poškodovano'||car.condition==='Za dele';
    if(params.get('damaged')==='only'&&!damaged||params.get('damaged')==='exclude'&&damaged)return false;
    if(params.get('a2Eligible')==='yes'&&car.a2Eligible!==true)return false;
    const cylinderFilters=array(params,'cylFilters');
    // The form asks for the layout ("V2 90°"), from which the number of cylinders follows.
    const layout = String(car.engine_code || car.engineCode || car.cylinder_layout || car.engineConfig || '');
    const cylinders = car.engine_type === 'Wankel' || car.stroke === 'Wankel' ? 'Wankel' : String(car.cylinders || motoCylindersOf(layout));
    const matchCylinder = filter => cylinders === String(filter.cylinders) && (!filter.layout || layout.startsWith(filter.layout.replace(' (vsi)', '')));
    if(!electric && cylinderFilters.length){const include=cylinderFilters.filter(item=>!item.exclude);if(include.length&&!include.some(matchCylinder)||cylinderFilters.filter(item=>item.exclude).some(matchCylinder))return false;}
    else if(!electric && params.get('cylinders')&&!matchCylinder({cylinders:params.get('cylinders'),layout:params.get('cylinderLayout')}))return false;
    const features=equipment(car);
    if (electric || plugIn) {
        const legacyOnlyPlugin = !fuels.includes('Elektrika') && (fuels.includes('Priključni hibrid') || hybridTypes.some(value => normalizeSearchFuel(value) === 'Priključni hibrid'));
        const minRange = Number(electric ? (legacyOnlyPlugin ? 0 : params.get('rangeKmFrom')) :
            (params.get('phevRangeKmFrom') ?? (legacyOnlyPlugin ? params.get('rangeKmFrom') : null)));
        const range = Number(car.electricRangeKm ?? car.rangeKm);
        if (minRange > 0 && (!Number.isFinite(range) || range < minRange)) return false;
        if (number(params, 'batteryKwhFrom') > 0 && !(Number(car.batteryKwh) >= number(params, 'batteryKwhFrom'))) return false;
        if (number(params, 'batteryHealthFrom') > 0) {
            const soh = Number(car.batteryHealthPct ?? car.batterySoh ?? car.batteryHealth);
            if (!Number.isFinite(soh) || soh < number(params, 'batteryHealthFrom')) return false;
        }
        if (params.get('chargeTimeTo') && !(car.chargeTimeMinutes != null && Number(car.chargeTimeMinutes) <= number(params, 'chargeTimeTo'))) return false;
        const connectors = [...list(params, 'connector'), ...list(params, 'chargingPlug')];
        const available = Array.isArray(car.connectors) ? car.connectors : String(car.connector || '').split(',');
        if (connectors.length && !connectors.some(value => available.some(connector => String(connector).trim().toLowerCase() === value.toLowerCase()))) return false;
    }
    if(params.get('consumptionTo')&&!electric&&(car.fuelL100kmCombined==null||Number(car.fuelL100kmCombined)>Number(params.get('consumptionTo'))))return false;
    const emissionClasses = list(params, 'emissionClass');
    if (emissionClasses.length && !electric) {
        const actualEuro = String(car.emissionClass || car.euroClass || car.emissionStandard || '').trim().toLowerCase();
        if (!actualEuro || !emissionClasses.some(v => v.trim().toLowerCase() === actualEuro)) return false;
    }
    const warrantyVals = list(params, 'warranty');
    if (warrantyVals.length) {
        const wMonths = Number(car.warrantyMonths) || 0;
        const wRaw = Array.isArray(car.warranty) ? car.warranty : (car.warranty ? [String(car.warranty)] : []);
        const hasWarranty = Boolean(car.warrantyIncluded || wMonths > 0 || wRaw.length || features.has('Warranty'));
        const ok = warrantyVals.some(v => {
            if (v === 'Warranty') return hasWarranty;
            if (v === '12m') return wMonths >= 12 || wRaw.includes('12m');
            if (v === '24m') return wMonths >= 24 || wRaw.includes('24m');
            if (v === 'Factory') return Boolean(car.factoryWarranty || wRaw.includes('Factory'));
            return wRaw.includes(v);
        });
        if (!ok) return false;
    }
    // Dynamic category-specific dimension, weight, capacity & technical filters
    for (const def of Object.values(DIMENSION_FIELD_DEFS)) {
        const rawSpec = car[def.listingKey] ?? car.specs?.[def.listingKey] ?? car.data?.[def.listingKey];
        if (def.type === 'range') {
            if (!params.has(def.paramFrom) && !params.has(def.paramTo)) continue;
            const val = rawSpec == null || rawSpec === '' ? NaN : numeric(rawSpec);
            if (!Number.isFinite(val)) return false;
            if (params.has(def.paramFrom) && val < number(params, def.paramFrom)) return false;
            if (params.has(def.paramTo) && val > number(params, def.paramTo, Infinity)) return false;
        } else if (def.type === 'min') {
            if (!params.has(def.param)) continue;
            const val = rawSpec == null || rawSpec === '' ? NaN : numeric(rawSpec);
            if (!Number.isFinite(val) || val < number(params, def.param)) return false;
        } else if (def.type === 'max') {
            if (!params.has(def.param)) continue;
            const val = rawSpec == null || rawSpec === '' ? NaN : numeric(rawSpec);
            if (!Number.isFinite(val) || val > number(params, def.param, Infinity)) return false;
        } else if (def.type === 'chips') {
            const wanted = list(params, def.param);
            if (!wanted.length) continue;
            const recorded = Array.isArray(rawSpec) ? rawSpec : (rawSpec != null && rawSpec !== '' ? [rawSpec] : []);
            if (!recorded.length) return false;
            const matched = wanted.some(w => {
                if (w.endsWith('+')) {
                    const floor = Number(w.slice(0, -1));
                    return recorded.some(r => String(r).trim().toLowerCase() === w.toLowerCase() || (Number.isFinite(Number(r)) && Number(r) >= floor));
                }
                return recorded.some(r => String(r).trim().toLowerCase() === w.trim().toLowerCase());
            });
            if (!matched) return false;
        }
    }
    if(list(params,'features').some(value=>!features.has(value)))return false;
    const custom=(car.customEquipment||[]).map(item=>typeof item==='string'?item:item.value);
    if(list(params,'customEquipment').some(value=>!custom.includes(value)))return false;
    const states = (key, value) => [car[key]].flat().includes(value) || features.has(value)
        || Boolean(RECORDED_AS[key]?.[value]?.some(item => features.has(item)));
    // One interior or air conditioning is enough, a car can have all the others at once.
    for (const key of ['interior', 'ac']) {
        const values = list(params, key);
        if (values.length && !values.some(value => states(key, value))) return false;
    }
    if (['parking', 'airbags', 'cruiseControl', 'history'].some(key => list(params, key).some(value => !states(key, value)))) return false;
    const ownersParam = params.get('owners');
    if (ownersParam) {
        const carOwners = previousOwnersOf(car);
        const hist = Array.isArray(car.history) ? car.history : (car.history ? [car.history] : []);
        const isFirst = hist.includes('FirstOwner') || features.has('FirstOwner');
        if (ownersParam === '1') {
            if (carOwners != null ? Number(carOwners) !== 1 : !isFirst) return false;
        } else if (ownersParam === '4+') {
            if (carOwners == null || Number(carOwners) < 4) return false;
        } else {
            if (carOwners == null || Number(carOwners) !== Number(ownersParam)) return false;
        }
    }
    const originParam = params.get('origin');
    if (originParam) {
        const knownOrigins = ['SI', 'IT', 'HR', 'AT', 'HU', 'DE'];
        const rawOrigin = String(car.origin || car.originCountry || car.countryOfOrigin || '').trim().toUpperCase();
        const hist = Array.isArray(car.history) ? car.history : (car.history ? [car.history] : []);
        const isSlOrigin = hist.includes('SlovenianOrigin') || features.has('SlovenianOrigin') || rawOrigin === 'SI' || rawOrigin === 'SLOVENIJA';
        if (originParam === 'SI') {
            if (!isSlOrigin) return false;
        } else if (originParam === 'other') {
            if (isSlOrigin || !rawOrigin || knownOrigins.includes(rawOrigin)) return false;
        } else {
            if (rawOrigin !== originParam) return false;
        }
    }
    const vendor=list(params,'vendor');if(vendor.length&&!vendor.includes(car.sellerType==='private'?'Private':'Dealer'))return false;
    if(params.get('country')&&car.location?.country!==params.get('country')&&car.country!==params.get('country'))return false;
    if(params.get('region')&&car.location?.region!==params.get('region'))return false;
    if(params.get('sellerType')&&car.sellerType!==params.get('sellerType'))return false;
    if(params.get('onlySale')==='true'&&!car.salePriceEur)return false;
    if (params.get('city') && !isNearTown({ city: car.city, ...car.location }, params.get('city'), Number(params.get('radius')) || 0)) return false;
    if(params.get('najem')==='1'&&!car.isRental)return false;
    return true;
}

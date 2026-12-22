// The advanced form and results use the same URL contract and matching rules.
import { parseFormattedNumber } from '../utils/inputFormatters.js';
import { normalizeBodyType } from '../utils/bodyType.js';
import { COMMERCIAL_BY_KEY } from '../data/commercialTaxonomy.js';
import { DIMENSION_FIELD_DEFS, MOTO_ELECTRIC_TYPES } from '../data/categoryFilters.js';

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
        'full hybrid': 'Hibrid', hev: 'Hibrid', 'klasični hibrid': 'Hibrid' };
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

export function normalizeSearchParams(params) {
    const normalized = new URLSearchParams(params);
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
const bodyType = value => normalizeBodyType(value).toLowerCase();
const numeric=value=>typeof value==='number'?value:Number(String(value).trim().replace(/[^\d.,]/g,'').replace(/\.(?=\d{3}\b)/g,'').replace(',','.'));
const equipment=car=>new Set([...(Array.isArray(car.features)?car.features:[]),...(Array.isArray(car.equipment)?car.equipment:[])]);
const cityPoints={'ljubljana':[46.0569,14.5058],'maribor':[46.5547,15.6459],'celje':[46.2397,15.2677],'koper':[45.5481,13.7302],'kranj':[46.2389,14.3556],'novo mesto':[45.803,15.1689]};
function distanceKm(a,b){const rad=value=>value*Math.PI/180;const dlat=rad(b[0]-a[0]);const dlng=rad(b[1]-a[1]);const h=Math.sin(dlat/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dlng/2)**2;return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));}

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
            return !commonSegs.some(s => seg.includes(s));
        }
    }

    // Heuristic matching for commercial vehicles (gospodarska)
    if (cat === 'gospodarska') {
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
    for(const key of ['priceFrom','priceTo','startPriceFrom','startPriceTo','mileageFrom','mileageTo','engineHoursFrom','engineHoursTo'])if(params.has(key))params.set(key,String(parseFormattedNumber(params.get(key))));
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
    return matchesAdvancedSearch(listing, params);
}

export function matchesAdvancedSearch(car,params){
    const actualFuel = listingSearchFuel(car);
    const electric = actualFuel === 'Elektrika';
    const plugIn = actualFuel === 'Priključni hibrid';
    const hybrid = hybridFuels.has(actualFuel);
    car={...car,condition:({Used:'Rabljeno',New:'Novo','Novo vozilo':'Novo','Razstavno vozilo':'Razstavno'})[car.condition]||car.condition,engineHours:car.engineHours??car.engineHoursUsed,displacementCc:car.displacementCc??car.engineCc,seats:car.seats??car.seatsCount,drivetrain:car.drivetrain||String(car.driveType||'').split(' ')[0],paintwork:car.paintwork||({solid:'Navadna',metallic:'Metallic',pearl:'Pearl',matte:'Mat'})[car.colorType],fuelL100kmCombined:car.fuelL100kmCombined??car.fuelL100km};
    if(car.itemType&&car.itemType!=='vehicle')return false;
    if(params.get('cat')&&category(car.category)!==category(params.get('cat')))return false;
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
    const fields={condition:'condition',transmission:'transmission',drivetrain:'drivetrain',driveType:'drivetrain',stroke:'stroke',engineStroke:'stroke',motoDrivetrain:'drivetrain',color:'color',paintwork:'paintwork',interior:'interior',ac:'ac',trailerCoupling:'trailerCoupling',exhaustBrand:'exhaustBrand',exhaustType:'exhaustType'};
    for(const [key,field] of Object.entries(fields)){
        if (['stroke', 'engineStroke', 'transmission'].includes(key) && electric) continue;
        const values=list(params,key);
        let actual = car[field] ?? (field === 'stroke' ? car.engineStroke : '');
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
            if(c==='boxer'||c==='bokser')return carLayout.includes('boxer')||carLayout.includes('bokser')||carLayout.includes('b4')||carLayout.includes('b6');
            if(c==='w-engine'||c==='w-motor')return carLayout.includes('w12')||carLayout.includes('w16')||carLayout.includes('w-');
            if(c==='rotary'||c==='wankel')return carLayout.includes('rotary')||carLayout.includes('wankel');
            if(c==='electric')return carLayout.includes('elektr')||car.fuel==='Elektrika'||car.fuel==='Electric';
            if(c.startsWith('v'))return carLayout.includes(c);
            if(c.startsWith('r'))return carLayout.includes(c)||carLayout.includes('i'+c.slice(1));
            if(c.startsWith('boxer-'))return carLayout.includes(c)||carLayout.includes('b'+c.slice(6));
            return carLayout.includes(c);
        });
        if(!matchesCfg)return false;
    }
    const fuels=list(params,'fuel').map(normalizeSearchFuel);
    if(fuels.length&&!fuels.some(value=>value===actualFuel||value==='Hibrid'&&hybrid))return false;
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
    if(hybridEngines.length && hybrid){
        const carText=((car.fuel||'')+' '+(car.subtitle||'')+' '+(car.variant||'')+' '+(car.title||'')).toLowerCase();
        const matchesHEngine=hybridEngines.some(he=>{
            const hel=he.toLowerCase();
            if(hel.includes('bencin'))return carText.includes('bencin')||carText.includes('petrol')||carText.includes('tsi')||carText.includes('tfsi')||carText.includes('v8')||carText.includes('v6');
            if(hel.includes('dizel'))return carText.includes('dizel')||carText.includes('diesel')||carText.includes('tdi');
            return carText.includes(hel);
        });
        if(!matchesHEngine)return false;
    }
    const damaged=car.isDamaged||car.damaged==='only'||car.condition==='Poškodovano';
    if(params.get('damaged')==='only'&&!damaged||params.get('damaged')==='exclude'&&damaged)return false;
    if(params.get('a2Eligible')==='yes'&&car.a2Eligible!==true)return false;
    const cylinderFilters=array(params,'cylFilters');
    const matchCylinder=filter=>((filter.cylinders==='Wankel'&&(car.engine_type==='Wankel'||car.engineCode==='Wankel'||car.stroke==='Wankel'))||String(car.cylinders)===String(filter.cylinders))&&(!filter.layout||String(car.engine_code||car.engineCode||car.cylinder_layout||'')===filter.layout||(filter.layout.endsWith(' (vsi)')&&String(car.engine_code||car.engineCode||car.cylinder_layout||'').startsWith(filter.layout.replace(' (vsi)','')))||String(car.engine_code||car.engineCode||car.cylinder_layout||'').startsWith(filter.layout));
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
    for(const key of ['parking','airbags','cruiseControl','history']){const values=list(params,key);const recorded=car[key];const available=Array.isArray(recorded)?recorded:recorded?[recorded]:[];if(values.some(value=>!available.includes(value)&&!features.has(value)))return false;}
    const ownersParam = params.get('owners');
    if (ownersParam) {
        const carOwners = car.owners ?? car.ownerCount ?? car.previousOwners;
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
    const vendor=list(params,'vendor');if(vendor.length&&!vendor.includes(car.sellerType==='private'?'Private':car.sellerType==='dealer'?'Dealer':car.sellerType))return false;
    if(params.get('country')&&car.location?.country!==params.get('country')&&car.country!==params.get('country'))return false;
    if(params.get('region')&&car.location?.region!==params.get('region'))return false;
    if(params.get('sellerType')&&car.sellerType!==params.get('sellerType'))return false;
    if(params.get('onlySale')==='true'&&!car.salePriceEur)return false;
    const city=params.get('city')?.split(',')[0].trim().toLowerCase();
    if(city){const origin=cityPoints[city];const location=car.location||{};const lat=location.lat??location.latitude;const lng=location.lng??location.longitude;const radius=Number(params.get('radius'))||0;
        if(origin&&radius&&lat!=null&&lng!=null&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lng))){if(distanceKm(origin,[Number(lat),Number(lng)])>radius)return false;}
        else if(!String(location.city||car.city||'').toLowerCase().includes(city))return false;
    }
    if(params.get('najem')==='1'&&!car.isRental)return false;
    // Auction-specific filters
    const aucTypes=list(params,'aucType');
    if(aucTypes.length){
        const type=car.auctionType==='regular'||!car.auctionType?'live':car.auctionType;
        if(!aucTypes.includes(type))return false;
    }
    const aucStatus=params.get('aucStatus');
    const endsWithin=params.get('endsWithin');
    if((aucStatus&&aucStatus!=='all')||endsWithin){
        const endMs=car.endsAt?.toMillis?.()??(car.endsAt?new Date(car.endsAt).getTime():Infinity);
        const now=Date.now();
        const ended=endMs<=now;
        const type=car.auctionType==='regular'||!car.auctionType?'live':car.auctionType;
        if(aucStatus==='active'&&ended)return false;
        if(aucStatus==='ended'&&!ended)return false;
        if(aucStatus==='ending_soon'&&(ended||endMs-now>24*3600*1000))return false;
        if(aucStatus==='upcoming'&&(ended||type!=='prebid'))return false;
        const withinMap={'1h':3600*1000,'24h':24*3600*1000,'3d':3*24*3600*1000,'7d':7*24*3600*1000};
        if(endsWithin&&withinMap[endsWithin]&&(ended||endMs-now>withinMap[endsWithin]))return false;
    }
    const aucReserve=params.get('aucReserve');
    if(aucReserve&&aucReserve!=='all'){
        const reservePrice=Number(car.reservePriceEur)||0;
        const currentBid=Number(car.currentBidEur??car.priceEur??car.priceRaw??car.startPriceEur)||0;
        if(aucReserve==='no_reserve'&&reservePrice>0)return false;
        if(aucReserve==='with_reserve'&&reservePrice<=0)return false;
        if(aucReserve==='reserve_met'&&reservePrice>0&&currentBid<reservePrice)return false;
    }
    const aucBinding=params.get('aucBinding');
    if(aucBinding){
        const isBinding=!!(car.auctionBinding??car.bindingContract);
        if((aucBinding==='1'||aucBinding==='yes')&&!isBinding)return false;
        if(aucBinding==='no'&&isBinding)return false;
    }
    const aucCash=params.get('aucCash');
    if(aucCash){
        const isCash=!!(car.auctionCash??car.cashAllowed);
        if((aucCash==='1'||aucCash==='yes')&&!isCash)return false;
        if(aucCash==='no'&&isCash)return false;
    }
    const bidFilter=params.get('bidFilter');
    if(bidFilter&&bidFilter!=='all'){
        const bidCount=Number(car.bidCount)||0;
        if(bidFilter==='no_bids'&&bidCount>0)return false;
        if(bidFilter==='has_bids'&&bidCount<=0)return false;
    }
    if(params.has('startPriceFrom')||params.has('startPriceTo')){
        const startPrice=Number(car.startPriceEur??car.priceEur??car.priceRaw)||0;
        if(startPrice<number(params,'startPriceFrom')||startPrice>number(params,'startPriceTo',Infinity))return false;
    }
    return true;
}

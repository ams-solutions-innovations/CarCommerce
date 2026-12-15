// Popular & newest models per brand, used to surface relevant current/popular models
// alphabetically at the top of model dropdowns, followed by all remaining (older)
// models sorted alphabetically.

const POPULAR_MODELS_BY_BRAND = {
    // Cars
    'Abarth': ['500', '595', '600e', '695'],
    'Acura': ['Integra', 'MDX', 'NSX', 'RDX', 'TLX', 'ZDX'],
    'Alfa Romeo': ['Giulia', 'Giulietta', 'Junior', 'MiTo', 'Stelvio', 'Tonale'],
    'Alpina': ['B3', 'B4', 'B5', 'D3', 'D4', 'XB7', 'XD3'],
    'Alpine': ['A110', 'A290'],
    'Aston Martin': ['DB11', 'DB12', 'DBS', 'DBX', 'Vanquish', 'Vantage'],
    'Audi': ['A1', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'e-tron', 'e-tron GT', 'Q2', 'Q3', 'Q4 e-tron', 'Q5', 'Q6 e-tron', 'Q7', 'Q8', 'R8', 'TT'],
    'Bentley': ['Bentayga', 'Continental GT', 'Flying Spur'],
    'BMW': ['i4', 'i5', 'i7', 'iX', 'iX1', 'iX2', 'iX3', 'M2', 'Series 1', 'Series 2', 'Series 3', 'Series 4', 'Series 5', 'Series 7', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'XM', 'Z4'],
    'Bugatti': ['Chiron', 'Mistral', 'Tourbillon', 'Veyron'],
    'Buick': ['Enclave', 'Encore', 'Envision', 'LaCrosse'],
    'BYD': ['Atto 3', 'Dolphin', 'Han', 'Seagull', 'Seal', 'Tang'],
    'Cadillac': ['CT4', 'CT5', 'Escalade', 'Lyriq', 'Optiq', 'Vistiq', 'XT4', 'XT5', 'XT6'],
    'Chevrolet': ['Aveo', 'Blazer', 'Camaro', 'Captiva', 'Corvette', 'Cruze', 'Equinox', 'Orlando', 'Silverado', 'Spark', 'Tahoe', 'Trax'],
    'Chrysler': ['300C', 'Grand Voyager', 'Pacifica', 'Voyager'],
    'Citroën': ['Ami', 'Berlingo', 'C3', 'C3 Aircross', 'C4', 'C4 X', 'C5 Aircross', 'C5 X', 'Spacetourer'],
    'Cupra': ['Ateca', 'Born', 'Formentor', 'Leon', 'Tavascan'],
    'Dacia': ['Bigster', 'Duster', 'Jogger', 'Sandero', 'Spring'],
    'Dodge': ['Challenger', 'Charger', 'Durango', 'Hornet', 'RAM'],
    'DS Automobiles': ['DS 3', 'DS 4', 'DS 7', 'DS 9'],
    'Ferrari': ['12Cilindri', '296 GTB', '458 Italia', '488 GTB', '812 Superfast', 'F8 Tributo', 'F80', 'Portofino M', 'Purosangue', 'Roma', 'SF90 Stradale'],
    'Fiat': ['500', '500L', '500X', 'Doblo', 'Ducato', 'Grande Panda', 'Grande Punto', 'Panda', 'Punto', 'Tipo', 'Topolino'],
    'Ford': ['Bronco', 'C-Max', 'Explorer', 'Fiesta', 'Focus', 'Galaxy', 'Kuga', 'Mondeo', 'Mustang', 'Mustang Mach-E', 'Puma', 'Ranger', 'S-Max', 'Tourneo', 'Transit'],
    'Genesis': ['G70', 'G80', 'GV60', 'GV70', 'GV80'],
    'GMC': ['Acadia', 'Hummer EV', 'Sierra', 'Terrain', 'Yukon'],
    'Honda': [
        // Cars
        'Accord', 'Civic', 'CR-V', 'e', 'HR-V', 'Jazz', 'ZR-V',
        // Motorcycles
        'Africa Twin', 'CB 500F', 'CB 650R', 'CB 1000R', 'CB125R', 'CBR 500R', 'CBR 650R', 'CBR 1000RR', 'CRF 300L', 'Forza', 'Goldwing', 'NC750X', 'NT1100', 'PCX 125', 'Rebel 500', 'Rebel 1100', 'X-ADV', 'XL750 Transalp'
    ],
    'Hyundai': ['Bayon', 'i10', 'i20', 'i30', 'Inster', 'Ioniq 5', 'Ioniq 5 N', 'Ioniq 6', 'Kona', 'Santa Fe', 'Tucson'],
    'Infiniti': ['Q30', 'Q50', 'Q60', 'QX30', 'QX50', 'QX55', 'QX60', 'QX80'],
    'Jaguar': ['E-Pace', 'F-Pace', 'F-Type', 'I-Pace', 'XE', 'XF'],
    'Jeep': ['Avenger', 'Compass', 'Gladiator', 'Grand Cherokee', 'Recon', 'Renegade', 'Wrangler'],
    'KGM/SsangYong': ['Korando', 'Musso', 'Rexton', 'Tivoli', 'Torres'],
    'Kia': ['Ceed', 'EV3', 'EV4', 'EV5', 'EV6', 'EV9', 'Niro', 'Picanto', 'ProCeed', 'Sorento', 'Sportage', 'Stonic', 'XCeed'],
    'Koenigsegg': ['Agera', 'Gemera', 'Jesko', 'Regera'],
    'Lada': ['Granta', 'Niva', 'Vesta'],
    'Lamborghini': ['Aventador', 'Huracán', 'Revuelto', 'Temerario', 'Urus'],
    'Lancia': ['Delta', 'Musa', 'Ypsilon'],
    'Land Rover': ['Defender', 'Discovery', 'Discovery Sport', 'Range Rover', 'Range Rover Evoque', 'Range Rover Sport', 'Range Rover Velar'],
    'Lexus': ['ES', 'LBX', 'LC', 'NX', 'RX', 'RZ', 'UX'],
    'Lincoln': ['Aviator', 'Corsair', 'Nautilus', 'Navigator'],
    'Lotus': ['Eletre', 'Emeya', 'Emira'],
    'Maserati': ['Ghibli', 'GranCabrio', 'GranTurismo', 'Grecale', 'Levante', 'MC20', 'Quattroporte'],
    'Mazda': ['2', '3', '6', 'CX-3', 'CX-30', 'CX-5', 'CX-60', 'CX-80', 'MX-30', 'MX-5'],
    'McLaren': ['720S', '750S', 'Artura', 'GT', 'GTS'],
    'Mercedes-Benz': ['A-Class', 'B-Class', 'C-Class', 'CLA', 'CLE', 'CLS', 'E-Class', 'EQA', 'EQB', 'EQC', 'EQE', 'EQG', 'EQS', 'G-Class', 'GLA', 'GLB', 'GLC', 'GLE', 'GLS', 'GT', 'S-Class', 'SL', 'V-Class'],
    'MG': ['Cyberster', 'EHS', 'HS', 'Marvel R', 'MG3', 'MG4', 'MG5', 'ZS', 'ZS EV'],
    'MINI': ['Cabrio', 'Clubman', 'Cooper', 'Countryman'],
    'Mitsubishi': ['ASX', 'Colt', 'Eclipse Cross', 'L200', 'Outlander', 'Space Star'],
    'Nissan': ['Ariya', 'GT-R', 'Juke', 'Leaf', 'Micra', 'Navara', 'Qashqai', 'Townstar', 'X-Trail'],
    'Opel': ['Astra', 'Combo', 'Corsa', 'Crossland', 'Frontera', 'Grandland', 'Insignia', 'Mokka', 'Vivaro', 'Zafira'],
    'Peugeot': [
        // Cars
        '2008', '208', '3008', '308', '408', '5008', '508', 'E-3008', 'E-5008', 'Partner', 'Rifter',
        // Motorcycles / Scooters
        'Django', 'Kisbee', 'Metropolis', 'Speedfight'
    ],
    'Porsche': ['718', '911', 'Boxster', 'Cayenne', 'Cayman', 'Macan', 'Panamera', 'Taycan'],
    'Renault': ['5', 'Arkana', 'Austral', 'Captur', 'Clio', 'Espace', 'Kadjar', 'Kangoo', 'Megane', 'Rafale', 'Scénic', 'Talisman', 'Trafic', 'Twingo', 'Zoe'],
    'Rolls-Royce': ['Cullinan', 'Ghost', 'Phantom', 'Spectre'],
    'Seat': ['Alhambra', 'Arona', 'Ateca', 'Ibiza', 'Leon', 'Tarraco'],
    'Škoda': ['Citigo', 'Elroq', 'Enyaq', 'Fabia', 'Kamiq', 'Karoq', 'Kodiaq', 'Octavia', 'Scala', 'Superb'],
    'Smart': ['#1', '#3', '#5', 'ForFour', 'ForTwo'],
    'Subaru': ['BRZ', 'Crosstrek', 'Forester', 'Impreza', 'Outback', 'Solterra', 'WRX', 'XV'],
    'Suzuki': [
        // Cars
        'Across', 'Ignis', 'Jimny', 'S-Cross', 'Swace', 'Swift', 'Vitara',
        // Motorcycles
        'Burgman', 'Burgman 400', 'GSX-8R', 'GSX-8S', 'GSX-R1000', 'GSX-S 1000', 'GSX-S1000GT', 'Hayabusa', 'SV 650', 'V-Strom 650', 'V-Strom 800DE', 'V-Strom 1050'
    ],
    'Tesla': ['Cybertruck', 'Model 3', 'Model S', 'Model X', 'Model Y'],
    'Toyota': ['Auris', 'Avensis', 'Aygo', 'Aygo X', 'bZ4X', 'C-HR', 'Camry', 'Corolla', 'Corolla Cross', 'GR86', 'Highlander', 'Hilux', 'Land Cruiser', 'Prius', 'Proace', 'RAV4', 'Supra', 'Yaris', 'Yaris Cross'],
    'Vauxhall': ['Astra', 'Corsa', 'Insignia'],
    'Volkswagen': ['Amarok', 'Arteon', 'Caddy', 'Golf', 'ID. Buzz', 'ID.3', 'ID.4', 'ID.5', 'ID.7', 'Passat', 'Polo', 'Sharan', 'T-Cross', 'T-Roc', 'Taigo', 'Tiguan', 'Touareg', 'Touran', 'Transporter', 'Up!'],
    'Volvo': ['C40 Recharge', 'ES60', 'ES90', 'EX30', 'EX40', 'EX60', 'EX90', 'S60', 'S90', 'V40', 'V60', 'V90', 'XC40', 'XC60', 'XC90'],

    // Motorcycles
    'Aprilia': ['RS 125', 'RS 457', 'RS 660', 'RSV4', 'SR GT 125', 'SR GT 200', 'Tuareg 660', 'Tuono 660', 'Tuono V4'],
    'BMW Motorrad': ['C 400', 'CE 02', 'CE 04', 'F 800 GS', 'F 900 R', 'F 900 XR', 'G 310 GS', 'M 1000 RR', 'R 1250 GS', 'R 1250 RT', 'R 1300 GS', 'S 1000 RR', 'S 1000 XR'],
    'CFMoto': ['450MT', '650 NK', '700 CL-X', '800 MT', 'CForce'],
    'Ducati': ['DesertX', 'Diavel V4', 'Hypermotard 698', 'Hypermotard 950', 'Monster', 'Multistrada V2', 'Multistrada V4', 'Panigale V2', 'Panigale V4', 'Scrambler', 'Streetfighter V2', 'Streetfighter V4'],
    'Harley-Davidson': ['Fat Boy', 'Iron 883', 'Nightster', 'Pan America 1250', 'Road Glide', 'Road King', 'Softail', 'Sportster S', 'Street Glide'],
    'Husqvarna': ['701 Enduro', '701 Supermoto', 'FE 350', 'FE 450', 'Norden 901', 'Svartpilen', 'TE 300', 'Vitpilen'],
    'Kawasaki': ['Ninja 400', 'Ninja 650', 'Ninja 1000SX', 'Ninja ZX-6R', 'Ninja ZX-10R', 'Versys 650', 'Versys 1000', 'Z650', 'Z650RS', 'Z900', 'Z900RS', 'Z H2'],
    'KTM': ['125 Duke', '250 EXC', '300 EXC', '350 EXC-F', '390 Adventure', '390 Duke', '690 SMC R', '790 Adventure', '790 Duke', '890 Adventure', '890 Duke', '990 Duke', '1290 Super Adv', '1290 Super Duke R', 'RC 390'],
    'Piaggio': ['1', 'Beverly', 'Liberty', 'Medley', 'MP3'],
    'Triumph': ['Bobber', 'Bonneville T120', 'Rocket 3', 'Scrambler 900', 'Scrambler 1200', 'Speed Triple', 'Speed Twin', 'Street Triple', 'Tiger 900', 'Tiger 1200', 'Tiger Sport 660', 'Trident'],
    'Vespa': ['E-Skuter', 'GTS', 'Primavera', 'Sprint'],
    'Yamaha': ['MT-03', 'MT-07', 'MT-09', 'MT-10', 'MT-125', 'NMAX', 'R1', 'R125', 'Ténéré 700', 'TMAX', 'Tracer 7', 'Tracer 9', 'XMAX 300', 'XSR 700', 'XSR 900', 'YZF-R7'],

    // Recreational vehicles (Prosti čas)
    'Adria': ['Action', 'Adora', 'Altea', 'Astella', 'Compact', 'Coral', 'Matrix', 'Sonic', 'Twin', 'Twin Max', 'Twin Sport'],
    'Bürstner': ['Averso', 'Delfin', 'Elegance', 'Ixeo', 'Lyseo', 'Premio'],
    'Dethleffs': ['Advantage', "C'go", 'Esprit', 'Globebus', 'Globetrail', 'Globetrotter', 'Just', 'Trend'],
    'Hobby': ['De Luxe', 'Excellent', 'Prestige'],
    'Hymer': ['B-Class', 'Eriba', 'Exsis', 'Free S', 'Grand Canyon', 'Van'],
    'Knaus': ['Boxlife', 'Boxstar', 'Sky', 'Sport', 'Südwind', 'Van'],
};

const BRAND_ALIASES = {
    'vw': 'Volkswagen',
    'mercedes': 'Mercedes-Benz',
    'skoda': 'Škoda',
    'citroen': 'Citroën',
    'ds': 'DS Automobiles',
    'ssangyong': 'KGM/SsangYong',
    'kgm': 'KGM/SsangYong',
    'cf moto': 'CFMoto',
};

function normalizeBrandKey(name) {
    return String(name || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

const NORMALIZED_BRAND_MAP = new Map();
for (const [brand, models] of Object.entries(POPULAR_MODELS_BY_BRAND)) {
    NORMALIZED_BRAND_MAP.set(normalizeBrandKey(brand), models);
}
for (const [alias, canonical] of Object.entries(BRAND_ALIASES)) {
    const models = POPULAR_MODELS_BY_BRAND[canonical];
    if (models) NORMALIZED_BRAND_MAP.set(alias, models);
}

export function compareModelsAlphabetical(a, b) {
    return String(a).localeCompare(String(b), 'sl', { sensitivity: 'base' });
}

export function getPopularModelsForBrand(make) {
    if (!make) return [];
    if (POPULAR_MODELS_BY_BRAND[make]) return POPULAR_MODELS_BY_BRAND[make];
    return NORMALIZED_BRAND_MAP.get(normalizeBrandKey(make)) || [];
}

/**
 * Splits a brand's model list into alphabetically sorted popular+newest models
 * and alphabetically sorted remaining (older / all other) models.
 */
export function splitPopularModels(make, rawModels) {
    const list = Array.isArray(rawModels)
        ? rawModels
        : (rawModels && typeof rawModels === 'object' ? Object.keys(rawModels) : []);
    const unique = [...new Set(list.filter(Boolean))];
    const availableByLower = new Map(unique.map(m => [m.toLowerCase(), m]));

    const popularCandidates = getPopularModelsForBrand(make);
    const popularSet = new Set();
    for (const candidate of popularCandidates) {
        const match = unique.includes(candidate) ? candidate : availableByLower.get(candidate.toLowerCase());
        if (match) popularSet.add(match);
    }

    const popular = [...popularSet].sort(compareModelsAlphabetical);
    const rest = unique.filter(m => !popularSet.has(m)).sort(compareModelsAlphabetical);
    return { popular, rest };
}

function escAttrVal(val) {
    return String(val ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[ch]));
}

export function appendModelOptions(selectEl, make, rawModels, {
    selected = '',
    popularLabel = 'Priljubljeni in najnovejši modeli',
    restLabel = 'Ostali modeli (A–Ž)',
    formatLabel = null,
    onOption = null
} = {}) {
    if (!selectEl) return { popular: [], rest: [] };
    const { popular, rest } = splitPopularModels(make, rawModels);
    const hasGroups = popular.length > 0 && rest.length > 0;

    const makeOpt = (name, isPopular) => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = formatLabel ? formatLabel(name) : name;
        if (isPopular) opt.dataset.popular = 'true';
        if (selected && selected === name) opt.selected = true;
        if (onOption) onOption(opt, name);
        return opt;
    };

    if (hasGroups) {
        const popHeading = document.createElement('option');
        popHeading.value = '';
        popHeading.textContent = popularLabel;
        popHeading.disabled = true;
        popHeading.dataset.popularLabel = 'true';
        selectEl.appendChild(popHeading);

        for (const name of popular) {
            selectEl.appendChild(makeOpt(name, true));
        }

        const restHeading = document.createElement('option');
        restHeading.value = '';
        restHeading.textContent = restLabel;
        restHeading.disabled = true;
        restHeading.dataset.popularLabel = 'true';
        selectEl.appendChild(restHeading);

        for (const name of rest) {
            selectEl.appendChild(makeOpt(name, false));
        }
    } else {
        for (const name of [...popular, ...rest].sort(compareModelsAlphabetical)) {
            selectEl.appendChild(makeOpt(name, false));
        }
    }

    return { popular, rest };
}

export function modelOptionsHtml(make, rawModels, {
    selected = '',
    popularLabel = 'Priljubljeni in najnovejši modeli',
    restLabel = 'Ostali modeli (A–Ž)'
} = {}) {
    const { popular, rest } = splitPopularModels(make, rawModels);
    const hasGroups = popular.length > 0 && rest.length > 0;
    const opts = [];

    if (hasGroups) {
        opts.push(`<option value="" disabled data-popular-label="true">${escAttrVal(popularLabel)}</option>`);
        for (const name of popular) {
            opts.push(`<option value="${escAttrVal(name)}" data-popular="true" ${selected === name ? 'selected' : ''}>${escAttrVal(name)}</option>`);
        }
        opts.push(`<option value="" disabled data-popular-label="true">${escAttrVal(restLabel)}</option>`);
        for (const name of rest) {
            opts.push(`<option value="${escAttrVal(name)}" ${selected === name ? 'selected' : ''}>${escAttrVal(name)}</option>`);
        }
    } else {
        for (const name of [...popular, ...rest].sort(compareModelsAlphabetical)) {
            opts.push(`<option value="${escAttrVal(name)}" ${selected === name ? 'selected' : ''}>${escAttrVal(name)}</option>`);
        }
    }

    return opts.join('');
}

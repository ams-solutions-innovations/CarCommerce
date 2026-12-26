// Towns of the vehicle search and the regions they lie in. A listing states its country and region,
// and may name its town. Without a known town the distance is measured to the middle of the region.

/** By lower-case name without accents, see townKey(). */
export const TOWNS = {
    // Slovenija
    ljubljana: { name: 'Ljubljana', country: 'SI', region: 'Osrednjeslovenska', lat: 46.0569, lng: 14.5058 },
    maribor: { name: 'Maribor', country: 'SI', region: 'Podravska', lat: 46.5547, lng: 15.6459 },
    celje: { name: 'Celje', country: 'SI', region: 'Savinjska', lat: 46.2397, lng: 15.2677 },
    kranj: { name: 'Kranj', country: 'SI', region: 'Gorenjska', lat: 46.2389, lng: 14.3556 },
    koper: { name: 'Koper', country: 'SI', region: 'Obalno-kraška', lat: 45.5481, lng: 13.7302 },
    'novo mesto': { name: 'Novo mesto', country: 'SI', region: 'Jugovzhodna Slovenija', lat: 45.803, lng: 15.1689 },
    velenje: { name: 'Velenje', country: 'SI', region: 'Savinjska', lat: 46.3633, lng: 15.1111 },
    'nova gorica': { name: 'Nova Gorica', country: 'SI', region: 'Goriška', lat: 45.956, lng: 13.6484 },
    'murska sobota': { name: 'Murska Sobota', country: 'SI', region: 'Pomurska', lat: 46.6627, lng: 16.1664 },
    ptuj: { name: 'Ptuj', country: 'SI', region: 'Podravska', lat: 46.4199, lng: 15.8697 },
    jesenice: { name: 'Jesenice', country: 'SI', region: 'Gorenjska', lat: 46.4367, lng: 14.0544 },
    trbovlje: { name: 'Trbovlje', country: 'SI', region: 'Zasavska', lat: 46.155, lng: 15.05 },
    kamnik: { name: 'Kamnik', country: 'SI', region: 'Osrednjeslovenska', lat: 46.2259, lng: 14.6122 },
    domzale: { name: 'Domžale', country: 'SI', region: 'Osrednjeslovenska', lat: 46.1423, lng: 14.5944 },
    izola: { name: 'Izola', country: 'SI', region: 'Obalno-kraška', lat: 45.5397, lng: 13.66 },
    postojna: { name: 'Postojna', country: 'SI', region: 'Primorsko-notranjska', lat: 45.7744, lng: 14.2144 },
    krsko: { name: 'Krško', country: 'SI', region: 'Posavska', lat: 45.9592, lng: 15.4917 },
    brezice: { name: 'Brežice', country: 'SI', region: 'Posavska', lat: 45.9033, lng: 15.5908 },
    'slovenska bistrica': { name: 'Slovenska Bistrica', country: 'SI', region: 'Podravska', lat: 46.3925, lng: 15.5744 },
    kocevje: { name: 'Kočevje', country: 'SI', region: 'Jugovzhodna Slovenija', lat: 45.6433, lng: 14.8633 },
    sezana: { name: 'Sežana', country: 'SI', region: 'Obalno-kraška', lat: 45.7067, lng: 13.8731 },
    tolmin: { name: 'Tolmin', country: 'SI', region: 'Goriška', lat: 46.1833, lng: 13.7333 },
    idrija: { name: 'Idrija', country: 'SI', region: 'Goriška', lat: 46.0028, lng: 14.0289 },
    'slovenj gradec': { name: 'Slovenj Gradec', country: 'SI', region: 'Koroška', lat: 46.51, lng: 15.08 },
    'ravne na koroskem': { name: 'Ravne na Koroškem', country: 'SI', region: 'Koroška', lat: 46.5433, lng: 14.9689 },
    'ilirska bistrica': { name: 'Ilirska Bistrica', country: 'SI', region: 'Primorsko-notranjska', lat: 45.5683, lng: 14.2433 },
    lendava: { name: 'Lendava', country: 'SI', region: 'Pomurska', lat: 46.5647, lng: 16.4508 },
    litija: { name: 'Litija', country: 'SI', region: 'Zasavska', lat: 46.0567, lng: 14.8239 },
    grosuplje: { name: 'Grosuplje', country: 'SI', region: 'Osrednjeslovenska', lat: 45.9556, lng: 14.6589 },
    radovljica: { name: 'Radovljica', country: 'SI', region: 'Gorenjska', lat: 46.3444, lng: 14.175 },
    bled: { name: 'Bled', country: 'SI', region: 'Gorenjska', lat: 46.3683, lng: 14.1147 },
    logatec: { name: 'Logatec', country: 'SI', region: 'Osrednjeslovenska', lat: 45.9189, lng: 14.2289 },
    vrhnika: { name: 'Vrhnika', country: 'SI', region: 'Osrednjeslovenska', lat: 45.9628, lng: 14.2947 },
    // Hrvaška
    zagreb: { name: 'Zagreb', country: 'HR', region: 'Grad Zagreb', lat: 45.815, lng: 15.9819 },
    split: { name: 'Split', country: 'HR', region: 'Splitsko-dalmatinska', lat: 43.5081, lng: 16.4402 },
    rijeka: { name: 'Rijeka', country: 'HR', region: 'Primorsko-goranska', lat: 45.3271, lng: 14.4422 },
    osijek: { name: 'Osijek', country: 'HR', region: 'Osječko-baranjska', lat: 45.555, lng: 18.6955 },
    zadar: { name: 'Zadar', country: 'HR', region: 'Zadarska', lat: 44.1194, lng: 15.2314 },
    pula: { name: 'Pula', country: 'HR', region: 'Istarska', lat: 44.8666, lng: 13.8496 },
    dubrovnik: { name: 'Dubrovnik', country: 'HR', region: 'Dubrovačko-neretvanska', lat: 42.6507, lng: 18.0944 },
    varazdin: { name: 'Varaždin', country: 'HR', region: 'Varaždinska', lat: 46.3057, lng: 16.3366 },
    sibenik: { name: 'Šibenik', country: 'HR', region: 'Šibensko-kninska', lat: 43.735, lng: 15.8952 },
    karlovac: { name: 'Karlovac', country: 'HR', region: 'Karlovačka', lat: 45.4929, lng: 15.5553 },
    // Srbija
    beograd: { name: 'Beograd', country: 'RS', region: 'Beograd', lat: 44.7866, lng: 20.4489 },
    'novi sad': { name: 'Novi Sad', country: 'RS', region: 'Vojvodina', lat: 45.2671, lng: 19.8335 },
    nis: { name: 'Niš', country: 'RS', region: 'Južna i Istočna Srbija', lat: 43.3209, lng: 21.8958 },
    kragujevac: { name: 'Kragujevac', country: 'RS', region: 'Šumadija i Zapadna Srbija', lat: 44.0128, lng: 20.9114 },
    subotica: { name: 'Subotica', country: 'RS', region: 'Vojvodina', lat: 46.1005, lng: 19.6656 },
    cacak: { name: 'Čačak', country: 'RS', region: 'Šumadija i Zapadna Srbija', lat: 43.8914, lng: 20.3497 },
    // Bosna in Hercegovina
    sarajevo: { name: 'Sarajevo', country: 'BA', region: 'Federacija BiH', lat: 43.8563, lng: 18.4131 },
    'banja luka': { name: 'Banja Luka', country: 'BA', region: 'Republika Srpska', lat: 44.7722, lng: 17.191 },
    tuzla: { name: 'Tuzla', country: 'BA', region: 'Federacija BiH', lat: 44.5384, lng: 18.6708 },
    mostar: { name: 'Mostar', country: 'BA', region: 'Federacija BiH', lat: 43.3438, lng: 17.8078 },
    zenica: { name: 'Zenica', country: 'BA', region: 'Federacija BiH', lat: 44.2017, lng: 17.904 },
    bijeljina: { name: 'Bijeljina', country: 'BA', region: 'Republika Srpska', lat: 44.7587, lng: 19.2144 },
    brcko: { name: 'Brčko', country: 'BA', region: 'Brčko Distrikt', lat: 44.8728, lng: 18.8083 },
    // Črna gora
    podgorica: { name: 'Podgorica', country: 'ME', region: 'Podgorica', lat: 42.4304, lng: 19.2594 },
    niksic: { name: 'Nikšić', country: 'ME', region: 'Nikšić', lat: 42.7731, lng: 18.9445 },
    budva: { name: 'Budva', country: 'ME', region: 'Budva', lat: 42.2911, lng: 18.8403 },
    bar: { name: 'Bar', country: 'ME', region: 'Bar', lat: 42.0931, lng: 19.1003 },
    kotor: { name: 'Kotor', country: 'ME', region: 'Kotor', lat: 42.4247, lng: 18.7712 },
    'herceg novi': { name: 'Herceg Novi', country: 'ME', region: 'Herceg Novi', lat: 42.4531, lng: 18.5375 },
    // Severna Makedonija
    skopje: { name: 'Skopje', country: 'MK', region: 'Skopski', lat: 41.9981, lng: 21.4254 },
    bitola: { name: 'Bitola', country: 'MK', region: 'Pelagoniski', lat: 41.0297, lng: 21.3292 },
    kumanovo: { name: 'Kumanovo', country: 'MK', region: 'Severoistočen', lat: 42.1322, lng: 21.7144 },
    ohrid: { name: 'Ohrid', country: 'MK', region: 'Jugozapaden', lat: 41.1231, lng: 20.8016 },
    tetovo: { name: 'Tetovo', country: 'MK', region: 'Pološki', lat: 42.0069, lng: 20.9715 },
    prilep: { name: 'Prilep', country: 'MK', region: 'Pelagoniski', lat: 41.3451, lng: 21.555 },
    // Kosovo
    pristina: { name: 'Prishtina', country: 'XK', region: 'Prishtina', lat: 42.6629, lng: 21.1655 },
    prishtina: { name: 'Prishtina', country: 'XK', region: 'Prishtina', lat: 42.6629, lng: 21.1655 },
    prizren: { name: 'Prizren', country: 'XK', region: 'Prizren', lat: 42.2139, lng: 20.7397 },
    mitrovica: { name: 'Mitrovica', country: 'XK', region: 'Mitrovica', lat: 42.8914, lng: 20.866 },
    peja: { name: 'Peja', country: 'XK', region: 'Peja', lat: 42.6593, lng: 20.2883 },
    gjilan: { name: 'Gjilan', country: 'XK', region: 'Gjilan', lat: 42.4635, lng: 21.4694 },
    ferizaj: { name: 'Ferizaj', country: 'XK', region: 'Ferizaj', lat: 42.3702, lng: 21.1483 },
    // Italija
    milano: { name: 'Milano', country: 'IT', region: 'Lombardia', lat: 45.4642, lng: 9.19 },
    milan: { name: 'Milano', country: 'IT', region: 'Lombardia', lat: 45.4642, lng: 9.19 },
    roma: { name: 'Roma', country: 'IT', region: 'Lazio', lat: 41.9028, lng: 12.4964 },
    rim: { name: 'Roma', country: 'IT', region: 'Lazio', lat: 41.9028, lng: 12.4964 },
    torino: { name: 'Torino', country: 'IT', region: 'Piemonte', lat: 45.0703, lng: 7.6869 },
    napoli: { name: 'Napoli', country: 'IT', region: 'Kampanija', lat: 40.8518, lng: 14.2681 },
    trieste: { name: 'Trieste', country: 'IT', region: 'Friuli-Venezia Giulia', lat: 45.6495, lng: 13.7768 },
    trst: { name: 'Trieste', country: 'IT', region: 'Friuli-Venezia Giulia', lat: 45.6495, lng: 13.7768 },
    venezia: { name: 'Venezia', country: 'IT', region: 'Veneto', lat: 45.4408, lng: 12.3155 },
    benetke: { name: 'Venezia', country: 'IT', region: 'Veneto', lat: 45.4408, lng: 12.3155 },
    bologna: { name: 'Bologna', country: 'IT', region: 'Emilia-Romagna', lat: 44.4949, lng: 11.3426 },
    firenze: { name: 'Firenze', country: 'IT', region: 'Toscana', lat: 43.7696, lng: 11.2558 },
    verona: { name: 'Verona', country: 'IT', region: 'Veneto', lat: 45.4384, lng: 10.9916 },
    udine: { name: 'Udine', country: 'IT', region: 'Friuli-Venezia Giulia', lat: 46.0711, lng: 13.2346 },
    palermo: { name: 'Palermo', country: 'IT', region: 'Sicilia', lat: 38.1157, lng: 13.3615 },
    bari: { name: 'Bari', country: 'IT', region: 'Puglia', lat: 41.1171, lng: 16.8719 },
    genova: { name: 'Genova', country: 'IT', region: 'Liguria', lat: 44.4056, lng: 8.9463 },
};

/** The middle of each region: [latitude, longitude]. */
export const REGION_CENTRES = {
    SI: {
        'Pomurska': [46.66, 16.18], 'Podravska': [46.47, 15.75], 'Koroška': [46.53, 15.09], 'Savinjska': [46.27, 15.2], 'Zasavska': [46.1, 14.97],
        'Posavska': [45.97, 15.44], 'Jugovzhodna Slovenija': [45.71, 15.02], 'Osrednjeslovenska': [46.03, 14.57], 'Gorenjska': [46.3, 14.14],
        'Primorsko-notranjska': [45.69, 14.31], 'Goriška': [46.09, 13.78], 'Obalno-kraška': [45.62, 13.88],
    },
    HR: {
        'Bjelovarsko-bilogorska': [45.74, 16.99], 'Virovitičko-podravska': [45.73, 17.61], 'Požeško-slavonska': [45.41, 17.58],
        'Brodsko-posavska': [45.21, 17.76], 'Osječko-baranjska': [45.56, 18.46], 'Vukovarsko-srijemska': [45.17, 18.89], 'Karlovačka': [45.29, 15.48],
        'Sisačko-moslavačka': [45.36, 16.43], 'Primorsko-goranska': [45.32, 14.68], 'Ličko-senjska': [44.69, 15.42], 'Zadarska': [44.19, 15.65],
        'Šibensko-kninska': [43.89, 16.08], 'Splitsko-dalmatinska': [43.55, 16.75], 'Istarska': [45.2, 13.89],
        'Dubrovačko-neretvanska': [42.82, 17.6], 'Grad Zagreb': [45.81, 16], 'Međimurska': [46.4, 16.52], 'Varaždinska': [46.24, 16.3],
        'Koprivničko-križevačka': [46.09, 16.82], 'Krapinsko-zagorska': [46.09, 15.94], 'Zagrebačka': [45.76, 16.06],
    },
    RS: {
        'Beograd': [44.65, 20.42], 'Vojvodina': [45.4, 20.08], 'Šumadija i Zapadna Srbija': [43.85, 20.32], 'Južna i Istočna Srbija': [43.57, 21.92],
    },
    BA: {
        'Brčko Distrikt': [44.82, 18.73], 'Republika Srpska': [43.68, 18.74], 'Federacija BiH': [44.09, 17.5],
    },
    ME: {
        'Herceg Novi': [42.5, 18.54], 'Plav': [42.62, 19.98], 'Rožaje': [42.86, 20.18], 'Andrijevica': [42.71, 19.75], 'Berane': [42.83, 19.86],
        'Podgorica': [42.47, 19.35], 'Bar': [42.14, 19.17], 'Bijelo Polje': [43.06, 19.72], 'Budva': [42.27, 18.9], 'Cetinje': [42.47, 18.91],
        'Danilovgrad': [42.6, 19.12], 'Kolašin': [42.8, 19.42], 'Kotor': [42.47, 18.7], 'Mojkovac': [42.98, 19.47], 'Nikšić': [42.82, 18.79],
        'Pljevlja': [43.32, 19.25], 'Plužine': [43.15, 18.85], 'Tivat': [42.41, 18.69], 'Ulcinj': [41.97, 19.29], 'Šavnik': [42.98, 19.13],
        'Žabljak': [43.12, 19.16], 'Gusinje': [42.54, 19.83], 'Petnjica': [42.94, 20],
    },
    MK: {
        'Vardarski': [41.56, 21.91], 'Istočen': [41.84, 22.51], 'Jugozapaden': [41.41, 20.91], 'Jugoistočen': [41.42, 22.56],
        'Pelagoniski': [41.17, 21.4], 'Pološki': [41.85, 20.88], 'Severoistočen': [42.17, 21.98], 'Skopski': [41.96, 21.45],
    },
    XK: {
        'Prishtina': [42.7, 21.17], 'Mitrovica': [42.93, 20.82], 'Peja': [42.7, 20.42], 'Gjilan': [42.48, 21.5], 'Gjakova': [42.45, 20.4],
        'Prizren': [42.24, 20.75], 'Ferizaj': [42.3, 21.13],
    },
    IT: {
        'Piemonte': [45.06, 7.92], 'Valle d\'Aosta': [45.73, 7.4], 'Liguria': [44.26, 8.7], 'Lombardia': [45.62, 9.77],
        'Trentino-Alto Adige': [46.44, 11.28], 'Veneto': [45.65, 11.85], 'Friuli-Venezia Giulia': [46.15, 13.05], 'Emilia-Romagna': [44.52, 11.04],
        'Marche': [43.34, 13.15], 'Toscana': [43.46, 11.13], 'Umbria': [42.96, 12.49], 'Lazio': [41.98, 12.77], 'Kampanija': [40.86, 14.84],
        'Abruzzo': [42.23, 13.86], 'Molise': [41.68, 14.59], 'Puglia': [40.98, 16.62], 'Basilicata': [40.5, 16.08], 'Calabria': [39.07, 16.35],
        'Sicilia': [37.59, 14.16], 'Sardegna': [40.09, 9.03],
    },
};

export function townKey(name) {
    return String(name || '').split(',')[0].trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function findTown(name) {
    const key = townKey(name);
    return Object.hasOwn(TOWNS, key) ? TOWNS[key] : null;
}

export function distanceKm([latA, lngA], [latB, lngB]) {
    const rad = degrees => degrees * Math.PI / 180;
    const h = Math.sin(rad(latB - latA) / 2) ** 2 + Math.cos(rad(latA)) * Math.cos(rad(latB)) * Math.sin(rad(lngB - lngA) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
}

/** True when a listing's `location` is in the town, or not farther from it than `radiusKm`. */
export function isNearTown(location, name, radiusKm = 0) {
    const town = findTown(name);
    const { country, region, city, lat = location?.latitude, lng = location?.longitude } = location || {};
    const known = value => value != null && value !== '' && Number.isFinite(Number(value));
    if (town && radiusKm && known(lat) && known(lng)) return distanceKm([town.lat, town.lng], [Number(lat), Number(lng)]) <= radiusKm;
    if (city) {
        const place = findTown(city);
        if (townKey(city).includes(townKey(name))) return true;
        if (town && place) return Boolean(radiusKm) && distanceKm([town.lat, town.lng], [place.lat, place.lng]) <= radiusKm;
        // A village that is not on the list counts by its region, when the buyer searches around a town.
        if (town && !radiusKm) return false;
    }
    if (!town) return Boolean(region) && townKey(region) === townKey(name);
    if (country === town.country && region === town.region) return true;
    const centre = REGION_CENTRES[country]?.[region];
    return Boolean(radiusKm && centre && distanceKm([town.lat, town.lng], centre) <= radiusKm);
}

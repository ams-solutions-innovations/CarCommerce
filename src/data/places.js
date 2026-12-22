// Town centres, used to place a business on the map by the town it registered.
const PLACES = {
    'Ljubljana': [46.0511, 14.5051], 'Maribor': [46.5547, 15.6459], 'Celje': [46.2309, 15.2604], 'Kranj': [46.2389, 14.3556],
    'Koper': [45.5481, 13.7302], 'Velenje': [46.3592, 15.1103], 'Novo mesto': [45.8040, 15.1689], 'Ptuj': [46.4200, 15.8697],
    'Trbovlje': [46.1503, 15.0453], 'Kamnik': [46.2259, 14.6121], 'Jesenice': [46.4367, 14.0525], 'Domžale': [46.1377, 14.5937],
    'Nova Gorica': [45.9560, 13.6484], 'Škofja Loka': [46.1655, 14.3064], 'Murska Sobota': [46.6625, 16.1664], 'Izola': [45.5370, 13.6619],
    'Logatec': [45.9144, 14.2258], 'Postojna': [45.7744, 14.2153], 'Kočevje': [45.6430, 14.8594], 'Vrhnika': [45.9663, 14.2936],
    'Slovenj Gradec': [46.5103, 15.0806], 'Ravne na Koroškem': [46.5430, 14.9692], 'Krško': [45.9591, 15.4917], 'Brežice': [45.9033, 15.5911],
    'Slovenska Bistrica': [46.3928, 15.5744], 'Grosuplje': [45.9557, 14.6589], 'Litija': [46.0586, 14.8306], 'Zagorje ob Savi': [46.1342, 14.9967],
    'Hrastnik': [46.1461, 15.0814], 'Ajdovščina': [45.8860, 13.9095], 'Idrija': [46.0028, 14.0306], 'Tolmin': [46.1838, 13.7331],
    'Bovec': [46.3380, 13.5525], 'Sežana': [45.7092, 13.8733], 'Ilirska Bistrica': [45.5675, 14.2417], 'Radovljica': [46.3444, 14.1744],
    'Bled': [46.3692, 14.1136], 'Tržič': [46.3631, 14.3103], 'Mengeš': [46.1650, 14.5703], 'Trzin': [46.1331, 14.5567],
    'Medvode': [46.1408, 14.4112], 'Brezovica': [46.0225, 14.4200], 'Škofljica': [45.9833, 14.5764], 'Ig': [45.9603, 14.5289],
    'Ribnica': [45.7386, 14.7275], 'Cerknica': [45.7964, 14.3622], 'Črnomelj': [45.5711, 15.1889], 'Metlika': [45.6472, 15.3142],
    'Trebnje': [45.9044, 15.0089], 'Ivančna Gorica': [45.9386, 14.8044], 'Sevnica': [46.0075, 15.3158], 'Laško': [46.1544, 15.2361],
    'Žalec': [46.2517, 15.1650], 'Šentjur': [46.2172, 15.3975], 'Šmarje pri Jelšah': [46.2278, 15.5175], 'Rogaška Slatina': [46.2375, 15.6397],
    'Slovenske Konjice': [46.3361, 15.4211], 'Ormož': [46.4114, 16.1544], 'Ljutomer': [46.5208, 16.1975], 'Gornja Radgona': [46.6733, 15.9914],
    'Lendava': [46.5622, 16.4511], 'Lenart': [46.5761, 15.8314], 'Ruše': [46.5394, 15.5158], 'Dravograd': [46.5881, 15.0192],
    'Mežica': [46.5214, 14.8522], 'Radlje ob Dravi': [46.6142, 15.2225], 'Šempeter pri Gorici': [45.9275, 13.6378], 'Vipava': [45.8467, 13.9628],
    'Piran': [45.5285, 13.5683], 'Portorož': [45.5143, 13.5907], 'Ankaran': [45.5786, 13.7361], 'Lucija': [45.5057, 13.6020],
    // Adriatic ports of the boat portal
    'Trst': [45.6495, 13.7768], 'Umag': [45.4314, 13.5239], 'Novigrad': [45.3158, 13.5617], 'Poreč': [45.2258, 13.5931],
    'Rovinj': [45.0812, 13.6387], 'Pula': [44.8666, 13.8496], 'Reka': [45.3271, 14.4422], 'Opatija': [45.3376, 14.3053],
    'Zadar': [44.1194, 15.2314], 'Biograd na Moru': [43.9344, 15.4419], 'Šibenik': [43.7350, 15.8952], 'Trogir': [43.5169, 16.2503],
    'Split': [43.5081, 16.4402], 'Dubrovnik': [42.6507, 18.0944],
};
const plain = name => String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, ' ').trim();
const BY_NAME = new Map(Object.entries(PLACES).map(([name, point]) => [plain(name), point]));

/** Town centre, or null when the town is not on the list. */
export function placeCoordinates(town) {
    const point = BY_NAME.get(plain(town));
    return point ? { lat: point[0], lng: point[1] } : null;
}

import { getCurrentLang } from '../core/i18n.js';

// Advanced search predates the shared data-i18n markup and contains many
// labels in the HTML itself. Keep filter values untouched; translate only
// rendered text and UI attributes.
const EN = {
    'Avtomobili': 'Cars', 'Motorji': 'Motorcycles', 'Gospodarska': 'Commercial', 'Prosti čas': 'Leisure',
    'Osnovni podatki': 'Basic information', 'Zapomni': 'Remember', 'Vrsta vozila': 'Vehicle type',
    'Limuzina': 'Sedan', 'Kombilimuzina': 'Hatchback', 'Karavan': 'Estate', 'Terensko vozilo': 'SUV / off-road',
    'Enoprostorec': 'MPV', 'Kabriolet': 'Convertible', 'Športni avto': 'Sports car', 'Športni motor': 'Sport bike',
    'Športni potovalni': 'Sport touring', 'Potovalni': 'Touring', 'Kros': 'Motocross', 'Skuter': 'Scooter',
    'Motorne sani': 'Snowmobile', 'E-Vozila': 'Electric vehicles', '4 in 3 Kolesna': '4- and 3-wheeled',
    'motorna vozila': 'motor vehicles', 'Štirikolesnik': 'Quad bike', 'Trikolesnik': 'Three-wheeler',
    'Gokart': 'Go-kart', 'Nazaj': 'Back', 'Nazaj na vrste': 'Back to types',
    'Počitniška prikolica': 'Caravan', 'Mobilna hišica': 'Mobile home', 'Šotorska prikolica': 'Tent trailer',
    'Znamka': 'Make', 'Model': 'Model', 'Različica': 'Variant', 'Linija': 'Line', 'Dodaj': 'Add', 'Izloči': 'Exclude', 'Izločena vozila': 'Excluded vehicles',
    'Stanje vozila': 'Vehicle condition', 'Novo': 'New', 'Rabljeno': 'Used', 'Razstavno/Testno': 'Demo / test vehicle',
    'Dnevna registracija': 'Daily registration', 'Starodobnik': 'Classic vehicle',
    'Poškodovana in zalita vozila': 'Damaged and flooded vehicles', 'Vsa vozila': 'All vehicles',
    'Samo poškodovana': 'Damaged only', 'Brez poškodovanih': 'Exclude damaged vehicles',
    'Cena od (€)': 'Price from (€)', 'Cena do (€)': 'Price to (€)', 'Prikaži tudi oglase brez cene': 'Include listings without a price',
    '1. registracija od': 'First registration from', '1. registracija do': 'First registration to', 'Vse': 'All',
    'Prevoženi kilometri od': 'Mileage from', 'Prevoženi kilometri do': 'Mileage to',
    'Obratovalne ure od': 'Operating hours from', 'Obratovalne ure do': 'Operating hours to',
    'Obratovalne ure': 'Operating hours', 'Vse ure': 'All hours', 'Leto izdelave': 'Year of manufacture',
    '1. registracija / Letnik': '1st registration / Year', 'Leto izdelave / 1. reg.': 'Year / 1st reg.',
    'Dimenzije, masa in zmogljivost': 'Dimensions, weight and capacity',
    'Emisijski razred': 'Emission class', 'Poraba goriva do': 'Fuel consumption up to',
    'Zdravje baterije (SoH)': 'Battery health (SoH)', 'Vlečna zmogljivost od': 'Towing capacity from',
    'Zgodovina in poreklo': 'History and origin', '1. lastnik': '1st owner', 'Slovensko poreklo': 'Slovenian origin', 'Garažirano': 'Garaged',
    'Največja dovoljena masa (NDM)': 'Gross vehicle weight (GVW)', 'Nosilnost (koristni tovor)': 'Payload capacity',
    'Lastna masa': 'Curb weight', 'Delovna teža': 'Operating weight',
    'Dolžina': 'Length', 'Širina': 'Width', 'Višina': 'Height', 'Površina': 'Area',
    'Prostornina tovornega prostora / nadgradnje': 'Cargo / body volume', 'Število evropalet od': 'Euro pallets from',
    'Število osi': 'Number of axles', 'Konfiguracija osi / pogona': 'Axle configuration',
    'Zavorni sistem': 'Braking system', 'Vzmetenje': 'Suspension', 'Tip kabine': 'Cab type',
    'Nosilnost dviga': 'Lift capacity', 'Višina dviga': 'Lift height', 'Delovna širina': 'Working width',
    'Število ležišč': 'Number of berths', 'Postavitev postelj': 'Bed layout', 'Vrsta bivalnega ogrevanja': 'Living area heating',
    'Višina sedeža do': 'Seat height up to', 'Izpitna kategorija': 'Licence category',
    'Motor in pogon': 'Engine and drivetrain', 'Vrsta goriva': 'Fuel type', 'Bencin': 'Petrol', 'Dizel': 'Diesel',
    'Hibrid': 'Hybrid', 'Elektrika': 'Electric', 'LPG / Plin': 'LPG / gas', 'Vodik': 'Hydrogen',
    'Vrsta hibrida': 'Hybrid type', 'Blagi hibrid': 'Mild hybrid', 'Plug-in hibrid': 'Plug-in hybrid',
    'Motor hibrida': 'Hybrid engine', 'Bencin hibrid': 'Petrol hybrid', 'Dizel hibrid': 'Diesel hybrid',
    'Enota za moč': 'Power unit', 'Enota za moč:': 'Power unit:', 'Moč motorja od (kW)': 'Engine power from (kW)', 'Moč motorja do (kW)': 'Engine power to (kW)',
    'Moč motorja od (KM)': 'Engine power from (hp)', 'Moč motorja do (KM)': 'Engine power to (hp)',
    'Menjalnik': 'Transmission', 'Vsi menjalniki': 'All transmissions', 'Ročni': 'Manual', 'Avtomatski': 'Automatic',
    'Polavtomatski': 'Semi-automatic', 'Poraba goriva do (L/100 km)': 'Fuel consumption up to (L/100 km)',
    'A2 izpit': 'A2 licence', 'Samo A2': 'A2 only', 'Prostornina motorja od (ccm)': 'Engine capacity from (cc)',
    'Prostornina motorja do (ccm)': 'Engine capacity to (cc)', 'Konfiguracija motorja': 'Engine configuration',
    'Pogonski sklop': 'Drivetrain', 'Prednji (FWD)': 'Front-wheel drive (FWD)', 'Zadnji (RWD)': 'Rear-wheel drive (RWD)',
    '4x4 / Vsekolesni (AWD)': '4x4 / all-wheel drive (AWD)', 'Takt motorja': 'Engine stroke', 'Vsi takti': 'All strokes',
    '2-taktni': '2-stroke', '4-taktni': '4-stroke', 'Vrsta motorja / Valji': 'Engine type / cylinders',
    'Valji': 'Cylinders', '+ Dodaj': '+ Add', '× Odstrani': '× Remove', 'Prenos moči': 'Power transmission',
    'Veriga': 'Chain', 'Zobati jermen': 'Toothed belt', 'Jekleni jermen': 'Steel belt', 'Kardan': 'Shaft drive',
    'Zunanjost': 'Exterior', 'Število vrat': 'Number of doors', 'vrata': 'doors', 'Barva zunanjosti': 'Exterior colour',
    'Bela': 'White', 'Črna': 'Black', 'Siva': 'Grey', 'Srebrna': 'Silver', 'Rdeča': 'Red', 'Modra': 'Blue',
    'Zelena': 'Green', 'Rjava': 'Brown', 'Rumena': 'Yellow', 'Oranžna': 'Orange', 'Vijolična': 'Purple',
    'Vrsta barve': 'Paint type', 'Kovinska': 'Metallic', 'Navadna': 'Solid', 'Biserna': 'Pearlescent', 'Vlečna kljuka': 'Tow hitch',
    'Fiksna': 'Fixed', 'Snemljiva': 'Removable', 'Vrtljiva': 'Swivelling',
    'Notranjost in udobje': 'Interior and comfort', 'Število sedežev od': 'Seats from', 'Število sedežev do': 'Seats to',
    'Material notranjosti': 'Interior material', 'Usnje': 'Leather', 'Delno usnje': 'Partial leather', 'Blago': 'Cloth',
    'Klimatska naprava': 'Air conditioning', 'Brez klime': 'No air conditioning', 'Ročna': 'Manual',
    'Avtomatska (1-conska)': 'Automatic (single-zone)', 'Avtomatska (2-conska)': 'Automatic (dual-zone)',
    'Avtomatska (3/4-conska)': 'Automatic (3/4-zone)', 'Parkirni senzorji': 'Parking sensors',
    'Spredaj': 'Front', 'Zadaj': 'Rear', 'Samodejno parkiranje': 'Automatic parking', 'Zračne blazine': 'Airbags',
    'Sprednje': 'Front', 'Stranske': 'Side', 'Zavese': 'Curtain', 'Kolenske': 'Knee', 'Aktivni tempomat (ACC)': 'Adaptive cruise control (ACC)',
    'Oprema': 'Equipment', 'Športni izpuh': 'Sport exhaust', 'Znamka izpuha': 'Exhaust make', 'Celotni sistem': 'Full system',
    '6-osni IMU': '6-axis IMU', 'Nadzor zdrsa': 'Traction control', 'Povezano zaviranje': 'Linked braking',
    'Ponudnik in lokacija': 'Seller and location', 'Vrsta prodajalca': 'Seller type',
    'Regija': 'Region', 'Vse regije': 'All regions', 'Hitra izbira lokacije': 'Quick location',
    'Celotna Slovenija': 'All of Slovenia', 'Vsa Slovenija': 'All Slovenia',
    'Celotna Slovenija (brez omejitev)': 'All of Slovenia (no limit)',
    'Tapnite na regijo za izbiro ali izberite mesto za prikaz radija': 'Tap a region to select it or choose a city to show the radius',
    'npr. Ljubljana, Maribor, 1000...': 'e.g. Ljubljana, Maribor, 1000...',
    'Garancija in servis': 'Warranty and service', 'Servisna knjiga potrjena': 'Service book verified', 'Z garancijo': 'With warranty',
    'Nekadilsko vozilo': 'Non-smoking vehicle', 'Ponastavi': 'Reset', 'Prikaži rezultate': 'Show results',
    'Parametri dražbe': 'Auction parameters', 'Vrsta dražbe': 'Auction type', 'Status in faza dražbe': 'Auction status and phase',
    'Aktivne v teku': 'Active auctions', 'V pred-dražbi': 'In pre-bid', 'Zaključene (arhiv)': 'Ended (archive)',
    'Čas do zaključka': 'Time remaining', 'Manj kot 1 ura': 'Under 1 hour', 'Do 3 dni': 'Up to 3 days', 'Do 7 dni': 'Up to 7 days',
    'Rezervna cena': 'Reserve price', 'Brez rezervne cene (No Reserve)': 'No Reserve', 'Rezervna cena dosežena': 'Reserve met', 'Z rezervno ceno': 'With reserve',
    'Stanje ponudb': 'Bid status', 'Vse dražbe': 'All auctions', 'Brez ponudb (priložnost za 1. ponudbo)': 'No bids yet (be the first)', 'Z aktivnimi ponudbami': 'With active bids',
    'Pogoji prodaje in plačila': 'Sale and payment terms',
    'Osnovni podatki vozila in ponudbe': 'Basic vehicle and bid details',
    'Trenutna ponudba od (€)': 'Current bid from (€)', 'Trenutna ponudba do (€)': 'Current bid to (€)',
    'Izklicna (začetna) cena od (€)': 'Starting price from (€)', 'Izklicna (začetna) cena do (€)': 'Starting price to (€)',
    'Prikaži dražbe': 'Show auctions', 'Trgovec / Avtohiša': 'Dealer',
    'Napredno iskanje dražb': 'Advanced Auction Search', 'Napredno iskanje': 'Advanced search', 'Vse aktivne dražbe': 'All active auctions',
    'Prodaja': 'Sale', 'Najem': 'Rental', 'Fizična oseba': 'Private seller', 'Trgovec': 'Dealer',
    'Država': 'Country', 'Vse države': 'All countries', 'Mesto / Poštna številka': 'City / ZIP code',
    'Radij iskanja': 'Search radius', 'Točna lokacija': 'Exact location', 'Do 15 km': 'Up to 15 km', 'Do 40 km': 'Up to 40 km',
    'Do 80 km': 'Up to 80 km', 'Do 150 km': 'Up to 150 km', 'Do 300 km': 'Up to 300 km', 'Brez omejitve': 'No limit',
    'Prikaži cene brez DDV': 'Show prices excluding VAT', 'Povleci sem': 'Drag here',
    // Page head and vehicle types
    'Domov': 'Home', 'Oglasi': 'Listings', 'Pri vsakem razdelku lahko vklopiš': 'In every section you can turn on',
    'in izbrani filtri ostanejo shranjeni za naslednji obisk.': 'and the chosen filters are kept for your next visit.',
    'Motorna kolesa': 'Motorcycles', 'Gospodarska vozila': 'Commercial vehicles', 'Vse vrste': 'All types',
    '4 in 3 kolesna vozila': 'Quads and trikes', '4 in 3 kolesna': 'Quads and trikes', 'E-vozila': 'E-vehicles',
    'ATV / Štirikolesnik': 'ATV / Quad', 'Avtodom': 'Motorhome', 'Bivalnik': 'Camper',
    // Basics
    'Barva': 'Colour', 'Znamka in model': 'Make and model', '— Najbolj priljubljene —': '— Most popular —',
    'Vse različice': 'All versions', 'Razstavno / testno': 'Demo / test vehicle', 'Cena': 'Price', 'Vsi': 'All',
    '1. registracija': 'First registration', 'Prevoženi kilometri': 'Mileage', 'Lastniki': 'Owners',
    '2. lastnik': '2nd owner', '3. lastnik': '3rd owner', '4. lastnik ali več': '4th owner or more',
    'Poreklo': 'Origin', 'Slovensko': 'Slovenia', 'Italijansko': 'Italy', 'Hrvaško': 'Croatia', 'Avstrijsko': 'Austria',
    'Madžarsko': 'Hungary', 'Nemško': 'Germany', 'Ostalo': 'Other',
    // Fuel and charging
    'Etanol': 'Ethanol', 'Plug-in hibrid (PHEV)': 'Plug-in hybrid (PHEV)', 'Klasični hibrid (HEV)': 'Full hybrid (HEV)',
    'Blagi hibrid (MHEV)': 'Mild hybrid (MHEV)', 'Kombinacija goriva': 'Fuel combination', 'Bencin + elektro': 'Petrol + electric',
    'Dizel + elektro': 'Diesel + electric', 'Električni doseg in polnjenje': 'Electric range and charging',
    'Električni avto · doseg (WLTP)': 'Electric car · range (WLTP)', 'Domet od': 'Range from',
    'Priključni hibrid · električni doseg (WLTP) od': 'Plug-in hybrid · electric range (WLTP) from',
    'Kapaciteta baterije': 'Battery capacity', 'Kapaciteta od': 'Capacity from', 'Polnjenje 0–80 %': 'Charging 0–80%',
    'do 20 min': 'up to 20 min', 'do 30 min': 'up to 30 min', 'do 45 min': 'up to 45 min', 'Priključek': 'Connector',
    // Engine and drive
    'Moč motorja': 'Engine power', 'Vse moči': 'Any power', 'Prostornina motorja': 'Engine displacement',
    'Velja za motorje z notranjim zgorevanjem': 'Applies to combustion engines', 'Vse prostornine': 'Any displacement',
    'Motorji do 35 kW, primerni za kategorijo A2.': 'Motorcycles up to 35 kW, suitable for the A2 licence.',
    'Število valjev': 'Number of cylinders', '2 valja': '2 cylinders', 'Vrsta motorja · postavitev valjev (': 'Engine type · cylinder layout (',
    'Konfiguracija in vrsta motorja': 'Engine layout and type', 'V-motor': 'V engine', 'Vrstni (R)': 'Inline', 'Bokser': 'Boxer',
    'W-motor': 'W engine', 'Rotacijski (Wankel)': 'Rotary (Wankel)', 'Električni': 'Electric',
    'Izbira V-motorja': 'Choose a V engine', 'Izbira vrstnega motorja': 'Choose an inline engine',
    'R3 (3-valjni)': 'I3 (3 cylinders)', 'R4 (4-valjni)': 'I4 (4 cylinders)', 'R5 (5-valjni)': 'I5 (5 cylinders)', 'R6 (6-valjni)': 'I6 (6 cylinders)',
    'Izbira bokserskega motorja': 'Choose a boxer engine', 'Bokser 4-valjnik': '4-cylinder boxer', 'Bokser 6-valjnik': '6-cylinder boxer',
    'Izbira W-motorja': 'Choose a W engine', 'Pogon': 'Drive', 'Sprednji pogon (FWD)': 'Front-wheel drive (FWD)',
    'Zadnji pogon (RWD)': 'Rear-wheel drive (RWD)', '4×4 / Vsekolesni (AWD)': '4×4 / All-wheel drive (AWD)',
    // Body, interior and equipment
    'Mat': 'Matt', '2 / 3 vrata': '2 / 3 doors', '4 / 5 vrat': '4 / 5 doors', '6 / 7 vrat': '6 / 7 doors', 'Število sedežev': 'Number of seats',
    'Velur': 'Velour', 'Kamera': 'Camera', 'Tempomat': 'Cruise control', 'Izpuh': 'Exhaust', 'Vse znamke': 'All makes', 'Elektronika': 'Electronics',
    'Garancija': 'Warranty', '12 mesecev jamstva': '12-month guarantee', '24 mesecev jamstva': '24-month guarantee', 'Tovarniška garancija': 'Manufacturer warranty',
    // Location
    'Slovenija': 'Slovenia', 'Hrvaška': 'Croatia', 'Srbija': 'Serbia', 'Bosna in Hercegovina': 'Bosnia and Herzegovina', 'Črna gora': 'Montenegro',
    'Severna Makedonija': 'North Macedonia', 'Italija': 'Italy', 'S. Makedonija': 'N. Macedonia', 'Mesto': 'Town',
    'Tega kraja ne poznamo. Izberite bližnje večje mesto ali regijo.': 'We do not know this place. Choose a larger town nearby or a region.',
    'Tapnite na regijo za izbiro ali izberite mesto za prikaz radija. Oglasi navajajo regijo, zato razdaljo merimo do njenega središča.':
        'Tap a region to select it or choose a town to show the radius. Listings state a region, so distances are measured to its centre.',
    'npr. Ljubljana, Zagreb, Beograd, Milano...': 'e.g. Ljubljana, Zagreb, Belgrade, Milan...',
    'Počisti mesto': 'Clear the town', 'Ponastavi na vse države': 'Reset to all countries',
    'Vir meja: GURS, Eurostat GISCO, geoBoundaries, openpolis · Podlaga: OpenStreetMap': 'Borders: GURS, Eurostat GISCO, geoBoundaries, openpolis · Base map: OpenStreetMap',
    // Names of fields for screen readers, and examples
    'Pot': 'Breadcrumb', 'Zapomni izbiro': 'Remember the choice', 'Nazaj na vrste motorjev': 'Back to engine types', 'Najmanj': 'Minimum', 'Največ': 'Maximum',
    'Cena od': 'Price from', 'Cena do': 'Price to', 'Kilometri od': 'Mileage from', 'Kilometri do': 'Mileage to', 'Največja poraba': 'Highest consumption',
    'Prostornina motorja od': 'Engine displacement from', 'Prostornina motorja do': 'Engine displacement to',
    'npr. 85': 'e.g. 85', 'npr. 1500': 'e.g. 1500',
    'Poišči opremo, npr. panoramska streha, head-up zaslon': 'Find equipment, e.g. panoramic roof, head-up display',
    'Poišči opremo, npr. navigacija, ogrevani ročaji': 'Find equipment, e.g. navigation, heated grips',
    // Auctions
    'Dražbe vozil': 'Vehicle auctions', 'Živa dražba': 'Live auction', 'Pred-dražba': 'Pre-bid auction', 'Tiha dražba': 'Silent auction',
    'Status dražbe': 'Auction status', 'Aktivne dražbe': 'Active auctions', 'Kmalu se zaključi (< 24h)': 'Ending soon (< 24 h)',
    'Izklicna cena od': 'Starting price from', 'Izklicna cena do': 'Starting price to', 'Trenutna ponudba od': 'Current bid from', 'Trenutna ponudba do': 'Current bid to',
    'Izklicna cena': 'Starting price', 'Trenutna ponudba': 'Current bid', 'Zaključek dražbe': 'Auction ends', 'Katerikoli čas': 'Any time', 'Danes': 'Today',
    'V naslednjih 24 urah': 'In the next 24 hours', 'V naslednjih 3 dneh': 'In the next 3 days', 'Ta teden (7 dni)': 'This week (7 days)',
    'Posebni pogoji': 'Special terms', 'Obvezna prodaja': 'Binding sale', 'Gotovinsko plačilo': 'Cash payment',
    // Written by the page itself
    'Pokaži manj': 'Show less', 'Izbira je aktivna': 'Selection is active',
};

// Counters the page writes itself.
const COUNTS = [
    [/^(\d+) izbran(?:o|ih)$/, '$1 selected'],
    [/^\+ še (\d+)$/, '+ $1 more'],
    [/^Aktivne dražbe: (\d+)$/, 'Active auctions: $1'],
];

function inEnglish(text) {
    if (EN[text]) return EN[text];
    const count = COUNTS.find(([pattern]) => pattern.test(text));
    return count && text.replace(...count);
}

const COMMERCIAL = {
    'Dostavna vozila': 'Delivery vans', 'Tovorna vozila': 'Trucks', 'Prikolice in polprikolice': 'Trailers and semi-trailers',
    'Avtobusi': 'Buses', 'Gradbena mehanizacija': 'Construction machinery', 'Kmetijska mehanizacija': 'Agricultural machinery',
    'Gozdarska mehanizacija': 'Forestry machinery', 'Komunalna mehanizacija': 'Municipal machinery',
    'Viličarji': 'Forklifts', 'Interventna vozila': 'Emergency vehicles', 'Letališka vozila': 'Airport vehicles',
    'Kamnolom': 'Quarry equipment', 'Zimska mehanizacija': 'Winter maintenance machinery',
    'Furgon': 'Panel van', 'Furgon s hladilnico': 'Refrigerated panel van', 'Furgon s kesonom (Kiper)': 'Tipper van',
    'Kombinirka': 'Backhoe loader', 'Nakladalec': 'Loader', 'Bager (gosenični)': 'Crawler excavator', 'Bager na kolesih': 'Wheeled excavator',
    'Kompaktni bager (midi)': 'Compact excavator (midi)', 'Kompaktni nakladalnik (skid steer)': 'Compact skid-steer loader',
    'Zgibni mini nakladalnik': 'Articulated mini loader', 'Nizkoprofilni nakladalnik (LHD)': 'Low-profile loader (LHD)',
    'Buldožer': 'Bulldozer', 'Dozer': 'Dozer', 'Greder (Motor Grader)': 'Motor grader', 'Demper': 'Dumper',
    'Demper (Samonakladalni)': 'Self-loading dumper', 'Samonakladalni demper': 'Self-loading dumper', 'Zglobni dumper': 'Articulated dumper',
    'Rudarski dumper': 'Mining dumper', 'Rudarski Demper': 'Mining dumper', 'Motorni strgač (scraper)': 'Motor scraper',
    'Valjar': 'Road roller', 'Asfaltni finišer': 'Asphalt paver', 'Hladni rezkar (cestni frezer)': 'Cold planer (road milling machine)',
    'Rovokopač (trencher)': 'Trencher', 'Avtodvigalo (Mobile Crane)': 'Mobile crane', 'Gosenično dvigalo (Crawler Crane)': 'Crawler crane',
    'Gradbeno dvigalo': 'Construction crane', 'Drobilec': 'Crusher', 'Sejalnik': 'Screening machine', 'Transportni trak': 'Conveyor belt',
    'Traktor': 'Tractor', 'Vrtni traktor': 'Garden tractor', 'Motokultivator': 'Rotary cultivator', 'Kombajn': 'Combine harvester',
    'Kosilnica': 'Mower', 'Mulčar': 'Mulcher', 'Plug': 'Plough', 'Brane': 'Harrow', 'Freza': 'Tiller', 'Sejalnica': 'Seed drill',
    'Škropilnica': 'Sprayer', 'Balirka': 'Baler', 'Cisterna': 'Tanker', 'Traktorska prikolica': 'Tractor trailer',
    'Harvester': 'Harvester', 'Gozdni kombajn': 'Forest harvester', 'Gozdni forwarder': 'Forwarder', 'Gozdni skider': 'Forest skidder',
    'Tovornjak za odpadke': 'Waste collection truck', 'Cestni pometač': 'Street sweeper', 'Avtovleka (Tow Truck)': 'Tow truck',
    'Viličar (Čelni)': 'Front forklift', 'Viličar (Električni)': 'Electric forklift', 'Teleskopski viličar': 'Telescopic forklift',
    'Terenski viličar': 'Rough-terrain forklift', 'Paletni viličar': 'Pallet truck', 'Reševalno vozilo (Ambulance)': 'Ambulance',
    'Policijsko intervencijsko vozilo': 'Police response vehicle', 'Gasilsko vozilo (črpalka)': 'Fire engine (pump)',
};

const originalText = new WeakMap();

export function translateAdvancedSearchPage(root = document) {
    const english = getCurrentLang() === 'en';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
        if (!node.parentElement || /^(SCRIPT|STYLE)$/i.test(node.parentElement.tagName)) return;
        if (!originalText.has(node)) originalText.set(node, node.nodeValue);
        const source = originalText.get(node);
        const trimmed = source.trim();
        if (!trimmed) return;
        const commercial = node.parentElement.closest('.commercial-vrsta-card, .commercial-cat-card, .commercial-drill-title');
        const translated = english ? (inEnglish(trimmed) || (commercial && COMMERCIAL[trimmed])) : trimmed;
        if (!translated) return;
        node.nodeValue = source.replace(trimmed, translated);
    });

    root.querySelectorAll('input[placeholder], [title], [aria-label]').forEach(el => {
        if (!el.dataset.advancedSearchOriginalPlaceholder && el.placeholder) el.dataset.advancedSearchOriginalPlaceholder = el.placeholder;
        if (!el.dataset.advancedSearchOriginalTitle && el.title) el.dataset.advancedSearchOriginalTitle = el.title;
        if (!el.dataset.advancedSearchOriginalAria && el.getAttribute('aria-label')) el.dataset.advancedSearchOriginalAria = el.getAttribute('aria-label');
        if (english) {
            if (el.placeholder && EN[el.placeholder]) el.placeholder = EN[el.placeholder];
            if (el.title && EN[el.title]) el.title = EN[el.title];
            const aria = el.getAttribute('aria-label');
            if (aria && EN[aria]) el.setAttribute('aria-label', EN[aria]);
        } else {
            if (el.dataset.advancedSearchOriginalPlaceholder) el.placeholder = el.dataset.advancedSearchOriginalPlaceholder;
            if (el.dataset.advancedSearchOriginalTitle) el.title = el.dataset.advancedSearchOriginalTitle;
            if (el.dataset.advancedSearchOriginalAria) el.setAttribute('aria-label', el.dataset.advancedSearchOriginalAria);
        }
    });
}

/** Translates the page now and, in English, whatever it writes later: counters, vehicle cards, versions. */
export function keepAdvancedSearchTranslated(page) {
    translateAdvancedSearchPage(page);
    new MutationObserver(changes => {
        if (getCurrentLang() !== 'en') return;
        const changed = new Set(changes.flatMap(({ addedNodes, target }) => [...addedNodes].map(node => (node.nodeType === Node.ELEMENT_NODE ? node : target))));
        for (const element of changed) if (element.isConnected) translateAdvancedSearchPage(element);
    }).observe(page, { childList: true, subtree: true });
}

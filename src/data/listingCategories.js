// What a seller can list, per portal. `value` is stored in the listing's bodyType:
// search, filters and the catalogue use the same values. `name` and `label` are
// keys of the translations.
import { normalizeBodyType } from '../utils/bodyType.js';
import { MAIN_CATEGORIES } from './categories.navtika.js';

export const CATEGORIES_AVTO = [
    {
        id: 'avto',
        label: 'cl_cat_avto',
        icon: 'car',
        subs: [
            { name: 'cl_sub_limuzina', value: 'Limuzina', icon: 'car' },
            { name: 'cl_sub_suv', value: 'Terensko', icon: 'mountain' },
            { name: 'cl_sub_karavan', value: 'Karavan', icon: 'layout-template' },
            { name: 'cl_sub_kombilimuzina', value: 'Kombilimuzina', icon: 'car' },
            { name: 'cl_sub_kabriolet', value: 'Kabriolet', icon: 'sun' },
            { name: 'cl_sub_coupe', value: 'Coupe', icon: 'zap' },
            { name: 'cl_sub_enoprostorec', value: 'Enoprostorec', icon: 'users' },
            { name: 'cl_sub_pickup', value: 'Pick-up', icon: 'truck' }
        ]
    },
    {
        id: 'moto',
        label: 'cl_cat_moto',
        icon: 'bike',
        subs: [
            { name: 'cl_sub_motocikel', value: 'SportniMotor', icon: 'bike' },
            { name: 'cl_sub_sport_tourer', value: 'SportniTourer', icon: 'map-pin' },
            { name: 'cl_sub_adventure', value: 'Adventure', icon: 'mountain' },
            { name: 'cl_sub_skuter', value: 'Skuter', icon: 'car' },
            { name: 'cl_sub_enduro', value: 'Enduro', icon: 'mountain' },
            { name: 'cl_sub_chopper', value: 'Chopper', icon: 'wind' },
            { name: 'cl_sub_tourer', value: 'Tourer', icon: 'map' },
            { name: 'cl_sub_atv_utv', value: 'atv_utv', icon: 'maximize' },
            { name: 'cl_sub_emoto', value: 'EMoto', icon: 'zap' }
        ]
    },
    {
        id: 'gospodarska',
        label: 'cl_cat_gospodarska',
        icon: 'truck',
        subs: [
            { name: 'cl_sub_dostavna', value: 'Dostavna', icon: 'package' },
            { name: 'cl_sub_tovorna', value: 'Tovorna', icon: 'truck' },
            { name: 'cl_sub_avtobus', value: 'Avtobus', icon: 'users' },
            { name: 'cl_sub_prikolice', value: 'TovornePrikolice', icon: 'link' }
        ]
    },
    {
        id: 'mehanizacija',
        label: 'cl_cat_mehanizacija',
        icon: 'tractor',
        subs: [
            { name: 'cl_sub_construction', value: 'Gradbena', icon: 'hammer' },
            { name: 'cl_sub_agricultural', value: 'Kmetijska', icon: 'tractor' },
            { name: 'cl_sub_forklifts', value: 'Vilicarji', icon: 'chevrons-up' },
            { name: 'cl_sub_municipal', value: 'Komunalna', icon: 'trash-2' }
        ]
    },
    {
        id: 'prosti-cas',
        label: 'cl_cat_prosti_cas',
        icon: 'palmtree',
        subs: [
            { name: 'cl_sub_avtodom', value: 'Avtodom', icon: 'home' },
            { name: 'cl_sub_pocitniska', value: 'PocitniiskaPrikolica', icon: 'box' },
            { name: 'cl_sub_mobilna', value: 'MobilnaHisica', icon: 'home' },
            { name: 'cl_sub_sotorska', value: 'SotorskaPrikolica', icon: 'tent' }
        ]
    },
    { id: 'deli', label: 'cl_cat_deli', icon: 'wrench', subs: [] }
];

// Boats have one list of types, the one buyers search by. Each group comes first, as
// the general choice: "Motorni čoln", then "Gliser", "Kabinski čoln" …
const vesselTypes = ({ subcategories, vehicleTypes = [] }) => (subcategories
    ? Object.values(subcategories).flatMap(group => [
        { name: group.label, value: group.slug },
        ...group.vehicleTypes.map(({ label, value }) => ({ name: label, value, group: group.slug })),
    ])
    : vehicleTypes.map(({ label, value }) => ({ name: label, value })));

export const CATEGORIES_NAVTIKA = [
    ...Object.values(MAIN_CATEGORIES).filter(({ slug }) => slug !== 'oprema')
        .map(category => ({ id: category.slug, label: category.label, icon: category.icon, subs: vesselTypes(category) })),
    { id: 'deli', label: 'cat_boat_equipment', icon: 'wrench', subs: [] }
];

/** "motorni-coln" for "Gliser". A group, or a type that is not on the list, gives itself. */
export const vesselGroup = type => CATEGORIES_NAVTIKA.flatMap(({ subs }) => subs).find(({ value }) => value === type)?.group || type;

/** What a seller can say about a vehicle's condition: stored value and translation key. */
export const CONDITIONS = [
    ['Rabljeno', 'cl_condition_used'],
    ['Novo', 'cl_condition_new'],
    ['Razstavno vozilo', 'cl_condition_demo'],
    ['Starodobnik', 'cl_condition_classic'],
    ['Za dele', 'cl_condition_for_parts'],
];

const TRAILERS = new Set(['TovornePrikolice', 'PocitniiskaPrikolica', 'MobilnaHisica', 'SotorskaPrikolica']);
/** Trailers and mobile homes have no engine and no odometer. */
export const isUnpoweredTrailer = listing => TRAILERS.has(normalizeBodyType(listing.bodyType || listing.subcategory));

/** Translation key of a stored body type; undefined for one the form does not offer. */
export const bodyTypeKey = value => [...CATEGORIES_AVTO, ...CATEGORIES_NAVTIKA]
    .flatMap(category => category.subs).find(sub => sub.value === normalizeBodyType(value))?.name;

// Assigns a part to the portal's groups (src/data/partTypes.js) only when the
// words leave no doubt. A test checks that every key exists there.
type Rule = [words: RegExp, group: string, type: string];

const avto: Rule[] = [
  [/zavorn\w* (plosc|oblog)|brake pad/, 'zavore', 'ploscice'],
  [/zavorn\w* (disk|kolut)|brake dis[ck]/, 'zavore', 'diski'],
  [/zavorn\w* celjust|brake caliper/, 'zavore', 'celjusti'],
  [/zavorn\w* (cev|tekocin)|brake (hose|fluid)/, 'zavore', 'cevi'],
  [/(oljn\w*|zracn\w*) filter|filter (za )?(olj|zrak)|motorn\w* olj|(oil|air) filter|engine oil/, 'motor', 'olje_filtri'],
  [/zobat\w* jermen|jermen\w*|timing belt/, 'motor', 'jermeni_verige'],
  [/vzigaln\w* (svec|tuljav)|spark plug|ignition coil/, 'motor', 'vzig_svecke'],
  [/turbin\w*|turbocharger/, 'motor', 'turbina'],
  [/sklopk\w*|clutch/, 'menjalnik', 'sklopka'],
  [/amortizer\w*|blazilnik\w*|shock absorber/, 'obesa_krmilje', 'blazilniki'],
  [/lezaj\w* kolesa|kolesn\w* lezaj|wheel bearing/, 'obesa_krmilje', 'lezaji'],
  [/katalizator\w*|catalytic converter/, 'izpuh', 'katalizator'],
  [/lambda sond\w*|sond\w* lambda|lambda sensor/, 'izpuh', 'lambda'],
  [/vodn\w* crpalk|water pump/, 'hlajenje_klima', 'vodna_crpalka'],
  [/kompresor\w* klim/, 'hlajenje_klima', 'kompresor_klime'],
  [/akumulator\w*|car battery/, 'elektrika', 'akumulator'],
  [/alternator\w*/, 'elektrika', 'alternator'],
  [/zaganjalnik\w*|starter motor/, 'elektrika', 'zaganjalnik'],
  [/megl[ei]nk\w*|fog light/, 'razsvetljava', 'meglenke'],
  [/zaromet\w*|headlight/, 'razsvetljava', 'zarometi'],
  [/(jeklen\w*) platisc/, 'kolesa_platisca', 'platisca_jeklena'],
  [/(alu\w*) platisc|alloy wheel/, 'kolesa_platisca', 'platisca_alu'],
  [/tpms/, 'kolesa_platisca', 'tpms'],
];
const only = (keys: Record<string, [string, string]>): Rule[] =>
  avto.flatMap(([words, group, type]) => { const to = keys[`${group}/${type}`]; return to ? [[words, ...to] as Rule] : []; });

export const PART_RULES: Record<string, Rule[]> = {
  avto,
  moto: [
    ...only({ 'zavore/ploscice': ['zavore', 'ploscice'], 'zavore/diski': ['zavore', 'diski'], 'motor/olje_filtri': ['motor', 'olje_filtri'],
      'menjalnik/sklopka': ['menjalnik_sklopka', 'sklopka'], 'elektrika/akumulator': ['elektrika_akumulator', 'akumulator'],
      'elektrika/alternator': ['elektrika_akumulator', 'alternator'], 'razsvetljava/zarometi': ['razsvetljava', 'zaromet'] }),
    [/verizn\w* (komplet|set)|pogonsk\w* verig/, 'veriga_pogon', 'veriga'],
  ],
  gospodarska: only({ 'zavore/ploscice': ['zavore_zracne', 'obloge'], 'motor/olje_filtri': ['motor', 'olje_filtri'], 'motor/turbina': ['motor', 'turbina'],
    'menjalnik/sklopka': ['menjalnik', 'sklopka'], 'obesa_krmilje/blazilniki': ['obesa_zracno', 'blazilniki'],
    'elektrika/akumulator': ['elektrika', 'akumulator'], 'elektrika/alternator': ['elektrika', 'alternator'],
    'elektrika/zaganjalnik': ['elektrika', 'zaganjalnik'], 'razsvetljava/zarometi': ['razsvetljava', 'zarometi'] }),
};

/** Accessories that mention a part but are not that part. */
const RELATED = /senzor|tipal|orodj|komplet za popravil|nosil|vijak|vzmetn|polnil|pokrov|ohisj|zarnic|tesnil|napenjal|sensor|tool|bracket|bulb|charger/;

export function classifyPart(vehicleCategory: string, normalizedTitle: string): { partGroup?: string; partType?: string } {
  if (RELATED.test(normalizedTitle)) return {};
  const hits = (PART_RULES[vehicleCategory] ?? []).filter(([words]) => words.test(normalizedTitle));
  const groups = new Set(hits.map(([, group]) => group));
  if (groups.size !== 1) return {};
  const types = new Set(hits.map(([, , type]) => type));
  return { partGroup: hits[0]![1], ...(types.size === 1 ? { partType: hits[0]![2] } : {}) };
}

// Pure helper (no Typesense import): translates the advanced-search filter object into a
// Typesense `filter_by` used for result counts.
// The Typesense index only carries a few fields (platform, itemType, brand, model,
// year, price, status), so a count is only exact when the active filters are limited
// to those (and a brand is chosen). `buildCountFilter` returns null for anything else → callers fall back to
// counting client-side. Typesense being unconfigured/unreachable also yields null.

import { DIMENSION_FIELD_DEFS } from '../data/categoryFilters.js';

const SPEC_CHIP_KEYS = Object.values(DIMENSION_FIELD_DEFS).filter(d => d.type === 'chips').map(d => d.param);
const SPEC_SCALAR_KEYS = Object.values(DIMENSION_FIELD_DEFS).filter(d => d.type === 'min' || d.type === 'max').map(d => d.param);
const SPEC_RANGE_KEYS = Object.values(DIMENSION_FIELD_DEFS).filter(d => d.type === 'range').map(d => [d.paramFrom, d.paramTo]);

const UNSUPPORTED_KEYS = [
  'vehicles', 'excludedVehicles', 'bodyTypes', 'conditions', 'fuels', 'gears', 'drivetrain',
  'engineConfigs', 'cylFilters', 'motoDrivetrain', 'features', 'customEquipment',
  'exhaustBrands', 'exhaustTypes', 'emissionClass', 'warranty', ...SPEC_CHIP_KEYS,
];
const UNSUPPORTED_SCALARS = [
  'variant', 'linija', 'stroke', 'cylinders', 'cylinderLayout', 'a2Eligible', 'rangeKmFrom',
  'batteryKwhFrom', 'batteryHealthFrom', 'chargeTimeTo', 'consumptionTo',
  'city', 'radius', 'region', 'damaged', 'sub', 'searchType', 'najem', 'vtype', ...SPEC_SCALAR_KEYS,
];
const UNSUPPORTED_RANGES = [
  ['mileageFrom', 'mileageTo'], ['powerFrom', 'powerTo'],
  ['engineHoursFrom', 'engineHoursTo'], ['startPriceFrom', 'startPriceTo'], ['bidPriceFrom', 'bidPriceTo'],
  ...SPEC_RANGE_KEYS,
];

const esc = (v) => '`' + String(v).replace(/`/g, '') + '`';

/**
 * Translate the advanced-search filter object into a Typesense `filter_by`.
 * @returns {string|null} filter string, or null when the filters can't be expressed.
 */
export function buildCountFilter(f) {
  if (!f || f.searchMode === 'drazbe') return null;
  if (UNSUPPORTED_KEYS.some((k) => Array.isArray(f[k]) && f[k].length)) return null;
  if (UNSUPPORTED_SCALARS.some((k) => f[k])) return null;
  if (f.aucType || f.aucStatus || f.aucReserve || f.aucBinding || f.aucCash || f.aucTimeframe) return null;
  for (const [from, to] of UNSUPPORTED_RANGES) {
    if ((f[from] && f[from] > 0) || (Number.isFinite(f[to]) && f[to] > 0)) return null;
  }
  // The index has no vehicle-category field (cars/moto/commercial are all itemType 'vehicle'),
  // so only a brand-scoped query is an exact match for the page's result list.
  if (!f.make) return null;
  const parts = ['status:=active', 'itemType:=vehicle', `brand:=${esc(f.make)}`];
  if (f.model) parts.push(`model:=${esc(f.model)}`);
  if (f.priceFrom > 0) parts.push(`price:>=${Math.round(f.priceFrom)}`);
  if (Number.isFinite(f.priceTo)) parts.push(`price:<=${Math.round(f.priceTo)}`);
  if (f.yearFrom > 0) parts.push(`year:>=${f.yearFrom}`);
  if (Number.isFinite(f.yearTo)) parts.push(`year:<=${f.yearTo}`);
  return parts.join(' && ');
}


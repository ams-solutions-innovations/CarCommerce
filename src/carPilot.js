// Limit the public car pilot without disabling development and preview flows.
export const carPilot = globalThis.location?.hostname === 'carcommerce.net';

const deferred = [
  '/drazbe', '/drazba', '/iskanje-drazbe', '/najem', '/iskanje-najem',
  '/avtohise', '/gume-in-deli', '/katalog', '/poslovni-uvod', '/booking',
  '/poslovni-profil', '/b2b',
];

export function outsidePilot(path) {
  return deferred.includes(path) || path.startsWith('/b2b/');
}

export function installPilotNavigation() {
  const style = document.createElement('style');
  const selectors = deferred.flatMap(path => [`a[href="${path}"]`, `a[href^="${path}?"]`]);
  selectors.push('a[href^="/b2b/"]', 'a[href*="kind=business"]', '.ah-account-types',
    '[data-seller-category]:not([data-seller-category="avto"])', '[data-seller-kind="part"]',
    '.cl-seller-btn[data-type="business"]', '[data-mode="rental"]', '#typeParts');
  style.textContent = selectors.join(',') + '{display:none!important}';
  document.head.append(style);
}

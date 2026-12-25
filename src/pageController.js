// Page controller — maps view names to their init functions
// Called by router on every route change

import { initLoginPage } from './auth/login.js';
import { initRegisterPage } from './auth/register.js';
import { PLATFORM } from './config/platform.js';

const marine = PLATFORM.id === 'navtika';

// Lazy imports — only loaded when needed
const pageModules = {
    'account-confirm': { load: () => import('./pages/accounts.autohub.js'), init: m => m.initAutoHubAccountsPage('confirm') },
    'account-forgot': { load: () => import('./pages/accounts.autohub.js'), init: m => m.initAutoHubAccountsPage('forgot') },
    'account-reset': { load: () => import('./pages/accounts.autohub.js'), init: m => m.initAutoHubAccountsPage('reset') },
    onboarding: { load: () => import('./pages/onboarding.autohub.js'), init: m => m.initAutoHubOnboardingPage() },
    'business-onboarding': { load: () => import('./pages/business-onboarding.autohub.js'), init: m => m.initAutoHubBusinessOnboardingPage() },
    collections: { load: () => import('./pages/collections.js'), init: m => m.initCollectionsPage() },
    boards: { load: () => import('./pages/boards.js'), init: m => m.initBoardsPage() },
    'business-directory': { load: () => import('./pages/business-directory.js'), init: m => m.initBusinessDirectoryPage() },
    home: marine
        ? { load: () => import('./pages/home.navtika.js'), init: m => m.initNavtikaHomePage() }
        : { load: () => import('./pages/home.autohub.js'), init: m => m.initAutoHubHomePage() },
    oglasi: marine
        ? { load: () => import('./pages/oglasi.navtika.js'), init: m => m.initNavtikaOglasiPage() }
        : { load: () => import('./pages/oglasi.js'), init: m => m.initOglasiPage() },
    'advanced-search': marine
        ? { load: () => import('./pages/advanced-search.navtika.js'), init: m => m.initAdvancedSearchPage() }
        : { load: () => import('./pages/advanced-search.js'), init: m => m.initAdvancedSearchPage() },
    'advanced-search-auctions': marine
        ? { load: () => import('./pages/advanced-search.navtika.js'), init: m => m.initAdvancedSearchAuctionsPage() }
        : { load: () => import('./pages/advanced-search.js'), init: m => m.initAdvancedSearchAuctionsPage() },
    listing: marine
        ? { load: () => import('./pages/listing.navtika.js'), init: m => m.initNavtikaListingPage() }
        : { load: () => import('./pages/listing.js'), init: m => m.initListingPage() },
    drazbe: { load: () => import('./pages/drazbe.js'), init: m => m.initDrazbePage() },
    'auction-listing': { load: () => import('./pages/auction-listing.js'), init: m => m.initAuctionListingPage() },
    najem: { load: () => import('./pages/najem.js'), init: m => m.initNajemPage() },
    'advanced-search-rental': { load: () => import('./pages/advanced-search-rental.js'), init: m => m.initAdvancedSearchRentalPage() },
    'gume-in-deli': marine
        ? { load: () => import('./pages/gume-in-deli.js'), init: m => m.initGumeInDeliPage() }
        : { load: () => import('./pages/parts.autohub.js'), init: m => m.initAutoHubPartsPage() },
    'catalog-product': marine
        ? { load: () => import('./pages/catalog-product.js'), init: m => m.initCatalogProductPage() }
        : { load: () => import('./pages/catalog.autohub.js'), init: m => m.initAutoHubCatalogPage() },
    'create-listing': { load: () => import('./pages/create-listing.js'), init: m => m.initCreateListingPage() },
    dashboard: marine
        ? { load: () => import('./pages/dashboard.js'), init: m => m.initDashboardPage() }
        : { load: () => import('./pages/dashboard.autohub.js'), init: m => m.initAutoHubDashboardPage() },
    profile: marine
        ? { load: () => import('./pages/profile.js'), init: m => m.initProfilePage() }
        : { load: () => import('./pages/profile.autohub.js'), init: m => m.initAutoHubProfilePage() },
    compare: marine
        ? { load: () => import('./pages/compare.js'), init: m => m.initComparePage() }
        : { load: () => import('./pages/compare.autohub.js'), init: m => m.initAutoHubComparePage() },
    evaluate: marine
        ? { load: () => import('./pages/evaluate.js'), init: m => m.initEvaluatePage() }
        : { load: () => import('./pages/evaluate.autohub.js'), init: m => m.initAutoHubEvaluatePage() },
    login: marine
        ? { init: () => initLoginPage() }
        : { load: () => import('./pages/accounts.autohub.js'), init: m => m.initAutoHubAccountsPage('login') },
    register: marine
        ? { init: () => initRegisterPage() }
        : { load: () => import('./pages/accounts.autohub.js'), init: m => m.initAutoHubAccountsPage('register') },
    map: marine
        ? { load: () => import('./pages/map.js'), init: m => m.initMapPage() }
        : { load: () => import('./pages/business-directory.js'), init: m => m.initBusinessDirectoryPage({ mapPage: true }) },
    'business-profile': { load: () => import('./pages/business-profile.js'), init: m => m.initBusinessProfilePage() },
    booking: { load: () => import('./pages/booking.js'), init: m => m.initBookingPage() },
    admin: { load: () => import('./pages/admin.js'), init: m => m.initAdminPage() },
    'service-entry': { load: () => import('./pages/service-entry.js'), init: m => m.initServiceEntryPage() },
    'tco-settings': { load: () => import('./pages/tco-settings.js'), init: m => m.initTCOSettingsPage() },

    // ── B2B Operating System ──
    'b2b-dashboard': { load: () => import('./pages/b2b-dashboard.js'), init: m => m.initB2bDashboardPage() },
    'b2b-reservations': { load: () => import('./pages/b2b-reservations.js'), init: m => m.initB2bReservationsPage() },
    'b2b-services': { load: () => import('./pages/b2b-services.js'), init: m => m.initB2bServicesPage() },
    'b2b-profile-editor': { load: () => import('./pages/b2b-profile-editor.js'), init: m => m.initB2bProfileEditorPage() },
    'b2b-inventory': { load: () => import('./pages/b2b-inventory.js'), init: m => m.initB2bInventoryPage() },
    'b2b-leads': { load: () => import('./pages/b2b-leads.js'), init: m => m.initB2bLeadsPage() },
    'b2b-workshop': { load: () => import('./pages/b2b-workshop.js'), init: m => m.initB2bWorkshopPage() },
    'b2b-tire-hotel': { load: () => import('./pages/b2b-tire-hotel.js'), init: m => m.initB2bTireHotelPage() },
    'bulk-import': { load: () => import('./pages/bulk-import.js'), init: m => m.initBulkImportPage() },
};

import { unmountAllReactRoots } from './core/reactRoots.js';

// Code that arrives after its page was left must not draw over the page that is open now.
let visit = 0;

document.addEventListener('beforeRouteChange', () => {
    visit++;
    // Tear down oglasi subscriptions and React sidebar when navigating away
    unmountAllReactRoots();
    if (window._oglasiUnsubscribe) {
        window._oglasiUnsubscribe();
        delete window._oglasiUnsubscribe;
    }
    // The result pages follow the address only while they are open.
    if (window._oglasiParamsListener) {
        document.removeEventListener('routeParamsChanged', window._oglasiParamsListener);
        delete window._oglasiParamsListener;
    }
    // Clear word slider timeout if active
    if (window._wordSliderTimeout) {
        clearTimeout(window._wordSliderTimeout);
        delete window._wordSliderTimeout;
    }
});

// Fetch the code of a page together with its HTML. The router waits for it a
// moment, and code that is here runs in the same step as the HTML is inserted:
// even awaiting a finished import lets the browser paint the page first and
// then move everything once the code has run.
const loadedCode = new Map();
document.addEventListener('viewLoading', (e) => {
    const { view, waitFor } = e.detail;
    const loading = pageModules[view]?.load?.();
    if (loading) waitFor(loading.then(code => loadedCode.set(view, code)));
});

document.addEventListener('routeChanged', async (e) => {
    const view = e.detail.view;
    const thisVisit = visit;

    const page = pageModules[view];
    if (page) {
        try {
            const code = loadedCode.get(view) ?? await page.load?.();
            if (thisVisit !== visit) return;
            await page.init(code);
        } catch (err) {
            console.error(`[PageController] Error initializing "${view}":`, err);
        }
    }
    // A slow page that was left meanwhile must not end the loading of the next one.
    if (thisVisit === visit) document.getElementById('app-container')?.classList.remove('is-view-loading');
});

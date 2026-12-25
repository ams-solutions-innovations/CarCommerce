import { carPilot, installPilotNavigation, outsidePilot } from './carPilot.js';
import { setupSupport } from './support.js';
// SPA Router — platform-aware (Carcommerce / MojaNavtika)
import { supabase } from './lib/supabase.js';
import { fetchB2BProfile } from './core/b2bContext.js';
import { t, translatePage, i18nReady } from './core/i18n.js';
import { PLATFORM } from './config/platform.js';
import { authCallbackPath } from './lib/authCallback.js';
import { fetchStatic } from './core/staticFiles.js';
import { safeReturnTo } from './lib/redirect.js';
import { showToast } from './utils/toast.js';

// ── Route definitions ─────────────────────────────────────────────────────────
const routes = {
    '/potrdi-eposto': { view: 'account-confirm', protected: false, title: 'Potrditev e-pošte' },
    '/pozabljeno-geslo': { view: 'account-forgot', protected: false, title: 'Pozabljeno geslo' },
    '/ponastavi-geslo': { view: 'account-reset', protected: false, title: 'Novo geslo' },
    '/zacetek': { view: 'onboarding', protected: true, title: 'Dobrodošli' },
    '/poslovni-uvod': { view: 'business-onboarding', protected: true, title: 'Poslovni uvod' },
    '/': { view: 'home', protected: false, title: null },
    '/oglasi': { view: 'oglasi', protected: false, title: 'Oglasi' },
    '/mape': { view: 'collections', protected: true, title: 'Moje mape' },
    '/oglasne-deske': { view: 'boards', protected: true, title: 'Oglasne deske' },
    '/avtohise': { view: 'business-directory', protected: false, title: 'Avtohiše' },
    '/iskanje': { view: 'advanced-search', protected: false, title: 'Iskanje' },
    '/iskanje-drazbe': { view: 'advanced-search-auctions', protected: false, title: 'Iskanje dražb' },
    '/oglas': { view: 'listing', protected: false, title: 'Oglas' },
    '/drazbe': { view: 'drazbe', protected: false, title: 'Dražbe' },
    '/drazba': { view: 'auction-listing', protected: false, title: 'Dražba' },
    '/najem': { view: 'najem', protected: false, title: 'Najem vozil' },
    '/iskanje-najem': { view: 'advanced-search-rental', protected: false, title: 'Iskanje najema vozil' },
    '/gume-in-deli': { view: 'gume-in-deli', protected: false, title: 'Gume in deli' },
    '/katalog': { view: 'catalog-product', protected: false, title: 'Katalog' },
    '/prijava': { view: 'login', protected: false, title: 'Prijava' },
    '/registracija': { view: 'register', protected: false, title: 'Registracija' },
    // Aliases: static view HTML (login.html / register.html / header.html) links to these.
    '/login': { view: 'login', protected: false, title: 'Prijava' },
    '/register': { view: 'register', protected: false, title: 'Registracija' },
    '/dashboard': { view: 'dashboard', protected: true, title: 'Nadzorna plošča' },
    '/novi-oglas': { view: 'create-listing', protected: false, title: 'Oddaj oglas' },
    '/profil': { view: 'profile', protected: true, title: 'Moj profil' },
    '/garaža': { view: 'profile', protected: true, title: 'Moja garaža' },
    '/primerjava': { view: 'compare', protected: false, title: 'Primerjava vozil' },
    '/oceni-vrednost': { view: 'evaluate', protected: false, title: 'Oceni vrednost' },
    '/o-nas': { view: 'about', protected: false, title: 'O nas' },
    '/kontakt': { view: 'contact', protected: false, title: 'Kontakt' },
    '/faq': { view: 'faq', protected: false, title: 'Pogosta vprašanja' },
    '/pravno-obvestilo': { view: 'pravno-obvestilo', protected: false, title: 'Pravno obvestilo' },
    '/zasebnost': { view: 'zasebnost', protected: false, title: 'Zasebnost' },
    '/piskotki': { view: 'piskotki', protected: false, title: 'Politika piškotkov' },
    '/admin': { view: 'admin', protected: true, adminOnly: true, title: 'Administracija' },
    '/zemljevid': { view: 'map', protected: false, title: 'Zemljevid' },
    '/poslovni-profil': { view: 'business-profile', protected: false, title: 'Poslovni profil' },
    '/booking': { view: 'booking', protected: false, title: 'Rezervacija' },
    '/servis/vnos': { view: 'service-entry', protected: true, title: 'Vnos servisa' },
    '/nastavitve-tco': { view: 'tco-settings', protected: true, title: 'Nastavitve stroškov' },

    // ── B2B Operating System ──
    '/b2b': { view: 'b2b-dashboard', protected: true, b2bOnly: true, title: 'Poslovni pregled' },
    '/b2b/rezervacije': { view: 'b2b-reservations', protected: true, b2bOnly: true, title: 'Rezervacije' },
    '/b2b/storitve': { view: 'b2b-services', protected: true, b2bOnly: true, title: 'Storitve in cenik' },
    '/b2b/profil': { view: 'b2b-profile-editor', protected: true, b2bOnly: true, title: 'Javni profil' },
    '/b2b/zacetek': { view: 'b2b-profile-editor', protected: true, b2bOnly: true, title: 'Nastavitev profila' },
    '/b2b/zaloga': { view: 'b2b-inventory', protected: true, b2bOnly: true, title: 'Zaloga' },
    '/b2b/leads': { view: 'b2b-leads', protected: true, b2bOnly: true, title: 'Povpraševanja' },
    '/b2b/delavnica': { view: 'b2b-workshop', protected: true, b2bOnly: true, title: 'Delavnica' },
    '/b2b/tuning': { view: 'b2b-workshop', protected: true, b2bOnly: true, title: 'Tuning' },
    '/b2b/detajling': { view: 'b2b-workshop', protected: true, b2bOnly: true, title: 'Detajling' },
    '/b2b/pralnica': { view: 'b2b-workshop', protected: true, b2bOnly: true, title: 'Avtopralnica' },
    '/b2b/servis-vnos': { view: 'service-entry', protected: true, b2bOnly: true, title: 'Vnos servisa' },
    '/b2b/hotel-gum': { view: 'b2b-tire-hotel', protected: true, b2bOnly: true, title: 'Hotel za gume' },
    '/b2b/bulk-import': { view: 'bulk-import', protected: true, b2bOnly: true, title: 'Uvoz oglasov' },
};

const NAVTIKA_REDIRECTS = PLATFORM.id === 'navtika' && {
    '/zacetek': '/dashboard',
    '/poslovni-uvod': '/b2b/zacetek',
    '/mape': '/profil',
    '/oglasne-deske': '/profil',
    '/avtohise': '/zemljevid',
    '/najem': '/oglasi?najem=1',
    '/iskanje-najem': '/oglasi?najem=1',
    '/iskanje-drazbe': '/drazbe', // its filters are for cars; the board has its own
};
if (PLATFORM.id === 'navtika') {
    routes['/garaža'].title = 'Moja plovila';
    routes['/primerjava'].title = 'Primerjava plovil';
}

if (carPilot) installPilotNavigation();

const PROTECTED_REDIRECT = '/prijava';
const APP = document.getElementById('app-container');
const navigationGuards=new Set();
let lastLoadedUrl=null;
let viewLoadSequence=0;
export function registerNavigationGuard(guard){navigationGuards.add(guard);return ()=>navigationGuards.delete(guard);}
async function mayNavigate(destination){for(const guard of navigationGuards)if(!await guard(destination))return false;return true;}

// Views that render entirely in JS (no matching /views/*.html file)
const JS_ONLY_VIEWS = new Set([
    'account-confirm', 'account-forgot', 'account-reset', 'onboarding', 'business-onboarding',
    'b2b-dashboard', 'b2b-reservations', 'b2b-services', 'b2b-profile-editor',
    'b2b-inventory', 'b2b-leads', 'b2b-workshop', 'b2b-tire-hotel',
    'tco-settings', 'bulk-import', 'collections', 'boards', 'business-directory',
]);

// Views that ship a platform-specific variant (views/<view>.<platform>.html).
// An explicit allowlist is required because the SPA host returns index.html (HTTP
// 200) for missing files, so a probe fetch can't reliably detect a missing variant.
const PLATFORM_VIEW_VARIANTS = {
    avto: new Set(['home', 'advanced-search', 'advanced-search-auctions', 'advanced-search-rental', 'najem', 'login', 'register']),
    navtika: new Set(['home', 'advanced-search', 'oglasi', 'drazbe', 'auction-listing']),
};

// ── Scroll position restoration ───────────────────────────────────────────────
export function restoreScrollPosition() {
    const doScroll = () => {
        if (window.location.hash) {
            const id = decodeURIComponent(window.location.hash.slice(1));
            const el = document.getElementById(id) || document.querySelector(`[name="${id}"]`);
            if (el) {
                el.scrollIntoView();
                return;
            }
        }
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
    };

    doScroll();
    requestAnimationFrame(doScroll);
}

// ── Programmatic navigation ───────────────────────────────────────────────────
// A link to a form that is already open must not clear what was entered.
const FORMS = ['/iskanje', '/iskanje-drazbe', '/iskanje-najem', '/profil', '/garaža'];

export async function navigateTo(path, { scrollToTop = true, replace = false } = {}) {
    const base = import.meta.env.BASE_URL;
    const cleanBase = base.endsWith('/') ? base.slice(0, -1) : base;
    const targetPath = (base !== '/' && path.startsWith('/')) ? `${cleanBase}${path}` : path;
    const { href, pathname } = window.location;
    const sameAddress = new URL(targetPath, href).href === href;
    // After Back, while a form asks about unsaved input, the address is already that of another page.
    if (sameAddress && decodeURIComponent(pathname) === _lastLoadedPath && FORMS.includes(_lastLoadedPath)) {
        if (scrollToTop) restoreScrollPosition();
        return;
    }
    if(!await mayNavigate(targetPath))return;
    history[replace || sameAddress ? 'replaceState' : 'pushState']({}, '', targetPath);
    const result = await router(true);
    if (scrollToTop) {
        restoreScrollPosition();
    }
    return result;
}
// Expose globally for inline onclick handlers in dynamically-generated HTML.
window.navigateTo = navigateTo;

// ── Page meta helpers ─────────────────────────────────────────────────────────
const defaultDescription = document.querySelector('link[rel="canonical"]') ? null : document.querySelector('meta[name="description"]')?.content;
function applyRouteMeta(route) {
    // Drop server-rendered listing metadata when the SPA navigates elsewhere.
    const canonical = document.querySelector('link[rel="canonical"]');
    // Keep the worker's canonical and social tags on a direct public page load.
    if (carPilot && canonical && route.view !== 'listing' &&
        new URL(canonical.href).pathname === location.pathname) return;
    if (canonical && (route.view !== 'listing' || new URL(canonical.href).searchParams.get('id') !== new URLSearchParams(location.search).get('id'))) {
        canonical.remove();
        document.querySelectorAll('meta[property^="og:"], meta[name="twitter:card"]').forEach(el => el.remove());
    }
    const description = document.querySelector('meta[name="description"]');
    if (route.view !== 'listing' && description) description.content = defaultDescription || PLATFORM.brandName;
    const b = `${PLATFORM.brandName}${PLATFORM.tld}`;
    document.title = route.title ? `${route.title} — ${b}` : b;
}

// Titles and descriptions an administrator set for fixed pages.
let seoPages;
async function applySeoPage(path) {
    seoPages ||= Promise.resolve(supabase.from('seo_pages').select('slug,meta_title,meta_description'))
        .then(({ data, error }) => { if (error) throw error; return Array.isArray(data) ? data : []; });
    try {
        const page = (await seoPages).find(row => row.slug === path);
        if (!page || (location.pathname.replace(/\/$/, '') || '/') !== path) return;
        if (page.meta_title) document.title = `${page.meta_title} — ${PLATFORM.brandName}${PLATFORM.tld}`;
        if (page.meta_description) document.querySelector('meta[name="description"]')?.setAttribute('content', page.meta_description);
    } catch { seoPages = null; }
}

// Called by page inits to set a data-driven title (e.g. listing title) and/or description.
export function setPageMeta(title, description) {
    const b = `${PLATFORM.brandName}${PLATFORM.tld}`;
    document.title = `${title} — ${b}`;
    if (description) {
        const el = document.querySelector('meta[name="description"]');
        if (el) el.setAttribute('content', description);
    }
}

// ── Load a view HTML into the main container ──────────────────────────────────
// On a slow connection the page appears before its code, as soon as this passes.
const PAGE_CODE_WAIT_MS = 2500;

async function loadView(viewName) {
    const sequence=++viewLoadSequence;
    // Removed by pageController once the page has rendered.
    APP.classList.add('is-view-loading');
    try {
        if (viewName === '404') throw new Error('Unknown route');
        const pageCode = [];
        document.dispatchEvent(new CustomEvent('viewLoading', { detail: { view: viewName, waitFor: code => pageCode.push(code) } }));
        const codeReady = Promise.race([Promise.allSettled(pageCode), new Promise(resolve => setTimeout(resolve, PAGE_CODE_WAIT_MS))]);
        if (JS_ONLY_VIEWS.has(viewName)) {
            // JS-only pages: clear container and let the page init render into it.
            APP.innerHTML = '';
        } else {
            // Prefer a platform-specific view variant (e.g. advanced-search.navtika.html)
            // only when one is known to exist; otherwise load the shared view.
            const hasVariant = PLATFORM_VIEW_VARIANTS[PLATFORM.id]?.has(viewName);
            const file = (hasVariant || (viewName === 'contact' && PLATFORM.id === 'avto')) ? `${viewName}.${PLATFORM.id}` : viewName;
            const res = await fetchStatic(`views/${file}.html`);
            if (!res.ok) throw new Error(`View not found: ${viewName}`);
            
            let htmlText = await res.text();
            await codeReady;
            if(sequence!==viewLoadSequence)return;
            // Rewrite absolute paths inside dynamically-loaded view HTML to match base url
            const base = import.meta.env.BASE_URL;
            if (base !== '/') {
                const cleanBase = base.endsWith('/') ? base.slice(0, -1) : base;
                htmlText = htmlText
                    .replaceAll('href="/icons/', `href="${cleanBase}/icons/`)
                    .replaceAll('src="/images/', `src="${cleanBase}/images/`);
            }
            APP.innerHTML = htmlText;
        }
        APP.dataset.view=viewName;
        // Translate the newly loaded content
        translatePage(APP);
        // Inject active platform identity (brand, domain, emails, company info) into legal/info pages
        applyLegalPlatformTokens(APP);
        if (PLATFORM.id === 'avto' && viewName === 'contact') setupSupport(APP);

        _lastLoadedPath = decodeURIComponent(window.location.pathname);
        lastLoadedUrl=window.location.pathname+window.location.search;

        // Reset scroll position to top (or hash target) on every view navigation
        restoreScrollPosition();

        // Dispatch so page-specific scripts can init
        document.dispatchEvent(new CustomEvent('routeChanged', { detail: { view: viewName } }));
    } catch {
        if (sequence !== viewLoadSequence) return;
        delete APP.dataset.view;
        APP.classList.remove('is-view-loading');
        _lastLoadedPath = null;
        APP.innerHTML = `<div class="error-page"><h1>404</h1><p>${t('error_404_msg', 'Page not found.')}</p><a href="/">← ${t('nav_home')}</a></div>`;
    }
}

// The path on screen; a page that follows its address itself is not loaded again for it.
let _lastLoadedPath = null;

// ── Main router function ──────────────────────────────────────────────────────
async function router(guardApproved=false) {
    // Ensure translations (base + platform overlay) are ready before any view
    // renders, so translatePage never paints stale/base strings on first load.
    await i18nReady;
    if(guardApproved!==true&&!await mayNavigate(window.location.pathname+window.location.search)){
        if(lastLoadedUrl)history.replaceState(history.state,'',lastLoadedUrl);
        return;
    }

    const base = import.meta.env.BASE_URL;
    let path = decodeURIComponent(window.location.pathname);

    // Strip base path prefix to match routes (e.g. /MojAvtoSI/oglasi -> /oglasi)
    if (base !== '/') {
        const cleanBase = base.endsWith('/') ? base.slice(0, -1) : base;
        if (path.startsWith(cleanBase)) {
            path = path.slice(cleanBase.length);
            if (!path.startsWith('/')) path = '/' + path;
        }
    }

    if (carPilot && outsidePilot(path)) {
        path = '/oglasi';
        history.replaceState(null, '', path);
    }

    // The boat portal has no car folders, boards, car rental or car onboarding pages.
    if (NAVTIKA_REDIRECTS && Object.hasOwn(NAVTIKA_REDIRECTS, path)) {
        const [target, query] = NAVTIKA_REDIRECTS[path].split('?');
        const params = new URLSearchParams(window.location.search);
        new URLSearchParams(query).forEach((value, name) => params.set(name, value));
        path = target;
        history.replaceState(null, '', path + (params.size ? `?${params}` : '') + window.location.hash);
    }

    // Only the choices in the address changed: a page that follows them itself says so with
    // preventDefault(). Any other page is loaded again, so that the link does what it says.
    if (path === _lastLoadedPath && !document.dispatchEvent(new CustomEvent('routeParamsChanged', { cancelable: true }))) {
        lastLoadedUrl=window.location.pathname+window.location.search;
        restoreScrollPosition();
        return;
    }

    // Restore site navbar if leaving admin
    document.getElementById('adm-hide-sitenav')?.remove();
    const isB2BRoute = path === '/b2b' || path.startsWith('/b2b/');
    document.body.classList.toggle('is-b2b-route', isB2BRoute);
    document.body.classList.toggle('is-b2b', isB2BRoute);

    // A page still loading would open after this cleanup and never be cleaned up itself.
    viewLoadSequence++;
    // Dispatch event to allow cleanup (e.g. unmounting React) before replacing content
    document.dispatchEvent(new CustomEvent('beforeRouteChange', { detail: { path } }));

    let route = routes[path];
    route = route || { view: '404', protected: false, title: null };

    applyRouteMeta(route);
    if (!route.protected && route.view !== 'listing') void applySeoPage(path);

    if (route.protected) {
        const { data: { session } } = await supabase.auth.getSession();
        const user = session?.user ?? null;
        if (!user) {
            // Every refusal replaces the address: Back must lead to the page before it.
            const here = path + window.location.search;
            navigateTo(authCallbackPath(window.location.search, window.location.hash)
                || (here === '/dashboard' ? PROTECTED_REDIRECT : `${PROTECTED_REDIRECT}?next=${encodeURIComponent(here)}`), { replace: true });
        } else if (route.adminOnly) {
            // Only a trusted, time-limited invitation for this exact user can be redeemed.
            if (user.email_confirmed_at) {
                await supabase.rpc('accept_staff_invitation');
            }
            const { data: prof } = await supabase
                .from('profiles')
                .select('is_admin,prefs')
                .eq('id', user.id)
                .maybeSingle();
            if (!prof?.is_admin && prof?.prefs?.role !== 'moderator') {
                navigateTo('/', { replace: true });
            } else {
                await loadView(route.view);
            }
        } else if (route.b2bOnly) {
            // An administrator may have verified the business since the last page.
            const profile = await accountProfile(user, { force: true });
            if (profile?.sellerType !== 'business') {
                navigateTo('/dashboard', { replace: true });
            } else {
                await loadView(route.view);
            }
        } else if (route.view === 'dashboard') {
            const profile = await accountProfile(user);
            const params = new URLSearchParams(window.location.search);
            const explicitPersonal = params.get('view') === 'personal' || params.has('tab');
            if (params.has('next')) {
                // MojaNavtika opens this page for /zacetek, where Google and e-mailed links return.
                navigateTo(safeReturnTo(params.get('next'), '/dashboard'), { replace: true });
            } else if (profile?.sellerType === 'business' && !explicitPersonal) {
                navigateTo('/b2b', { replace: true });
            } else {
                await loadView(route.view);
            }
        } else {
            await loadView(route.view);
        }
        return;
    } else {
        // Google brings the person back to the home page; if the sign-in failed, the sign-in page says why.
        const failed = path === '/' && authCallbackPath(window.location.search, window.location.hash);
        if (failed && !(await supabase.auth.getSession()).data.session) {
            navigateTo(failed, { replace: true });
            return;
        }
        await loadView(route.view);
    }
}

/** The profile; a company entered at registration is stored on the first signed-in visit. */
async function accountProfile(user, options) {
    const profile = await fetchB2BProfile(user, options);
    if (profile?.sellerType === 'business' || !user.user_metadata?.company) return profile;
    try {
        await (await import('./services/accountFlowService.js')).finishBusinessSignup(user);
    } catch (error) {
        console.error('[Router] The company from registration was not stored:', error);
        showToast(t('register_company_unsaved', 'Podatkov podjetja še ni bilo mogoče shraniti. Osvežite stran.'), 'alert-circle');
    }
    return fetchB2BProfile(user, { force: true });
}

// ── Boot ──────────────────────────────────────────────────────────────────────
window.addEventListener('popstate', (e) => {
    if (window.__ahHandlePopstate?.(e)) return;
    router(e);
});

let _booted = false;
function bootRouter() {
    if (_booted) return;
    _booted = true;
    router();
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
    bootRouter();
} else {
    window.addEventListener('DOMContentLoaded', bootRouter);
    window.addEventListener('load', bootRouter);
}

// Force a full re-render of the current route (e.g. after a language switch),
// bypassing the same-path guard so JS-rendered views rebuild with new strings.
function reloadCurrentView() {
    _lastLoadedPath = null;
    return router();
}

function applyLegalPlatformTokens(root) {
    if (!root) return;
    const brandFull = `${PLATFORM.brandName}${PLATFORM.tld}`;
    const privacyEmail = PLATFORM.company.privacyEmail || PLATFORM.company.email;
    const dsaEmail = PLATFORM.company.dsaEmail || PLATFORM.company.email;

    root.querySelectorAll('[data-legal-brand]').forEach((el) => { el.textContent = brandFull; });
    root.querySelectorAll('[data-legal-domain]').forEach((el) => { el.textContent = PLATFORM.domain; });
    root.querySelectorAll('[data-legal-company]').forEach((el) => { el.textContent = PLATFORM.company.name; });
    root.querySelectorAll('[data-legal-tax]').forEach((el) => { el.textContent = PLATFORM.company.taxNo; });
    root.querySelectorAll('[data-legal-reg]').forEach((el) => { el.textContent = PLATFORM.company.regNo; });
    root.querySelectorAll('[data-legal-sibling]').forEach((el) => {
        el.textContent = PLATFORM.siblingName;
        if (el.tagName === 'A' && PLATFORM.siblingUrl) el.setAttribute('href', PLATFORM.siblingUrl);
    });

    const bindMail = (sel, addr) => {
        root.querySelectorAll(sel).forEach((el) => {
            if (PLATFORM.id === 'avto') {
                el.textContent = 'Kontaktni obrazec';
                el.setAttribute('href', '/kontakt');
                return;
            }
            el.textContent = addr;
            if (el.tagName === 'A') el.setAttribute('href', `mailto:${addr}`);
        });
    };
    bindMail('[data-legal-email]', PLATFORM.company.email);
    bindMail('[data-legal-privacy-email]', privacyEmail);
    bindMail('[data-legal-dsa-email]', dsaEmail);

    root.querySelectorAll('[data-legal-platform-only]').forEach((el) => {
        if (el.dataset.legalPlatformOnly !== PLATFORM.id) el.remove();
    });
}

export { router, reloadCurrentView };

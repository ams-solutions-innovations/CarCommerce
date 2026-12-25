import { onAuth, logout } from '../../auth/auth.js';
import { t, getCurrentLang, switchLang } from '../../core/i18n.js';
import { navigateTo } from '../../router.js';
import { escHtml } from '../../utils/escHtml.js';
import { key as lsKey } from '../../config/storageKeys.js';
import { icon, brandAsset, AUTOHUB_LOGO } from './icons.js';
import { businessIcon } from './businessIcons.js';
import { isBusiness, onB2BChange } from '../../core/b2bContext.js';

export function initAutoHubHeader() {
    const host = document.getElementById('header');
    let user = null;
    let bindings;
    const label = (key, fallback) => escHtml(t(key, fallback));
    const flag = language => `<img class="ah-flag" src="${language === 'sl' ? `${import.meta.env.BASE_URL}images/flags/si.svg` : brandAsset('flag-gb.svg')}" alt="">`;
    const menuVehicleArt = { avto: 'dac15b24c64a4c96063768274c2416d1.svg', moto: 'abcb78f9f651d44572536bbf0f0d5c76.svg', gospodarska: 'vc-rigid-truck-lorry', 'prosti-cas': 'camping-avtodom', 'potniski-kombi': 'v-van', pocitniska: 'camping-avtodom' };
    const menuLink = (href, glyph, text) => {
        const category = href.match(/[?&]cat=([^&]+)/)?.[1];
        const art = menuVehicleArt[category];
        const visual = !art ? icon(glyph) : art === 'camping-avtodom' ? `<span class="ah-category-art"><img src="${import.meta.env.BASE_URL}icons/camping/avtodom.svg" alt=""></span>` : art.endsWith('.svg')
            ? `<span class="ah-category-art"><img src="${brandAsset(art)}" alt=""></span>`
            : `<span class="ah-category-art"><svg viewBox="0 0 ${art.startsWith('vc-') ? '512 512' : '64 64'}" aria-hidden="true"><use href="${import.meta.env.BASE_URL}icons/${art.startsWith('vc-') ? `vehicles/${art}.svg` : 'vehicles.svg'}#${art}"></use></svg></span>`;
        return `<a href="${href}" class="ah-menu-row">${visual}<span>${text}</span></a>`;
    };
    const mobileRow = (href, svgHtml, text, extra = '') => `<a href="${href}" class="ah-mobile-row">${svgHtml}<span class="ah-mobile-row-label">${text}</span>${extra}${icon('right','ah-small ah-mobile-chevron')}</a>`;

    function render() {
        bindings?.abort();
        bindings = new AbortController();
        const options = { signal: bindings.signal };
        const dark = document.body.classList.contains('dark-mode');
        const name = user?.user_metadata?.display_name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || t('my_account', 'Moj račun');
        const shortName = name.split(' ')[0];
        const avatarUrl = user?.user_metadata?.avatar_url;
        const avatarContent = avatarUrl ? `<img src="${escHtml(avatarUrl)}" alt=""><span class="ah-avatar-fallback" hidden>${escHtml(shortName.charAt(0).toUpperCase())}</span>` : escHtml(shortName.charAt(0).toUpperCase());
        const lang = getCurrentLang();
        const themeRow = `<button type="button" class="ah-menu-row ah-menu-theme-row" id="ahMenuThemeToggle" aria-label="${label('theme_dark', 'Temna tema')}">${icon('moon', 'ah-theme-icon')}<span class="ah-menu-theme-text">${label('theme_dark', 'Temna tema')}</span><span class="ah-theme-switch-indicator ${dark ? 'is-dark' : 'is-light'}" aria-hidden="true"><span class="ah-theme-switch-thumb"></span></span></button>`;
        
        host.innerHTML = `<div class="ah-header-wrap">
            <nav class="ah-nav" aria-label="${label('ah_navigation','Glavna navigacija')}">
                <a href="/" class="ah-logo" aria-label="Carcommerce, ${label('nav_home','Domov')}"><img src="${brandAsset(AUTOHUB_LOGO)}" alt="Carcommerce" width="108" height="36"></a>
                
                <div class="ah-nav-links">
                    <!-- Oglasi dropdown (dražbe + najem as flyouts to the right) -->
                    <div class="ah-menu-anchor" id="ahListingsAnchor">
                        <a href="/oglasi" class="ah-nav-link" id="ahListingsButton" aria-expanded="false" aria-controls="ahListingsMenu">${icon('newspaper')}<span>${label('header_listings','Oglasi')}</span>${icon('down','ah-small')}</a>
                        <div class="ah-popover" id="ahListingsMenu" hidden>
                            ${menuLink('/oglasi','newspaper',label('all_listings','Vsi oglasi'))}
                            ${menuLink('/iskanje','sliders',label('adv_search','Napredno iskanje'))}
                            <div class="ah-menu-divider"></div>
                            ${menuLink('/iskanje?cat=avto','car',label('cat_cars','Avtomobili'))}
                            ${menuLink('/iskanje?cat=moto','bike',label('cat_moto','Motorna kolesa'))}
                            ${menuLink('/iskanje?cat=gospodarska','truck',label('cat_commercial','Gospodarska vozila'))}
                            ${menuLink('/iskanje?cat=prosti-cas','tent',label('cat_recreation','Prosti čas'))}
                            <div class="ah-menu-divider"></div>
                            <div class="ah-submenu-anchor">
                                <button type="button" class="ah-menu-row ah-submenu-trigger" aria-expanded="false">${icon('gavel')}<span>${label('nav_auctions','Dražbe')}</span>${icon('right','ah-small ah-submenu-caret')}</button>
                                <div class="ah-submenu">
                                    ${menuLink('/drazbe','gavel',label('all_auctions','Aktivne dražbe'))}
                                    ${menuLink('/iskanje-drazbe','sliders',label('adv_search_auctions','Napredno iskanje dražb'))}
                                    <div class="ah-menu-divider"></div>
                                    ${menuLink('/drazbe?aucType=live','radio',label('live_auctions','Žive dražbe'))}
                                    ${menuLink('/drazbe?aucType=silent','lock',label('silent_auctions','Tihe dražbe'))}
                                </div>
                            </div>
                            <div class="ah-submenu-anchor">
                                <button type="button" class="ah-menu-row ah-submenu-trigger" aria-expanded="false">${icon('key')}<span>${label('nav_rentals_long','Najem vozil')}</span>${icon('right','ah-small ah-submenu-caret')}</button>
                                <div class="ah-submenu">
                                    ${menuLink('/najem','key',label('all_rentals','Vsa vozila za najem'))}
                                    ${menuLink('/iskanje-najem','sliders',label('adv_search_rentals','Napredno iskanje najema'))}
                                    <div class="ah-menu-divider"></div>
                                    ${menuLink('/najem?cat=avto','car',label('cat_cars','Avtomobili'))}
                                    ${menuLink('/najem?cat=gospodarska','truck',label('cat_commercial','Gospodarska vozila'))}
                                    ${menuLink('/najem?cat=pocitniska','tent',label('cat_campers','Avtodomi'))}
                                </div>
                            </div>
                        </div>
                    </div>

                    <a href="/avtohise" class="ah-nav-link">${businessIcon('dealer')}${label('nav_dealers','Avtohiše')}</a>
                    <a href="/gume-in-deli" class="ah-nav-link">${icon('disc')}${label('header_tires_parts','Gume in deli')}</a>
                </div>

                <div class="ah-nav-actions">
                    <a href="/" class="ah-icon-button ah-focus-exit" aria-label="${label('close','Zapri')}">${icon('close')}</a>
                    <a href="/primerjava" class="ah-icon-button ah-mobile-compare" aria-label="${label('compare_btn','Primerjava')}">${icon('scale')}<span class="ah-count" id="ahMobileCompareBadge" hidden></span></a>
                    <div class="ah-publish-wrap"><a href="/novi-oglas" class="ah-publish" aria-label="${label('publish_listing','Objavi oglas')}">${icon('plus')}<span>${label('publish_listing','Objavi oglas')}</span></a></div>
                    <div class="ah-menu-anchor ${user ? '' : 'ah-guest-account-anchor'}">
                        <button type="button" class="ah-account ${user ? 'is-logged-in' : 'is-guest'}" id="ahAccountButton" aria-expanded="false" aria-controls="ahAccountMenu" aria-label="${user ? escHtml(name) : label('login_title','Prijava')}"><span class="ah-avatar ${user ? 'has-avatar' : 'is-guest-avatar'}">${user ? avatarContent : icon('user')}</span><span class="ah-account-name">${user ? escHtml(shortName) : label('login_title','Prijava')}</span>${icon('down','ah-small')}</button>
                        <div class="ah-popover ah-account-menu" id="ahAccountMenu" hidden>
                            ${user ? `<div class="ah-menu-person"><span class="ah-avatar">${avatarContent}</span><div><strong>${escHtml(name)}</strong><small>${escHtml(user.email || '')}</small></div></div>
                            ${isBusiness() ? menuLink('/b2b','building',label('b2b_portal','B2B portal')) : ''}
                            ${menuLink(isBusiness() ? '/dashboard?view=personal' : '/dashboard','newspaper',label('dashboard_link','Nadzorna plošča'))}
                            ${menuLink('/profil','user',label('my_profile','Moj profil'))}
                            ${menuLink('/mape','folder',label('ah_my_folders','Moje mape'))}
                            ${menuLink('/oglasne-deske','board',label('ah_boards','Oglasne deske'))}
                            ${menuLink('/garaža','car',label('my_garage','Moja garaža'))}
                            ${menuLink('/primerjava','scale',`${label('compare_btn','Primerjava')} <span id="compareBadgeDropdown" class="ah-count" hidden></span>`)}
                            <div class="ah-menu-divider"></div><button type="button" class="ah-menu-row ah-logout" id="ahLogout">${icon('arrow')}${label('logout','Odjava')}</button>` : `${menuLink('/prijava','user',label('login_title','Prijava'))}${menuLink('/registracija','plus',label('register_title','Registracija'))}${menuLink('/primerjava','scale',`${label('compare_btn','Primerjava')} <span id="compareBadgeDropdown" class="ah-count" hidden></span>`)}`}
                        </div>
                    </div>
                    <div class="ah-menu-anchor ah-language">
                        <button type="button" class="ah-pill" id="ahLanguageButton" aria-expanded="false" aria-controls="ahLanguageMenu">${flag(lang)}${lang === 'sl' ? 'SL' : 'EN'}${icon('down','ah-small')}</button>
                        <div class="ah-popover ah-language-menu" id="ahLanguageMenu" hidden><button type="button" class="ah-menu-row" data-ah-lang="sl">${icon('globe')}${flag('sl')} Slovenščina</button><button type="button" class="ah-menu-row" data-ah-lang="en">${icon('globe')}${flag('en')} English</button></div>
                    </div>
                    <button type="button" class="ah-icon-button ah-theme" id="ahTheme" aria-label="${label(dark ? 'theme_light' : 'theme_dark',dark ? 'Svetla tema' : 'Temna tema')}">${icon(dark ? 'sun' : 'moon')}</button>
                    <button type="button" class="ah-icon-button ah-burger" id="ahMobileButton" aria-expanded="false" aria-controls="ahMobileMenu" aria-label="${label('menu', 'Meni')}">${icon('menu')}</button>
                </div>
            </nav>
        </div>

        <nav class="ah-bottom-nav ${user ? '' : 'is-guest'}" aria-label="${label('ah_navigation','Glavna navigacija')}">
            <a href="/" data-bottom-tab="home">${icon('home')}<span>${label('nav_home','Domov')}</span></a>
            <a href="/iskanje" data-bottom-tab="search">${icon('search')}<span>${label('search','Iskanje')}</span></a>
            <a href="/novi-oglas" data-bottom-tab="publish">${icon('plus')}<span>${label('nav_publish_short','Objavi')}</span></a>
            <a href="/profil?tab=favourites" data-bottom-tab="favourites">${icon('heart')}<span>${label('ah_saved','Shranjeno')}</span></a>
            <a href="${user ? '/profil' : '/prijava'}" data-bottom-tab="profile">${icon('user')}<span>${label('nav_account_short','Račun')}</span></a>
        </nav>

        <div class="ah-mobile-backdrop" id="ahMobileBackdrop" hidden></div>
        <div class="ah-popover ah-mobile-menu" id="ahMobileMenu" hidden>
            <div class="ah-mobile-sheet-head">
                <div class="ah-mobile-sheet-handle" aria-hidden="true"></div>
                <div class="ah-mobile-sheet-bar">
                    <strong>${label('menu','Meni')}</strong>
                    <button type="button" class="ah-icon-button ah-mobile-close" id="ahMobileClose" aria-label="${label('close','Zapri')}">${icon('close')}</button>
                </div>
            </div>

            <div class="ah-mobile-account-box">
                ${user ? `
                    <a href="/profil" class="ah-mobile-user-card">
                        <span class="ah-avatar">${avatarContent}</span>
                        <div class="ah-mobile-user-meta">
                            <strong>${escHtml(name)}</strong>
                            <small>${escHtml(user.email || '')}</small>
                        </div>
                        ${icon('right','ah-small ah-mobile-chevron')}
                    </a>
                ` : `
                    <div class="ah-mobile-guest-actions">
                        <a href="/prijava" class="ah-mobile-auth-btn is-primary">${icon('user')}<span>${label('login_title','Prijava')}</span></a>
                        <a href="/registracija" class="ah-mobile-auth-btn">${icon('plus')}<span>${label('register_title','Registracija')}</span></a>
                    </div>
                `}
            </div>

            <div class="ah-mobile-section">
                <span class="ah-mobile-section-title">${lang === 'en' ? 'Marketplace' : 'Raziskuj tržnico'}</span>
                <div class="ah-mobile-tile-grid">
                    <a href="/oglasi" class="ah-mobile-tile">${icon('newspaper')}<span>${label('all_listings','Vsi oglasi')}</span></a>
                    <a href="/drazbe" class="ah-mobile-tile">${icon('gavel')}<span>${label('nav_auctions','Dražbe')}</span></a>
                    <a href="/najem" class="ah-mobile-tile">${icon('key')}<span>${label('nav_rentals','Najem')}</span></a>
                    <a href="/avtohise" class="ah-mobile-tile">${businessIcon('dealer')}<span>${label('nav_dealers','Avtohiše')}</span></a>
                </div>
            </div>

            <div class="ah-mobile-section">
                <span class="ah-mobile-section-title">${lang === 'en' ? 'Services & Tools' : 'Storitve in orodja'}</span>
                <div class="ah-mobile-group">
                    ${mobileRow('/gume-in-deli', icon('disc'), label('header_tires_parts','Gume in deli'))}
                    ${mobileRow('/iskanje', icon('sliders'), label('adv_search','Napredno iskanje'))}
                    ${mobileRow('/primerjava', icon('scale'), label('compare_btn','Primerjava'), '<span id="ahMobileMenuCompareBadge" class="ah-count" hidden></span>')}
                    ${mobileRow('/oceni-vrednost', icon('chart'), label('evaluate_car','Oceni vozilo'))}
                </div>
            </div>

            ${user ? `
                <div class="ah-mobile-section">
                    <span class="ah-mobile-section-title">${label('my_account','Moj račun')}</span>
                    <div class="ah-mobile-group">
                        ${isBusiness() ? mobileRow('/b2b', icon('building'), label('b2b_portal','B2B portal')) : ''}
                        ${mobileRow(isBusiness() ? '/dashboard?view=personal' : '/dashboard', icon('newspaper'), label('dashboard_link','Nadzorna plošča'))}
                        ${mobileRow('/mape', icon('folder'), label('ah_my_folders','Moje mape'))}
                        ${mobileRow('/oglasne-deske', icon('board'), label('ah_boards','Oglasne deske'))}
                        ${mobileRow('/garaža', icon('car'), label('my_garage','Moja garaža'))}
                    </div>
                </div>
            ` : ''}

            <div class="ah-mobile-section">
                <span class="ah-mobile-section-title">${lang === 'en' ? 'Settings' : 'Nastavitve'}</span>
                <div class="ah-mobile-group ah-mobile-settings-group">
                    <button type="button" class="ah-mobile-row ah-menu-theme-row" id="ahMobileTheme" aria-label="${label('theme_dark', 'Temna tema')}">${icon(dark ? 'sun' : 'moon', 'ah-theme-icon')}<span class="ah-mobile-row-label">${label('theme_dark', 'Temna tema')}</span><span class="ah-theme-switch-indicator ${dark ? 'is-dark' : 'is-light'}" aria-hidden="true"><span class="ah-theme-switch-thumb"></span></span></button>
                    <div class="ah-mobile-row ah-mobile-lang-row">
                        ${icon('globe')}
                        <span class="ah-mobile-row-label">${lang === 'en' ? 'Language' : 'Jezik'}</span>
                        <div class="ah-mobile-lang-pills">
                            <button type="button" class="ah-mobile-lang-btn ${lang === 'sl' ? 'is-active' : ''}" data-ah-lang="sl">${flag('sl')} SL</button>
                            <button type="button" class="ah-mobile-lang-btn ${lang === 'en' ? 'is-active' : ''}" data-ah-lang="en">${flag('en')} EN</button>
                        </div>
                    </div>
                </div>
            </div>

            ${user ? `<button type="button" class="ah-mobile-logout-btn" id="ahMobileLogout">${icon('arrow')}<span>${label('logout','Odjava')}</span></button>` : ''}
        </div>`;

        host.querySelectorAll('.ah-avatar img').forEach(image => image.addEventListener('error', () => {
            image.hidden = true;
            const fallback = image.nextElementSibling;
            if (fallback) fallback.hidden = false;
        }, { once: true }));

        const navAnchors = [
            { anchor: '#ahListingsAnchor', menu: '#ahListingsMenu', button: '#ahListingsButton' }
        ];

        let navTimer = null;
        navAnchors.forEach(({ anchor, menu, button }) => {
            const anchorEl = host.querySelector(anchor);
            const menuEl = host.querySelector(menu);
            const btnEl = host.querySelector(button);
            if (!anchorEl || !menuEl) return;

            anchorEl.addEventListener('mouseenter', () => {
                clearTimeout(navTimer);
                host.querySelector('#ahAccountMenu') && (host.querySelector('#ahAccountMenu').hidden = true);
                host.querySelector('#ahAccountButton')?.setAttribute('aria-expanded', 'false');
                host.querySelector('#ahLanguageMenu') && (host.querySelector('#ahLanguageMenu').hidden = true);
                host.querySelector('#ahLanguageButton')?.setAttribute('aria-expanded', 'false');

                navAnchors.forEach(other => {
                    if (other.menu !== menu) {
                        const om = host.querySelector(other.menu);
                        if (om) om.hidden = true;
                        host.querySelector(other.button)?.setAttribute('aria-expanded', 'false');
                    }
                });

                menuEl.hidden = false;
                btnEl?.setAttribute('aria-expanded', 'true');
            }, options);

            anchorEl.addEventListener('mouseleave', () => {
                clearTimeout(navTimer);
                navTimer = setTimeout(() => {
                    menuEl.hidden = true;
                    btnEl?.setAttribute('aria-expanded', 'false');
                }, 180);
            }, options);
        });

        const pairs = [
            ['ahListingsButton','ahListingsMenu'],
            ['ahAccountButton','ahAccountMenu'],
            ['ahLanguageButton','ahLanguageMenu'],
            ['ahMobileButton','ahMobileMenu']
        ];

        const mobileMenu = host.querySelector('#ahMobileMenu');
        const mobileBackdrop = host.querySelector('#ahMobileBackdrop');
        let closeAnimation = null;
        let backdropAnimation = null;
        const syncMobileBackdrop = () => {
            const bd = host.querySelector('#ahMobileBackdrop');
            const mm = host.querySelector('#ahMobileMenu');
            if (bd && mm) bd.hidden = mm.hidden;
        };

        const finishMobileClose = () => {
            if (!mobileMenu) return;
            closeAnimation?.cancel();
            backdropAnimation?.cancel();
            mobileMenu.hidden = true;
            mobileMenu.classList.remove('is-interacting');
            mobileMenu.style.removeProperty('transform');
            if (mobileBackdrop) { mobileBackdrop.hidden = true; mobileBackdrop.style.removeProperty('opacity'); }
            closeAnimation = null;
            backdropAnimation = null;
        };
        const closeMobile = (immediate = false) => {
            if (!mobileMenu || mobileMenu.hidden) return;
            closeAnimation?.cancel();
            backdropAnimation?.cancel();
            if (immediate || !window.matchMedia('(max-width: 599px)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !mobileMenu.animate) {
                finishMobileClose();
                return;
            }
            const from = getComputedStyle(mobileMenu).transform;
            mobileMenu.classList.add('is-interacting');
            closeAnimation = mobileMenu.animate([{ transform: from === 'none' ? 'translateY(0)' : from }, { transform: 'translateY(100%)' }], { duration: 280, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
            if (mobileBackdrop) backdropAnimation = mobileBackdrop.animate([{ opacity: getComputedStyle(mobileBackdrop).opacity }, { opacity: 0 }], { duration: 240, easing: 'ease-out', fill: 'forwards' });
            closeAnimation.onfinish = finishMobileClose;
        };
        const closeAll = (immediate = false) => {
            clearTimeout(navTimer);
            pairs.forEach(([buttonId, menuId]) => {
                host.querySelector(`#${buttonId}`)?.setAttribute('aria-expanded','false');
                const menu = host.querySelector(`#${menuId}`);
                if (menuId === 'ahMobileMenu') closeMobile(immediate);
                else if (menu) menu.hidden = true;
            });
        };

        pairs.forEach(([buttonId, menuId]) => {
            const button = host.querySelector(`#${buttonId}`);
            const menu = host.querySelector(`#${menuId}`);
            button?.addEventListener('click', (e) => {
                if (buttonId === 'ahListingsButton') {
                    if (!window.matchMedia('(hover: hover)').matches && menu.hidden) {
                        e.preventDefault();
                        closeAll();
                        menu.hidden = false;
                        button.setAttribute('aria-expanded', 'true');
                        return;
                    }
                    closeAll();
                    return;
                }
                const open = menu.hidden;
                if (buttonId === 'ahMobileButton') {
                    if (open || closeAnimation) {
                        closeAll(true);
                        menu.hidden = false;
                        button.setAttribute('aria-expanded', 'true');
                        syncMobileBackdrop();
                    } else closeAll();
                } else {
                    closeAll(true);
                    menu.hidden = !open;
                    button.setAttribute('aria-expanded',String(open));
                }
            }, options);
        });

        host.querySelector('#ahMobileBackdrop')?.addEventListener('click', () => closeAll(), options);
        host.querySelector('#ahMobileClose')?.addEventListener('click', () => {
            closeAll();
            host.querySelector('#ahMobileButton')?.focus();
        }, options);

        let drag = null;
        mobileMenu?.addEventListener('touchstart', event => {
            if (!window.matchMedia('(max-width: 599px)').matches || event.touches.length !== 1 || closeAnimation) return;
            const header = event.target.closest('.ah-mobile-sheet-head');
            if (!header && mobileMenu.scrollTop > 0) return;
            drag = { x: event.touches[0].clientX, y: event.touches[0].clientY, time: performance.now(), dy: 0, active: false, header: Boolean(header) };
        }, { ...options, passive: true });
        mobileMenu?.addEventListener('touchmove', event => {
            if (!drag || event.touches.length !== 1) return;
            const dy = event.touches[0].clientY - drag.y;
            const dx = event.touches[0].clientX - drag.x;
            if (!drag.active && (dy < 8 || dy < Math.abs(dx) * 1.2 || (!drag.header && mobileMenu.scrollTop > 0))) return;
            drag.active = true;
            drag.dy = Math.max(0, dy);
            mobileMenu.classList.add('is-interacting');
            mobileMenu.style.transform = `translateY(${drag.dy}px)`;
            if (mobileBackdrop) mobileBackdrop.style.opacity = String(Math.max(0, 1 - drag.dy / mobileMenu.offsetHeight));
            event.preventDefault();
        }, { ...options, passive: false });
        const endDrag = () => {
            if (!drag) return;
            const { active, dy, time } = drag;
            drag = null;
            if (!active) return;
            if (dy > 90 || (dy > 30 && dy / Math.max(1, performance.now() - time) > 0.45)) {
                closeAll();
            } else {
                if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                    mobileMenu.style.removeProperty('transform');
                    if (mobileBackdrop) mobileBackdrop.style.removeProperty('opacity');
                    return;
                }
                mobileMenu.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 240, easing: 'cubic-bezier(.16,1,.3,1)' });
                mobileMenu.style.removeProperty('transform');
                if (mobileBackdrop) mobileBackdrop.style.removeProperty('opacity');
            }
        };
        mobileMenu?.addEventListener('touchend', endDrag, { ...options, passive: true });
        mobileMenu?.addEventListener('touchcancel', endDrag, { ...options, passive: true });

        host.querySelectorAll('.ah-submenu-trigger').forEach(trigger => {
            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                const anchorEl = trigger.closest('.ah-submenu-anchor');
                const open = !anchorEl.classList.contains('is-open');
                host.querySelectorAll('.ah-submenu-anchor.is-open').forEach(el => {
                    el.classList.remove('is-open');
                    el.querySelector('.ah-submenu-trigger')?.setAttribute('aria-expanded', 'false');
                });
                anchorEl.classList.toggle('is-open', open);
                trigger.setAttribute('aria-expanded', String(open));
            }, options);
        });

        document.addEventListener('click', event => {
            if (!host.contains(event.target) || event.target.closest('a')) closeAll();
        }, options);
        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            const active = pairs.find(([,menuId]) => !host.querySelector(`#${menuId}`).hidden);
            closeAll();
            if (active) host.querySelector(`#${active[0]}`).focus();
        }, options);
        window.matchMedia('(max-width: 1023px)').addEventListener('change',closeAll,options);
        window.addEventListener('resize', () => {
            if (window.innerWidth >= 1024) {
                const mobMenu = host.querySelector('#ahMobileMenu');
                if (mobMenu && !mobMenu.hidden) {
                    mobMenu.hidden = true;
                    host.querySelector('#ahMobileButton')?.setAttribute('aria-expanded', 'false');
                    syncMobileBackdrop();
                }
            }
        }, options);
        const toggleTheme = (keepMenuOpen = false) => {
            const wasAccountMenuOpen = !host.querySelector('#ahAccountMenu')?.hidden;
            const wasMobileMenuOpen = !host.querySelector('#ahMobileMenu')?.hidden;
            document.body.classList.toggle('dark-mode');
            const isDark = document.body.classList.contains('dark-mode');
            localStorage.setItem('theme', isDark ? 'dark' : 'light');
            render();
            if (keepMenuOpen) {
                if (wasAccountMenuOpen) {
                    const menu = host.querySelector('#ahAccountMenu');
                    const btn = host.querySelector('#ahAccountButton');
                    if (menu && btn) {
                        menu.hidden = false;
                        btn.setAttribute('aria-expanded', 'true');
                    }
                }
                if (wasMobileMenuOpen) {
                    const menu = host.querySelector('#ahMobileMenu');
                    const btn = host.querySelector('#ahMobileButton');
                    if (menu && btn) {
                        menu.hidden = false;
                        btn.setAttribute('aria-expanded', 'true');
                        const bd = host.querySelector('#ahMobileBackdrop');
                        if (bd) bd.hidden = false;
                    }
                }
            }
            document.dispatchEvent(new CustomEvent('themeChanged', { detail: { dark: isDark } }));
        };
        host.querySelector('#ahTheme')?.addEventListener('click', (e) => { e.stopPropagation(); toggleTheme(false); }, options);
        host.querySelector('#ahMenuThemeToggle')?.addEventListener('click', (e) => { e.stopPropagation(); toggleTheme(true); }, options);
        host.querySelector('#ahMobileTheme')?.addEventListener('click', (e) => { e.stopPropagation(); toggleTheme(true); }, options);
        host.querySelector('#ahMobileLogout')?.addEventListener('click', async () => { await logout(); navigateTo('/'); }, options);
        host.querySelectorAll('[data-ah-lang]').forEach(button => button.addEventListener('click',() => switchLang(button.dataset.ahLang),options));
        host.querySelector('#ahLogout')?.addEventListener('click',async () => { await logout(); navigateTo('/'); },options);
        updateActiveLinks();
        window.updateHeaderCompare();
    }

    function updateActiveLinks() {
        const path = window.location.pathname.replace(import.meta.env.BASE_URL.replace(/\/$/,''),'') || '/';
        host.querySelectorAll('.ah-nav-link[href]').forEach(link => {
            const active = path === link.getAttribute('href');
            link.classList.toggle('is-active', active);
            if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
        });
        host.querySelectorAll('#ahMobileMenu a[href]').forEach(link => {
            const active = path === link.getAttribute('href');
            if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
        });

        const isAuction = ['/drazbe', '/iskanje-drazbe', '/drazba'].some(p => path === p || path.startsWith(p + '?') || path.startsWith(p + '/'));
        const isRental = ['/najem', '/iskanje-najem'].some(p => path === p || path.startsWith(p + '?') || path.startsWith(p + '/'));
        const isListings = ['/oglasi', '/iskanje', '/oglas'].some(p => path === p || path.startsWith(p + '?') || path.startsWith(p + '/'));

        let currentMode = 'oglasi';
        if (isAuction) currentMode = 'drazbe';
        else if (isRental) currentMode = 'najem';
        else if (path === '/') currentMode = window.__currentHomeSearchMode || 'oglasi';

        host.querySelector('#ahListingsButton')?.classList.toggle('is-active', isListings || isAuction || isRental || path === '/');

        // Contextual search tab in bottom nav
        const searchTab = host.querySelector('[data-bottom-tab="search"]');
        if (searchTab) {
            const searchHref = currentMode === 'drazbe' ? '/iskanje-drazbe' : (currentMode === 'najem' ? '/iskanje-najem' : '/iskanje');
            searchTab.setAttribute('href', searchHref);
        }

        const tab = path === '/' ? 'home' : path === '/novi-oglas' ? 'publish' : path === '/profil' && new URLSearchParams(location.search).get('tab') === 'favourites' ? 'favourites' : ['/profil','/dashboard','/prijava','/registracija'].includes(path) ? 'profile' : (isListings || isAuction || isRental) ? 'search' : '';
        host.querySelectorAll('[data-bottom-tab]').forEach(link => {
            if (link.dataset.bottomTab === tab) link.setAttribute('aria-current','page');
            else link.removeAttribute('aria-current');
        });
        document.body.classList.toggle('ah-focus-flow',path === '/novi-oglas' || path === '/booking');
        document.body.classList.toggle('ah-detail-route',path === '/oglas' || path === '/drazba');
    }

    window.updateHeaderCompare = () => {
        let count = 0;
        try { count = JSON.parse(localStorage.getItem(lsKey('compare')) || '[]').length; } catch { /* Ignore an invalid cache. */ }
        const badge = host.querySelector('#compareBadgeDropdown');
        if (badge) { badge.textContent = count; badge.hidden = !count; }
        const mobileBadge = host.querySelector('#ahMobileCompareBadge');
        if (mobileBadge) { mobileBadge.textContent = count; mobileBadge.hidden = !count; }
        const menuBadge = host.querySelector('#ahMobileMenuCompareBadge');
        if (menuBadge) { menuBadge.textContent = count; menuBadge.hidden = !count; }
    };

    window.updateHeaderActiveLinks = updateActiveLinks;

    render();
    onAuth(next => { user = window.__mockUser || next; render(); });
    onB2BChange(() => { if (user) render(); });
    window.__setMockHeaderUser = (u) => { user = u; render(); };
    document.addEventListener('langChanged',render);
    document.addEventListener('routeChanged',updateActiveLinks);
    document.addEventListener('homeModeChanged',updateActiveLinks);
    document.addEventListener('beforeRouteChange',() => {
        host.querySelectorAll('.ah-popover').forEach(menu => { menu.hidden = true; });
        const bd = host.querySelector('#ahMobileBackdrop');
        if (bd) bd.hidden = true;
        host.querySelectorAll('[aria-expanded]').forEach(button => button.setAttribute('aria-expanded','false'));
    });
}

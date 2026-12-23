// b2b-profile-editor.js — CMS for public business profile
import { mountB2BShell } from '../layouts/b2b-layout.js';
import { getMyBusiness, saveMyBusiness, uploadBusinessAsset, listServices, profileChecklist, profileCompleteness } from '../services/b2bService.js';
import { getB2BProfile, getRoles } from '../core/b2bContext.js';
import { navigateTo } from '../router.js';
import { PLATFORM } from '../config/platform.js';
import { openDialogFocus } from '../utils/dialogFocus.js';
import { errorText, renderLoadError, servicePriceLabel as priceLabel } from '../utils/b2bUi.js';

const WEEK_DAYS = [
    { key: 'monday',    label: 'Ponedeljek' },
    { key: 'tuesday',   label: 'Torek' },
    { key: 'wednesday', label: 'Sreda' },
    { key: 'thursday',  label: 'Četrtek' },
    { key: 'friday',    label: 'Petek' },
    { key: 'saturday',  label: 'Sobota' },
    { key: 'sunday',    label: 'Nedelja' },
];

export async function initB2bProfileEditorPage() {
    // /b2b/zacetek = same editor, but walked through one step at a time (onboarding).
    const GUIDED = /\/b2b\/zacetek\/?$/.test(window.location.pathname);
    const main = mountB2BShell({ activeRoute: '/b2b/profil', title: GUIDED ? 'Nastavitev javnega profila' : 'Javni profil podjetja' });
    if (!main) return;

    const userProfile = getB2BProfile();
    const roles = getRoles();

    main.innerHTML = '<div class="b2b-card"><div class="b2b-loading"><i data-lucide="loader"></i> Nalagam…</div></div>';
    if (window.lucide) window.lucide.createIcons();

    let biz;
    try {
        biz = (await getMyBusiness()) || {};
    } catch (err) {
        // An empty form here could overwrite the stored profile.
        if (main.isConnected) renderLoadError(main.querySelector('.b2b-card'), err, initB2bProfileEditorPage);
        return;
    }
    let services = [];
    try { services = await listServices(); } catch {}
    if (!main.isConnected) return;

    // Merge defaults
    biz = {
        name: biz.name || userProfile?.companyDetails?.companyName || '',
        tagline: biz.tagline || '',
        description: biz.description || '',
        logo: biz.logo || '',
        coverImage: biz.coverImage || '',
        gallery: biz.gallery || [],
        contact: {
            email: biz.contact?.email || userProfile?.email || '',
            phone: biz.contact?.phone || userProfile?.phone || '',
            address: biz.contact?.address || userProfile?.companyDetails?.address || '',
            website: biz.contact?.website || biz.website || '',
        },
        social: {
            facebook: biz.social?.facebook || '',
            instagram: biz.social?.instagram || '',
            youtube: biz.social?.youtube || '',
        },
        workingHours: biz.workingHours || WEEK_DAYS.reduce((acc, d) => ({ ...acc, [d.key]: '' }), {}),
        brands: biz.brands || '',
        certifications: biz.certifications || '',
    };

    main.innerHTML = `
        ${GUIDED ? '<div id="guidedStepper" class="b2b-guided-header"></div>' : ''}
        <div class="b2b-profile-editor-toolbar">
            <div class="b2b-profile-toolbar-left">
                <p class="b2b-hint">Javni profil je stran, ki jo stranke vidijo na portalu ${PLATFORM.brandName}. Uredite podatke in kliknite <strong>Predogled</strong>, da vidite končni videz.</p>
                <span id="profileToast" class="b2b-save-toast" role="status" aria-live="polite" hidden></span>
            </div>
            <div style="display:flex;gap:0.5rem;align-items:center;flex-shrink:0;">
                <button id="previewFullBtn" type="button" class="btn b2b-btn-secondary"><i data-lucide="eye"></i> Predogled v živo</button>
                <button id="saveProfileBtn" type="submit" form="profileForm" class="btn b2b-btn-primary"><i data-lucide="save"></i> Shrani</button>
            </div>
        </div>

        <div class="b2b-profile-editor-grid">
            <!-- ── LEFT: FORM ─────────────────────────────────────── -->
            <form id="profileForm" class="b2b-form b2b-form-stack" novalidate>
                <!-- 1. BRANDING -->
                <section class="b2b-card" data-step="4">
                    <h2 class="b2b-card-title"><i data-lucide="image"></i> Grafična podoba</h2>
                    <div class="b2b-asset-row">
                        <div class="b2b-asset">
                            <span class="b2b-field-label">Logotip <span class="b2b-field-hint">(kvadratni, vsaj 400 × 400 px)</span></span>
                            <div class="b2b-asset-preview b2b-logo-preview">
                                <img id="logoImg" src="${esc(biz.logo)}" alt="" ${biz.logo ? '' : 'hidden'} />
                                <span id="logoPh" ${biz.logo ? 'hidden' : ''}><i data-lucide="image"></i></span>
                            </div>
                            <input type="file" id="logoFile" accept="image/*" hidden />
                            <div style="display:flex;gap:4px;">
                                <button type="button" class="btn b2b-btn-secondary btn-sm" data-upload="logo" aria-label="Naloži logotip"><i data-lucide="upload"></i> Naloži</button>
                                ${biz.logo ? `<button type="button" class="btn b2b-btn-secondary btn-sm" data-remove="logo" title="Odstrani logotip" aria-label="Odstrani logotip"><i data-lucide="x"></i></button>` : ''}
                            </div>
                        </div>
                        <div class="b2b-asset" style="flex:1;">
                            <span class="b2b-field-label">Naslovna slika <span class="b2b-field-hint">(panoramska, vsaj 1600 × 500 px)</span></span>
                            <div class="b2b-asset-preview b2b-cover-preview">
                                <img id="coverImg" src="${esc(biz.coverImage)}" alt="" ${biz.coverImage ? '' : 'hidden'} />
                                <span id="coverPh" ${biz.coverImage ? 'hidden' : ''}><i data-lucide="image"></i></span>
                            </div>
                            <input type="file" id="coverFile" accept="image/*" hidden />
                            <div style="display:flex;gap:4px;">
                                <button type="button" class="btn b2b-btn-secondary btn-sm" data-upload="cover" aria-label="Naloži naslovno sliko"><i data-lucide="upload"></i> Naloži</button>
                                ${biz.coverImage ? `<button type="button" class="btn b2b-btn-secondary btn-sm" data-remove="cover" title="Odstrani naslovno sliko" aria-label="Odstrani naslovno sliko"><i data-lucide="x"></i></button>` : ''}
                            </div>
                        </div>
                    </div>

                    <div style="margin-top:1rem;">
                        <span class="b2b-field-label">Galerija (do 8 slik)</span>
                        <div id="galleryGrid" class="b2b-gallery-grid">
                            ${biz.gallery.map((url, i) => `
                                <div class="b2b-gallery-item" data-idx="${i}">
                                    <img src="${esc(url)}" alt=""/>
                                    <button type="button" class="b2b-gallery-del" data-gallery-del="${i}" title="Odstrani sliko" aria-label="Odstrani sliko ${i + 1}"><i data-lucide="x"></i></button>
                                </div>
                            `).join('')}
                            ${biz.gallery.length < 8 ? `
                                <button type="button" class="b2b-gallery-add" id="galleryAddBtn" aria-label="Dodaj sliko v galerijo">
                                    <i data-lucide="plus"></i>
                                    <span>Dodaj</span>
                                </button>` : ''}
                        </div>
                        <input type="file" id="galleryFile" accept="image/*" hidden />
                    </div>
                </section>

                <!-- 2. OSNOVNI PODATKI -->
                <section class="b2b-card" data-step="1">
                    <h2 class="b2b-card-title"><i data-lucide="info"></i> Osnovni podatki</h2>
                    <label>Ime podjetja<input name="name" required value="${esc(biz.name)}"/></label>
                    <label>Slogan <span class="b2b-field-hint">(kratka oznaka pod imenom)</span><input name="tagline" maxlength="80" placeholder="npr. Vaš zanesljiv servis že od leta 1985" value="${esc(biz.tagline)}"/></label>
                    <label>Opis podjetja<textarea name="description" rows="5" placeholder="Predstavitev vašega podjetja, zgodovina, vrednote…">${esc(biz.description)}</textarea></label>
                    ${roles.includes('mechanic') || roles.includes('dealer') ? `
                        <label>Blagovne znamke <span class="b2b-field-hint">(ločene z vejico)</span><input name="brands" placeholder="npr. ${PLATFORM.id === 'navtika' ? 'Bavaria, Jeanneau, Yamaha' : 'BMW, Audi, Mercedes-Benz'}" value="${esc(biz.brands)}"/></label>
                    ` : ''}
                    <label>Certifikati <span class="b2b-field-hint">(ločeni z vejico)</span><input name="certifications" placeholder="npr. ISO 9001${PLATFORM.id === 'navtika' ? '' : ', Bosch Car Service'}" value="${esc(biz.certifications)}"/></label>
                </section>

                <!-- 3. KONTAKT -->
                <section class="b2b-card" data-step="2">
                    <h2 class="b2b-card-title"><i data-lucide="phone"></i> Kontaktni podatki</h2>
                    <div class="b2b-form-row">
                        <label>Telefon<input name="phone" type="tel" value="${esc(biz.contact?.phone)}"/></label>
                        <label>E-mail<input name="email" type="email" value="${esc(biz.contact?.email)}"/></label>
                    </div>
                    <label>Naslov<input name="address" value="${esc(biz.contact?.address)}"/></label>
                    <label>Spletna stran <span class="b2b-field-hint">(npr. vasepodjetje.si)</span><input name="website" type="text" inputmode="url" placeholder="https://www.vasepodjetje.si" value="${esc(biz.contact?.website)}"/></label>
                </section>

                <!-- 4. DRUŽBENA OMREŽJA -->
                <section class="b2b-card" data-step="2">
                    <h2 class="b2b-card-title"><i data-lucide="share-2"></i> Družbena omrežja</h2>
                    <div class="b2b-form-row">
                        <label>Facebook<input name="facebook" placeholder="https://facebook.com/…" value="${esc(biz.social?.facebook)}"/></label>
                        <label>Instagram<input name="instagram" placeholder="https://instagram.com/…" value="${esc(biz.social?.instagram)}"/></label>
                        <label>YouTube<input name="youtube" placeholder="https://youtube.com/…" value="${esc(biz.social?.youtube)}"/></label>
                    </div>
                </section>

                <!-- 5. DELOVNI ČAS -->
                <section class="b2b-card" data-step="3">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:0.85rem;flex-wrap:wrap;">
                        <h2 class="b2b-card-title" style="margin:0;"><i data-lucide="clock"></i> Delovni čas</h2>
                        <button type="button" class="btn b2b-btn-secondary btn-sm" id="copyMonFriBtn"><i data-lucide="copy"></i> Kopiraj Pon → Pet</button>
                    </div>
                    <div class="b2b-hours">
                        ${WEEK_DAYS.map(d => `
                            <div class="b2b-hours-row">
                                <label for="wh_${d.key}">${d.label}</label>
                                <input id="wh_${d.key}" name="wh_${d.key}" placeholder="${d.key === 'sunday' ? 'Zaprto' : d.key === 'saturday' ? '08:00 - 12:00 (ali Zaprto)' : '08:00 - 17:00'}" value="${esc(biz.workingHours?.[d.key] || '')}"/>
                            </div>
                        `).join('')}
                    </div>
                </section>

                ${GUIDED ? `
                <!-- 6. ZAKLJUČEK (samo vodeni način) -->
                <section class="b2b-card" data-step="5" id="guidedFinish">
                    <h2 class="b2b-card-title"><i data-lucide="rocket"></i> Skoraj pripravljeno</h2>
                    <p class="b2b-hint">Tako dobro je izpolnjen vaš javni profil:</p>
                    <div class="b2b-progress"><div class="b2b-progress-fill" id="guidedFill"></div></div>
                    <p class="b2b-progress-label" id="guidedPct"></p>
                    <ul class="b2b-checklist" id="guidedChecklist"></ul>
                    <div class="b2b-guided-links">
                        <a href="/b2b/storitve" class="btn b2b-btn-secondary"><i data-lucide="tags"></i> Dodaj storitve in cenik</a>
                        <button type="button" class="btn b2b-btn-secondary" id="guidedPreview"><i data-lucide="eye"></i> Predogled</button>
                    </div>
                </section>

                <div class="b2b-guided-nav" id="guidedNav">
                    <button type="button" class="btn b2b-btn-secondary" id="guidedBack"><i data-lucide="arrow-left"></i> Nazaj</button>
                    <span style="flex:1"></span>
                    <button type="button" class="btn b2b-btn-secondary" id="guidedSkip">Preskoči</button>
                    <button type="button" class="btn b2b-btn-primary" id="guidedNext">Shrani in nadaljuj</button>
                </div>` : ''}

                <p id="profileStatus" class="b2b-status-line"></p>
            </form>

            <!-- ── RIGHT: LIVE MINI PREVIEW ─────────────────────── -->
            <aside class="b2b-preview-sticky">
                <div class="b2b-card">
                    <h2 class="b2b-card-title"><i data-lucide="eye"></i> Hitri predogled</h2>
                    <div id="profilePreview" class="b2b-preview"></div>
                    <button type="button" id="previewFullBtn2" class="btn b2b-btn-secondary btn-sm" style="margin-top:0.75rem;width:100%;justify-content:center;">
                        <i data-lucide="maximize-2"></i> Odpri celotni predogled
                    </button>
                </div>
            </aside>
        </div>

        <!-- Fullscreen preview modal -->
        <div id="fullPreviewModal" class="b2b-fullscreen-preview" hidden>
            <div class="b2b-fullscreen-preview-header">
                <div class="b2b-fullscreen-preview-title">
                    <i data-lucide="eye"></i>
                    <span>Predogled — takšnega vidijo vaše stranke</span>
                </div>
                <div class="b2b-device-toggle" role="group" aria-label="Velikost zaslona">
                    <button type="button" class="b2b-device-btn active" data-device="desktop" aria-pressed="true"><i data-lucide="monitor"></i> Računalnik</button>
                    <button type="button" class="b2b-device-btn" aria-pressed="false" data-device="tablet"><i data-lucide="tablet"></i> Tablica</button>
                    <button type="button" class="b2b-device-btn" aria-pressed="false" data-device="mobile"><i data-lucide="smartphone"></i> Telefon</button>
                </div>
                <button type="button" id="closeFullPreview" class="btn b2b-btn-secondary"><i data-lucide="x"></i> Zapri</button>
            </div>
            <div class="b2b-fullscreen-preview-body">
                <div id="fullPreviewFrame" class="b2b-fullscreen-preview-frame desktop">
                    <div id="fullPreviewContent"></div>
                </div>
            </div>
        </div>
    `;
    if (window.lucide) window.lucide.createIcons();

    function normalizeUrl(raw) {
        const v = String(raw || '').trim();
        if (!v) return '';
        return /^https?:\/\//i.test(v) ? v : `https://${v}`;
    }

    function collectForm() {
        const fd = new FormData(document.getElementById('profileForm'));
        const website = normalizeUrl(fd.get('website'));
        return {
            name: (fd.get('name') || '').trim(),
            tagline: (fd.get('tagline') || '').trim(),
            description: (fd.get('description') || '').trim(),
            logo: biz.logo || '',
            coverImage: biz.coverImage || '',
            gallery: biz.gallery || [],
            website,
            contact: {
                email: (fd.get('email') || '').trim(),
                phone: (fd.get('phone') || '').trim(),
                address: (fd.get('address') || '').trim(),
                website,
            },
            social: {
                facebook: (fd.get('facebook') || '').trim(),
                instagram: (fd.get('instagram') || '').trim(),
                youtube: (fd.get('youtube') || '').trim(),
            },
            workingHours: WEEK_DAYS.reduce((acc, d) => ({ ...acc, [d.key]: fd.get('wh_' + d.key) || '' }), {}),
            brands: (fd.get('brands') || '').trim(),
            certifications: (fd.get('certifications') || '').trim(),
        };
    }

    function renderMiniPreview() {
        const data = collectForm();
        const hours = WEEK_DAYS.map(d => `<li><span>${d.label}</span><span>${esc(data.workingHours[d.key] || '—')}</span></li>`).join('');
        document.getElementById('profilePreview').innerHTML = `
            <div class="preview-cover" style="${data.coverImage ? `background-image:url('${esc(encodeURI(decodeURI(data.coverImage)).replace(/'/g, '%27'))}')` : ''}"></div>
            <div class="preview-header">
                <div class="preview-logo">${data.logo ? `<img src="${esc(data.logo)}" alt=""/>` : '<i data-lucide="building-2"></i>'}</div>
                <div>
                    <h3>${esc(data.name || 'Ime podjetja')}</h3>
                    ${data.tagline ? `<p class="preview-tagline">${esc(data.tagline)}</p>` : ''}
                    <p class="preview-address"><i data-lucide="map-pin"></i> ${esc(data.contact.address || '—')}</p>
                </div>
            </div>
            <p class="preview-desc">${esc((data.description || 'Opis podjetja še ni dodan.').slice(0, 160))}${data.description?.length > 160 ? '…' : ''}</p>
            <div class="preview-contact">
                ${data.contact.phone ? `<a href="tel:${esc(data.contact.phone)}"><i data-lucide="phone"></i> ${esc(data.contact.phone)}</a>` : ''}
                ${data.contact.email ? `<a href="mailto:${esc(data.contact.email)}"><i data-lucide="mail"></i> ${esc(data.contact.email)}</a>` : ''}
            </div>
            <ul class="preview-hours">${hours}</ul>
        `;
        if (window.lucide) window.lucide.createIcons();
    }

    function renderFullPreview() {
        const data = collectForm();
        const hoursRows = WEEK_DAYS.map(d => {
            const v = data.workingHours[d.key];
            const isClosed = !v || /zaprt/i.test(v);
            return `<tr class="${isClosed ? 'fp-closed' : ''}"><td>${d.label}</td><td>${isClosed ? 'Zaprto' : esc(v)}</td></tr>`;
        }).join('');

        const brandsHtml = data.brands
            ? `<div class="fp-badges">${data.brands.split(',').map(b => `<span class="fp-badge">${esc(b.trim())}</span>`).join('')}</div>`
            : '';

        const certsHtml = data.certifications
            ? `<div class="fp-certs">${data.certifications.split(',').map(c => `<span class="fp-cert"><i data-lucide="award"></i>${esc(c.trim())}</span>`).join('')}</div>`
            : '';

        const socialHtml = (data.social.facebook || data.social.instagram || data.social.youtube) ? `
            <div class="fp-socials">
                ${data.social.facebook ? `<a href="${esc(data.social.facebook)}" target="_blank" rel="noopener" aria-label="Facebook"><i data-lucide="facebook"></i></a>` : ''}
                ${data.social.instagram ? `<a href="${esc(data.social.instagram)}" target="_blank" rel="noopener" aria-label="Instagram"><i data-lucide="instagram"></i></a>` : ''}
                ${data.social.youtube ? `<a href="${esc(data.social.youtube)}" target="_blank" rel="noopener" aria-label="YouTube"><i data-lucide="youtube"></i></a>` : ''}
            </div>` : '';

        const servicesByCat = {};
        for (const s of services) {
            const c = s.category || 'Drugo';
            (servicesByCat[c] = servicesByCat[c] || []).push(s);
        }
        const servicesHtml = Object.keys(servicesByCat).length
            ? Object.entries(servicesByCat).map(([cat, items]) => `
                <div class="fp-svc-group">
                    <h3>${esc(cat)}</h3>
                    <div class="fp-svc-list">
                        ${items.map(s => `
                            <div class="fp-svc-card">
                                <div class="fp-svc-icon"><i data-lucide="${esc(s.icon || 'wrench')}"></i></div>
                                <div class="fp-svc-body">
                                    <div class="fp-svc-name">${esc(s.name)}</div>
                                    ${s.description ? `<div class="fp-svc-desc">${esc(s.description)}</div>` : ''}
                                    <div class="fp-svc-meta">
                                        ${s.duration ? `<span><i data-lucide="clock"></i> ${esc(s.duration)} min</span>` : ''}
                                        <span class="fp-svc-price">${priceLabel(s)}</span>
                                    </div>
                                </div>
                            </div>`).join('')}
                    </div>
                </div>`).join('')
            : `<div class="fp-empty"><p>Ni dodanih storitev. <a href="/b2b/storitve">Dodaj storitve →</a></p></div>`;

        const galleryHtml = data.gallery.length ? `
            <section class="fp-section">
                <h2>Galerija</h2>
                <div class="fp-gallery">
                    ${data.gallery.map(url => `<div class="fp-gallery-item"><img src="${esc(url)}" alt=""/></div>`).join('')}
                </div>
            </section>` : '';

        document.getElementById('fullPreviewContent').innerHTML = `
            <div class="fp-page">
                <!-- Hero -->
                <div class="fp-hero">
                    ${data.coverImage ? `<img class="fp-hero-cover" src="${esc(data.coverImage)}" alt="">` : '<div class="fp-hero-cover fp-hero-placeholder"></div>'}
                    <div class="fp-hero-overlay"></div>
                    <div class="fp-hero-content">
                        <div class="fp-hero-logo">${data.logo ? `<img src="${esc(data.logo)}" alt="">` : '<i data-lucide="building-2"></i>'}</div>
                        <div class="fp-hero-info">
                            <h1>${esc(data.name || 'Ime podjetja')}</h1>
                            ${data.tagline ? `<p class="fp-tagline">${esc(data.tagline)}</p>` : ''}
                            ${brandsHtml}
                        </div>
                        <div class="fp-hero-actions">
                            ${data.contact.phone ? `<a href="tel:${esc(data.contact.phone)}" class="fp-btn primary"><i data-lucide="phone"></i> Kontaktiraj</a>` : ''}
                            <button type="button" class="fp-btn outline" title="V predogledu gumb ni aktiven" aria-disabled="true"><i data-lucide="calendar"></i> Rezerviraj termin</button>
                        </div>
                    </div>
                </div>

                <!-- Info bar -->
                <div class="fp-info-bar">
                    ${data.contact.address ? `<div class="fp-info-item"><i data-lucide="map-pin"></i> ${esc(data.contact.address)}</div>` : ''}
                    ${data.contact.phone ? `<div class="fp-info-item"><i data-lucide="phone"></i> ${esc(data.contact.phone)}</div>` : ''}
                    ${data.contact.email ? `<div class="fp-info-item"><i data-lucide="mail"></i> ${esc(data.contact.email)}</div>` : ''}
                    ${data.contact.website ? `<div class="fp-info-item"><i data-lucide="globe"></i> <a href="${esc(data.contact.website)}" target="_blank" rel="noopener">${esc(data.contact.website.replace(/^https?:\/\//, ''))}</a></div>` : ''}
                </div>

                <div class="fp-body">
                    <!-- O podjetju -->
                    ${data.description ? `
                    <section class="fp-section">
                        <h2>O podjetju</h2>
                        <p class="fp-description">${esc(data.description).replace(/\n/g, '<br>')}</p>
                        ${certsHtml}
                        ${socialHtml}
                    </section>` : ''}

                    <!-- Storitve -->
                    <section class="fp-section">
                        <h2>Storitve in cenik</h2>
                        ${servicesHtml}
                    </section>

                    <!-- Galerija -->
                    ${galleryHtml}

                    <!-- Delovni čas -->
                    <section class="fp-section fp-hours-section">
                        <h2>Delovni čas</h2>
                        <table class="fp-hours-table">${hoursRows}</table>
                    </section>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
    }

    function setDevice(device) {
        document.querySelectorAll('.b2b-device-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.device === device);
            b.setAttribute('aria-pressed', String(b.dataset.device === device));
        });
        document.getElementById('fullPreviewFrame').className = 'b2b-fullscreen-preview-frame ' + device;
    }

    let releasePreview = null;
    function openFullPreview() {
        renderFullPreview();
        if (window.innerWidth <= 768) setDevice(window.innerWidth <= 600 ? 'mobile' : 'tablet');
        const modal = document.getElementById('fullPreviewModal');
        modal.hidden = false;
        document.body.style.overflow = 'hidden';
        releasePreview = openDialogFocus(modal, { onClose: closeFullPreview, label: 'Predogled javnega profila', initial: document.getElementById('closeFullPreview') });
    }
    function closeFullPreview() {
        document.getElementById('fullPreviewModal').hidden = true;
        document.body.style.overflow = '';
        releasePreview?.();
        releasePreview = null;
    }

    document.getElementById('previewFullBtn').addEventListener('click', openFullPreview);
    document.getElementById('previewFullBtn2').addEventListener('click', openFullPreview);
    document.getElementById('closeFullPreview').addEventListener('click', closeFullPreview);

    document.querySelectorAll('.b2b-device-btn').forEach(btn => {
        btn.addEventListener('click', () => setDevice(btn.dataset.device));
    });

    renderMiniPreview();
    document.getElementById('profileForm').addEventListener('input', renderMiniPreview);
    document.querySelector('#profileForm [name="website"]')?.addEventListener('blur', (e) => {
        if (e.target.value.trim()) e.target.value = normalizeUrl(e.target.value);
    });
    document.getElementById('copyMonFriBtn')?.addEventListener('click', () => {
        const monVal = document.querySelector('#profileForm [name="wh_monday"]')?.value.trim() || '08:00 - 17:00';
        ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'].forEach(k => {
            const el = document.querySelector(`#profileForm [name="wh_${k}"]`);
            if (el) el.value = monVal;
        });
        const sunEl = document.querySelector('#profileForm [name="wh_sunday"]');
        if (sunEl && !sunEl.value.trim()) sunEl.value = 'Zaprto';
        renderMiniPreview();
    });

    // ── Asset upload ──
    document.querySelectorAll('[data-upload]').forEach(btn => {
        btn.addEventListener('click', () => document.getElementById(btn.dataset.upload + 'File').click());
    });
    document.querySelectorAll('[data-remove]').forEach(btn => {
        btn.addEventListener('click', () => {
            const kind = btn.dataset.remove;
            if (kind === 'logo') biz.logo = '';
            else biz.coverImage = '';
            document.getElementById(kind + 'Img').src = '';
            document.getElementById(kind + 'Img').hidden = true;
            document.getElementById(kind + 'Ph').hidden = false;
            btn.remove();
            renderMiniPreview();
        });
    });

    ['logo', 'cover'].forEach(kind => {
        document.getElementById(kind + 'File').addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const status = document.getElementById('profileStatus');
            status.textContent = 'Nalagam sliko…';
            try {
                const url = await uploadBusinessAsset(file, kind);
                document.getElementById(kind + 'Img').src = url;
                document.getElementById(kind + 'Img').hidden = false;
                document.getElementById(kind + 'Ph').hidden = true;
                if (kind === 'logo') biz.logo = url;
                else biz.coverImage = url;
                renderMiniPreview();
                status.textContent = 'Slika naložena. Ne pozabite klikniti Shrani.';
            } catch (err) {
                status.textContent = 'Slike ni bilo mogoče naložiti. ' + errorText(err);
            }
        });
    });

    // ── Gallery upload ──
    document.getElementById('galleryAddBtn')?.addEventListener('click', () => document.getElementById('galleryFile').click());
    document.getElementById('galleryFile').addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (biz.gallery.length >= 8) { document.getElementById('profileStatus').textContent = 'V galeriji je lahko največ 8 slik.'; return; }
        const status = document.getElementById('profileStatus');
        status.textContent = 'Nalagam v galerijo…';
        try {
            const url = await uploadBusinessAsset(file, 'gallery');
            biz.gallery.push(url);
            reRenderGallery();
            renderMiniPreview();
            status.textContent = 'Dodano v galerijo. Ne pozabite klikniti Shrani.';
        } catch (err) {
            status.textContent = 'Slike ni bilo mogoče naložiti. ' + errorText(err);
        }
        e.target.value = '';
    });

    function reRenderGallery() {
        const grid = document.getElementById('galleryGrid');
        grid.innerHTML = `
            ${biz.gallery.map((url, i) => `
                <div class="b2b-gallery-item" data-idx="${i}">
                    <img src="${esc(url)}" alt=""/>
                    <button type="button" class="b2b-gallery-del" data-gallery-del="${i}" title="Odstrani sliko" aria-label="Odstrani sliko ${i + 1}"><i data-lucide="x"></i></button>
                </div>
            `).join('')}
            ${biz.gallery.length < 8 ? `
                <button type="button" class="b2b-gallery-add" id="galleryAddBtn" aria-label="Dodaj sliko v galerijo">
                    <i data-lucide="plus"></i>
                    <span>Dodaj</span>
                </button>` : ''}
        `;
        grid.querySelectorAll('[data-gallery-del]').forEach(btn => {
            btn.addEventListener('click', () => {
                biz.gallery.splice(Number(btn.dataset.galleryDel), 1);
                reRenderGallery();
                renderMiniPreview();
            });
        });
        document.getElementById('galleryAddBtn')?.addEventListener('click', () => document.getElementById('galleryFile').click());
        if (window.lucide) window.lucide.createIcons();
    }
    reRenderGallery();

    // ── Save ──
    // Saves the whole form (the service merges it into what is already stored).
    let toastTimer = null;
    function showProfileNotice(msg, isError = false) {
        const status = document.getElementById('profileStatus');
        const toast = document.getElementById('profileToast');
        if (status) status.textContent = msg;
        if (toast) {
            toast.textContent = msg;
            toast.classList.toggle('is-error', isError);
            toast.hidden = !msg;
            clearTimeout(toastTimer);
            if (msg && !isError) {
                toastTimer = setTimeout(() => { toast.hidden = true; if (status) status.textContent = ''; }, 3500);
            }
        }
    }

    async function persist(extra = {}) {
        const formEl = document.getElementById('profileForm');
        const nameInput = formEl?.querySelector('[name="name"]');
        if (nameInput && !nameInput.value.trim()) {
            showProfileNotice('Vnesite ime podjetja.', true);
            nameInput.focus();
            return false;
        }
        const btn = document.getElementById('saveProfileBtn');
        btn.disabled = true;
        showProfileNotice('Shranjujem…');
        try {
            await saveMyBusiness({ ...collectForm(), ...extra });
            showProfileNotice('✓ Shranjeno — vaš profil je posodobljen.');
            return true;
        } catch (err) {
            showProfileNotice('Ni shranjeno. ' + errorText(err), true);
            return false;
        } finally {
            btn.disabled = false;
        }
    }

    document.getElementById('profileForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        await persist();
    });

    // ── Guided onboarding (/b2b/zacetek) ──
    if (GUIDED) {
        const STEPS = [
            { n: 1, title: 'Osnovni podatki',   hint: 'Povejte, kdo ste: ime, opis in blagovne znamke, ki jih zastopate.' },
            { n: 2, title: 'Kontakt',           hint: 'Kje vas stranke najdejo in kako vas dosežejo.' },
            { n: 3, title: 'Delovni čas',       hint: 'Vpišite čas po dnevih ali „zaprto“.' },
            { n: 4, title: 'Slike',             hint: 'Logotip, naslovna slika in do 8 slik galerije.' },
            { n: 5, title: 'Storitve in objava', hint: 'Še zadnji pregled pred objavo.' },
        ];
        let step = Math.min(Math.max(parseInt(new URLSearchParams(window.location.search).get('step'), 10) || 1, 1), STEPS.length);

        const stepperEl = document.getElementById('guidedStepper');
        const backBtn = document.getElementById('guidedBack');
        const skipBtn = document.getElementById('guidedSkip');
        const nextBtn = document.getElementById('guidedNext');

        function renderChecklist() {
            const items = profileChecklist(collectForm(), services.length);
            const pct = profileCompleteness(collectForm(), services.length);
            document.getElementById('guidedFill').style.width = pct + '%';
            document.getElementById('guidedPct').textContent = pct + ' % izpolnjeno';
            document.getElementById('guidedChecklist').innerHTML = items.map(i =>
                `<li class="${i.ok ? 'ok' : 'todo'}"><i data-lucide="${i.ok ? 'check-circle-2' : 'circle'}"></i> ${esc(i.label)}</li>`
            ).join('');
            if (window.lucide) window.lucide.createIcons();
        }

        function showStep() {
            document.querySelectorAll('#profileForm > section[data-step]').forEach(sec => {
                sec.style.display = Number(sec.dataset.step) === step ? '' : 'none';
            });
            stepperEl.innerHTML = `
                <ol class="b2b-steps">
                    ${STEPS.map(x => `
                        <li class="b2b-step ${x.n === step ? 'active' : ''} ${x.n < step ? 'done' : ''}" ${x.n === step ? 'aria-current="step"' : ''}>
                            <span class="b2b-step-dot">${x.n < step ? '✓' : x.n}</span>
                            <span class="b2b-step-label">${x.title}</span>
                        </li>`).join('')}
                </ol>
                <p class="b2b-hint">Korak ${step} od ${STEPS.length} — ${STEPS[step - 1].hint}</p>`;
            backBtn.style.visibility = step === 1 ? 'hidden' : 'visible';
            skipBtn.style.display = step === STEPS.length ? 'none' : '';
            nextBtn.textContent = step === STEPS.length ? 'Dokončaj nastavitev' : 'Shrani in nadaljuj';
            if (step === STEPS.length) renderChecklist();
            history.replaceState({}, '', `${window.location.pathname}?step=${step}`);
            window.scrollTo({ top: 0, behavior: 'smooth' });
            if (window.lucide) window.lucide.createIcons();
        }

        backBtn.addEventListener('click', () => { if (step > 1) { step -= 1; showStep(); } });
        skipBtn.addEventListener('click', () => { if (step < STEPS.length) { step += 1; showStep(); } });
        nextBtn.addEventListener('click', async () => {
            const last = step === STEPS.length;
            nextBtn.disabled = true;
            const ok = await persist(last ? { onboardingCompleted: true } : {});
            nextBtn.disabled = false;
            if (!ok) return;
            if (last) { navigateTo('/b2b'); return; }
            step += 1;
            showStep();
        });
        document.getElementById('guidedPreview')?.addEventListener('click', openFullPreview);

        showStep();
    }
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

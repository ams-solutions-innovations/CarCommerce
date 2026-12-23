import { key as lsKey } from '../config/storageKeys.js';
import { openAutoHubDialog } from '../components/autohub/dialog.js';
import { loadBusinesses,getDistance } from '../services/businessService.js';
import { BUSINESS_TYPES,businessType,businessIcon } from '../components/autohub/businessIcons.js';
import { icon } from '../components/autohub/icons.js';
import { text } from '../components/autohub/collectionUi.js';
import { escHtml } from '../utils/escHtml.js';
import { PLATFORM } from '../config/platform.js';
import { navigateTo } from '../router.js';
import { brandOptionsHtml, splitPopularBrands } from '../data/popularBrands.js';
import { getBrandLogo, getBrandInitial, isBrandMonochrome } from '../data/brandLogos.js';
import { createCustomSelect } from '../utils/customSelect.js';
import { attachTabGlider } from '../utils/tabGlider.js';
import { countLabel, decimalLabel } from '../utils/countLabels.js';
import { loadLeaflet } from '../lib/leaflet.js';

export async function initBusinessDirectoryPage({mapPage=false}={}){
    if(PLATFORM.id!=='avto'){navigateTo('/zemljevid');return;}
    const host=document.getElementById('app-container');const controller=new AbortController();
    let map=null;let layer=null;let selected=null;let userOrigin=null;let observer=null;let visible=[];const markersMap=new Map();
    document.addEventListener('beforeRouteChange',()=>{controller.abort();observer?.disconnect();map?.remove();},{once:true,signal:controller.signal});
    host.innerHTML=`<section class="ah-container ah-workspace"><p role="status">${text('loading','Nalagam …')}</p></section>`;
    const leaflet=loadLeaflet().catch(()=>null);
    let businesses;
    try{businesses=await loadBusinesses();}catch(failure){console.error('[directory]',failure);if(controller.signal.aborted)return;host.innerHTML=`<section class="ah-container ah-workspace"><div class="ah-empty-state" role="alert"><h2>${text('ah_directory_failed','Imenika trenutno ni mogoče naložiti.')}</h2><button class="ah-pill" data-retry>${text('ah_retry','Poskusi znova')}</button></div></section>`;host.querySelector('[data-retry]').addEventListener('click',()=>initBusinessDirectoryPage({mapPage}));return;}
    if(controller.signal.aborted)return;
    const hasSamples=businesses.some(b=>b.isSample);const brandsOf=b=>b.authorizedBrands.length?b.authorizedBrands:b.supportedBrands;const score=b=>b.reviewCount?`★ ${decimalLabel(b.rating)} · ${countLabel(b.reviewCount,'reviews')}`:text('ah_no_reviews','Ni še ocen');
    const distanceTo=(near,b)=>near&&b.location.lat!=null?getDistance(near.lat,near.lng,b.location.lat,b.location.lng):null;
    let remembered=null;try{remembered=JSON.parse(localStorage.getItem(lsKey('business_map_area')));}catch{/* Default area. */}
    const params=new URLSearchParams(location.search||(mapPage&&remembered?.filters)||'');
    const state={query:params.get('q')||'',type:params.get('type')||'',city:params.get('city')||'',brand:params.get('brand')||'',radius:params.get('radius')||'50',offer:params.get('offer')||'',mode:params.get('mode')||'split',authorized:params.has('authorized'),leasing:params.has('leasing'),storage:params.has('storage'),booking:params.has('booking'),rated:params.has('rated')};
    const cities=[...new Set(businesses.map(b=>b.location.city).filter(Boolean))].sort();
    const rawBrands=[...new Set(businesses.flatMap(brandsOf))].sort();
    const {popular:popularDirBrands,rest:restDirBrands}=splitPopularBrands(rawBrands,'avto');
    const brands=[...popularDirBrands,...restDirBrands];
    const brandOptions=(current)=>brandOptionsHtml(rawBrands,'avto',{selected:current,emptyLabel:text('ah_all_brands','Vse znamke'),popularLabel:text('ah_popular_brands','Priljubljene znamke')});
    const typePill=type=>{const value=businessType(type);return `<span class="ah-business-type" style="--type-rgb:${value.rgb};--ac:rgb(${value.rgb});--af:rgba(${value.rgb},.16)">${businessIcon(value.icon)}${escHtml(value.label)}</span>`;};
    const brandBadge=brand=>{const logo=getBrandLogo(brand);const initial=getBrandInitial(brand);const adaptive=isBrandMonochrome(brand)?'logo-adaptive':'';return logo?`<img class="ah-brand-logo ${adaptive}" src="${escHtml(logo)}" alt="" loading="lazy" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='inline-grid';"><span class="ah-brand-initial" style="display:none">${escHtml(initial)}</span>`:`<span class="ah-brand-initial">${escHtml(initial)}</span>`;};
    const brandChip=brand=>`<b>${brandBadge(brand)}<span>${escHtml(brand)}</span></b>`;
    const options=(values,current,first)=>`<option value="">${first}</option>${values.map(value=>`<option value="${escHtml(value)}" ${value===current?'selected':''}>${escHtml(value)}</option>`).join('')}`;
    host.innerHTML=`<section class="ah-container ah-workspace ah-directory ${mapPage?'ah-business-map-page':''}"><div class="ah-breadcrumb"><a href="/">${text('home','Domov')}</a> / ${text('ah_directory','Avtohiše in servisi')}</div><div class="ah-workspace-heading"><div><h1>${mapPage?text('map_title','Zemljevid'):text('ah_directory','Avtohiše in servisi')}</h1><p role="note">${hasSamples?'Vzorčni imenik. Podjetja z oznako Vzorec so prikazana za ponazoritev, naročanje pri njih ni na voljo.':text('ah_directory_note','Prikazana so potrjena podjetja. Mesto na zemljevidu je središče kraja.')}</p></div><div class="ah-actions">${mapPage?`<label class="ah-product-switch">${text('vm_remember','Zapomni si območje')}<input type="checkbox" data-remember-area ${remembered?'checked':''}></label><button class="ah-pill" data-map-filters>${icon('sliders')}${text('sidebar_filters_title','Filtri')}</button>`:''}<div class="ah-segment"><button data-directory-mode="list" aria-pressed="${state.mode==='list'}">${icon('list')}${text('ah_list','Seznam')}</button><button data-directory-mode="split" aria-pressed="${state.mode!=='list'}">${icon('pin')}${mapPage?text('map_title','Zemljevid'):text('ah_list_map','Seznam + zemljevid')}</button></div></div></div><form class="ah-directory-search"><label class="ah-form-field">${text('ah_company_search','Podjetje ali storitev')}<input name="q" type="search" value="${escHtml(state.query)}" placeholder="${text('ah_company_placeholder','Ime podjetja …')}"></label><label class="ah-form-field">${text('ah_location','Lokacija')}<select name="city">${options(cities,state.city,text('ah_all_slovenia','Vsa Slovenija'))}</select></label><label class="ah-form-field">${text('ah_radius','Radij')}<select name="radius">${[10,25,50,100].map(value=>`<option value="${value}" ${String(value)===state.radius?'selected':''}>${value} km</option>`).join('')}</select></label><div class="ah-form-field"><label for="ah-dir-brand">${text('ah_business_brand','Znamka')}</label><select id="ah-dir-brand" name="brand" data-type="brand">${brandOptions(state.brand)}</select></div><label class="ah-form-field">${text('ah_offer','Ponudba')}<select name="offer"><option value="">${text('ah_all','Vsi')}</option><option value="authorized" ${state.offer==='authorized'||state.authorized?'selected':''}>${text('ah_authorized','Pooblaščeni')}</option><option value="leasing" ${state.offer==='leasing'||state.leasing?'selected':''}>${text('ah_leasing','Leasing')}</option><option value="storage" ${state.offer==='storage'||state.storage?'selected':''}>${text('ah_tyre_hotel','Hotel za gume')}</option><option value="rated" ${state.offer==='rated'||state.rated?'selected':''}>${text('ah_high_rating','Ocena 4,5+')}</option></select></label><button class="ah-orange-button" type="submit">${icon('search')}${text('search','Išči')}</button></form><div class="ah-directory-types"><button class="ah-type-filter" data-type="" aria-pressed="${!state.type}">${businessIcon('multi')}${text('ah_all','Vsi')}</button>${BUSINESS_TYPES.map(type=>`<button class="ah-type-filter" data-type="${type.id}" aria-pressed="${state.type===type.id}" style="--type-rgb:${type.rgb};--ac:rgb(${type.rgb});--af:rgba(${type.rgb},.16)">${businessIcon(type.icon)}${escHtml(businessType(type.id).label)}</button>`).join('')}</div><div class="ah-directory-filters"><button class="ah-text-button" data-location>${icon('pin')}${text('ah_near_me','V moji bližini')}</button><button class="ah-text-button" data-reset>${text('ah_reset','Ponastavi')}</button></div><p role="alert" data-directory-error hidden></p><div class="ah-directory-results-bar"><strong data-result-count></strong><label>${text('ah_sort','Razvrsti')}<select data-directory-sort><option value="rating">${text('ah_best_rated','Najbolje ocenjeni')}</option><option value="name">${text('ah_name','Ime')}</option><option value="distance">${text('ah_distance','Oddaljenost')}</option></select></label></div><div class="ah-directory-layout ${state.mode==='list'?'is-list':''}"><div class="ah-business-list"></div><div class="ah-directory-map-panel"><div id="ah-directory-map" aria-label="${text('ah_business_map','Zemljevid podjetij')}"></div><div class="ah-map-detail" data-map-detail hidden></div><div class="ah-map-legend">${BUSINESS_TYPES.slice(0,3).map(item=>typePill(item.id)).join('')}</div></div></div><section class="ah-directory-brands" ${brands.length?'':'hidden'}><h2>${text('ah_businesses_by_brand','Podjetja po znamki')}</h2><p>${text('ah_brand_copy','Poiščite podjetje, ki pozna vašo znamko.')}</p><div>${brands.map(brand=>`<button class="ah-brand-directory" data-brand="${escHtml(brand)}"><span class="ah-brand-directory-head">${brandBadge(brand)}<strong>${escHtml(brand)}</strong></span><small>${countLabel(businesses.filter(b=>brandsOf(b).includes(brand)).length,'partners')}</small>${icon('arrow')}</button>`).join('')}</div></section></section>`;
    const dirBrandSelect=host.querySelector('#ah-dir-brand');
    if(dirBrandSelect)createCustomSelect(dirBrandSelect);
    attachTabGlider(host.querySelector('.ah-workspace-heading .ah-segment'), { activeSelector: 'button[aria-pressed="true"]', variant: 'surface-pill', observe: true, signal: controller.signal });
    const typePicker = document.createElement('button');
    typePicker.type = 'button';
    typePicker.className = 'ah-directory-type-picker';
    host.querySelector('.ah-directory-types').insertAdjacentElement('afterend', typePicker);
    typePicker.addEventListener('click', () => {
        const selected = state.type ? state.type.split(',') : [];
        openAutoHubDialog({ title: text('ah_directory_type', 'Vrsta podjetja'), signal: controller.signal,
            body: `<div class="ah-directory-type-options">${BUSINESS_TYPES.map(type => `<label class="ah-directory-type-option">${businessIcon(type.icon)}<span>${escHtml(businessType(type.id).label)}</span><input type="checkbox" name="type" value="${escHtml(type.id)}" ${selected.includes(type.id) ? 'checked' : ''}></label>`).join('')}</div>`,
            submitLabel: text('vm_apply', 'Prikaži'), onSubmit: values => { state.type = values.getAll('type').join(','); draw(); }
        });
    }, { signal: controller.signal });
    host.querySelectorAll('.ah-directory-search select[name="city"], .ah-directory-search select[name="radius"], .ah-directory-search select[name="offer"], [data-directory-sort]').forEach(select => createCustomSelect(select));
    const error=message=>{const area=host.querySelector('[data-directory-error]');area.textContent=message;area.hidden=false;};
    function origin(){if(userOrigin)return userOrigin;const matches=businesses.filter(b=>b.location.city===state.city&&b.location.lat!=null);return matches.length?{lat:matches.reduce((sum,b)=>sum+b.location.lat,0)/matches.length,lng:matches.reduce((sum,b)=>sum+b.location.lng,0)/matches.length}:null;}
    function select(id,fromMap=false){
        selected=id;
        host.querySelectorAll('[data-business-id]').forEach(el=>el.classList.toggle('is-selected',el.dataset.businessId===id));
        markersMap.forEach((m,mId)=>{
            const el=m.getElement();
            if(el){
                el.classList.toggle('is-active',mId===id);
                el.style.zIndex=mId===id?'1000':'';
            }
        });
        const business=visible.find(b=>b.id===id);
        if(mapPage){
            const pane=host.querySelector('[data-map-detail]');
            pane.hidden=!business;
            pane.innerHTML=business?`<button class="ah-icon-button" data-close-map-detail aria-label="${text('close','Zapri')}">${icon('close')}</button><h2>${escHtml(business.name)}</h2>${business.isSample?'<p>Vzorčno podjetje</p>':''}<div class="ah-business-tags">${business.businessTypes.map(typePill).join('')}</div><p>${escHtml(business.contact.address)}</p><p>${score(business)}</p><div class="ah-authorized-brands">${brandsOf(business).map(brandChip).join('')}</div><div class="ah-actions"><a class="ah-pill" href="/poslovni-profil?id=${encodeURIComponent(business.id)}">${text('ah_view_profile','Poglej profil')}</a></div>`:'';
        }
        if(business&&map&&!fromMap&&business.location.lat!=null)map.panTo([business.location.lat,business.location.lng],{animate:!matchMedia('(prefers-reduced-motion: reduce)').matches});
        if(fromMap)host.querySelector(`[data-business-id="${id}"]`)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest'});
    }
    function syncUrl(){const query=new URLSearchParams();for(const key of ['type','city','brand','radius','offer','mode'])if(state[key])query.set(key,state[key]);if(state.query)query.set('q',state.query);for(const key of ['authorized','leasing','storage','rated'])if(state[key])query.set(key,'1');history.replaceState(history.state,'',`${mapPage?'/zemljevid':'/avtohise'}?${query}`);}
    function draw(){
        const near=origin();
        visible=businesses.filter(b=>(!state.type||state.type.split(',').some(type=>b.businessTypes.includes(type)))&&(!state.brand||brandsOf(b).includes(state.brand))&&(!state.query||`${b.name} ${b.contact.address} ${b.businessTypes.map(type=>businessType(type).label).join(' ')} ${b.services.map(service=>service.name).join(' ')}`.toLowerCase().includes(state.query.toLowerCase()))&&(!(state.authorized||state.offer==='authorized')||b.authorizedBrands.length>0)&&(!(state.leasing||state.offer==='leasing')||b.offersLeasing)&&(!(state.storage||state.offer==='storage')||b.offersTyreStorage)&&(!(state.rated||state.offer==='rated')||b.rating>=4.5)&&((!near&&!state.city)||(state.city&&b.location.city===state.city)||(distanceTo(near,b)??Infinity)<=Number(state.radius)));
        const sort=host.querySelector('[data-directory-sort]').value;
        visible.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='distance'&&near?(distanceTo(near,a)??1e6)-(distanceTo(near,b)??1e6):b.rating-a.rating);
        host.querySelector('[data-result-count]').textContent=countLabel(visible.length,'results');
        host.querySelector('.ah-business-list').innerHTML=visible.length?visible.map(b=>{
            const info=businessType(b.businessTypes.length>1?'multi':b.businessTypes[0]||'dealer');const distance=distanceTo(near,b);
            return `<article class="ah-business-card ${selected===b.id?'is-selected':''}" data-business-id="${b.id}"><div class="ah-business-card-heading"><div class="ah-business-avatar" style="--type-rgb:${info.rgb}">${escHtml(b.name.split(' ').slice(0,2).map(word=>word[0]).join(''))}</div><div><h2><button class="ah-text-button" data-select-business="${b.id}">${escHtml(b.name)}</button> ${b.isSample?'<small>Vzorec</small>':''}${b.verified?`<span class="ah-verified" title="${text('ah_verified','Preverjeno')}">${icon('check')}</span>`:''}</h2><p>${b.reviewCount?`<span class="ah-rating">★ <strong class="ah-rating-score">${decimalLabel(b.rating)}</strong></span> <span>(${countLabel(b.reviewCount,'reviews')})</span>`:text('ah_no_reviews','Ni še ocen')}</p><p>${icon('pin')}${escHtml(b.contact.address)}${distance!==null?` · ${decimalLabel(distance)} km`:''}</p></div></div><div class="ah-business-tags">${b.businessTypes.map(typePill).join('')}</div>${brandsOf(b).length?`<div class="ah-authorized-brands">${businessIcon('authorized')}<span>${b.authorizedBrands.length?text('ah_authorized','Pooblaščeni'):text('ah_business_brands','Znamke')}:</span>${brandsOf(b).map(brandChip).join('')}</div>`:''}<div class="ah-business-services">${b.offersLeasing?`<span>${businessIcon('leasing')}${text('ah_leasing','Leasing')}</span>`:''}${b.offersTyreStorage?`<span>${businessIcon('tyrehotel')}${text('ah_tyre_hotel','Hotel za gume')}</span>`:''}</div><div class="ah-business-card-actions"><a class="ah-blue-button" href="/poslovni-profil?id=${encodeURIComponent(b.id)}">${text('ah_view_profile','Poglej profil')}${icon('arrow')}</a>${b.verified&&b.services.length?`<a class="ah-pill" href="/booking?businessId=${encodeURIComponent(b.id)}">${text('ah_book','Rezerviraj termin')}</a>`:''}</div></article>`;
        }).join(''):`<div class="ah-empty-state">${businessIcon('dealer')}<h2>${text('ah_no_businesses','Ni podjetij za izbrane filtre')}</h2><button class="ah-pill" data-reset>${text('ah_reset','Ponastavi')}</button></div>`;
        host.querySelectorAll('[data-type]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.type===state.type)));
        typePicker.innerHTML = `${icon('sliders')}<span>${text('ah_directory_type', 'Vrsta podjetja')}: ${state.type ? state.type.split(',').map(id => escHtml(businessType(id).label)).join(', ') : text('ah_all','Vsi')}</span>${icon('down')}`;
        layer?.clearLayers();
        markersMap.clear();
        if(map&&layer){
            const L=window.L;
            const placed=visible.filter(b=>b.location.lat!=null);const atPoint=new Map();
            placed.forEach(b=>{
                // Businesses of one town share its centre, so spread their markers.
                const key=`${b.location.lat},${b.location.lng}`,index=atPoint.get(key)||0;atPoint.set(key,index+1);
                const point=[b.location.lat+(index?Math.cos(index*2.4)*.0025*Math.sqrt(index):0),b.location.lng+(index?Math.sin(index*2.4)*.0035*Math.sqrt(index):0)];
                const info=businessType(b.businessTypes.length>1?'multi':b.businessTypes[0]||'dealer');
                const marker=L.marker(point,{icon:L.divIcon({className:`ah-map-marker ${selected===b.id?'is-active':''}`,html:`<span style="--type-rgb:${info.rgb};--ac:rgb(${info.rgb});--af:rgba(${info.rgb},.16)">${businessIcon(info.icon)}</span>`,iconSize:[38,44],iconAnchor:[19,44]})}).addTo(layer);
                marker.bindTooltip(escHtml(b.name));
                marker.on('click',()=>select(b.id,true));
                markersMap.set(b.id,marker);
            });
            if(placed.length)map.fitBounds(L.latLngBounds(placed.map(b=>[b.location.lat,b.location.lng])),{padding:[45,45],maxZoom:12,animate:false});
        }
        if(mapPage&&selected&&!visible.some(b=>b.id===selected)){selected=null;host.querySelector('[data-map-detail]').hidden=true;}
        syncUrl();
    }
    function showMap(L){
    if(L){map=L.map('ah-directory-map',{scrollWheelZoom:false}).setView([46.1,14.8],8);const tiles=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(map);tiles.on('tileerror',()=>{if(!controller.signal.aborted)error(text('vm_tiles_failed','Podlage zemljevida ni mogoče naložiti. Seznam podjetij in kontakti ostanejo na voljo.'));});layer=L.layerGroup().addTo(map);observer=new ResizeObserver(()=>map?.invalidateSize());observer.observe(host.querySelector('.ah-directory-map-panel'));}
    else host.querySelector('#ah-directory-map').innerHTML=`<div class="ah-empty-state"><p>${text('ah_map_unavailable','Zemljevid trenutno ni na voljo. Podjetja si lahko ogledate na seznamu.')}</p></div>`;
    }
    host.addEventListener('submit',event=>{if(!event.target.matches('.ah-directory-search'))return;event.preventDefault();const values=new FormData(event.target);state.query=String(values.get('q')).trim();state.city=String(values.get('city'));state.radius=String(values.get('radius'));state.brand=String(values.get('brand'));state.offer=String(values.get('offer')||'');state.authorized=false;state.leasing=false;state.storage=false;state.rated=false;userOrigin=null;draw();},{signal:controller.signal});
    host.addEventListener('change',event=>{if(event.target.hasAttribute('data-remember-area')){if(event.target.checked&&map){const center=map.getCenter();localStorage.setItem(lsKey('business_map_area'),JSON.stringify({center:[center.lat,center.lng],zoom:map.getZoom(),filters:location.search}));}else localStorage.removeItem(lsKey('business_map_area'));}if(event.target.dataset.directoryFilter){state[event.target.dataset.directoryFilter]=event.target.checked;draw();}else if(event.target.matches('[data-directory-sort]'))draw();},{signal:controller.signal});
    host.addEventListener('click',event=>{
        const button=event.target.closest('button');
        if(button){
            if(button.hasAttribute('data-type')){state.type=button.dataset.type;draw();}
            else if(button.dataset.selectBusiness)select(button.dataset.selectBusiness);
            else if(button.hasAttribute('data-close-map-detail')){selected=null;host.querySelector('[data-map-detail]').hidden=true;host.querySelectorAll('[data-business-id]').forEach(el=>el.classList.remove('is-selected'));markersMap.forEach(m=>m.getElement()?.classList.remove('is-active'));}
            else if(button.hasAttribute('data-map-filters')){openAutoHubDialog({title:text('sidebar_filters_title','Filtri'),body:`<div class="ah-editor-grid"><label class="ah-form-field">${text('ah_location','Lokacija')}<select name="city">${options(cities,state.city,text('ah_all_slovenia','Vsa Slovenija'))}</select></label><label class="ah-form-field">${text('ah_radius','Radij')}<select name="radius">${[5,10,20,25,50,100].map(value=>`<option value="${value}" ${String(value)===state.radius?'selected':''}>${value} km</option>`).join('')}</select></label><label class="ah-form-field">${text('ah_business_brand','Znamka')}<select name="brand">${brandOptions(state.brand)}</select></label></div>${[['authorized','ah_authorized','Pooblaščeni'],['leasing','ah_leasing','Leasing'],['storage','ah_tyre_hotel','Hotel za gume'],['rated','ah_high_rating','Ocena 4,5+']].map(([key,label,fallback])=>`<label class="ah-product-switch">${text(label,fallback)}<input type="checkbox" name="${key}" ${state[key]?'checked':''}></label>`).join('')}`,submitLabel:text('vm_apply','Pokaži podjetja'),signal:controller.signal,onSubmit:values=>{for(const key of ['city','radius','brand']){state[key]=String(values.get(key)||'');const el=host.querySelector(`[name="${key}"]`);if(el){el.value=state[key];el._syncCustomSelect?.();}}for(const key of ['authorized','leasing','storage','rated']){state[key]=values.has(key);const cb=host.querySelector(`[data-directory-filter="${key}"]`);if(cb)cb.checked=state[key];}userOrigin=null;draw();}});}
            else if(button.dataset.directoryMode){state.mode=button.dataset.directoryMode;host.querySelector('.ah-directory-layout').classList.toggle('is-list',state.mode==='list');host.querySelectorAll('[data-directory-mode]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.directoryMode===state.mode)));map?.invalidateSize();syncUrl();}
            else if(button.dataset.brand){state.brand=button.dataset.brand;const bSel=host.querySelector('[name="brand"]');if(bSel){bSel.value=state.brand;bSel._syncCustomSelect?.();}draw();host.querySelector('.ah-directory-search').scrollIntoView({block:'start'});}
            else if(button.hasAttribute('data-reset')){Object.assign(state,{query:'',type:'',city:'',brand:'',radius:'50',offer:'',authorized:false,leasing:false,storage:false,booking:false,rated:false});userOrigin=null;host.querySelectorAll('.ah-directory-search input,.ah-directory-search select').forEach(el=>{el.value=el.name==='radius'?'50':'';el._syncCustomSelect?.();});host.querySelectorAll('[data-directory-filter]').forEach(el=>{el.checked=false;});draw();}
            else if(button.hasAttribute('data-location')){if(!navigator.geolocation){error(text('ah_location_failed','Lokacije ni mogoče določiti. Izberite kraj v iskalniku.'));return;}button.disabled=true;navigator.geolocation.getCurrentPosition(position=>{if(controller.signal.aborted)return;userOrigin={lat:position.coords.latitude,lng:position.coords.longitude};state.city='';host.querySelector('[name="city"]').value='';button.disabled=false;draw();},()=>{if(controller.signal.aborted)return;button.disabled=false;error(text('ah_location_failed','Lokacije ni mogoče določiti. Izberite kraj v iskalniku.'));},{timeout:10000});}
        } else {
            const interactive=event.target.closest('a,input,label,select');
            if(!interactive){
                const card=event.target.closest('.ah-business-card');
                if(card?.dataset?.businessId)select(card.dataset.businessId);
            }
        }
    },{signal:controller.signal});
    host.addEventListener('mouseenter',event=>{
        const card=event.target.closest?.('.ah-business-card');
        if(card?.dataset?.businessId){
            const m=markersMap.get(card.dataset.businessId);
            m?.getElement()?.classList.add('is-hovered');
        }
    },true);
    host.addEventListener('mouseleave',event=>{
        const card=event.target.closest?.('.ah-business-card');
        if(card?.dataset?.businessId){
            const m=markersMap.get(card.dataset.businessId);
            m?.getElement()?.classList.remove('is-hovered');
        }
    },true);
    draw();
    // The list is usable while the map is still loading.
    const L=await leaflet;
    if(controller.signal.aborted)return;
    showMap(L);
    if(map)draw();
    if(mapPage&&map){if(remembered?.center&&Array.isArray(remembered.center))map.setView(remembered.center,remembered.zoom||10,{animate:false});map.on('moveend',()=>{if(!host.querySelector('[data-remember-area]')?.checked)return;const center=map.getCenter();localStorage.setItem(lsKey('business_map_area'),JSON.stringify({center:[center.lat,center.lng],zoom:map.getZoom(),filters:location.search}));});}
}

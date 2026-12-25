import { getPartsListings } from '../services/listingService.js';
import { searchCatalog,getCatalogFacets,CATALOG_MAX_ROWS } from '../services/catalogService.js';
import { getVehicles } from '../services/garageService.js';
import { catalogItem,peerItem,matchesPart,vehicleTires,normalText } from '../services/partsModel.js';
import { getPartGroups,getPartTypes } from '../data/partTypes.js';
import { getEquipmentGroups,getEquipmentTypes } from '../data/equipmentTypes.js';
import { escHtml } from '../utils/escHtml.js';
import { icon,brandAsset } from '../components/autohub/icons.js';
import { text,productCard,seasonLabel,toggleProductSaved,replaceBrokenImages } from '../components/autohub/partsUi.js';
import { openAutoHubDialog } from '../components/autohub/dialog.js';
import { key as lsKey } from '../config/storageKeys.js';
import { createCustomSelect } from '../utils/customSelect.js';
import { TIRE_BRANDS, tireBrandOptionsHtml } from '../data/tireBrands.js';
import { brandOptionsHtml } from '../data/popularBrands.js';
import { attachTabGlider } from '../utils/tabGlider.js';
import { countLabel } from '../utils/countLabels.js';

const fields=['q','width','aspect','rim','brand','group','partType','oem','condition','priceFrom','priceTo','wetGrip','fuelEfficiency','noiseTo','season','vehicle'];
const flags=['snow','xl','runFlat','mounting'];
const types=['tire','part','oprema'];
// Shortcuts to the most searched groups. Vehicle categories name the same group
// differently, so each tile takes the first name its category knows.
const tiles=[
    ['tire','disc','ap_tires','Gume','37,99,235'],
    ['kolesa_platisca','disc','ap_wheels','Platišča','100,116,139',['kolesa_platisca']],
    ['elektrika','battery','ap_batteries','Akumulatorji','234,88,12',['elektrika','elektrika_akumulator','elektrika_220_12v'],['akumulator','baterije']],
    ['zavore','disc','ap_brakes','Zavore','225,29,72',['zavore','zavore_zracne','zavore_prikolica']],
    ['motor','drop','ap_oil_filters','Olja in filtri','20,184,166',['motor'],['olje_filtri']],
    ['obesa','gear','ap_suspension','Vzmetenje','14,165,233',['obesa_krmilje','obesa_vilice','obesa_zracno','podvozje_obesa']],
    ['luci','bulb','ap_headlights','Žarometi','124,58,237',['razsvetljava'],['zarometi','zaromet']],
    ['used','tag','ap_used_parts','Rabljeni deli','22,163,74'],
];
function tileFilters([value,,,,,groups,subtypes],category){
    if(value==='tire')return {itemType:'tire',group:'',partType:'',source:'all',condition:''};
    if(value==='used')return {itemType:'part',group:'',partType:'',source:'peer',condition:'Rabljeno'};
    const group=getPartGroups(category).find(item=>groups.includes(item.value))?.value;
    const partType=group&&subtypes?getPartTypes(category,group).find(item=>subtypes.includes(item.value))?.value:'';
    return group&&partType!==undefined?{itemType:'part',group,partType,source:'all',condition:''}:null;
}
export async function initAutoHubPartsPage(){
    const root=document.getElementById('gd-root');if(!root)return;
    const controller=new AbortController();const {signal}=controller;
    document.addEventListener('beforeRouteChange',()=>controller.abort(),{once:true,signal});
    const params=new URLSearchParams(location.search);
    const state={category:params.get('cat')||'avto',itemType:types.includes(params.get('type'))?params.get('type'):'tire',source:params.get('source')||'all',sort:params.get('sort')||'recommended',layout:params.get('layout')||localStorage.getItem(lsKey('parts_layout'))||'grid',mode:'vehicle'};
    for(const field of fields)state[field]=params.get(field)||'';
    for(const flag of flags)state[flag]=params.get(flag)==='1';
    let peers=[];let catalog=[];let catalogTotal=0;let facets=null;let loading=true;let catalogFailed=false;let vehicles=[];let limit=9;const errors=[];
    root.innerHTML=`<div class="ah-container ah-workspace" role="status">${text('gd_loading','Nalaganje …')}</div>`;
    const [listings,counts]=await Promise.allSettled([getPartsListings(),getCatalogFacets(state.category),window.__authReady]);
    if(signal.aborted)return;
    if(listings.status==='fulfilled')peers=listings.value.map(peerItem);else errors.push(text('ap_listings_failed','Oglasov trenutno ni mogoče naložiti.'));
    facets=counts.status==='fulfilled'?counts.value:null;
    if(signal.aborted)return;
    if(window.__currentUser){try{vehicles=await getVehicles(window.__currentUser.id);}catch{errors.push(text('ap_garage_failed','Garaže trenutno ni mogoče naložiti.'));}}
    if(signal.aborted)return;
    if(state.vehicle&&!vehicles.some(vehicle=>vehicle.id===state.vehicle))state.vehicle='';
    function currentVehicle(){return vehicles.find(vehicle=>vehicle.id===state.vehicle);}
    function selectVehicle(id){const vehicle=vehicles.find(item=>item.id===id);if(!vehicle)return;state.vehicle=id;state.mode='vehicle';const spec=vehicleTires(vehicle,state.season||'zimske');if(spec){state.width=String(spec.width||'');state.aspect=String(spec.aspect||'');state.rim=String(spec.rim||'');}limit=9;refresh();}
    function syncUrl(){const query=new URLSearchParams();query.set('cat',state.category);query.set('type',state.itemType);for(const field of fields)if(state[field])query.set(field,state[field]);for(const flag of flags)if(state[flag])query.set(flag,'1');query.set('source',state.source);query.set('sort',state.sort);query.set('layout',state.layout);history.replaceState(history.state,'',`/gume-in-deli?${query}`);}
    const added=item=>item.source==='catalog'?Date.parse(item.created_at)||0:item.updatedAt?.toMillis?.()||Date.parse(item.updated_at||item.created_at)||0;
    function results(){const rows=[...peers,...catalog].filter(item=>matchesPart(item,state,currentVehicle()));if(state.sort==='price-asc')rows.sort((a,b)=>(a.price??Infinity)-(b.price??Infinity));if(state.sort==='price-desc')rows.sort((a,b)=>(b.price??-Infinity)-(a.price??-Infinity));if(state.sort==='newest')rows.sort((a,b)=>added(b)-added(a));return rows;}
    const totalOf=rows=>rows.filter(item=>item.source==='peer').length+(state.source==='peer'?0:Math.max(catalogTotal,rows.filter(item=>item.source==='catalog').length));
    // The catalogue is filtered and sorted in the database; only the part that is shown is loaded.
    let request=null;
    async function load(){
        request?.abort();const current=request=new AbortController();
        if(state.source==='peer'){catalog=[];catalogTotal=0;loading=false;paint();return;}
        loading=true;paint();
        try{const found=await searchCatalog(state,{limit,signal:current.signal,matches:product=>matchesPart(catalogItem(product),state,currentVehicle())});if(current.signal.aborted||signal.aborted)return;catalog=found.items.map(catalogItem);catalogTotal=found.total;catalogFailed=false;}
        catch{if(current.signal.aborted||signal.aborted)return;catalog=[];catalogTotal=0;catalogFailed=true;}
        loading=false;paint();
    }
    signal.addEventListener('abort',()=>request?.abort(),{once:true});
    function refresh(){catalogTotal=0;loading=true;draw();load();}
    const filtered=()=>[...fields.filter(name=>name!=='vehicle'),...flags].some(name=>state[name])||state.source!=='all';
    function emptyState(){
        if(loading)return `<div class="ah-empty-state" role="status">${text('gd_loading','Nalaganje …')}</div>`;
        if(filtered())return `<div class="ah-empty-state">${icon('disc')}<h2>${text('ap_no_results','Ni izdelkov za izbrane filtre')}</h2><p>${text('ap_no_results_hint','Odstranite kateri filter ali poskusite s krajšim iskalnim nizom.')}</p><button type="button" class="ah-pill" data-reset-products>${text('ah_reset','Ponastavi')}</button></div>`;
        return `<div class="ah-empty-state">${icon('disc')}<h2>${text('ap_empty_title','Tu še ni izdelkov')}</h2><p>${text('ap_empty_copy','Ponudbe trgovin dodajamo postopoma. Poglejte v drugo kategorijo ali objavite svoj oglas.')}</p><a class="ah-pill" href="/novi-oglas">${text('ap_empty_action','Oddaj oglas')}</a></div>`;
    }
    // Refreshes the results without rebuilding the filters, so the field in use keeps its focus.
    function paint(){
        if(signal.aborted)return;const rows=results();const total=totalOf(rows);const vehicle=currentVehicle();
        const set=(selector,html)=>{const element=root.querySelector(selector);if(element)element.innerHTML=html;};
        set('.ah-product-grid',rows.length?rows.slice(0,limit).map(item=>productCard(item,{vehicle,season:state.season})).join(''):emptyState());
        root.querySelector('.ah-product-grid')?.setAttribute('aria-busy',String(loading));
        set('[data-result-count]',loading?'…':countLabel(total,'products'));
        set('[data-find-products]',`${icon('search')}${text('ap_find_products','Poišči izdelke')}${loading?'':` · ${total}`}`);
        set('[data-show-products]',`${text('ap_show','Prikaži')} ${loading?'…':countLabel(total,'showProducts')}`);
        const more=root.querySelector('[data-products-more]');if(more){more.hidden=total<=limit||limit>=CATALOG_MAX_ROWS;more.disabled=loading;}
        const failed=[...errors,...(catalogFailed?[text('ap_catalog_failed','Ponudb trgovin trenutno ni mogoče naložiti.')]:[])];
        const box=root.querySelector('.ah-parts-errors');if(box){box.hidden=!failed.length;box.innerHTML=failed.length?`${failed.map(error=>`<p>${error}</p>`).join('')}<a href="/gume-in-deli">${text('ah_retry','Poskusi znova')}</a>`:'';}
    }
    function tileCount(filters){
        const own=peers.filter(item=>matchesPart(item,{category:state.category,...filters})).length;
        if(filters.source==='peer')return countLabel(own,'products');
        // Without the counts from the database a number would be wrong.
        if(!facets)return '';
        return countLabel(own+facets.counts.filter(row=>row.itemType===filters.itemType&&(!filters.group||row.group===filters.group)&&(!filters.partType||row.type===filters.partType)).reduce((sum,row)=>sum+Number(row.count),0),'products');
    }
    // After a rebuild the keyboard user stays on the same control.
    function keepFocus(){
        const element=root.contains(document.activeElement)?document.activeElement:null;const name=element&&Object.keys(element.dataset).find(key=>['filter','flag','season','itemType','partsMode','partsVehicle','productCategory','productLayout','productsMore'].includes(key));
        if(!name)return ()=>{};
        const selector=`[data-${name.replace(/[A-Z]/g,letter=>`-${letter.toLowerCase()}`)}="${CSS.escape(element.dataset[name])}"]${element.type==='range'?'[type="range"]':element.type==='number'?'[type="number"]':''}`;const area=element.closest('.ah-parts-hero')?'.ah-parts-hero ':element.closest('.ah-product-filter-form')?'.ah-product-filter-form ':'';
        return ()=>root.querySelector(area+selector)?.focus({preventScroll:true});
    }
    const opts=(values,value,empty)=>{const labels={avto:text('cat_cars','Avtomobili'),moto:text('cat_moto','Motorji'),gospodarska:text('cat_commercial','Gospodarska vozila'),'prosti-cas':text('cat_recreation','Prosti čas'),all:text('ah_all','Vsi'),catalog:text('ap_shops','Trgovine'),peer:text('ap_listings','Oglasi')};return `${empty!=null?`<option value="">${empty}</option>`:''}${values.map(item=>`<option value="${escHtml(item)}" ${String(item)===String(value)?'selected':''}>${labels[item]||escHtml(item)}</option>`).join('')}`;};
    function dimensions(prefix=''){return [['width','ap_width','Širina',Array.from({length:47},(_,i)=>125+i*5)],['aspect','ap_aspect','Višina',[20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95]],['rim','ap_rim','Premer',[10,11,12,13,14,15,16,17,17.5,18,19,20,21,22,22.5,23,24]]].map(([key,label,fallback,values])=>`<label class="ah-form-field"><span>${text(label,fallback)}</span><select data-filter="${key}" aria-label="${prefix}${text(label,fallback)}">${opts(values,state[key],'—')}</select></label>`).join('');}
    function seasons(){return `<div class="ah-season-segment">${['zimske','letne','celoletne'].map(value=>`<button type="button" data-season="${value}" aria-pressed="${state.season===value}">${icon(value==='zimske'?'snow':value==='letne'?'sun':'cloud')}${seasonLabel(value)}</button>`).join('')}</div>`;}
    function field(name,key,fallback,type='text'){return `<label class="ah-form-field">${text(key,fallback)}<input data-filter="${name}" type="${type}" ${type==='number'?'min="0" step="1"':''} value="${escHtml(state[name])}"></label>`;}
    function draw(){
        if(signal.aborted)return;const vehicle=currentVehicle();const restoreFocus=keepFocus();const groups=state.itemType==='oprema'?getEquipmentGroups():getPartGroups(state.category);
        const subtypes=state.itemType==='oprema'?getEquipmentTypes(state.group):getPartTypes(state.category,state.group);
        const known=[...peers,...catalog].filter(item=>item.category===state.category&&item.itemType===state.itemType);
        const priceMax=Math.max(500,...known.map(item=>Math.ceil((item.price||0)/100)*100),Math.ceil(Math.min(Number(facets?.maxPrice)||0,state.itemType==='tire'?1000:2000)/100)*100,Number(state.priceTo)||0,Number(state.priceFrom)||0);
        const mobileOpen=root.querySelector('.ah-parts-filters')?.classList.contains('is-open');
        const catalogBrands=[...new Set([...known.map(item=>item.brand),...(facets?.brands||[]).filter(row=>row.itemType===state.itemType).map(row=>row.brand),state.brand].filter(Boolean))];
        const brands=state.itemType==='tire'?[...new Set([...TIRE_BRANDS,...catalogBrands])]:catalogBrands.sort();
        root.innerHTML=`<section class="ah-container ah-parts-page"><div class="ah-parts-hero"><div class="ah-parts-hero-copy"><span class="ah-tag">${icon('disc')}${text('ap_vehicle_products','Izdelki za vaše vozilo')}</span><h1>${text('ap_hero_title','Gume in deli za')}<br>${text('ap_hero_car','vaš avto')}</h1><p>${text('ap_hero_copy','Izberite vozilo iz garaže ali poiščite izdelek po dimenziji, znamki in številki OEM.')}</p><div class="ah-segment ah-parts-modes">${[['vehicle','car','ap_by_vehicle','Po vozilu'],['dimension','disc','ap_by_dimension','Po dimenziji'],['plate','search','ap_by_plate','Po registrski']].map(([value,glyph,key,label])=>`<button type="button" data-parts-mode="${value}" aria-pressed="${state.mode===value}">${icon(glyph)}${text(key,label)}</button>`).join('')}</div><div class="ah-garage-caption">${text('ap_search_for','Iščem za · moja garaža')}</div><div class="ah-garage-choices">${vehicles.map(item=>`<button type="button" data-parts-vehicle="${escHtml(item.id)}" aria-pressed="${state.vehicle===item.id}" class="ah-garage-choice">${icon('car')}<span><strong>${escHtml(item.nickname||`${item.make} ${item.model}`)}</strong><small>${escHtml(item.year||'')} · ${escHtml(`${item.make} ${item.model}`)}</small></span></button>`).join('')}<a class="ah-garage-add" href="${window.__currentUser?'/profil':'/prijava'}">${icon('plus')}${text('ap_add_vehicle','Dodaj vozilo')}</a></div><div class="ah-hero-dimensions">${seasons()}<div>${dimensions()}</div></div><button type="button" class="ah-orange-button" data-find-products>${icon('search')}${text('ap_find_products','Poišči izdelke')}</button><p class="ah-dimension-hint">${vehicle?text('ap_dimension_hint','Dimenzije iz garaže. Pred nakupom preverite homologacijo in indekse.'):text('ap_select_vehicle_hint','Za osebni izbor izberite vozilo ali vnesite dimenzijo.')}</p></div><div class="ah-parts-hero-art"><img src="${brandAsset('tire-illustration.svg')}" alt="${text('ap_tire_art','Ilustracija pnevmatike')}"><span class="ah-tag">${[state.width,state.aspect,state.rim].every(Boolean)?`${escHtml(state.width)}/${escHtml(state.aspect)} R${escHtml(state.rim)}`:text('ap_by_dimension','Po dimenziji')}</span></div></div><div class="ah-parts-service-strip"><div>${icon('calendar')}<span><strong>${text('ap_mounting_title','Menjava pnevmatik pri vulkanizerju')}</strong><small>${text('ap_mounting_copy','Poiščite servis in preverite razpoložljiv termin.')}</small></span></div><div class="ah-actions"><a class="ah-blue-button" href="/avtohise?type=vulcanizer&booking=1">${icon('calendar')}${text('ap_book_mounting','Poišči montažo')}</a><a class="ah-pill" href="/avtohise?storage=1">${icon('building')}${text('ah_tyre_hotel','Hotel za gume')}</a></div></div><div class="ah-section-heading"><div><h2>${text('ap_categories','Kategorije')}</h2><p>${text('ap_categories_copy','Izberite vrsto izdelka, nato dopolnite filtre.')}</p></div></div><div class="ah-parts-categories">${tiles.map(tile=>[tile,tileFilters(tile,state.category)]).filter(([,filters])=>filters).map(([[value,glyph,key,label,tint],filters])=>`<button type="button" data-product-category="${value}" style="--category-tint:${tint}"><span>${icon(glyph)}</span><strong>${text(key,label)}</strong><small>${tileCount(filters)}</small></button>`).join('')}</div><div class="ah-parts-errors" role="alert" hidden></div><div class="ah-parts-layout"><aside class="ah-parts-filters"><button type="button" class="ah-pill ah-mobile-parts-filter" data-mobile-filter aria-expanded="false">${icon('sliders')}${text('sidebar_filters_title','Filtri')}</button><form class="ah-product-filter-form"><div class="ah-parts-filter-heading"><h2>${text('sidebar_filters_title','Filtri')}</h2><button type="button" class="ah-text-button" data-reset-products>${text('ah_reset','Ponastavi')}</button></div><label class="ah-form-field">${text('ap_vehicle_category','Kategorija vozila')}<select data-filter="category">${opts(['avto','moto','gospodarska','prosti-cas'],state.category,text('ah_all','Vsi'))}</select></label><div class="ah-segment">${types.map(type=>`<button type="button" data-item-type="${type}" aria-pressed="${state.itemType===type}">${text(type==='tire'?'ap_tires':type==='part'?'ap_parts':'ap_equipment',type==='tire'?'Gume':type==='part'?'Deli':'Oprema')}</button>`).join('')}</div>${state.itemType==='tire'?`<h3>${text('gd_season','Sezona')}</h3>${seasons()}<h3>${text('gd_tire_size','Dimenzija')}</h3><div class="ah-sidebar-dimensions">${dimensions('Filter: ')}</div>`:`<label class="ah-form-field">${text('gd_part_group','Sklop')}<select data-filter="group"><option value="">${text('gd_all_groups','Vsi sklopi')}</option>${groups.map(group=>`<option value="${group.value}" ${state.group===group.value?'selected':''}>${escHtml(group.label)}</option>`).join('')}</select></label><label class="ah-form-field">${text('ap_product_type','Vrsta izdelka')}<select data-filter="partType"><option value="">${text('ah_all','Vsi')}</option>${subtypes.map(type=>`<option value="${escHtml(type.value)}" ${state.partType===type.value?'selected':''}>${escHtml(type.label)}</option>`).join('')}</select></label>${field('oem','gd_oem_number','OEM številka')}`}<h3>${text('gd_part_brand','Znamka')}</h3><select data-filter="brand" data-type="brand" aria-label="${text('gd_part_brand','Znamka')}">${state.itemType==='tire'?tireBrandOptionsHtml(state.brand,text('ah_all_brands','Vse znamke'),text('ah_popular_brands','Priljubljene znamke')):brandOptionsHtml(brands,state.itemType,{selected:state.brand,emptyLabel:text('ah_all_brands','Vse znamke'),popularLabel:text('ah_popular_brands','Priljubljene znamke')})}</select><label class="ah-form-field">${text('ap_condition','Stanje')}<select data-filter="condition">${opts(['Novo','Rabljeno'],state.condition,text('ah_all','Vsi'))}</select></label><h3>${text('ap_piece_price','Cena za kos')}</h3><div class="ah-dual-range"><input type="range" min="0" max="${priceMax}" value="${Number(state.priceFrom)||0}" data-filter="priceFrom" aria-label="${text('ap_price_from','Najnižja cena')}"><input type="range" min="0" max="${priceMax}" value="${Number(state.priceTo)||priceMax}" data-filter="priceTo" aria-label="${text('ap_price_to','Najvišja cena')}"></div><div class="ah-parts-price-range">${field('priceFrom','ap_from','Od','number')}${field('priceTo','ap_to','Do','number')}</div>${state.itemType==='tire'?`<h3>${text('ap_eu_label','EU oznaka')}</h3>${['wetGrip','fuelEfficiency'].map(key=>`<label class="ah-form-field">${text(key==='wetGrip'?'ap_wet_grip':'ap_fuel_efficiency',key==='wetGrip'?'Prijem na mokrem':'Poraba goriva')}<select data-filter="${key}">${opts(['A','B','C','D','E'],state[key],text('ah_all','Vsi'))}</select></label>`).join('')}${field('noiseTo','ap_noise','Hrup do (dB)','number')}<h3>${text('ap_properties','Lastnosti')}</h3>${flags.map(flag=>`<label class="ah-product-switch">${text(`ap_${flag}`,{snow:'Oznaka 3PMSF',xl:'Ojačana (XL)',runFlat:'Run-flat',mounting:'Montaža pri ponudniku'}[flag])}<input type="checkbox" data-flag="${flag}" ${state[flag]?'checked':''}></label>`).join('')}`:''}<button type="submit" class="ah-orange-button" data-show-products></button></form></aside><main class="ah-parts-results"><div class="ah-section-heading"><h2>${state.itemType==='tire'?text('ap_tires','Gume'):state.itemType==='part'?text('ap_parts','Deli'):text('ap_equipment','Oprema')} <small data-result-count aria-live="polite"></small></h2><div class="ah-actions"><div class="ah-segment">${[['grid','grid','ah_grid','Mreža'],['list','list','ah_list','Seznam']].map(([value,glyph,key,label])=>`<button type="button" data-product-layout="${value}" aria-pressed="${state.layout===value}">${icon(glyph)}${text(key,label)}</button>`).join('')}</div></div></div><div class="ah-parts-results-tools"><input type="search" data-products-query value="${escHtml(state.q)}" placeholder="${text('ap_search_placeholder','Išči izdelek, znamko ali OEM …')}" aria-label="${text('ap_search_products','Iskanje izdelkov')}"><select data-filter="source" aria-label="${text('ap_source','Vir')}">${opts(['all','catalog','peer'],state.source,null)}</select><select data-filter="sort" aria-label="${text('ah_sort','Razvrsti')}">${[['recommended','ap_recommended','Priporočeno'],['price-asc','ap_cheapest','Najnižja cena'],['price-desc','ap_expensive','Najvišja cena'],['newest','ap_newest','Najnovejše']].map(([value,key,label])=>`<option value="${value}" ${state.sort===value?'selected':''}>${text(key,label)}</option>`).join('')}</select></div><div class="ah-product-grid ${state.layout==='list'?'is-list':''}"></div><button type="button" class="ah-pill ah-products-more" data-products-more hidden>${text('ap_load_more','Naloži več izdelkov')}</button><p class="ah-parts-disclaimer">${text('ap_prices_note','Cene so informativne. Pred nakupom ceno, zalogo in ustreznost preverite v trgovini.')}</p></main></div></section>`;
        const brandSel=root.querySelector('[data-filter="brand"]');if(brandSel)createCustomSelect(brandSel);
        if(mobileOpen){root.querySelector('.ah-parts-filters').classList.add('is-open');root.querySelector('[data-mobile-filter]').setAttribute('aria-expanded','true');}
        root.dataset.partsMode=state.mode;
        attachTabGlider(root.querySelector('.ah-parts-modes'), { activeSelector: 'button[aria-pressed="true"]', variant: 'surface-pill', signal, persistKey: 'parts:mode' });
        attachTabGlider(root.querySelector('.ah-hero-dimensions .ah-season-segment'), { activeSelector: 'button[aria-pressed="true"]', variant: 'surface-pill', signal, persistKey: 'parts:hero-season' });
        attachTabGlider(root.querySelector('.ah-product-filter-form .ah-segment'), { activeSelector: 'button[aria-pressed="true"]', variant: 'surface-pill', signal, persistKey: 'parts:item-type' });
        attachTabGlider(root.querySelector('.ah-product-filter-form .ah-season-segment'), { activeSelector: 'button[aria-pressed="true"]', variant: 'surface-pill', signal, persistKey: 'parts:filter-season' });
        attachTabGlider(root.querySelector('.ah-parts-results .ah-segment'), { activeSelector: 'button[aria-pressed="true"]', variant: 'surface-pill', signal, persistKey: 'parts:layout' });
        paint();restoreFocus();
        syncUrl();
    }
    replaceBrokenImages(root,signal);
    root.addEventListener('click',event=>{
        const button=event.target.closest('button');if(!button)return;
        if(button.dataset.partsVehicle)selectVehicle(button.dataset.partsVehicle);
        else if(button.dataset.partsMode){state.mode=button.dataset.partsMode;if(state.mode==='plate')openAutoHubDialog({title:text('ap_by_plate','Po registrski'),body:`<p>${text('ap_plate_info','Poiščete lahko vozilo, ki je že v vaši garaži. Dostop do registra vozil ni povezan.')}</p><label class="ah-form-field">${text('ap_plate','Registrska številka')}<input name="plate" required maxlength="20"></label>`,signal,onSubmit:values=>{const value=normalText(values.get('plate')).replace(/[^a-z0-9]/g,'');const vehicle=vehicles.find(item=>normalText(item.plate).replace(/[^a-z0-9]/g,'')===value);if(!vehicle)throw new Error(text('ap_plate_missing','Vozila ni v vaši garaži.'));selectVehicle(vehicle.id);}});else{draw();if(state.mode==='dimension')root.querySelector('.ah-parts-hero [data-filter="width"]')?.focus({preventScroll:true});}}
        else if(button.dataset.season){state.season=state.season===button.dataset.season?'':button.dataset.season;if(currentVehicle())selectVehicle(state.vehicle);else{limit=9;refresh();}}
        else if(button.dataset.itemType){state.itemType=button.dataset.itemType;state.group='';state.partType='';state.condition='';state.oem='';state.brand='';limit=9;refresh();}
        else if(button.dataset.productCategory){Object.assign(state,tileFilters(tiles.find(tile=>tile[0]===button.dataset.productCategory),state.category),{brand:''});limit=9;refresh();root.querySelector('.ah-parts-results').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
        else if(button.hasAttribute('data-reset-products')){for(const field of fields)state[field]='';for(const flag of flags)state[flag]=false;state.source='all';limit=9;refresh();}
        else if(button.dataset.productLayout){state.layout=button.dataset.productLayout;localStorage.setItem(lsKey('parts_layout'),state.layout);draw();}
        else if(button.hasAttribute('data-products-more')){limit+=9;load();}
        else if(button.hasAttribute('data-find-products'))root.querySelector('.ah-parts-results').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
        else if(button.hasAttribute('data-mobile-filter')){const panel=root.querySelector('.ah-parts-filters');const open=panel.classList.toggle('is-open');button.setAttribute('aria-expanded',String(open));}
        else if(button.dataset.saveProduct){const saved=toggleProductSaved(button.dataset.saveProduct);button.classList.toggle('is-saved',saved);button.setAttribute('aria-pressed',String(saved));}
    },{signal});
    root.addEventListener('change',event=>{
        if(event.target.dataset.filter){const key=event.target.dataset.filter;state[key]=event.target.value;
            // The end of the slider means no limit.
            if(event.target.type==='range'&&(key==='priceTo'&&state[key]===event.target.max||key==='priceFrom'&&state[key]==='0'))state[key]='';
            if(key==='priceFrom'&&state.priceTo&&Number(state.priceFrom)>Number(state.priceTo))state.priceTo=state.priceFrom;if(key==='priceTo'&&state.priceFrom&&Number(state.priceTo)<Number(state.priceFrom))state.priceFrom=state.priceTo;if(key==='group')state.partType='';if(key==='category'){state.category=state.category||'avto';state.group='';state.partType='';state.vehicle='';state.width=state.aspect=state.rim=state.brand='';facets=null;getCatalogFacets(state.category).then(value=>{if(!signal.aborted&&value){facets=value;draw();}},()=>{});}if(['width','aspect','rim'].includes(key))state.vehicle='';limit=9;refresh();}
        else if(event.target.dataset.flag){state[event.target.dataset.flag]=event.target.checked;limit=9;refresh();}
    },{signal});
    let searchTimer=null;
    root.addEventListener('input',event=>{if(!event.target.matches('[data-products-query]'))return;state.q=event.target.value;limit=9;clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(signal.aborted)return;load();syncUrl();},250);},{signal});
    root.addEventListener('submit',event=>{if(!event.target.matches('.ah-product-filter-form'))return;event.preventDefault();root.querySelector('.ah-parts-filters').classList.remove('is-open');root.querySelector('[data-mobile-filter]').setAttribute('aria-expanded','false');root.querySelector('.ah-parts-results').scrollIntoView({block:'start'});},{signal});
    refresh();
}

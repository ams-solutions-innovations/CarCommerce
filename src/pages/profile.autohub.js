import { fuelLabel } from '../utils/listingUtils.js';
import { countLabel } from '../utils/countLabels.js';
import { readProfilePrefs } from '../services/profilePrefsService.js';
import { mountContactPrivacy } from '../components/contactPrivacy.js';
import { getUserListings,getListingsByIds } from '../services/listingService.js';
import { addVehicle,updateVehicle,deleteVehicle,removeFromFavourites } from '../services/garageService.js';
import { getCollections,addListingToFolder } from '../services/collectionsService.js';
import { scoreCases } from '../services/trust.js';
import { recentVehicles,historyEnabled,setHistoryEnabled,clearRecentVehicles,writeVehicleComparison,readVehicleComparison } from '../services/vehicleWorkspaceService.js';
import { supabase } from '../lib/supabase.js';
import { signInProblem } from '../lib/authErrors.js';
import { api } from '../lib/apiClient.js';
import { navigateTo,registerNavigationGuard } from '../router.js';
import { openAutoHubDialog } from '../components/autohub/dialog.js';
import { text,money,icon,escHtml,count,vehiclePrice,compactVehicleCard,emptyVehicles,vehicleHref } from '../components/autohub/vehicleUi.js';
import { seasonLabel } from '../components/autohub/partsUi.js';
import { downloadMyGdprExport, incompleteExportMessage } from '../services/privacyExportService.js';
import { isBusiness } from '../core/b2bContext.js';
import { attachTabGlider,animatePanelSwitch } from '../utils/tabGlider.js';
import { createCustomSelect } from '../utils/customSelect.js';
import { tireBrandOptionsHtml } from '../data/tireBrands.js';
import { failureText } from '../utils/errorMap.js';
import { mountSearchAlerts } from '../components/searchAlert.js';

const tabs=[['listings','tag','vp_my_listings','Moji oglasi'],['favourites','heart','vp_favourites','Priljubljeni'],['recent','clock','vp_recent','Nazadnje ogledano'],['garage','car','vp_garage','Moja garaža'],['settings','edit','vp_edit_profile','Uredi profil']];
export async function initAutoHubProfilePage(){
 if(document.getElementById('app-container')?.dataset.view!=='profile')return;
 const controller=new AbortController();const {signal}=controller;document.addEventListener('beforeRouteChange',()=>controller.abort(),{once:true,signal});
 await window.__authReady;if(signal.aborted)return;const user=window.__currentUser;if(!user){navigateTo('/prijava');return;}
 const host=document.getElementById('app-container');let dirty=false;let pending=false;
 const removeGuard=registerNavigationGuard(()=>{
  if(window.__currentUser?.id!==user.id){dirty=false;return true;}
  if(!dirty)return true;
  return new Promise(resolve=>{
   let decided=false;const modal=openAutoHubDialog({title:text('vp_unsaved','Imate neshranjene spremembe'),body:`<p>${text('vp_unsaved_copy','Če nadaljujete, se vnos izgubi.')}</p><button type="button" class="ah-orange-button" data-discard>${text('vp_discard','Zavrži spremembe')}</button>`,signal});
   modal.dialog.addEventListener('close',()=>{if(!decided)resolve(false);},{once:true});
   modal.dialog.querySelector('[data-discard]').addEventListener('click',()=>{decided=true;dirty=false;modal.close();resolve(true);});
  });
 });signal.addEventListener('abort',removeGuard,{once:true});
 let tab=new URLSearchParams(location.search).get('tab')||(decodeURIComponent(location.pathname)==='/garaža'?'garage':'listings');if(!tabs.some(item=>item[0]===tab))tab='listings';
 let prefs={};let own=[];let saved=[];let folders=[];let error='';let listingFilter='all';let favouriteFilter='all';let tireTab='summer';let selected=new Set();let editorId=null;let editorOpen=false;
 host.innerHTML=`<div class="ah-container ah-workspace" role="status">${text('ah_loading','Nalaganje …')}</div>`;
 const loaded=await Promise.allSettled([readProfilePrefs(user.id),getUserListings(user.id),getCollections(user.id)]);if(signal.aborted)return;
 if(loaded[0].status==='fulfilled')prefs=loaded[0].value;else error=text('vp_profile_failed','Profila ni mogoče naložiti. Poskusite znova.');
 if(loaded[1].status==='fulfilled')own=loaded[1].value;else error=text('vp_listings_failed','Vaših oglasov ni mogoče naložiti.');
 if(loaded[2].status==='fulfilled')folders=loaded[2].value.folders;
 const favourites=prefs.favourites||[];const fresh=await getListingsByIds(favourites.map(item=>item.listingId)).catch(()=>new Map());
 saved=favourites.map(item=>{const car=fresh.get(String(item.listingId));return car?{...car,savedAt:item.savedAt,savedPrice:item.priceEur}:{...item,id:item.listingId,unrefreshed:true};});if(signal.aborted)return;
 function resolveInitialTireTab(car){const cur=car?.tires?.currentSeason;if(cur==='zimske')return 'winter';if(cur==='celoletne')return 'allSeason';if(cur==='letne')return 'summer';if(car?.tires?.winter?.width&&!car?.tires?.summer?.width)return 'winter';if(car?.tires?.allSeason?.width&&!car?.tires?.summer?.width)return 'allSeason';return 'summer';}
 if(tab==='garage'&&Array.isArray(prefs.vehicles)&&prefs.vehicles.length){editorId=prefs.vehicles[0].id;editorOpen=true;tireTab=resolveInitialTireTab(prefs.vehicles[0]);}
 function vehicles(){return Array.isArray(prefs.vehicles)?prefs.vehicles:[];}
 function updateUrl(){const params=new URLSearchParams(location.search);params.set('tab',tab);history.replaceState(history.state,'',`${location.pathname}?${params}`);}
 function chooseTab(value){if(!tabs.some(item=>item[0]===value))return;const changed=tab!==value;tab=value;selected.clear();dirty=false;draw({animate:changed});updateUrl();}
 function confirmLeave(action){if(!dirty){action();return;}const modal=openAutoHubDialog({title:text('vp_unsaved','Imate neshranjene spremembe'),body:`<p>${text('vp_unsaved_copy','Če nadaljujete, se vnos izgubi.')}</p><button type="button" class="ah-orange-button" data-discard>${text('vp_discard','Zavrži spremembe')}</button>`,signal});modal.dialog.querySelector('[data-discard]').addEventListener('click',()=>{dirty=false;modal.close();action();});}
 const field=(name,label,value='',type='text',required=false,extra='')=>`<label class="ah-form-field">${label}<input name="${name}" type="${type}" value="${escHtml(value??'')}" ${required?'required':''} ${extra}></label>`;
 const tireChipText=tire=>(tire?.width&&(tire?.profile??tire?.aspect)&&tire?.rim)?`${tire.width}/${tire.profile??tire.aspect} R${tire.rim}`:(tire?.width?`${tire.width} mm`:text('vp_tire_not_set','Ni dimenzije'));
 const tireChipShort=tire=>(tire?.width&&(tire?.profile??tire?.aspect)&&tire?.rim)?`${tire.width}/${tire.profile??tire.aspect} R${tire.rim}`:'';
 function garageEditor(){const car=vehicles().find(item=>item.id===editorId)||{};const vinLen=String(car.vin||'').length;const seasons=[['summer','letne','sun'],['winter','zimske','snow'],['allSeason','celoletne','sun']];if(!seasons.some(s=>s[0]===tireTab))tireTab='summer';return `<form class="ah-garage-editor" data-garage-form>
  <div class="ah-garage-editor-head">
   <span class="ah-garage-editor-icon">${icon(editorId?'edit':'car')}</span>
   <div><h2>${editorId?text('vp_edit_vehicle','Uredi vozilo'):text('profile_new_vehicle','Novo vozilo')}</h2><p>${text('vp_garage_form_sub','Shranite podatke za hitro iskanje pnevmatik, oceno vrednosti in opomnike.')}</p></div>
   <button type="button" class="ah-icon-button" data-cancel-editor aria-label="${text('close','Zapri')}">${icon('close')}</button>
  </div>
  <datalist id="ah-garage-makes">${['Volkswagen','Audi','BMW','Mercedes-Benz','Škoda','Renault','Toyota','Peugeot','Opel','Hyundai','Kia','Ford','Volvo','Tesla','Mazda','Nissan','Citroën','Dacia','Seat','Cupra','Fiat','Honda','Suzuki'].map(m=>`<option value="${m}">`).join('')}</datalist>
  <datalist id="ah-garage-fuels">${['Bencin','Dizel','Hibrid','Plug-in hibrid','Elektrika','LPG / Plin'].map(f=>`<option value="${f}">`).join('')}</datalist>
  <section class="ah-garage-section">
   <h3 class="ah-garage-section-title">${icon('car')}${text('vp_basic_vehicle_data','Osnovni podatki')}</h3>
   <div class="ah-editor-grid ah-editor-grid--3">
    ${field('make',text('profile_make_label','Znamka'),car.make,'text',true,'maxlength="80" list="ah-garage-makes" placeholder="npr. Volkswagen"')}
    ${field('model',text('profile_model_label','Model'),car.model,'text',true,'maxlength="100" placeholder="npr. Golf"')}
    ${field('year',text('profile_year_label','Letnik'),car.year,'number',true,`min="1950" max="${new Date().getFullYear()+1}" placeholder="npr. 2021"`)}
   </div>
   <div class="ah-editor-grid">
    ${field('fuel',text('profile_fuel_label','Gorivo'),car.fuel,'text',false,'maxlength="50" list="ah-garage-fuels" placeholder="Bencin, Dizel, Hibrid…"')}
    ${field('nickname',text('profile_nickname_label','Vzdevek / Ime'),car.nickname,'text',false,'maxlength="80" placeholder="npr. Družinski avto"')}
   </div>
  </section>
  <section class="ah-garage-section">
   <h3 class="ah-garage-section-title">${icon('book')}${text('vp_id_and_service','Identifikacija in vzdrževanje')}</h3>
   <div class="ah-editor-grid">
    ${field('plate',text('profile_plate_label','Registrska številka'),car.plate,'text',false,'maxlength="20" class="ah-input-mono" placeholder="npr. LJ AB-123"')}
    <label class="ah-form-field">${text('profile_mileage_label','Prevoženi km')}<span class="ah-garage-unit-wrap"><input name="mileageKm" type="number" value="${escHtml(car.mileageKm??'')}" min="0" max="2000000" placeholder="npr. 112000"><span>km</span></span></label>
    <label class="ah-form-field is-span-full"><span class="ah-garage-field-top"><span>VIN</span><span class="ah-garage-counter ${vinLen===17?'is-complete':''}" data-vin-count>${vinLen} / 17</span></span><input name="vin" type="text" value="${escHtml(car.vin??'')}" minlength="17" maxlength="17" pattern="[A-HJ-NPR-Za-hj-npr-z0-9]{17}" class="ah-input-mono" placeholder="npr. WVWZZZCDZNW000001"></label>
    ${field('registeredUntil',text('vp_registered_until','Registracija velja do'),car.registeredUntil,'date')}
    <label class="ah-form-field">${text('vp_service_due','Servis pri kilometrih')}<span class="ah-garage-unit-wrap"><input name="serviceDueKm" type="number" value="${escHtml(car.serviceDueKm??'')}" min="0" placeholder="npr. 135000"><span>km</span></span></label>
   </div>
  </section>
  <section class="ah-garage-section">
   <div class="ah-garage-section-head">
    <h3 class="ah-garage-section-title">${icon('settings')}${text('vp_tires_section','Pnevmatike')}</h3>
    <label class="ah-garage-season-inline"><span>${text('profile_current_tire_type','Trenutno na vozilu')}:</span><select name="currentSeason" data-no-custom="true"><option value="" ${!car.tires?.currentSeason?'selected':''}>${text('vp_choose_season','Izberi sezono')}</option>${['letne','zimske','celoletne'].map(value=>`<option value="${value}" ${car.tires?.currentSeason===value?'selected':''}>${seasonLabel(value)}</option>`).join('')}</select></label>
   </div>
   <div class="ah-garage-tire-tabs" role="tablist" aria-label="${text('vp_tires_section','Pnevmatike')}">
    ${seasons.map(([key,season,glyph])=>{const badge=tireChipShort(car.tires?.[key]);return `<button type="button" role="tab" data-tire-tab="${key}" aria-pressed="${tireTab===key}">${icon(glyph)}<span>${seasonLabel(season)}</span><span class="ah-tire-tab-badge" data-tire-tab-badge="${key}">${escHtml(badge)}</span></button>`;}).join('')}
   </div>
   <div class="ah-garage-tires-stack">
    ${seasons.map(([key,season,glyph])=>{const tire=car.tires?.[key]||{};return `<fieldset class="ah-garage-tire-fields" data-tire-group="${key}" ${tireTab===key?'':'hidden'}>
     <div class="ah-garage-tire-head">
      <span class="ah-garage-tire-head-title">${icon(glyph)}${seasonLabel(season)}</span>
      <div class="ah-garage-tire-head-actions">
       ${key!=='summer'?`<button type="button" class="ah-tire-copy-btn" data-copy-tires="${key}">${text('vp_copy_summer','Kopiraj iz letnih')}</button>`:''}
       <span class="ah-tire-dim-chip ${tire?.width&&tire?.rim?'is-set':''}" data-tire-chip="${key}">${escHtml(tireChipText(tire))}</span>
      </div>
     </div>
     <div class="ah-tire-dim-block">
      <div class="ah-tire-dim-labels">
       <span>${text('profile_tire_width','Širina')}</span>
       <span>${text('profile_tire_profile','Profil')}</span>
       <span>${text('profile_tire_rim','Platišče (R)')}</span>
      </div>
      <div class="ah-tire-dim-bar">
       <input name="${key}_width" type="number" value="${escHtml(tire.width??'')}" min="100" max="400" placeholder="225" aria-label="${seasonLabel(season)} ${text('profile_tire_width','Širina')}">
       <span aria-hidden="true">/</span>
       <input name="${key}_profile" type="number" value="${escHtml(tire.profile??tire.aspect??'')}" min="15" max="100" placeholder="65" aria-label="${seasonLabel(season)} ${text('profile_tire_profile','Profil')}">
       <span aria-hidden="true">R</span>
       <input name="${key}_rim" type="number" value="${escHtml(tire.rim??'')}" min="10" max="30" step="0.5" placeholder="17" aria-label="${seasonLabel(season)} ${text('profile_tire_rim','Platišče')}">
      </div>
     </div>
     <div class="ah-garage-tire-spec">
      <div class="ah-form-field ah-tire-brand-field">
       <label for="ah-tire-brand-${key}">${text('profile_tire_brand','Znamka')}</label>
       <select id="ah-tire-brand-${key}" name="${key}_brand" data-type="brand" data-tire-brand-select data-sheet-title="${text('profile_tire_brand','Znamka pnevmatike')}">${tireBrandOptionsHtml(tire.brand||'',text('select_brand','Izberi znamko'),text('ah_popular_brands','Priljubljene znamke'))}</select>
      </div>
      ${field(`${key}_loadIndex`,text('vp_load_index_short','Nosilnost'),tire.loadIndex,'number',false,'min="50" max="150" placeholder="94"')}
      <label class="ah-form-field">${text('vp_speed_index_short','Hitrostni')}<select name="${key}_speedRating" data-no-custom="true"><option value="">—</option>${['F','G','J','K','L','M','N','P','Q','R','S','T','U','H','V','W','Y'].map(value=>`<option ${tire.speedRating===value?'selected':''}>${value}</option>`).join('')}</select></label>
      <div class="ah-form-field ah-garage-xl-field">
       <span>${text('vp_xl_label','Ojačana')}</span>
       <label class="ah-garage-xl-check"><input type="checkbox" name="${key}_xl" ${tire.xl?'checked':''}>XL</label>
      </div>
     </div>
    </fieldset>`;}).join('')}
   </div>
  </section>
  <p class="ah-parts-disclaimer">${text('vp_tire_data','Vnesite zahtevano specifikacijo iz dokumentacije vozila. Dimenzija sama ne potrjuje ustreznosti pnevmatike.')}</p>
  <p role="alert" data-form-error hidden></p>
  <div class="ah-garage-editor-footer">
   <button type="button" class="ah-pill" data-cancel-editor>${text('cancel','Prekliči')}</button>
   <button class="ah-blue-button" type="submit">${icon('check')}${text('profile_save_vehicle','Shrani vozilo')}</button>
  </div>
 </form>`;}
 function garageContent(){const list=vehicles();const collapsedEmpty=!list.length&&!editorOpen;const addingFirst=!list.length&&editorOpen;const emptyBenefits=`<section class="ah-garage-benefits"><h3>${text('vp_garage_benefits_title','Kaj pridobite v garaži?')}</h3><div class="ah-garage-benefits-list"><div class="ah-garage-benefit">${icon('settings')}<div><strong>${text('vp_benefit_tires_t','Hiter izbor pnevmatik')}</strong><small>${text('vp_benefit_tires_d','Dimenzije se z enim klikom prenesejo v katalog gum in platišč.')}</small></div></div><div class="ah-garage-benefit">${icon('chart')}<div><strong>${text('vp_benefit_val_t','Ocena tržne vrednosti')}</strong><small>${text('vp_benefit_val_d','Primerjava vašega vozila z aktualno ponudbo na {brand}.')}</small></div></div><div class="ah-garage-benefit">${icon('calendar')}<div><strong>${text('vp_benefit_rem_t','Opomniki za servis in tehničnega')}</strong><small>${text('vp_benefit_rem_d','Pregled datuma registracije in prihodnjega servisa na enem mestu.')}</small></div></div></div></section>`;return `<div class="ah-garage-layout ${collapsedEmpty?'is-empty-collapsed':''} ${addingFirst?'is-adding-first':''}"><div>${!addingFirst?`<div class="ah-section-heading"><h2>${text('vp_my_vehicles','Moja vozila')} <small>${list.length}</small></h2><div class="ah-actions"><a class="ah-pill" href="/nastavitve-tco">${text('vp_cost_settings','Nastavitve stroškov')}</a>${list.length||!editorOpen?`<button class="ah-blue-button" data-new-vehicle>${icon('plus')}${text('vp_add_vehicle','Dodaj vozilo')}</button>`:''}</div></div>`:''}<div class="ah-garage-vehicle-list">${list.length?list.map(car=>`<article class="ah-garage-vehicle ${editorId===car.id?'is-selected':''}" data-garage-id="${escHtml(car.id)}"><div class="ah-garage-vehicle-heading"><span class="ah-garage-car-icon">${icon('car')}</span><div><h3>${escHtml(car.nickname||`${car.make} ${car.model}`)}</h3><p>${escHtml(`${car.make} ${car.model} · ${car.year||''} · ${fuelLabel(car.fuel)}`)}</p></div>${car.plate?`<span class="ah-plate">${escHtml(car.plate)}</span>`:''}<button class="ah-pill" data-edit-vehicle="${escHtml(car.id)}">${icon('edit')}${text('edit','Uredi')}</button><button class="ah-icon-button" aria-label="${text('vp_delete_vehicle','Izbriši vozilo')}" data-delete-vehicle="${escHtml(car.id)}">${icon('trash')}</button></div><div class="ah-garage-metrics"><div><small>${text('vp_mileage','Prevoženo')}</small><strong>${car.mileageKm!=null?`${count(car.mileageKm)} km`:'—'}</strong></div><div><small>${text('vp_estimated_value','Ocenjena vrednost')}</small><strong>${car.valuation?.price?money(car.valuation.price):'—'}</strong><a href="/oceni-vrednost?vehicle=${encodeURIComponent(car.id)}">${text('vp_evaluate','Oceni vrednost')}</a></div><div><small>${text('vp_ownership_cost','Stroški lastništva')}</small><strong>${car.tcoMonthly?`${money(car.tcoMonthly)} / ${text('vp_month','mesec')}`:'—'}</strong><a href="/nastavitve-tco">${text('vp_cost_settings','Nastavitve stroškov')}</a></div><div><small>${text('vp_on_vehicle','Na vozilu')}</small><strong>${seasonLabel(car.tires?.currentSeason)||'—'}</strong></div></div><div class="ah-garage-tire-cards">${[['winter','zimske'],['summer','letne'],['allSeason','celoletne']].filter(([key])=>key!=='allSeason'||car.tires?.allSeason).map(([key,season])=>{const tire=car.tires?.[key];return `<a href="/gume-in-deli?vehicle=${encodeURIComponent(car.id)}&season=${season}&width=${encodeURIComponent(tire?.width||'')}&aspect=${encodeURIComponent(tire?.profile||tire?.aspect||'')}&rim=${encodeURIComponent(tire?.rim||'')}" class="${car.tires?.currentSeason===season?'is-current':''}">${icon(season==='zimske'?'snow':'sun')}<span><strong>${seasonLabel(season)}${tire?.width?` · ${escHtml(`${tire.width}/${tire.profile||tire.aspect||'—'} R${tire.rim||'—'}`)}`:''}</strong><small>${escHtml(tire?.brand||text('vp_no_tire_data','Ni vnesenih gum'))}</small></span></a>`;}).join('')}</div><div class="ah-garage-reminders">${car.registeredUntil?`<span class="ah-tag">${text('vp_registration','Registracija')}: ${escHtml(car.registeredUntil)}</span>`:''}${car.serviceDueKm?`<span class="ah-tag">${text('vp_service_due','Servis pri kilometrih')}: ${count(car.serviceDueKm)} km</span>`:''}<a class="ah-blue-button" href="/avtohise?type=service&booking=1">${text('vp_find_service','Poišči servis')}</a></div></article>`).join(''):(editorOpen?emptyBenefits:`<div class="ah-vehicle-empty">${icon('car')}<h3>${text('vp_first_vehicle','Dodajte prvo vozilo')}</h3><p>${text('vp_garage_empty_copy','Shranite vozilo in njegove pnevmatike za hitrejše iskanje.')}</p><button class="ah-blue-button" type="button" data-new-vehicle>${icon('plus')}${text('vp_add_vehicle','Dodaj vozilo')}</button></div>`)}</div><div class="ah-profile-info">${icon('book')}<div><h3>${text('vp_service_book','Servisna knjižica')}</h3><p>${text('vp_service_book_copy','Za vnos v obstoječo servisno knjižico uporabite VIN vozila.')}</p><a class="ah-pill" href="/servis/vnos">${text('vp_add_service','Dodaj vnos')}</a></div></div><div class="ah-profile-info">${icon('scale')}<div><h3>${text('vp_cost_settings','Nastavitve stroškov')}</h3><p>${text('vp_cost_copy','Ohranjen je obstoječi izračun stroškov pri oglasih.')}</p><a class="ah-pill" href="/nastavitve-tco">${text('vp_edit_settings','Uredi nastavitve')}</a></div></div></div>${editorOpen?`<aside>${garageEditor()}</aside>`:(list.length?`<aside><div class="ah-garage-editor ah-vehicle-empty">${icon('edit')}<h2>${text('vp_choose_vehicle','Izberite vozilo za urejanje')}</h2><button class="ah-blue-button" data-new-vehicle>${text('vp_add_vehicle','Dodaj vozilo')}</button></div></aside>`:'')}</div>`;}
 function settingsContent(){const meta=user.user_metadata||{};return `<div class="ah-profile-settings-layout"><nav>${[['personal','vp_personal','Osebni podatki'],['security','vp_security','Varnost'],['history','vp_history','Zgodovina ogledov'],['privacy','vp_privacy','Zasebnost in podatki']].map(([id,key,label])=>`<button type="button" class="ah-settings-jump" data-scroll-section="vp-${id}">${text(key,label)}</button>`).join('')}</nav><div><form class="ah-profile-settings-card" data-personal-form id="vp-personal"><h2>${text('vp_personal','Osebni podatki')}</h2><div class="ah-editor-grid">${field('display_name',text('vp_full_name','Polno ime'),meta.display_name||meta.full_name,'text',true,'maxlength="100"')}${field('region',text('vp_region','Regija'),meta.region,'text',false,'maxlength="80"')}${field('phone',text('profile_phone','Telefon'),meta.phone,'tel',false,'maxlength="30"')}</div><p>${escHtml(user.email)}</p><p role="alert" data-form-error hidden></p><button class="ah-blue-button" type="submit">${text('vp_save_changes','Shrani spremembe')}</button></form><section class="ah-profile-settings-card" id="vp-security"><h2>${text('vp_security','Varnost')}</h2><div class="ah-actions"><button class="ah-pill" data-change-email>${text('vp_change_email','Spremeni e-pošto')}</button><button class="ah-pill" data-change-password>${text('vp_change_password','Spremeni geslo')}</button></div><p>${text('vp_security_copy','Spremembe potrdi obstoječa prijavna storitev. Varnostnih nastavitev ne prikazujemo kot potrjenih brez njenega odgovora.')}</p></section><section class="ah-profile-settings-card" id="vp-history"><h2>${text('vp_history','Zgodovina ogledov')}</h2><label class="ah-product-switch">${text('vp_record_history','Beleži ogledane oglase')}<input type="checkbox" data-history-toggle ${historyEnabled()?'checked':''}></label><p>${text('vp_history_local','Ogledi se hranijo 30 dni v tem brskalniku, ločeno za prijavljenega uporabnika.')}</p><button class="ah-pill" data-clear-history>${text('vp_clear_history','Počisti zgodovino')}</button></section><section class="ah-profile-settings-card" id="vp-privacy"><h2>${text('vp_privacy','Zasebnost in podatki')}</h2><p>${text('vp_privacy_account_actions','Prenesite svoje podatke, prilagodite nastavitve piškotkov ali zahtevajte izbris računa.')}</p><div class="ah-actions"><button type="button" class="ah-pill" data-delete-account>Izbriši račun</button><button type="button" class="ah-pill" data-gdpr-export>${text('vp_export_data','Prenesi moje podatke (JSON)')}</button><button type="button" class="ah-pill" data-open-cookie-settings>${text('footer_cookie_settings','Nastavitve piškotkov')}</button><a class="ah-pill" href="/zasebnost">${text('vp_privacy','Zasebnost in podatki')}</a><a class="ah-pill" href="/piskotki">${text('footer_cookies','Politika piškotkov')}</a><a class="ah-pill" href="/kontakt">${text('nav_contact','Kontakt')}</a></div></section></div></div>`;}
 const bizUser=()=>isBusiness()||prefs?.sellerType==='business'||window.__currentUserProfile?.sellerType==='business';
 const initMeta=user.user_metadata||{};
 const initName=initMeta.display_name||initMeta.full_name||user.email;
 host.innerHTML=`<section class="ah-container ah-profile-page"><header class="ah-profile-header"><div class="ah-profile-identity"><span class="ah-profile-avatar">${initMeta.avatar_url?`<img src="${escHtml(initMeta.avatar_url)}" alt="">`:escHtml(initName[0]?.toUpperCase()||'U')}</span><div><h1 data-profile-name>${escHtml(initName)}</h1><div class="ah-profile-meta" data-profile-meta></div></div><div class="ah-actions">${bizUser()?`<a class="ah-blue-button" href="/b2b">${icon('building')}${text('b2b_portal','B2B portal')}</a>`:''}<a class="ah-pill" href="/mape">${icon('folder')}${text('ah_my_folders','Moje mape')}</a><a class="ah-pill" href="/oglasne-deske">${icon('board')}${text('ah_boards','Oglasne deske')}</a><a class="ah-pill" href="/dashboard?view=personal">${icon('grid')}${text('vp_dashboard','Nadzorna plošča')}</a><a class="ah-orange-button" href="/novi-oglas">${icon('plus')}${text('nav_post_ad','Objavi oglas')}</a></div></div><nav class="ah-profile-tabs" aria-label="${text('vp_profile_tabs','Razdelki profila')}">${tabs.map(([value,glyph,key,label])=>`<button type="button" data-profile-tab="${value}" aria-pressed="${tab===value}">${icon(glyph)}${text(key,label)}${['listings','favourites','garage'].includes(value)?`<span data-tab-count="${value}">0</span>`:''}</button>`).join('')}</nav></header><p class="ah-inline-error" data-profile-error role="alert" hidden></p><p class="ah-profile-status" role="status" data-profile-status></p><div class="ah-profile-stage" data-profile-stage></div></section>`;
 const profileTabNav=host.querySelector('.ah-profile-tabs');
 const profileStage=host.querySelector('[data-profile-stage]');
 const profileGlider=attachTabGlider(profileTabNav,{activeSelector:'[data-profile-tab][aria-pressed="true"]',variant:'underline',signal});
 let filterGlider=null;
 let tireGlider=null;
 let filterGliderController=null;

 function updateTireBadges(gForm,key){
  if(!gForm||!key)return;
  const w=gForm.querySelector(`[name="${key}_width"]`)?.value,p=gForm.querySelector(`[name="${key}_profile"]`)?.value,r=gForm.querySelector(`[name="${key}_rim"]`)?.value;
  const chip=gForm.querySelector(`[data-tire-chip="${key}"]`);
  if(chip){chip.textContent=tireChipText({width:w,profile:p,rim:r});chip.classList.toggle('is-set',Boolean(w&&r));}
  const tabBadge=gForm.querySelector(`[data-tire-tab-badge="${key}"]`);
  if(tabBadge){tabBadge.textContent=tireChipShort({width:w,profile:p,rim:r});}
 }

 function ownListingsHtml(){
  const rows=own.filter(car=>listingFilter==='all'||listingFilter==='auction'?listingFilter==='all'||car.entryType==='auction':car.status===listingFilter);
  return `<div class="ah-profile-listing-grid">${rows.map(car=>compactVehicleCard(car,{actions:`<a class="ah-pill" href="/dashboard?view=personal">${icon('edit')}${text('vp_manage_listing','Upravljaj oglas')}</a><a class="ah-pill" href="${vehicleHref(car)}">${text('vp_view_listing','Poglej oglas')}</a>`})).join('')}<a class="ah-profile-add-listing" href="/novi-oglas">${icon('plus')}<h3>${text('vp_post_new','Objavite nov oglas')}</h3><p>${text('vp_post_copy','Čarovnik vas vodi od kategorije do objave.')}</p><span class="ah-orange-button">${text('vp_add_listing','Dodaj oglas')}</span></a></div>${!own.length?emptyVehicles(text('vp_no_own','Še niste objavili oglasa'),text('vp_post_copy','Čarovnik vas vodi od kategorije do objave.'),'/novi-oglas',text('vp_post_first','Objavi prvi oglas')):''}`;
 }

 function favouriteListingsHtml(rows){
  return `${rows.length?`<div class="ah-profile-listing-grid">${rows.map(car=>compactVehicleCard(car,{selected:selected.has(car.id),actions:`<label class="ah-filter-check"><input type="checkbox" data-select-vehicle="${escHtml(car.id)}" ${selected.has(car.id)?'checked':''}>${text('vp_select','Izberi')}</label>${tab==='favourites'?`<button class="ah-text-button" data-remove-favourite="${escHtml(car.id)}">${text('remove','Odstrani')}</button>`:`<small>${escHtml(new Date(car.viewedAt).toLocaleString(document.documentElement.lang))}</small>`}${car.unrefreshed?`<small>${text('vp_not_refreshed','Shranjeni podatki; osvežitev ni uspela.')}</small>`:''}`})).join('')}</div>`:emptyVehicles(text(tab==='recent'?'vp_history_empty':'vp_favourites_empty',tab==='recent'?'Zgodovina je prazna':'Še nimate priljubljenih oglasov'),text('vp_saved_empty_copy','Odprite oglase in shranite tiste, ki vas zanimajo.'))}${selected.size?`<div class="ah-profile-selection-bar"><strong>${selected.size} ${text('vp_selected','izbranih')}</strong><button class="ah-blue-button" data-compare-selected>${icon('scale')}${text('compare_btn','Primerjaj')}</button>${tab==='favourites'?`<button class="ah-pill" data-move-selected>${text('vp_move_folder','Premakni v mapo')}</button>`:''}</div>`:''}`;
 }

 function syncFilterSegment(){
  filterGliderController?.abort();
  filterGliderController=new AbortController();
  signal.addEventListener('abort',()=>filterGliderController?.abort(),{once:true});
  const seg=profileStage.querySelector('.ah-profile-toolbar .ah-segment');
  filterGlider=seg?attachTabGlider(seg,{activeSelector:'button[aria-pressed="true"]',variant:'blue-pill',signal:filterGliderController.signal}):null;
  const tNav=profileStage.querySelector('.ah-garage-tire-tabs');
  tireGlider=tNav?attachTabGlider(tNav,{activeSelector:'[data-tire-tab][aria-pressed="true"]',variant:'blue-pill',signal:filterGliderController.signal}):null;
 }

 function draw({animate=false,filterOnly=false}={}){if(signal.aborted)return;const meta=user.user_metadata||{};const name=meta.display_name||meta.full_name||user.email;const recent=recentVehicles();let body='';
  const nameEl=host.querySelector('[data-profile-name]');if(nameEl)nameEl.textContent=name;
  const metaEl=host.querySelector('[data-profile-meta]');if(metaEl)metaEl.innerHTML=`${user.email_confirmed_at?`<span class="ah-tag">${icon('check')}${text('vp_email_verified','E-pošta potrjena')}</span>`:''}${meta.region?`<span>${icon('pin')}${escHtml(meta.region)}</span>`:''}${user.created_at?`<span>${icon('calendar')}${text('vp_member_since','Član od')} ${escHtml(new Date(user.created_at).toLocaleDateString(document.documentElement.lang,{month:'long',year:'numeric'}))}</span>`:''}`;
  const errEl=host.querySelector('[data-profile-error]');if(errEl){errEl.innerHTML=error||'';errEl.hidden=!error;}
  profileTabNav.querySelectorAll('[data-profile-tab]').forEach(btn=>{btn.setAttribute('aria-pressed',String(btn.dataset.profileTab===tab));});
  const counts={listings:own.length,favourites:saved.length,garage:vehicles().length};
  Object.entries(counts).forEach(([k,v])=>{const el=profileTabNav.querySelector(`[data-tab-count="${k}"]`);if(el)el.textContent=String(v);});
  profileGlider.sync({scroll:animate});

  if(filterOnly&&tab==='listings'){
   const seg=profileStage.querySelector('.ah-profile-toolbar .ah-segment');
   const listStage=profileStage.querySelector('[data-profile-list-stage]');
   if(seg&&listStage){
    seg.querySelectorAll('[data-own-filter]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.ownFilter===listingFilter)));
    filterGlider?.sync({scroll:true});
    listStage.innerHTML=ownListingsHtml();
    animatePanelSwitch(listStage);
    return;
   }
  }
  if(filterOnly&&tab==='favourites'){
   const seg=profileStage.querySelector('.ah-profile-toolbar .ah-segment');
   const listStage=profileStage.querySelector('[data-profile-list-stage]');
   const countEl=profileStage.querySelector('[data-fav-count]');
   if(seg&&listStage){
    const rows=saved.filter(car=>favouriteFilter==='all'||(favouriteFilter==='sold'?car.status==='sold':car.savedPrice>0&&vehiclePrice(car)!=null&&vehiclePrice(car)<car.savedPrice));
    seg.querySelectorAll('[data-favourite-filter]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.favouriteFilter===favouriteFilter)));
    if(countEl)countEl.textContent=countLabel(rows.length, 'listings');
    filterGlider?.sync({scroll:true});
    listStage.innerHTML=favouriteListingsHtml(rows);
    animatePanelSwitch(listStage);
    return;
   }
  }

  if(tab==='garage')body=garageContent();else if(tab==='settings')body=settingsContent();else if(tab==='listings'){body=`<div class="ah-profile-toolbar"><div class="ah-segment">${[['all','vp_all','Vsi'],['active','vp_active','Aktivni'],['auction','vp_auction','Dražbe'],['draft','vp_draft','Osnutki'],['sold','vp_sold','Prodani']].map(([value,key,label])=>`<button type="button" data-own-filter="${value}" aria-pressed="${listingFilter===value}">${text(key,label)}</button>`).join('')}</div><a class="ah-pill" href="/dashboard?view=personal">${text('vp_dashboard','Nadzorna plošča')}</a></div><div data-profile-list-stage>${ownListingsHtml()}</div>`;}
  else {const rows=tab==='recent'?recent:saved.filter(car=>favouriteFilter==='all'||(favouriteFilter==='sold'?car.status==='sold':car.savedPrice>0&&vehiclePrice(car)!=null&&vehiclePrice(car)<car.savedPrice));body=`<div class="ah-profile-toolbar"><h2 data-fav-count>${countLabel(rows.length, 'listings')}</h2>${tab==='favourites'?`<div class="ah-segment">${[['all','Vsi'],['drops','Padle cene'],['sold','Prodani']].map(([value,label])=>`<button type="button" data-favourite-filter="${value}" aria-pressed="${favouriteFilter===value}">${text('ah_favourite_'+value,label)}</button>`).join('')}</div>`:''}<div class="ah-actions">${tab==='favourites'?`<a class="ah-pill" href="/mape">${icon('folder')}${text('ah_my_folders','Moje mape')}</a>`:`<label class="ah-product-switch">${text('vp_record_history','Beleži ogledane oglase')}<input type="checkbox" data-history-toggle ${historyEnabled()?'checked':''}></label><button class="ah-pill" data-clear-history>${text('vp_clear_history','Počisti zgodovino')}</button>`}</div></div><div data-profile-list-stage>${favouriteListingsHtml(rows)}</div>`;}
  if(['settings','favourites'].includes(tab)){const search=prefs.autohubOnboarding?.savedSearch;body=`<section class="ah-profile-settings-card"><h2>${text('ob_saved_preferences','Vaš izbor vozil')}</h2><div class="ah-actions">${search?`<a class="ah-blue-button" href="/oglasi?${escHtml(new URLSearchParams(search.query).toString())}">${icon('search')}${escHtml(search.name)}</a>`:''}<a class="ah-pill" href="/zacetek">${text('ob_edit_choices','Uredi izbire')}</a>${bizUser()?`<a class="ah-pill" href="/b2b">${icon('building')}${text('b2b_portal','B2B portal')}</a>`:`<a class="ah-pill" href="/poslovni-uvod">${text('bo_step','Poslovni uvod')}</a>`}</div></section>`+body;}
  profileStage.innerHTML=body;
  if(tab==='settings'){const alerts=document.createElement('div');profileStage.querySelector('.ah-profile-settings-card')?.after(alerts);void mountSearchAlerts(alerts,signal);}
  const privacy=profileStage.querySelector('#vp-privacy');
  if(privacy){
   const controls=document.createElement('div');
   privacy.querySelector('h2').after(controls);
   mountContactPrivacy(controls,user.id,updated=>{prefs=updated;});
  }
  profileStage.querySelectorAll('[data-tire-brand-select]').forEach(sel=>createCustomSelect(sel));
  syncFilterSegment();
  if(animate)animatePanelSwitch(profileStage);
 }
 host.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button||pending)return;
  if(button.dataset.scrollSection){document.getElementById(button.dataset.scrollSection)?.scrollIntoView({behavior:'smooth',block:'start'});return;}
  if(button.dataset.profileTab)confirmLeave(()=>chooseTab(button.dataset.profileTab));
  else if(button.dataset.favouriteFilter){favouriteFilter=button.dataset.favouriteFilter;draw({filterOnly:true});}
  else if(button.dataset.ownFilter){listingFilter=button.dataset.ownFilter;draw({filterOnly:true});}
  else if(button.hasAttribute('data-new-vehicle'))confirmLeave(()=>{editorId=null;editorOpen=true;tireTab='summer';draw();const gf=host.querySelector('[data-garage-form]');animatePanelSwitch(gf);gf?.scrollIntoView({behavior:'smooth',block:'nearest'});});
  else if(button.dataset.editVehicle)confirmLeave(()=>{editorId=button.dataset.editVehicle;editorOpen=true;tireTab=resolveInitialTireTab(vehicles().find(v=>v.id===editorId));draw();const gf=host.querySelector('[data-garage-form]');animatePanelSwitch(gf);gf?.scrollIntoView({behavior:'smooth',block:'nearest'});});
  else if(button.hasAttribute('data-cancel-editor')){confirmLeave(()=>{editorOpen=false;editorId=null;draw();});}
  else if(button.dataset.tireTab){
   tireTab=button.dataset.tireTab;
   const form=button.closest('[data-garage-form]');
   if(form){
    form.querySelectorAll('[data-tire-tab]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.tireTab===tireTab)));
    form.querySelectorAll('[data-tire-group]').forEach(fs=>{fs.hidden=fs.dataset.tireGroup!==tireTab;});
    tireGlider?.sync({scroll:true});
    animatePanelSwitch(form.querySelector(`[data-tire-group="${tireTab}"]`));
   }
  }
  else if(button.dataset.copyTires){const form=button.closest('[data-garage-form]');const target=button.dataset.copyTires;if(form&&target){for(const part of ['width','profile','rim','brand','loadIndex','speedRating']){const src=form.querySelector(`[name="summer_${part}"]`),dst=form.querySelector(`[name="${target}_${part}"]`);if(src&&dst){dst.value=src.value;dst._syncCustomSelect?.();}}const srcXl=form.querySelector('[name="summer_xl"]'),dstXl=form.querySelector(`[name="${target}_xl"]`);if(srcXl&&dstXl)dstXl.checked=srcXl.checked;updateTireBadges(form,target);tireGlider?.sync();dirty=true;}}
  else if(button.dataset.deleteVehicle){const car=vehicles().find(item=>item.id===button.dataset.deleteVehicle);openAutoHubDialog({title:text('vp_delete_vehicle','Izbriši vozilo'),body:`<p>${escHtml(car.nickname||`${car.make} ${car.model}`)}</p><p>${text('vp_delete_vehicle_copy','Izbriše vozilo in njegove vnesene gume. Oglasov in rezervacij ne spremeni.')}</p>`,submitLabel:text('vp_delete_vehicle','Izbriši vozilo'),signal,onSubmit:async()=>{await deleteVehicle(user.id,car.id);prefs=await readProfilePrefs(user.id);if(editorId===car.id){editorId=null;editorOpen=false;dirty=false;}draw();}});}
  else if(button.dataset.removeFavourite){pending=true;button.disabled=true;try{await removeFromFavourites(user.id,button.dataset.removeFavourite);saved=saved.filter(car=>car.id!==button.dataset.removeFavourite);selected.delete(button.dataset.removeFavourite);draw();}catch(failure){error=escHtml(failureText(failure));draw();}finally{pending=false;}}
  else if(button.hasAttribute('data-clear-history'))openAutoHubDialog({title:text('vp_clear_history','Počisti zgodovino'),body:`<p>${text('vp_clear_history_copy','Odstrani oglede tega uporabnika iz tega brskalnika. Priljubljeni ostanejo shranjeni.')}</p>`,submitLabel:text('vp_clear_history','Počisti zgodovino'),signal,onSubmit:()=>{clearRecentVehicles();selected.clear();draw();}});
  else if(button.hasAttribute('data-delete-account')){openAutoHubDialog({title:'Izbriši račun',body:'<p>Izbris računa in oglasov je trajen. Izbris slik lahko traja nekaj minut. Za potrditev vpišite IZBRIŠI.</p><label>Potrditev <input name="confirm" autocomplete="off" required></label>',submitLabel:'Trajno izbriši račun',signal,onSubmit:async values=>{if(values.get('confirm')!=='IZBRIŠI')throw new Error('Vpišite IZBRIŠI za potrditev.');await api.del('/api/account');await supabase.auth.signOut({scope:'local'});dirty=false;await navigateTo('/');}});}
  else if(button.hasAttribute('data-gdpr-export')){pending=true;button.disabled=true;try{const result=await downloadMyGdprExport(user);let status=host.querySelector('[data-export-status]');if(!status){status=document.createElement('p');status.dataset.exportStatus='';status.setAttribute('role','status');button.closest('#vp-privacy')?.append(status);}status.textContent=result.exportStatus.complete?'Izvoz je pripravljen.':incompleteExportMessage(result.exportStatus.failedRecords);}catch(failure){error=escHtml(failureText(failure));draw();}finally{pending=false;button.disabled=false;}}
  else if(button.hasAttribute('data-compare-selected')){const rows=tab==='recent'?recentVehicles():saved;const list=[...readVehicleComparison(),...rows.filter(car=>selected.has(car.id))];if(new Set(list.map(car=>car.id)).size>4){error=text('vc_limit','Primerjate lahko do 4 vozila.');draw();return;}writeVehicleComparison(list);navigateTo('/primerjava');}
  else if(button.hasAttribute('data-move-selected'))openAutoHubDialog({title:text('vp_move_folder','Premakni v mapo'),body:`<label class="ah-form-field">${text('ah_folder_name','Mapa')}<select name="folder" required>${folders.map(folder=>`<option value="${escHtml(folder.id)}">${escHtml(folder.name)}</option>`).join('')}</select></label>${!folders.length?`<a href="/mape">${text('ah_new_folder','Nova mapa')}</a>`:''}`,signal,onSubmit:folders.length?async values=>{for(const car of saved.filter(car=>selected.has(car.id)))await addListingToFolder(user.id,values.get('folder'),car);selected.clear();draw();}:null});
  else if(button.hasAttribute('data-change-email')||button.hasAttribute('data-change-password')){const email=button.hasAttribute('data-change-email');openAutoHubDialog({title:text(email?'vp_change_email':'vp_change_password',email?'Spremeni e-pošto':'Spremeni geslo'),body:field(email?'email':'password',text(email?'vp_new_email':'vp_new_password',email?'Nova e-pošta':'Novo geslo'),' ',email?'email':'password',true,email?'maxlength="254"':'minlength="12" maxlength="128"'),signal,submitLabel:text('vp_save_changes','Shrani spremembe'),onSubmit:async values=>{const {error:failure}=await supabase.auth.updateUser(email?{email:String(values.get('email')).trim()}:{password:values.get('password')});if(failure)throw new Error(signInProblem(failure));host.querySelector('[data-profile-status]').textContent=email?text('vp_email_pending','Preverite e-pošto za potrditev spremembe. Do potrditve sprememba ni zaključena.'):text('vp_password_saved','Geslo je shranjeno.');}});}
 },{signal});
 host.addEventListener('input',event=>{
  const form=event.target.closest('[data-garage-form],[data-personal-form]');
  if(form)dirty=true;
  const gForm=event.target.closest('[data-garage-form]');
  if(!gForm)return;
  if(event.target.name==='vin'){
   const clean=event.target.value.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g,'').slice(0,17);
   if(event.target.value!==clean)event.target.value=clean;
   const cnt=gForm.querySelector('[data-vin-count]');
   if(cnt){cnt.textContent=`${clean.length} / 17`;cnt.classList.toggle('is-complete',clean.length===17);}
  }
  const m=event.target.name?.match(/^(summer|winter|allSeason)_(width|profile|rim)$/);
  if(m){updateTireBadges(gForm,m[1]);tireGlider?.sync();}
 },{signal});
 host.addEventListener('change',event=>{if(event.target.closest('[data-garage-form],[data-personal-form]'))dirty=true;if(event.target.hasAttribute('data-history-toggle'))setHistoryEnabled(event.target.checked);if(event.target.dataset.selectVehicle){event.target.checked?selected.add(event.target.dataset.selectVehicle):selected.delete(event.target.dataset.selectVehicle);draw();}},{signal});
 host.addEventListener('submit',async event=>{if(!event.target.matches('[data-garage-form],[data-personal-form]'))return;event.preventDefault();if(pending)return;pending=true;const form=event.target;const values=new FormData(form);const submit=form.querySelector('[type="submit"]');submit.disabled=true;const area=form.querySelector('[data-form-error]');area.hidden=true;
  try{if(form.hasAttribute('data-garage-form')){const old=vehicles().find(car=>car.id===editorId)||{};const data={...old};for(const key of ['nickname','make','model','fuel','plate','vin','registeredUntil'])data[key]=String(values.get(key)||'').trim();data.plate=data.plate.toUpperCase();data.vin=data.vin.toUpperCase();for(const key of ['year','mileageKm','serviceDueKm'])data[key]=values.get(key)?Number(values.get(key)):null;data.tires={...old.tires,currentSeason:values.get('currentSeason')};for(const key of ['summer','winter','allSeason']){data.tires[key]={...old.tires?.[key]};for(const part of ['width','profile','rim','loadIndex'])data.tires[key][part]=values.get(`${key}_${part}`)?Number(values.get(`${key}_${part}`)):null;for(const part of ['brand','speedRating'])data.tires[key][part]=String(values.get(`${key}_${part}`)||'').trim();data.tires[key].xl=values.has(`${key}_xl`);}if(editorId)await updateVehicle(user.id,editorId,data);else editorId=await addVehicle(user.id,data);prefs=await readProfilePrefs(user.id);}else{const {data,error:failure}=await supabase.auth.updateUser({data:{display_name:String(values.get('display_name')).trim(),region:String(values.get('region')||'').trim(),phone:String(values.get('phone')||'').trim()}});if(failure)throw failure;Object.assign(user,data.user);window.__currentUser=user;document.dispatchEvent(new CustomEvent('authUserUpdated'));}dirty=false;draw();host.querySelector('[data-profile-status]').textContent=text('vp_changes_saved','Spremembe so shranjene.');}catch(failure){area.textContent=failureText(failure);area.hidden=false;submit.disabled=false;}finally{pending=false;}
 },{signal});
 document.addEventListener('click',event=>{const anchor=event.target.closest('a');if(!dirty||!anchor||anchor.getAttribute('href')?.startsWith('#')||anchor.closest('dialog'))return;event.preventDefault();event.stopImmediatePropagation();confirmLeave(()=>{if(anchor.pathname&&anchor.origin===location.origin)navigateTo(anchor.pathname+anchor.search);else location.assign(anchor.href);});},{capture:true,signal});
 window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}},{signal});
 document.addEventListener('routeParamsChanged',event=>{const next=new URLSearchParams(location.search).get('tab');if(!next)return;event.preventDefault();if(next!==tab)confirmLeave(()=>chooseTab(next));},{signal});
 draw();
 if(location.pathname.endsWith('/profil'))void scoreCases(host.querySelector('.ah-profile-page'));
}

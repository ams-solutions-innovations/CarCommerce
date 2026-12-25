import { t } from '../../core/i18n.js';
import { escHtml } from '../../utils/escHtml.js';
import { icon,brandAsset } from './icons.js';
import { fitForVehicle } from '../../services/partsModel.js';
import { openAutoHubDialog } from './dialog.js';
import { key as lsKey } from '../../config/storageKeys.js';
import { countLabel } from '../../utils/countLabels.js';
import { priceUnit,sellerLabel,setOf } from '../../utils/listingFacts.js';
import { isBusinessListing } from '../../lib/listingDisplay.js';
export const text=(key,fallback)=>escHtml(t(key,fallback));
export const money=value=>new Intl.NumberFormat(document.documentElement.lang==='en'?'en-GB':'sl-SI', { useGrouping: 'always',style:'currency',currency:'EUR',minimumFractionDigits:Number.isInteger(Number(value))?0:2,maximumFractionDigits:2}).format(Number(value));
export const seasonLabel=value=>({letne:t('gd_season_summer','Letne'),zimske:t('gd_season_winter','Zimske'),celoletne:t('gd_season_allseason','Celoletne')})[value]||'';
export const itemUrl=item=>`/katalog?id=${encodeURIComponent(item.id)}${item.source==='peer'?'&source=peer':''}`;
export function productImage(item){return item.imageUrl||item.images?.[0]||(item.itemType==='tire'?brandAsset('tire-illustration.svg'):/žaromet|zaromet|headlight/i.test(item.title)?brandAsset('headlight-illustration.svg'):null);}
export function productMedia(item){const image=productImage(item);return image?`<img src="${escHtml(image)}" alt="${escHtml(item.title)}" loading="lazy">${!item.imageUrl&&!item.images?.length?`<small class="ah-illustration-label">${text('ap_illustration','Ilustracija')}</small>`:''}`:`<div class="ah-product-placeholder">${icon(item.a?.partGroup==='zavore'?'disc':item.a?.partGroup==='motor'?'gear':'car')}</div>`;}
/** Pictures come from shops and can disappear; an illustration takes their place. */
export function replaceBrokenImages(root,signal){root.addEventListener('error',event=>{const image=event.target;if(image.tagName!=='IMG'||image.dataset.replaced||!image.closest('.ah-product-photo,.ah-catalog-photo,.ah-catalog-thumbs'))return;image.dataset.replaced='1';image.src=brandAsset(/žaromet|zaromet|headlight/i.test(image.alt)?'headlight-illustration.svg':'tire-illustration.svg');},{capture:true,signal});}
/** When the price was last read from the shop, for example "danes ob 14:05". */
export function checkedLabel(value,now=new Date()){
    const date=new Date(value);if(!value||Number.isNaN(date.getTime()))return '';
    const lang=document.documentElement.lang==='en'?'en-GB':'sl-SI';const time=new Intl.DateTimeFormat(lang,{hour:'2-digit',minute:'2-digit'}).format(date);
    const days=Math.round((new Date(now).setHours(0,0,0,0)-new Date(date).setHours(0,0,0,0))/86400000);
    const template=days<=0?t('ap_checked_today','Preverjeno danes ob {time}'):days===1?t('ap_checked_yesterday','Preverjeno včeraj ob {time}'):t('ap_checked_on','Preverjeno {date} ob {time}');
    return template.replace('{time}',time).replace('{date}',new Intl.DateTimeFormat(lang,{day:'numeric',month:'numeric',year:'numeric'}).format(date));
}
export function fitBadge(item,vehicle,season){if(!vehicle)return '';const fit=fitForVehicle(item,vehicle,season);return `<span class="ah-fit-tag is-${fit.state}">${icon(fit.state==='yes'?'check':fit.state==='no'?'close':'search')}${text(fit.state==='yes'?'ap_recorded_fit':fit.state==='no'?'ap_no_fit':'ap_check_fit',fit.state==='yes'?'Ujemanje podatkov':fit.state==='no'?'Ne ustreza':'Preverite izvedbo')}</span>`;}
export function euPills(item){const a=item.a;return [['fuel',a.fuelEfficiency||a.fuelClass],['drop',a.wetGrip||a.wetClass],['speaker',a.noiseDb!=null?`${a.noiseDb} dB`:null]].filter(([,value])=>value!=null).map(([glyph,value])=>`<span class="ah-eu-pill">${icon(glyph)}${escHtml(value)}</span>`).join('');}
export function readProductSaved(){try{const ids=JSON.parse(localStorage.getItem(lsKey('catalog_saved'))||'[]');return new Set(Array.isArray(ids)?ids:[]);}catch{return new Set();}}
export function toggleProductSaved(key){const ids=readProductSaved();if(ids.has(key))ids.delete(key);else ids.add(key);localStorage.setItem(lsKey('catalog_saved'),JSON.stringify([...ids]));return ids.has(key);}
/** "Komplet 4×: 320 €". Shops sell any number, so theirs is for four; a seller offers the tyres that they have. */
export function tireSet(item){const count=item.itemType!=='tire'||item.price==null?0:item.source==='catalog'?4:Number(item.tireCount);return count>1?`${escHtml(setOf(count))}: ${money(item.price*count)}`:'';}
export function productCard(item,{vehicle,season,compact=false}={}){
    const a=item.a;const saved=readProductSaved().has(item.key);
    const href=itemUrl(item)+(vehicle?`&vehicle=${encodeURIComponent(vehicle.id)}`:'');
    return `<article class="ah-product-card ${compact?'is-compact':''}" data-product-key="${escHtml(item.key)}"><div class="ah-product-photo"><a href="${href}">${productMedia(item)}</a>${a.season?`<span class="ah-product-season">${seasonLabel(a.season)}</span>`:''}<button class="ah-icon-button ah-product-heart ${saved?'is-saved':''}" data-save-product="${escHtml(item.key)}" aria-pressed="${saved}" aria-label="${text('ap_save_product','Shrani izdelek')}">${icon('heart')}</button>${fitBadge(item,vehicle,season)}</div><div class="ah-product-info"><span class="ah-product-brand">${escHtml(item.brand||text('ap_listing','Oglas'))}</span><h3><a href="${href}">${escHtml(item.title)}</a></h3><p>${escHtml(a.size||a.oemNumber||item.condition||'')}${a.loadIndex?` ${escHtml(a.loadIndex)}${escHtml(a.speedRating||'')}`:''}${a.snow3PMSF?' · 3PMSF':''}</p><div class="ah-product-eu">${euPills(item)}</div><div class="ah-product-price">${item.price!=null?money(item.price):text('ap_no_price','Cena ni objavljena')} ${priceUnit(item)?`<small>${escHtml(priceUnit(item))}</small>`:''}</div>${tireSet(item)?`<small class="ah-product-set">${tireSet(item)}</small>`:''}<div class="ah-product-source">${item.source==='catalog'?`${icon('building')}${countLabel((item.offers||[]).length,'offers')}`:`${icon(isBusinessListing(item)?'building':'user')}${escHtml(sellerLabel(item))}`}</div></div></article>`;
}
export function copyProductLink(item,signal){openAutoHubDialog({title:text('ap_share_product','Deli izdelek'),body:`<label class="ah-form-field">${text('ap_link','Povezava')}<input readonly value="${escHtml(location.origin+itemUrl(item))}"></label>`,submitLabel:text('ah_copy_links','Kopiraj povezave'),signal,onSubmit:()=>navigator.clipboard.writeText(location.origin+itemUrl(item))});}
export function inquiry(item,vehicle,signal,{vin=false}={}){
    const question=`${t('ap_question_intro','Pozdravljeni, zanima me')} ${item.title}.${vehicle?` ${t('ap_question_fit','Ali izdelek ustreza vozilu')} ${vehicle.make} ${vehicle.model} ${vehicle.year||''}?`:''}`;
    const contact=item.contact?.email||item.sellerContact?.email;
    openAutoHubDialog({title:text(vin?'ap_vin_check':'ap_ask_seller',vin?'Preveri po VIN':'Vprašaj prodajalca'),body:`${vin?`<label class="ah-form-field">VIN<input name="vin" required minlength="17" maxlength="17" pattern="[A-HJ-NPR-Za-hj-npr-z0-9]{17}"></label>`:''}<label class="ah-form-field">${text('ap_your_question','Vaše vprašanje')}<textarea name="question" rows="5" required maxlength="2000">${escHtml(question)}</textarea></label><p>${text('ap_question_copy','Vprašanje lahko kopirate in pošljete prodajalcu. Samodejno preverjanje VIN ni na voljo.')}</p>${contact?`<a class="ah-pill" href="mailto:${escHtml(contact)}?subject=${encodeURIComponent(item.title)}">${text('ap_open_email','Odpri e-pošto')}</a>`:''}`,submitLabel:text('ap_copy_question','Kopiraj vprašanje'),signal,onSubmit:values=>navigator.clipboard.writeText(`${values.get('question')}${vin?`\nVIN: ${values.get('vin')}`:''}`)});
}

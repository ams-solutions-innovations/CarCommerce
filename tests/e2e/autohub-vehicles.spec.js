import { test,expect } from '@playwright/test';
import { mockBusinesses } from './businessFixtures.js';
test.describe.configure({timeout:30000});
async function selectCustom(page, id, value) {
 const wrapper = page.locator(`.custom-select-container:has(+ #${id})`);
 await wrapper.locator('.custom-select-trigger').click();
 await wrapper.locator(`.custom-select-option[data-value="${value}"]`).click();
}
const uid='11111111-1111-4111-8111-111111111111';
const baseUser={id:uid,aud:'authenticated',role:'authenticated',email:'profile@example.com',email_confirmed_at:'2026-01-01',user_metadata:{display_name:'Testni uporabnik',region:'Osrednjeslovenska'},app_metadata:{provider:'email'},created_at:'2026-01-01T00:00:00Z'};
const rows=Array.from({length:5},(_,i)=>({id:`vehicle-${i}`,owner_id:uid,brand:i===4?'Tesla':'Toyota',model:i===4?'Model Y':'RAV4',price:23000+i*1000,title:i===4?'Tesla Model Y':`Toyota RAV4 ${i}`,platform:'avto',status:i===4?'sold':'active',item_type:'vehicle',year:2019,created_at:'2026-10-13T08:00:00Z',data:{category:'avto',mileageKm:110000+i*1000,powerKw:131,fuel:'Hybrid',transmission:'Avtomatski',contact:{name:'Prodajalec',phone:'+386 41 123 456',showPhone:i!==1},seller:'Prodajalec',location:{city:'Ljubljana'},images:{exterior:['/brand/autohub/19b2696b50d78da5a5d7dfa453e67ce0.webp']}}}));
async function fixtures(page,{signed=true,reject=false,compare=[],failFeed=false,extra=[]}={}){
 const user=structuredClone(baseUser);await page.setViewportSize({width:1440,height:1000});const fixtureRows=[...rows,...extra];let stamp=0;let prefs={sentinel:'keep',vehicles:[{id:'garage-1',make:'Toyota',model:'RAV4',year:2019,nickname:'Družinski avto',fuel:'Hibrid',mileageKm:112400,tires:{currentSeason:'zimske',winter:{width:225,profile:65,rim:17,brand:'Michelin'}}}],favourites:fixtureRows.map(row=>({listingId:row.id,title:row.title,priceEur:row.price,image:row.data.images.exterior[0]}))};const updated=()=>new Date(Date.UTC(2026,9,13,10,0,stamp)).toISOString();
 await page.addInitScript(({user,signed,compare})=>{if(!localStorage.getItem('avto_lang'))localStorage.setItem('avto_lang','sl');localStorage.removeItem('theme');if(signed){const encode=value=>btoa(JSON.stringify(value)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');const exp=Math.floor(Date.now()/1000)+3600;localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({access_token:`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:user.id,aud:'authenticated',role:'authenticated',exp})}.fixture`,refresh_token:'fixture',expires_at:exp,expires_in:3600,token_type:'bearer',user}));}if(!localStorage.getItem('avto_compare'))localStorage.setItem('avto_compare',JSON.stringify(compare));},{user,signed,compare});
 await page.route(/supabase\.co/,async route=>{const request=route.request();const url=new URL(request.url());let body=[];if(url.pathname==='/auth/v1/user'){if(request.method()==='PUT'){const payload=request.postDataJSON();Object.assign(user.user_metadata,payload.data||{});}body=user;}if(url.pathname==='/rest/v1/profiles'){if(request.method()==='PATCH'){if(reject)return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({message:'Shranjevanje zavrnjeno'})});expect(url.searchParams.get('updated_at')).toBe(`eq.${updated()}`);prefs=request.postDataJSON().prefs;stamp++;}body={id:uid,email:user.email,display_name:user.user_metadata.display_name,prefs,updated_at:updated()};if(request.method()==='PATCH'&&!request.headers().accept?.includes('vnd.pgrst.object'))body=[body];}if(url.pathname==='/rest/v1/listings'){if(failFeed)return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({message:'Feed ni na voljo'})});body=fixtureRows;}return route.fulfill({contentType:'application/json',body:JSON.stringify(body)});});
 await page.route(/\/api\/listings\//,route=>{const id=new URL(route.request().url()).pathname.split('/').at(-1);const row=fixtureRows.find(row=>row.id===id);return route.fulfill({status:row?200:404,contentType:'application/json',body:JSON.stringify(row||{message:'missing'})});});return {prefs:()=>prefs};
}

test('profile tabs preserve owner listings, favourites, sold states and garage',async({page})=>{
 await fixtures(page);await page.goto('/profil');await expect(page.locator('.ah-profile-identity h1')).toHaveText('Testni uporabnik');await expect(page.locator('.ah-profile-listing')).toHaveCount(5);await page.locator('[data-own-filter="sold"]').click();await expect(page.locator('.ah-profile-listing')).toHaveCount(1);await expect(page.locator('.ah-profile-listing')).toHaveClass(/is-sold/);await page.locator('[data-profile-tab="favourites"]').click();await expect(page.locator('.ah-profile-listing')).toHaveCount(5);await page.locator('[data-select-vehicle="vehicle-0"]').check();await page.locator('[data-select-vehicle="vehicle-1"]').check();await page.locator('[data-compare-selected]').click();await expect(page.locator('.ah-compare-car')).toHaveCount(2);await page.goto('/profil?tab=garage');await expect(page.locator('.ah-garage-vehicle')).toHaveCount(1);await page.screenshot({path:'scratch/autohub-qa/profile-garage-desktop.png',fullPage:true});
});

test('garage edits persist load indices while preserving unrelated preferences and delete requires confirmation',async({page})=>{
 const fixture=await fixtures(page);await page.goto('/profil?tab=garage');await page.locator('[data-edit-vehicle="garage-1"]').click();await page.locator('[name="winter_loadIndex"]').fill('106');await page.locator('[name="winter_speedRating"]').selectOption('H');await page.locator('[name="winter_xl"]').check();await page.locator('[data-garage-form] [type="submit"]').click();await expect(page.locator('[data-profile-status]')).toContainText('shranjene');expect(fixture.prefs().sentinel).toBe('keep');expect(fixture.prefs().vehicles[0].tires.winter.loadIndex).toBe(106);await page.reload();await page.locator('[data-edit-vehicle="garage-1"]').click();await expect(page.locator('[name="winter_speedRating"]')).toHaveValue('H');await page.locator('[data-delete-vehicle="garage-1"]').click();await expect(page.locator('dialog')).toContainText('Oglasov in rezervacij ne spremeni');await page.keyboard.press('Escape');await expect(page.locator('dialog')).toHaveCount(0);await expect(page.locator('.ah-garage-vehicle')).toHaveCount(1);
});

test('profile contact privacy survives reload and preserves other preferences',async({page})=>{
 const state=await fixtures(page);
 await page.goto('/profil?tab=settings');
 const form=page.locator('.contact-privacy');
 await form.locator('[name=hidePhone]').check();
 await form.locator('[name=hideEmail]').check();
 await form.locator('button').click();
 await expect(form.locator('[role=status]')).toContainText('shranjena');
 expect(state.prefs()).toMatchObject({sentinel:'keep',hidePhone:true,hideEmail:true});
 await page.reload();
 await expect(form.locator('[name=hidePhone]')).toBeChecked();
 await expect(form.locator('[name=hideEmail]')).toBeChecked();
});

test('rejected contact privacy changes never show success',async({page})=>{
 const state=await fixtures(page,{reject:true});
 await page.goto('/profil?tab=settings');
 const form=page.locator('.contact-privacy');
 await form.locator('[name=hidePhone]').check();
 await form.locator('button').click();
 await expect(form.locator('[role=status]')).toContainText('ni potrjeno');
 await expect(form.locator('button')).toBeEnabled();
 expect(state.prefs().hidePhone).toBeUndefined();
});

test('failed garage writes keep input and unsaved edits are guarded',async({page})=>{
 await fixtures(page,{reject:true});await page.goto('/profil?tab=garage');await page.locator('[data-edit-vehicle="garage-1"]').click();await page.locator('[name="nickname"]').fill('Neshranjen avto');await page.locator('[data-garage-form] [type="submit"]').click();await expect(page.locator('[data-form-error]')).toContainText('zavrnjeno');await expect(page.locator('[name="nickname"]')).toHaveValue('Neshranjen avto');await page.locator('[data-profile-tab="favourites"]').click();await expect(page.locator('dialog')).toContainText('neshranjene');await page.keyboard.press('Escape');await expect(page.locator('dialog')).toHaveCount(0);await expect(page.locator('[name="nickname"]')).toHaveValue('Neshranjen avto');
});

test('browser back preserves unsaved garage input until it is explicitly discarded',async({page})=>{
 await fixtures(page);await page.goto('/primerjava');await page.evaluate(()=>window.navigateTo('/profil?tab=garage'));await page.locator('[name="nickname"]').fill('Neshranjen vnos');await page.goBack();await expect(page.locator('dialog')).toContainText('neshranjene');await page.keyboard.press('Escape');await expect(page.locator('dialog')).toHaveCount(0);await expect(page.locator('[name="nickname"]')).toHaveValue('Neshranjen vnos');await page.evaluate(()=>{window.navigateTo('/primerjava');});await page.locator('dialog [data-discard]').click();await expect(page.locator('.ah-compare-page')).toBeVisible();
});

test('a link followed the moment the question about unsaved input disappears asks again',async({page})=>{
 await fixtures(page);await page.goto('/primerjava');
 await page.evaluate(()=>window.navigateTo('/profil?tab=garage'));
 await page.locator('[name="nickname"]').fill('Neshranjen vnos');
 await page.goBack();
 await expect(page.locator('dialog')).toBeVisible();
 // The address is put back only after the window is gone.
 await page.evaluate(()=>new Promise(resolve=>{
  const dialog=document.querySelector('dialog');
  new MutationObserver((_,observer)=>{if(dialog.isConnected)return;observer.disconnect();window.navigateTo('/primerjava');resolve();}).observe(document.body,{childList:true});
  dialog.querySelector('[data-close-dialog]').click();
 }));
 await page.locator('dialog [data-discard]').click();
 await expect(page.locator('.ah-compare-page')).toBeVisible();
 await expect(page).toHaveURL(/\/primerjava$/);
});

test('signing out closes the private workspace even with an unsaved form',async({page})=>{
 await fixtures(page);await page.goto('/profil?tab=garage');await page.locator('[name="nickname"]').fill('Ne shranjuj');await page.locator('#ahAccountButton').click();await page.locator('#ahLogout').click();await expect(page).toHaveURL('http://localhost:4173/');await expect(page.locator('.ah-profile-page')).toHaveCount(0);await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('personal details save through auth and the native profile supports English',async({page})=>{
 await fixtures(page);await page.goto('/profil?tab=settings');await expect(page.locator('[data-personal-form]')).toBeVisible();await page.locator('[name="display_name"]').fill('Novo ime');await page.locator('[data-personal-form] [type="submit"]').click();await expect(page.locator('[data-profile-status]')).toContainText('shranjene');await expect(page.locator('.ah-profile-identity h1')).toHaveText('Novo ime');await page.screenshot({path:'scratch/autohub-qa/profile-settings-desktop.png',fullPage:true});await page.evaluate(()=>localStorage.setItem('avto_lang','en'));await page.reload();await expect(page.locator('[data-profile-tab="garage"]')).toContainText('My garage');await expect(page.locator('#vp-personal h2')).toHaveText('Personal details');
});

test('history is separate per user, may be disabled and can be cleared without changing favourites',async({page})=>{
 const fixture=await fixtures(page);await page.goto('/oglas?id=vehicle-0');await expect(page.locator('.ah-listing-summary')).toBeVisible();await page.goto('/profil?tab=recent');await expect(page.locator('.ah-profile-listing')).toHaveCount(1);await page.locator('[data-history-toggle]').uncheck();await page.goto('/oglas?id=vehicle-1');await expect(page.locator('.ah-listing-summary')).toBeVisible();await page.goto('/profil?tab=recent');await expect(page.locator('.ah-profile-listing')).toHaveCount(1);await page.locator('[data-clear-history]').click();await page.locator('dialog [type="submit"]').click();await expect(page.locator('.ah-profile-listing')).toHaveCount(0);expect(fixture.prefs().favourites).toHaveLength(5);
});

test('reference 60 comparison supports differences, field order, fourth vehicle and replacement',async({page})=>{
 await fixtures(page,{compare:rows.slice(0,3).map(row=>({id:row.id,title:row.title}))});await page.goto('/primerjava');await expect(page.locator('.ah-compare-car')).toHaveCount(3);await expect(page.locator('[data-compare-row="price"] td.is-best')).toContainText('23.000');await page.locator('[data-differences]').check();await expect(page.locator('[data-compare-row="year"]')).toHaveCount(0);await page.locator('[data-edit-fields]').click();await page.locator('dialog input[value="fuel"]').uncheck();await page.locator('dialog [data-move-field="mileage"][data-offset="-1"]').click();await page.locator('dialog [type="submit"]').click();await expect(page.locator('dialog')).toHaveCount(0);await page.locator('[data-add-compare]').first().click();await page.locator('[data-add-compared="vehicle-3"]').click();await expect(page.locator('.ah-compare-car')).toHaveCount(4);await page.reload();await expect(page.locator('.ah-compare-car')).toHaveCount(4);await expect(page.locator('[data-compare-row="fuel"]')).toHaveCount(0);await page.screenshot({path:'scratch/autohub-qa/compare-desktop.png',fullPage:true});
});

test('reference 60 retains a sold column and replaces one vehicle when the comparison is full',async({page})=>{
 const replacement={...rows[0],id:'replacement',title:'Drugo vozilo',price:30000};await fixtures(page,{compare:rows.slice(0,3).concat(rows[4]).map(row=>({id:row.id})),extra:[replacement]});await page.goto('/primerjava');await expect(page.locator('.ah-compare-car')).toHaveCount(4);await expect(page.locator('.ah-compare-car').filter({hasText:'Tesla'})).toContainText('Prodan');await page.locator('.ah-workspace-heading [data-add-compare]').click();await page.locator('[data-add-compared="replacement"]').click();await expect(page.locator('dialog select[name="replace"]')).toBeVisible();await page.locator('dialog select[name="replace"]').selectOption('vehicle-4');await page.locator('dialog:has([name="replace"]) [type="submit"]').click();await expect(page.locator('.ah-compare-car')).toHaveCount(4);await expect(page.locator('.ah-compare-car').filter({hasText:'Tesla'})).toHaveCount(0);await expect(page.locator('.ah-compare-car').filter({hasText:'Drugo vozilo'})).toHaveCount(1);
});

test('shared comparison is read only and excludes contacts without overwriting local selection',async({page,context})=>{
 await fixtures(page,{compare:rows.slice(0,2).map(row=>({id:row.id}))});await context.grantPermissions(['clipboard-read','clipboard-write']);await page.goto('/primerjava');await page.locator('[data-share-compare]').click();const link=await page.locator('[data-shared-link]').inputValue();expect(link).toContain('contacts=0');await page.locator('dialog [type="submit"]').click();await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe(link);await page.evaluate(url=>{const target=new URL(url);return window.navigateTo(target.pathname+target.search);},link);await expect(page.locator('[data-remove-compared]')).toHaveCount(0);await expect(page.locator('[data-compare-row="contact"]')).toHaveCount(0);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('avto_compare')).length)).toBe(2);
});

test('estimate uses entered mileage and actual prices and saves only after explicit action',async({page})=>{
 const fixture=await fixtures(page);await page.goto('/oceni-vrednost?vehicle=garage-1');await expect(page.locator('[name="model"]')).toHaveValue('RAV4');await page.screenshot({path:'scratch/autohub-qa/estimate-form-desktop.png',fullPage:true});await page.locator('[data-estimate-form] [type="submit"]').click();await expect(page.locator('.ah-estimate-price')).toContainText('24.500');expect(fixture.prefs().vehicles[0].valuation).toBeUndefined();await page.locator('[data-save-estimate]').click();await expect(page.locator('[data-estimate-status]')).toContainText('shranjena');expect(fixture.prefs().vehicles[0].valuation.price).toBe(24500);await page.screenshot({path:'scratch/autohub-qa/estimate-result-desktop.png',fullPage:true});await page.locator('[data-edit-estimate]').click();await page.locator('[name="mileageKm"]').fill('500000');await page.locator('[data-estimate-form] [type="submit"]').click();await expect(page.locator('.ah-estimate-price')).toContainText('Premalo podatkov');
});

test('estimate data errors remain visible without inventing a fallback valuation',async({page})=>{
 await fixtures(page,{failFeed:true});await page.goto('/oceni-vrednost');await expect(page.locator('[data-estimate-form]')).toBeVisible();await selectCustom(page,'eval-make','Toyota');await selectCustom(page,'eval-model','RAV4');await selectCustom(page,'eval-year','2019');await page.locator('[name="mileageKm"]').fill('112400');await page.locator('[data-estimate-form] [type="submit"]').click();await expect(page.locator('[data-estimate-error]')).toContainText('Feed ni na voljo');await expect(page.locator('.ah-estimate-price')).toHaveCount(0);
});

test('map filters, detail panel and remembered area preserve the map route',async({page})=>{
 await fixtures(page,{signed:false});await mockBusinesses(page);await page.goto('/zemljevid');await expect(page.locator('.ah-business-map-page')).toBeVisible();await page.locator('[data-map-filters]').click();await page.locator('dialog [name="city"]').selectOption('Ljubljana');await page.locator('dialog [name="brand"]').selectOption('Toyota');await page.locator('dialog [type="submit"]').click();await expect(page.locator('dialog')).toHaveCount(0);await expect(page).toHaveURL(/zemljevid/);await expect(page.locator('.ah-business-card')).not.toHaveCount(0);await page.locator('[data-select-business]').first().click();await expect(page.locator('[data-map-detail]')).toBeVisible();await page.locator('[data-remember-area]').check();expect(await page.evaluate(()=>localStorage.getItem('avto_business_map_area'))).not.toBeNull();await page.screenshot({path:'scratch/autohub-qa/map-desktop.png',fullPage:true});await page.locator('[data-directory-mode="list"]').click();await expect(page.locator('.ah-directory-map-panel')).toBeHidden();
});

test('denied location and failed map tiles preserve the business list',async({page})=>{
 await fixtures(page,{signed:false});await mockBusinesses(page);await page.route(/tile\.openstreetmap\.org/,route=>route.abort());await page.addInitScript(()=>{Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_success,failure)=>failure({code:1,message:'denied'})}});});await page.goto('/zemljevid');await expect(page.locator('.ah-business-card').first()).toBeVisible();await expect(page.locator('[data-directory-error]')).toContainText('Podlage zemljevida');await page.locator('[data-location]').click();await expect(page.locator('[data-directory-error]')).toContainText('Lokacije ni mogoče');await page.locator('[data-directory-mode="list"]').click();await expect(page.locator('.ah-business-card').first()).toBeVisible();
});

test('profile card motion and comparison dialogs match the shared motion contract',async({browser})=>{
 const context=await browser.newContext({baseURL:'http://localhost:4173',viewport:{width:1440,height:1000},recordVideo:{dir:'scratch/autohub-qa/vehicle-motion',size:{width:1440,height:1000}}});const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));await fixtures(page,{compare:rows.slice(0,3).map(row=>({id:row.id}))});await page.goto('/profil');const card=page.locator('.ah-profile-listing').first();await expect(card).toBeVisible();await card.hover();await expect.poll(()=>card.evaluate(el=>getComputedStyle(el).transform)).toBe('matrix(1, 0, 0, 1, 0, -3)');await page.mouse.move(0,0);await expect.poll(()=>card.evaluate(el=>getComputedStyle(el).transform)).toBe('none');await page.locator('[data-profile-tab="garage"]').click();await page.locator('[data-edit-vehicle]').click();await page.locator('[name="nickname"]').fill('Začasni vnos');await page.locator('[data-profile-tab="settings"]').click();await expect(page.locator('dialog')).toBeVisible();await page.locator('[data-discard]').click();await expect(page.locator('[data-personal-form]')).toBeVisible();await page.goto('/primerjava');await page.locator('[data-edit-fields]').click();await expect(page.locator('dialog')).toBeVisible();await page.keyboard.press('Escape');await expect(page.locator('dialog')).toHaveCount(0);await expect(page.locator('[data-edit-fields]')).toBeFocused();expect(errors).toEqual([]);await context.close();
});

test('mobile profile, comparison, estimate and map fit and reduced motion remains usable',async({page})=>{
 await fixtures(page,{compare:rows.slice(0,4).map(row=>({id:row.id}))});await page.emulateMedia({reducedMotion:'reduce'});test.setTimeout(60000);for(const width of [360,390,768,1024]){await page.setViewportSize({width,height:900});for(const url of ['/profil?tab=garage','/primerjava','/oceni-vrednost','/zemljevid']){await page.goto(url);await expect(page.locator('.ah-profile-page,.ah-compare-page,.ah-estimate-page,.ah-business-map-page')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${url} at ${width}`).toBe(true);}}await page.setViewportSize({width:390,height:844});await page.goto('/profil?tab=garage');await expect(page.locator('[data-garage-form]')).toBeVisible();await page.locator('[data-profile-tab="settings"]').click();await expect(page.locator('[data-personal-form]')).toBeVisible();await page.locator('[data-profile-tab="garage"]').click();await expect(page.locator('[data-garage-form]')).toBeVisible();expect(await page.locator('.ah-profile-header').evaluate(el=>getComputedStyle(el).pointerEvents)).toBe('auto');await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'scratch/autohub-qa/profile-mobile.png',fullPage:true});
});

test('sharing uses the portal origin and listing ID without private query or fragment', async ({page}) => {
    await fixtures(page, { signed: false });
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', {
        value: async ({ url }) => { window.sharedListing = url; },
    }));
    await page.goto('/oglas?id=vehicle-0&preview=1#private');
    await page.locator('#lpShareBtn').dispatchEvent('click');
    const expected = new URL('/oglas?id=vehicle-0', page.url()).href;
    await expect.poll(() => page.evaluate(() => window.sharedListing)).toBe(expected);
    await page.goto(expected);
    await expect(page.locator('.ah-listing-summary')).toBeVisible();
});

test('makes that arrive late do not replace those of the chosen kind of vehicle', async ({ page }) => {
    await fixtures(page);
    let release;
    const late = new Promise(resolve => { release = resolve; });
    await page.route(/brands_models_moto[^/]*\.json/, async route => { await late; await route.continue(); });
    await page.goto('/oceni-vrednost');
    const kind = name => page.locator('.ah-eval-cat-btn', { hasText: name });
    await kind('Motorna kolesa').click();
    await kind('Avtomobili').click();
    const make = page.locator('#eval-make');
    await expect(make.locator('option[value="Škoda"]')).toHaveCount(1);
    const loaded = page.waitForResponse(/brands_models_moto/);
    release();
    await loaded;
    await page.waitForTimeout(300); // the late list has been read by now
    await expect(make.locator('option[value="Škoda"]')).toHaveCount(1);
    await expect(make.locator('option[value="Ducati"]')).toHaveCount(0);
});

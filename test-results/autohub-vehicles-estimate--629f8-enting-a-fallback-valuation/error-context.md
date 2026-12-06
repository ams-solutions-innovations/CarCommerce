# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: autohub-vehicles.spec.js >> estimate data errors remain visible without inventing a fallback valuation
- Location: tests\e2e\autohub-vehicles.spec.js:57:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.fill: Test timeout of 30000ms exceeded.
Call log:
  - waiting for locator('[name="make"]')
    - locator resolved to <select name="make" required="" id="eval-make" data-type="make" class="custom-select-hidden" data-custom-select-init="true">…</select>
    - fill("Toyota")
  - attempting fill action
    2 × waiting for element to be visible, enabled and editable
      - element is not visible
    - retrying fill action
    - waiting 20ms
    2 × waiting for element to be visible, enabled and editable
      - element is not visible
    - retrying fill action
      - waiting 100ms
    55 × waiting for element to be visible, enabled and editable
       - element is not visible
     - retrying fill action
       - waiting 500ms

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - banner [ref=e2]:
    - navigation "Glavna navigacija" [ref=e4]:
      - link "Carcommerce, Domov" [ref=e5] [cursor=pointer]:
        - /url: /
        - img "Carcommerce" [ref=e6]
      - generic [ref=e7]:
        - link "Oglasi" [ref=e9] [cursor=pointer]:
          - /url: /oglasi
          - img [ref=e10]
          - generic [ref=e13]: Oglasi
          - img [ref=e14]
        - link "Avtohiše" [ref=e16] [cursor=pointer]:
          - /url: /avtohise
          - img [ref=e17]
          - text: Avtohiše
        - link "Gume in deli" [ref=e24] [cursor=pointer]:
          - /url: /gume-in-deli
          - img [ref=e25]
          - text: Gume in deli
      - generic [ref=e29]:
        - link "Objavi oglas" [ref=e31] [cursor=pointer]:
          - /url: /novi-oglas
          - img [ref=e32]
          - generic: Objavi oglas
        - button "Testni uporabnik" [ref=e35] [cursor=pointer]:
          - generic [ref=e36]: T
          - generic [ref=e37]: Testni
          - img [ref=e38]
        - button "SL" [ref=e41] [cursor=pointer]:
          - text: SL
          - img [ref=e42]
        - button "Temna tema" [ref=e44] [cursor=pointer]:
          - img [ref=e45]
  - main [ref=e47]:
    - generic [ref=e49]:
      - generic [ref=e50]:
        - generic [ref=e51]:
          - img [ref=e52]
          - text: Brezplačna ocena
        - heading "Koliko je vaš avto res vreden?" [level=1] [ref=e55]
        - paragraph [ref=e56]: Vnesite osnovne podatke in primerjajte vozilo s podobnimi oglasi na Carcommerce.si.
        - tablist "Kategorija vozila" [ref=e57]:
          - tab "Avtomobili" [selected] [ref=e58] [cursor=pointer]:
            - img [ref=e59]
            - generic [ref=e63]: Avtomobili
          - tab "Motorna kolesa" [ref=e64] [cursor=pointer]:
            - img [ref=e65]
            - generic [ref=e70]: Motorna kolesa
          - tab "Gospodarska vozila" [ref=e71] [cursor=pointer]:
            - img [ref=e72]
            - generic [ref=e76]: Gospodarska vozila
          - tab "Prosti čas" [ref=e77] [cursor=pointer]:
            - img [ref=e78]
            - generic [ref=e80]: Prosti čas
        - heading "Vozilo iz garaže (neobvezno)" [level=3] [ref=e81]
        - generic [ref=e82]:
          - button "Družinski avto Toyota RAV4 · 2019" [ref=e83] [cursor=pointer]:
            - img [ref=e84]
            - generic [ref=e88]:
              - strong [ref=e89]: Družinski avto
              - generic [ref=e90]: Toyota RAV4 · 2019
          - button "Drugo vozilo" [ref=e91] [cursor=pointer]
        - generic [ref=e92]:
          - generic [ref=e93]:
            - generic [ref=e94] [cursor=pointer]: Znamka *
            - generic [ref=e96] [cursor=pointer]:
              - generic [ref=e97]: Izberite znamko
              - img
          - generic [ref=e98]:
            - generic [ref=e99] [cursor=pointer]: Model *
            - generic:
              - generic:
                - generic: Najprej izberite znamko
                - img
          - generic [ref=e100]:
            - generic [ref=e101] [cursor=pointer]: Letnik *
            - generic [ref=e103] [cursor=pointer]:
              - generic [ref=e104]: Izberite letnik
              - img
          - generic [ref=e105]:
            - generic [ref=e106] [cursor=pointer]: Prevoženi km
            - generic [ref=e107]:
              - textbox "Prevoženi km" [ref=e108]:
                - /placeholder: npr. 120.000
              - generic: km
        - group [ref=e109]:
          - generic "Natančnejši izbor (neobvezno)" [ref=e110] [cursor=pointer]:
            - img [ref=e111]
            - text: Natančnejši izbor (neobvezno)
          - generic [ref=e114]:
            - generic [ref=e115]:
              - generic [ref=e116] [cursor=pointer]: Gorivo
              - generic [ref=e118] [cursor=pointer]:
                - generic [ref=e119]: Vsa goriva
                - img
            - generic [ref=e120]:
              - generic [ref=e121] [cursor=pointer]: Menjalnik
              - generic [ref=e123] [cursor=pointer]:
                - generic [ref=e124]: Vsi menjalniki
                - img
            - generic [ref=e125]:
              - generic [ref=e126] [cursor=pointer]: Moč (kW)
              - generic [ref=e127]:
                - spinbutton "Moč (kW)" [ref=e128]
                - generic: kW
          - paragraph [ref=e129]: Dodatni podatki zožijo primerljive oglase; ne dodajajo izmišljenih pribitkov k vrednosti.
        - button "Izračunaj vrednost" [ref=e130] [cursor=pointer]:
          - img [ref=e131]
          - text: Izračunaj vrednost
        - paragraph [ref=e134]: Ocena je informativna in temelji na oglasih, ne na dejanskih prodajnih cenah.
      - complementary [ref=e135]:
        - generic [ref=e136]:
          - img [ref=e137]
          - text: Kako izračunamo
        - heading "Ocena iz primerljivih oglasov" [level=2] [ref=e140]
        - paragraph [ref=e141]: Isti model, letnik ±2 leti ter primerljivi kilometri. Uporabimo mediano in odstranimo izrazite cenovne odklone.
        - generic [ref=e142]:
          - img [ref=e143]
          - strong [ref=e147]: Podobna vozila na portalu
        - paragraph [ref=e148]: Prikažemo dejansko število primerjav in razpon. Pri premalo podatkih zanesljive ocene ne izračunamo.
        - img "Referenčna ilustracija avtomobila" [ref=e149]
  - contentinfo [ref=e151]:
    - generic [ref=e152]:
      - generic [ref=e153]:
        - generic [ref=e154]:
          - link "Carcommerce.si" [ref=e155] [cursor=pointer]:
            - /url: /
          - paragraph [ref=e156]: Spletni oglasnik vozil — kupujte, prodajajte in predstavite svoje vozilo na enem mestu.
          - link "Obiščite MojaNavtika.si" [ref=e157] [cursor=pointer]:
            - /url: https://mojanavtika.si
            - generic "MojaNavtika.si" [ref=e158]:
              - generic [ref=e159]: MojaNavtika
              - generic [ref=e160]: .si
        - generic [ref=e161]:
          - heading "Navigacija" [level=4] [ref=e162]
          - list [ref=e163]:
            - listitem [ref=e164]:
              - link "Domov" [ref=e165] [cursor=pointer]:
                - /url: /
            - listitem [ref=e166]:
              - link "O nas" [ref=e167] [cursor=pointer]:
                - /url: /o-nas
            - listitem [ref=e168]:
              - link "Kontakt" [ref=e169] [cursor=pointer]:
                - /url: /kontakt
            - listitem [ref=e170]:
              - link "Pomoč (FAQ)" [ref=e171] [cursor=pointer]:
                - /url: /faq
        - generic [ref=e172]:
          - heading "Pravne informacije" [level=4] [ref=e173]
          - list [ref=e174]:
            - listitem [ref=e175]:
              - link "Pravno obvestilo" [ref=e176] [cursor=pointer]:
                - /url: /pravno-obvestilo
            - listitem [ref=e177]:
              - link "Varstvo osebnih podatkov" [ref=e178] [cursor=pointer]:
                - /url: /zasebnost
            - listitem [ref=e179]:
              - link "Politika piškotkov" [ref=e180] [cursor=pointer]:
                - /url: /piskotki
            - listitem [ref=e181]:
              - link "Nastavitve piškotkov" [ref=e182] [cursor=pointer]:
                - /url: "#nastavitve-piskotkov"
        - generic [ref=e183]:
          - heading "Upravljavec" [level=4] [ref=e184]
          - generic [ref=e185]:
            - text: AMS Solutions d.o.o.
            - text: "Davčna št.: 58144498"
            - text: "Matična št.: 7511744000"
            - link "info@carcommerce.net" [ref=e186] [cursor=pointer]:
              - /url: mailto:info@carcommerce.net
      - generic [ref=e187]: © 2026 Carcommerce.si — AMS Solutions d.o.o. Vse pravice pridržane.
  - dialog "Uporaba piškotkov" [ref=e188]:
    - generic [ref=e189]:
      - generic [ref=e190]:
        - paragraph [ref=e191]: Uporaba piškotkov
        - paragraph [ref=e192]:
          - text: Za varno delovanje spletne strani Carcommerce.si uporabljamo nujne piškotke. Funkcionalne in analitične piškotke (PostHog EU, Sentry Session Replay) pa uporabljamo le z vašo izrecno privolitvijo.
          - link "Politika piškotkov" [ref=e193] [cursor=pointer]:
            - /url: /piskotki
      - generic [ref=e194]:
        - button "Samo nujni" [ref=e195] [cursor=pointer]
        - button "Nastavitve" [ref=e196] [cursor=pointer]
        - button "Sprejmi vse" [ref=e197] [cursor=pointer]
```

# Test source

```ts
  1  | import { test,expect } from '@playwright/test';
  2  | test.describe.configure({timeout:30000});
  3  | const uid='11111111-1111-4111-8111-111111111111';
  4  | const baseUser={id:uid,aud:'authenticated',role:'authenticated',email:'profile@example.com',email_confirmed_at:'2026-01-01',user_metadata:{display_name:'Testni uporabnik',region:'Osrednjeslovenska'},app_metadata:{provider:'email'},created_at:'2026-01-01T00:00:00Z'};
  5  | const rows=Array.from({length:5},(_,i)=>({id:`vehicle-${i}`,owner_id:uid,brand:i===4?'Tesla':'Toyota',model:i===4?'Model Y':'RAV4',price:23000+i*1000,title:i===4?'Tesla Model Y':`Toyota RAV4 ${i}`,platform:'avto',status:i===4?'sold':'active',item_type:'vehicle',year:2019,created_at:'2026-10-13T08:00:00Z',data:{category:'avto',mileageKm:110000+i*1000,powerKw:131,fuel:'Hybrid',transmission:'Avtomatski',contact:{name:'Prodajalec',phone:'+386 41 123 456',showPhone:i!==1},seller:'Prodajalec',location:{city:'Ljubljana'},images:{exterior:['/brand/autohub/19b2696b50d78da5a5d7dfa453e67ce0.webp']}}}));
  6  | async function fixtures(page,{signed=true,reject=false,compare=[],failFeed=false,extra=[]}={}){
  7  |  const user=structuredClone(baseUser);await page.setViewportSize({width:1440,height:1000});const fixtureRows=[...rows,...extra];let stamp=0;let prefs={sentinel:'keep',vehicles:[{id:'garage-1',make:'Toyota',model:'RAV4',year:2019,nickname:'Družinski avto',fuel:'Hibrid',mileageKm:112400,tires:{currentSeason:'zimske',winter:{width:225,profile:65,rim:17,brand:'Michelin'}}}],favourites:fixtureRows.map(row=>({listingId:row.id,title:row.title,priceEur:row.price,image:row.data.images.exterior[0]}))};const updated=()=>new Date(Date.UTC(2026,9,13,10,0,stamp)).toISOString();
  8  |  await page.addInitScript(({user,signed,compare})=>{if(!localStorage.getItem('avto_lang'))localStorage.setItem('avto_lang','sl');localStorage.removeItem('theme');if(signed){const encode=value=>btoa(JSON.stringify(value)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');const exp=Math.floor(Date.now()/1000)+3600;localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({access_token:`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:user.id,aud:'authenticated',role:'authenticated',exp})}.fixture`,refresh_token:'fixture',expires_at:exp,expires_in:3600,token_type:'bearer',user}));}if(!localStorage.getItem('avto_compare'))localStorage.setItem('avto_compare',JSON.stringify(compare));},{user,signed,compare});
  9  |  await page.route(/supabase\.co/,async route=>{const request=route.request();const url=new URL(request.url());let body=[];if(url.pathname==='/auth/v1/user'){if(request.method()==='PUT'){const payload=request.postDataJSON();Object.assign(user.user_metadata,payload.data||{});}body=user;}if(url.pathname==='/rest/v1/profiles'){if(request.method()==='PATCH'){if(reject)return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({message:'Shranjevanje zavrnjeno'})});expect(url.searchParams.get('updated_at')).toBe(`eq.${updated()}`);prefs=request.postDataJSON().prefs;stamp++;}body={id:uid,email:user.email,display_name:user.user_metadata.display_name,prefs,updated_at:updated()};if(request.method()==='PATCH'&&!request.headers().accept?.includes('vnd.pgrst.object'))body=[body];}if(url.pathname==='/rest/v1/listings'){if(failFeed)return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({message:'Feed ni na voljo'})});body=fixtureRows;}return route.fulfill({contentType:'application/json',body:JSON.stringify(body)});});
  10 |  await page.route(/\/api\/listings\//,route=>{const id=new URL(route.request().url()).pathname.split('/').at(-1);const row=fixtureRows.find(row=>row.id===id);return route.fulfill({status:row?200:404,contentType:'application/json',body:JSON.stringify(row||{message:'missing'})});});return {prefs:()=>prefs};
  11 | }
  12 | 
  13 | test('profile tabs preserve owner listings, favourites, sold states and garage',async({page})=>{
  14 |  await fixtures(page);await page.goto('/profil');await expect(page.locator('.ah-profile-identity h1')).toHaveText('Testni uporabnik');await expect(page.locator('.ah-profile-listing')).toHaveCount(5);await page.locator('[data-own-filter="sold"]').click();await expect(page.locator('.ah-profile-listing')).toHaveCount(1);await expect(page.locator('.ah-profile-listing')).toHaveClass(/is-sold/);await page.locator('[data-profile-tab="favourites"]').click();await expect(page.locator('.ah-profile-listing')).toHaveCount(5);await page.locator('[data-select-vehicle="vehicle-0"]').check();await page.locator('[data-select-vehicle="vehicle-1"]').check();await page.locator('[data-compare-selected]').click();await expect(page.locator('.ah-compare-car')).toHaveCount(2);await page.goto('/profil?tab=garage');await expect(page.locator('.ah-garage-vehicle')).toHaveCount(1);await page.screenshot({path:'scratch/autohub-qa/profile-garage-desktop.png',fullPage:true});
  15 | });
  16 | 
  17 | test('garage edits persist load indices while preserving unrelated preferences and delete requires confirmation',async({page})=>{
  18 |  const fixture=await fixtures(page);await page.goto('/profil?tab=garage');await page.locator('[data-edit-vehicle="garage-1"]').click();await page.locator('[name="winter_loadIndex"]').fill('106');await page.locator('[name="winter_speedRating"]').selectOption('H');await page.locator('[name="winter_xl"]').check();await page.locator('[data-garage-form] [type="submit"]').click();await expect(page.locator('[data-profile-status]')).toContainText('shranjene');expect(fixture.prefs().sentinel).toBe('keep');expect(fixture.prefs().vehicles[0].tires.winter.loadIndex).toBe(106);await page.reload();await page.locator('[data-edit-vehicle="garage-1"]').click();await expect(page.locator('[name="winter_speedRating"]')).toHaveValue('H');await page.locator('[data-delete-vehicle="garage-1"]').click();await expect(page.locator('dialog')).toContainText('Oglasov in rezervacij ne spremeni');await page.keyboard.press('Escape');await expect(page.locator('dialog')).toHaveCount(0);await expect(page.locator('.ah-garage-vehicle')).toHaveCount(1);
  19 | });
  20 | 
  21 | test('failed garage writes keep input and unsaved edits are guarded',async({page})=>{
  22 |  await fixtures(page,{reject:true});await page.goto('/profil?tab=garage');await page.locator('[data-edit-vehicle="garage-1"]').click();await page.locator('[name="nickname"]').fill('Neshranjen avto');await page.locator('[data-garage-form] [type="submit"]').click();await expect(page.locator('[data-form-error]')).toContainText('zavrnjeno');await expect(page.locator('[name="nickname"]')).toHaveValue('Neshranjen avto');await page.locator('[data-profile-tab="favourites"]').click();await expect(page.locator('dialog')).toContainText('neshranjene');await page.keyboard.press('Escape');await expect(page.locator('dialog')).toHaveCount(0);await expect(page.locator('[name="nickname"]')).toHaveValue('Neshranjen avto');
  23 | });
  24 | 
  25 | test('browser back preserves unsaved garage input until it is explicitly discarded',async({page})=>{
  26 |  await fixtures(page);await page.goto('/primerjava');await page.evaluate(()=>window.navigateTo('/profil?tab=garage'));await page.locator('[name="nickname"]').fill('Neshranjen vnos');await page.goBack();await expect(page.locator('dialog')).toContainText('neshranjene');await page.keyboard.press('Escape');await expect(page.locator('dialog')).toHaveCount(0);await expect(page.locator('[name="nickname"]')).toHaveValue('Neshranjen vnos');await page.evaluate(()=>{window.navigateTo('/primerjava');});await page.locator('dialog [data-discard]').click();await expect(page.locator('.ah-compare-page')).toBeVisible();
  27 | });
  28 | 
  29 | test('signing out closes the private workspace even with an unsaved form',async({page})=>{
  30 |  await fixtures(page);await page.goto('/profil?tab=garage');await page.locator('[name="nickname"]').fill('Ne shranjuj');await page.locator('#ahAccountButton').click();await page.locator('#ahLogout').click();await expect(page).toHaveURL('http://localhost:4173/');await expect(page.locator('.ah-profile-page')).toHaveCount(0);await expect(page.locator('dialog')).toHaveCount(0);
  31 | });
  32 | 
  33 | test('personal details save through auth and the native profile supports English',async({page})=>{
  34 |  await fixtures(page);await page.goto('/profil?tab=settings');await expect(page.locator('[data-personal-form]')).toBeVisible();await page.locator('[name="display_name"]').fill('Novo ime');await page.locator('[data-personal-form] [type="submit"]').click();await expect(page.locator('[data-profile-status]')).toContainText('shranjene');await expect(page.locator('.ah-profile-identity h1')).toHaveText('Novo ime');await page.screenshot({path:'scratch/autohub-qa/profile-settings-desktop.png',fullPage:true});await page.evaluate(()=>localStorage.setItem('avto_lang','en'));await page.reload();await expect(page.locator('[data-profile-tab="garage"]')).toContainText('My garage');await expect(page.locator('#vp-personal h2')).toHaveText('Personal details');
  35 | });
  36 | 
  37 | test('history is separate per user, may be disabled and can be cleared without changing favourites',async({page})=>{
  38 |  const fixture=await fixtures(page);await page.goto('/oglas?id=vehicle-0');await expect(page.locator('.ah-listing-summary')).toBeVisible();await page.goto('/profil?tab=recent');await expect(page.locator('.ah-profile-listing')).toHaveCount(1);await page.locator('[data-history-toggle]').uncheck();await page.goto('/oglas?id=vehicle-1');await expect(page.locator('.ah-listing-summary')).toBeVisible();await page.goto('/profil?tab=recent');await expect(page.locator('.ah-profile-listing')).toHaveCount(1);await page.locator('[data-clear-history]').click();await page.locator('dialog [type="submit"]').click();await expect(page.locator('.ah-profile-listing')).toHaveCount(0);expect(fixture.prefs().favourites).toHaveLength(5);
  39 | });
  40 | 
  41 | test('reference 60 comparison supports differences, field order, fourth vehicle and replacement',async({page})=>{
  42 |  await fixtures(page,{compare:rows.slice(0,3).map(row=>({id:row.id,title:row.title}))});await page.goto('/primerjava');await expect(page.locator('.ah-compare-car')).toHaveCount(3);await expect(page.locator('[data-compare-row="price"] td.is-best')).toContainText('23.000');await page.locator('[data-differences]').check();await expect(page.locator('[data-compare-row="year"]')).toHaveCount(0);await page.locator('[data-edit-fields]').click();await page.locator('dialog input[value="fuel"]').uncheck();await page.locator('dialog [data-move-field="mileage"][data-offset="-1"]').click();await page.locator('dialog [type="submit"]').click();await expect(page.locator('dialog')).toHaveCount(0);await page.locator('[data-add-compare]').first().click();await page.locator('[data-add-compared="vehicle-3"]').click();await expect(page.locator('.ah-compare-car')).toHaveCount(4);await page.reload();await expect(page.locator('.ah-compare-car')).toHaveCount(4);await expect(page.locator('[data-compare-row="fuel"]')).toHaveCount(0);await page.screenshot({path:'scratch/autohub-qa/compare-desktop.png',fullPage:true});
  43 | });
  44 | 
  45 | test('reference 60 retains a sold column and replaces one vehicle when the comparison is full',async({page})=>{
  46 |  const replacement={...rows[0],id:'replacement',title:'Drugo vozilo',price:30000};await fixtures(page,{compare:rows.slice(0,3).concat(rows[4]).map(row=>({id:row.id})),extra:[replacement]});await page.goto('/primerjava');await expect(page.locator('.ah-compare-car')).toHaveCount(4);await expect(page.locator('.ah-compare-car').filter({hasText:'Tesla'})).toContainText('Prodan');await page.locator('.ah-workspace-heading [data-add-compare]').click();await page.locator('[data-add-compared="replacement"]').click();await expect(page.locator('dialog select[name="replace"]')).toBeVisible();await page.locator('dialog select[name="replace"]').selectOption('vehicle-4');await page.locator('dialog:has([name="replace"]) [type="submit"]').click();await expect(page.locator('.ah-compare-car')).toHaveCount(4);await expect(page.locator('.ah-compare-car').filter({hasText:'Tesla'})).toHaveCount(0);await expect(page.locator('.ah-compare-car').filter({hasText:'Drugo vozilo'})).toHaveCount(1);
  47 | });
  48 | 
  49 | test('shared comparison is read only and excludes contacts without overwriting local selection',async({page,context})=>{
  50 |  await fixtures(page,{compare:rows.slice(0,2).map(row=>({id:row.id}))});await context.grantPermissions(['clipboard-read','clipboard-write']);await page.goto('/primerjava');await page.locator('[data-share-compare]').click();const link=await page.locator('[data-shared-link]').inputValue();expect(link).toContain('contacts=0');await page.locator('dialog [type="submit"]').click();await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe(link);await page.evaluate(url=>{const target=new URL(url);return window.navigateTo(target.pathname+target.search);},link);await expect(page.locator('[data-remove-compared]')).toHaveCount(0);await expect(page.locator('[data-compare-row="contact"]')).toHaveCount(0);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('avto_compare')).length)).toBe(2);
  51 | });
  52 | 
  53 | test('estimate uses entered mileage and actual prices and saves only after explicit action',async({page})=>{
  54 |  const fixture=await fixtures(page);await page.goto('/oceni-vrednost?vehicle=garage-1');await expect(page.locator('[name="model"]')).toHaveValue('RAV4');await page.screenshot({path:'scratch/autohub-qa/estimate-form-desktop.png',fullPage:true});await page.locator('[data-estimate-form] [type="submit"]').click();await expect(page.locator('.ah-estimate-price')).toContainText('24.500');expect(fixture.prefs().vehicles[0].valuation).toBeUndefined();await page.locator('[data-save-estimate]').click();await expect(page.locator('[data-estimate-status]')).toContainText('shranjena');expect(fixture.prefs().vehicles[0].valuation.price).toBe(24500);await page.screenshot({path:'scratch/autohub-qa/estimate-result-desktop.png',fullPage:true});await page.locator('[data-edit-estimate]').click();await page.locator('[name="mileageKm"]').fill('500000');await page.locator('[data-estimate-form] [type="submit"]').click();await expect(page.locator('.ah-estimate-price')).toContainText('Premalo podatkov');
  55 | });
  56 | 
  57 | test('estimate data errors remain visible without inventing a fallback valuation',async({page})=>{
> 58 |  await fixtures(page,{failFeed:true});await page.goto('/oceni-vrednost');await expect(page.locator('[data-estimate-form]')).toBeVisible();await page.locator('[name="make"]').fill('Toyota');await page.locator('[name="model"]').fill('RAV4');await page.locator('[name="year"]').fill('2019');await page.locator('[name="mileageKm"]').fill('112400');await page.locator('[data-estimate-form] [type="submit"]').click();await expect(page.locator('[data-estimate-error]')).toContainText('Feed ni na voljo');await expect(page.locator('.ah-estimate-price')).toHaveCount(0);
     |                                                                                                                                                                               ^ Error: locator.fill: Test timeout of 30000ms exceeded.
  59 | });
  60 | 
  61 | test('map filters, detail panel and remembered area preserve the map route',async({page})=>{
  62 |  await fixtures(page,{signed:false});await page.goto('/zemljevid');await expect(page.locator('.ah-business-map-page')).toBeVisible();await page.locator('[data-map-filters]').click();await page.locator('dialog [name="city"]').selectOption('Ljubljana');await page.locator('dialog [name="brand"]').selectOption('Toyota');await page.locator('dialog [type="submit"]').click();await expect(page.locator('dialog')).toHaveCount(0);await expect(page).toHaveURL(/zemljevid/);await expect(page.locator('.ah-business-card')).not.toHaveCount(0);await page.locator('[data-select-business]').first().click();await expect(page.locator('[data-map-detail]')).toBeVisible();await page.locator('[data-remember-area]').check();expect(await page.evaluate(()=>localStorage.getItem('avto_business_map_area'))).not.toBeNull();await page.screenshot({path:'scratch/autohub-qa/map-desktop.png',fullPage:true});await page.locator('[data-directory-mode="list"]').click();await expect(page.locator('.ah-directory-map-panel')).toBeHidden();
  63 | });
  64 | 
  65 | test('denied location and failed map tiles preserve the business list',async({page})=>{
  66 |  await fixtures(page,{signed:false});await page.route(/tile\.openstreetmap\.org/,route=>route.abort());await page.addInitScript(()=>{Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_success,failure)=>failure({code:1,message:'denied'})}});});await page.goto('/zemljevid');await expect(page.locator('.ah-business-card').first()).toBeVisible();await expect(page.locator('[data-directory-error]')).toContainText('Podlage zemljevida');await page.locator('[data-location]').click();await expect(page.locator('[data-directory-error]')).toContainText('Lokacije ni mogoče');await page.locator('[data-directory-mode="list"]').click();await expect(page.locator('.ah-business-card').first()).toBeVisible();
  67 | });
  68 | 
  69 | test('profile card motion and comparison dialogs match the shared motion contract',async({browser})=>{
  70 |  const context=await browser.newContext({baseURL:'http://localhost:4173',viewport:{width:1440,height:1000},recordVideo:{dir:'scratch/autohub-qa/vehicle-motion',size:{width:1440,height:1000}}});const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));await fixtures(page,{compare:rows.slice(0,3).map(row=>({id:row.id}))});await page.goto('/profil');const card=page.locator('.ah-profile-listing').first();await expect(card).toBeVisible();await card.hover();await expect.poll(()=>card.evaluate(el=>getComputedStyle(el).transform)).toBe('matrix(1, 0, 0, 1, 0, -3)');await page.mouse.move(0,0);await expect.poll(()=>card.evaluate(el=>getComputedStyle(el).transform)).toBe('none');await page.locator('[data-profile-tab="garage"]').click();await page.locator('[data-edit-vehicle]').click();await page.locator('[name="nickname"]').fill('Začasni vnos');await page.locator('[data-profile-tab="settings"]').click();await expect(page.locator('dialog')).toBeVisible();await page.locator('[data-discard]').click();await expect(page.locator('[data-personal-form]')).toBeVisible();await page.goto('/primerjava');await page.locator('[data-edit-fields]').click();await expect(page.locator('dialog')).toBeVisible();await page.keyboard.press('Escape');await expect(page.locator('dialog')).toHaveCount(0);await expect(page.locator('[data-edit-fields]')).toBeFocused();expect(errors).toEqual([]);await context.close();
  71 | });
  72 | 
  73 | test('mobile profile, comparison, estimate and map fit and reduced motion remains usable',async({page})=>{
  74 |  await fixtures(page,{compare:rows.slice(0,4).map(row=>({id:row.id}))});await page.emulateMedia({reducedMotion:'reduce'});test.setTimeout(60000);for(const width of [360,390,768,1024]){await page.setViewportSize({width,height:900});for(const url of ['/profil?tab=garage','/primerjava','/oceni-vrednost','/zemljevid']){await page.goto(url);await expect(page.locator('.ah-profile-page,.ah-compare-page,.ah-estimate-page,.ah-business-map-page')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${url} at ${width}`).toBe(true);}}await page.setViewportSize({width:390,height:844});await page.goto('/profil?tab=garage');await expect(page.locator('[data-garage-form]')).toBeVisible();await page.locator('[data-profile-tab="settings"]').click();await expect(page.locator('[data-personal-form]')).toBeVisible();await page.locator('[data-profile-tab="garage"]').click();await expect(page.locator('[data-garage-form]')).toBeVisible();expect(await page.locator('.ah-profile-header').evaluate(el=>getComputedStyle(el).pointerEvents)).toBe('auto');await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'scratch/autohub-qa/profile-mobile.png',fullPage:true});
  75 | });
  76 | 
```
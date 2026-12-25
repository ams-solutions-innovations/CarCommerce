import { test,expect } from '@playwright/test';
test.setTimeout(30000);
test.describe.configure({mode:'parallel'});
test('MojaNavtika retains its existing login and registration',async({page})=>{await page.route(/supabase\.co/,route=>route.abort());await page.goto('http://localhost:4174/prijava');await expect(page.locator('#loginForm')).toBeVisible();await expect(page.locator('.ah-account-page')).toHaveCount(0);await page.goto('http://localhost:4174/registracija');await expect(page.locator('#registerForm')).toBeVisible();await expect(page.locator('.ah-account-page')).toHaveCount(0);});
const uid='99999999-8888-4777-a666-555555555555';
async function fixture(page,{signed=false,intro='',confirm=true,fail='',google=false,mfa=false,failSave=false,partialServices=false,company}={}){
 const user={id:uid,email:'account@example.test',aud:'authenticated',role:'authenticated',email_confirmed_at:confirm?'2026-10-13T00:00:00Z':null,factors:mfa?[{id:'factor-1',factor_type:'totp',status:'verified'}]:[],user_metadata:{display_name:'Testni uporabnik',...(company?{company}:{}),...(intro?{autohub_intro:intro}:{}),...(google?{}:{terms_accepted_at:'2026-10-13T00:00:00Z',region:'Osrednjeslovenska'})}};
 const session=()=>{const enc=value=>Buffer.from(JSON.stringify(value)).toString('base64url'),exp=Math.floor(Date.now()/1000)+3600;return {access_token:`${enc({alg:'HS256',typ:'JWT'})}.${enc({sub:uid,aud:'authenticated',role:'authenticated',exp,aal:verified?'aal2':'aal1',amr:[{method:'password',timestamp:Math.floor(Date.now()/1000)}]})}.test`,refresh_token:'fixture',expires_at:exp,expires_in:3600,token_type:'bearer',user};};
 let rejectedService=false;let prefs={sentinel:'keep',vehicles:[{id:'car-keep'}],favourites:[{listingId:'keep'}]},stamp=0,business=null,services=[],verified=false;const requests=[];
 await page.setViewportSize({width:1440,height:1100});await page.addInitScript(({signed,session})=>{if(!localStorage.getItem('avto_lang'))localStorage.setItem('avto_lang','sl');localStorage.removeItem('theme');if(signed)localStorage.setItem('sb-placeholder-auth-token',JSON.stringify(session));},{signed,session:session()});
 await page.route(/supabase\.co/,async route=>{const req=route.request(),url=new URL(req.url()),path=url.pathname;requests.push({path,method:req.method(),body:req.postData()?req.postDataJSON():null});let body=[];
  if(path==='/auth/v1/signup')body={user,session:null};
  if(path==='/auth/v1/token'){if(fail)return route.fulfill({status:fail==='rate'?429:400,contentType:'application/json',headers:{'x-supabase-api-version':'2024-01-01','access-control-expose-headers':'X-Supabase-Api-Version'},body:JSON.stringify({code:fail==='unconfirmed'?'email_not_confirmed':fail==='rate'?'over_request_rate_limit':'invalid_credentials',message:'Invalid login credentials'})});body=session();}
  if(path==='/auth/v1/user'){if(req.method()==='PUT'){const data=req.postDataJSON();Object.assign(user.user_metadata,data.data||{});}body={...user,factors:mfa?[{id:'factor-1',factor_type:'totp',status:'verified'}]:[]};}
  if(path.includes('/factors/')&&path.endsWith('/challenge'))body={id:'challenge-1'};
  if(path.includes('/factors/')&&path.endsWith('/verify')){verified=true;body={...session(),access_token:session().access_token.replace('.test','.test')};}
  if(path==='/rest/v1/profiles'){if(req.method()==='PATCH'){if(failSave)return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({message:'Shranjevanje zavrnjeno'})});prefs=req.postDataJSON().prefs;stamp++;}body={id:uid,email:user.email,display_name:user.user_metadata.display_name,prefs,updated_at:new Date(Date.UTC(2026,9,13,10,0,stamp)).toISOString()};if(req.method()==='PATCH'&&!req.headers().accept?.includes('vnd.pgrst.object'))body=[body];}
  if(path==='/rest/v1/businesses'){if(req.method()==='POST')business=req.postDataJSON();if(req.method()==='PATCH')business={...business,...req.postDataJSON()};body=business;}
  if(path==='/rest/v1/services'){if(req.method()==='POST'){if(partialServices&&services.length===1&&!rejectedService){rejectedService=true;return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({message:'Storitev zavrnjena'})});}const data=req.postDataJSON();services.push({...data,id:'service-'+services.length});body={id:services.at(-1).id};}else body=services;}
  if(path==='/rest/v1/listings')body=[{id:'toyota',owner_id:uid,brand:'Toyota',model:'RAV4',title:'Toyota RAV4',price:25000,year:2020,item_type:'vehicle',status:'active',platform:'avto',data:{category:'avto',fuel:'Hybrid',country:'SI',location:{city:'Ljubljana',region:'Osrednjeslovenska'},images:{exterior:['/brand/autohub/19b2696b50d78da5a5d7dfa453e67ce0.webp']}}}];
  return route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
 });return {requests,prefs:()=>prefs,business:()=>business,services:()=>services,verified:()=>verified};
}
async function registration(page){await page.goto('/registracija');await page.locator('#fullname').fill('Testna oseba');await page.locator('#email').fill('NEW@EXAMPLE.TEST');await page.locator('#region').selectOption('Osrednjeslovenska');await page.locator('#password').fill('StrongPassword123!');await page.locator('[name="terms"]').check();}
test('registration uses confirmed-email flow and never writes a profile before confirmation',async({page})=>{const f=await fixture(page);await registration(page);await page.locator('#registerForm [type="submit"]').click();await expect(page).toHaveURL(/potrdi-eposto/);await expect(page.locator('.ah-account-email')).toHaveText('new@example.test');const signup=f.requests.find(r=>r.path.endsWith('/signup'));expect(signup.body.email).toBe('new@example.test');expect(signup.body.data.terms_accepted_at).toBeTruthy();expect(signup.body.data.autohub_intro).toBe('private');expect(f.requests.filter(r=>r.path==='/rest/v1/profiles'&&r.method!=='GET')).toHaveLength(0);expect(await page.evaluate(()=>sessionStorage.getItem('avto_account_pending'))).not.toContain('StrongPassword');await page.locator('[data-resend]').click();await expect(page.locator('[data-account-status]')).toContainText('sprejeta');await expect(page.locator('[data-resend]')).toBeDisabled();expect(f.requests.some(r=>r.path.endsWith('/resend'))).toBe(true);});
test('terms are required and password visibility strength preserve the value',async({page})=>{await fixture(page);await registration(page);await page.locator('[name="terms"]').uncheck();await page.locator('#registerForm [type="submit"]').click();await expect(page).toHaveURL(/registracija/);await expect(page.locator('[data-strength-label]')).toHaveText('Dobro');await page.locator('[data-toggle-password]').click();await expect(page.locator('#password')).toHaveAttribute('type','text');await expect(page.locator('#password')).toHaveValue('StrongPassword123!');});
test('switching account kind preserves typed contact data',async({page})=>{await fixture(page);await registration(page);await page.locator('[data-account-kind="business"]').click();await expect(page.locator('#fullname')).toHaveValue('Testna oseba');await expect(page.locator('#password')).toHaveValue('StrongPassword123!');await page.locator('[data-account-kind="private"]').click();await expect(page.locator('#region')).toHaveValue('Osrednjeslovenska');await expect(page.locator('[name="terms"]')).toBeChecked();});
for(const fail of ['invalid','unconfirmed','rate'])test(`login ${fail} keeps form and displays actionable state`,async({page})=>{await fixture(page,{fail});await page.goto('/prijava');await page.locator('#email').fill('account@example.test');await page.locator('#password').fill('wrongpassword');await page.locator('#loginForm [type="submit"]').click();await expect(page.locator('[data-account-error]')).toContainText(fail==='unconfirmed'?'še ni potrjena':fail==='rate'?'Preveč':'Napačen e-poštni naslov ali geslo.');await expect(page.locator('#email')).toHaveValue('account@example.test');if(fail==='unconfirmed')await expect(page.locator('a[href="/potrdi-eposto"]')).toBeVisible();});
test('an unfinished business account is reminded on the dashboard',async({page})=>{await fixture(page,{signed:true,intro:'business'});await page.goto('/dashboard');const notice=page.locator('.ah-seller-business-notice');await expect(notice).toContainText('Poslovni račun še ni dokončan');await notice.getByRole('link',{name:'Nadaljuj vnos'}).click();await expect(page).toHaveURL(/poslovni-uvod/);});
test('a private account sees no business reminder',async({page})=>{await fixture(page,{signed:true,intro:'private'});await page.goto('/dashboard');await expect(page.locator('.ah-seller-dashboard-identity')).toBeVisible();await expect(page.locator('.ah-seller-business-notice')).toHaveCount(0);});
test('the page after registration keeps its buttons apart and shows a transparent car',async({page})=>{await fixture(page);await page.goto('/registracija');await expect(page.locator('.ah-account-car')).toHaveAttribute('src',/\.webp$/);await registration(page);await page.locator('#registerForm [type="submit"]').click();const pills=page.locator('.ah-account-panel>.ah-pill');await expect(pills).toHaveCount(2);const [a,b]=[await pills.nth(0).boundingBox(),await pills.nth(1).boundingBox()];expect(b.x>=a.x+a.width+8||b.y>=a.y+a.height+8).toBe(true);});
const denied='error=access_denied&error_description=x',expired='#error=access_denied&error_code=otp_expired&error_description=x';
for(const [name,from,to,message] of [
 ['Google cancelled at sign-in','/zacetek?'+denied+'&next=%2Fdashboard#'+denied+'&sb=',/\/prijava\?/,'Prijava z Googlom je bila preklicana'],
 ['Google cancelled at business registration','/zacetek?'+denied+'&kind=business#'+denied+'&sb=',/\/registracija\?.*kind=business/,'Prijava z Googlom je bila preklicana'],
 ['Google failure','/zacetek?error=server_error&error_code=unexpected_failure&next=%2Fdashboard',/\/prijava\?/,'Prijava z Googlom ni uspela'],
 ['expired confirmation link','/zacetek?kind=private'+expired,/\/potrdi-eposto\?/,'je potekla'],
 ['expired sign-in link','/zacetek?next=%2Fprofil'+expired,/\/prijava\?/,'je potekla'],
 ['expired password link','/ponastavi-geslo'+expired,/\/ponastavi-geslo/,'je potekla'],
 ['MojaNavtika cancelled sign-in','http://localhost:4174/zacetek?'+denied,/4174\/prijava\?/,'Prijava z Googlom je bila preklicana'],
 ['Google cancelled in a sign-in dialog','/?'+denied+'#'+denied+'&sb=',/\/prijava\?/,'Prijava z Googlom je bila preklicana'],
])test(`failed callback is explained: ${name}`,async({page})=>{await fixture(page);await page.goto(from);await expect(page).toHaveURL(to);await expect(page.locator('[data-account-error],#error-message').first()).toContainText(message);if(name.includes('business'))await expect(page.locator('[data-account-kind="business"]')).toHaveAttribute('aria-selected','true');});
for (const [name, start, button] of [
    ['sign-in', '/prijava', '#googleLoginBtn'],
    ['registration', '/registracija', '#googleRegisterBtn'],
]) test(`MojaNavtika explains a Google ${name} the person cancelled`, async ({page}) => {
    await fixture(page);
    // Supabase sends the person back to the address the button asked for.
    await page.route(/\/auth\/v1\/authorize/, route => {
        const back = new URL(route.request().url()).searchParams.get('redirect_to') + '?' + denied + '#' + denied + '&sb=';
        return route.fulfill({contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back)})</script>`});
    });
    await page.goto('http://localhost:4174' + start);
    await page.locator(button).click();
    await expect(page.locator('#error-message')).toHaveText('Prijava z Googlom je bila preklicana. Poskusite znova.');
    await expect(page).toHaveURL('http://localhost:4174/prijava?error=access_denied');
    // The message must not catch the person who goes back.
    await page.goBack();
    await expect(page).not.toHaveURL(/error=/);
});
test('a signed-in person stays on the home page after a cancelled Google sign-in', async ({page}) => {
    await fixture(page, {signed: true});
    await page.goto('/?' + denied + '#' + denied);
    await expect(page.locator('#app-container')).toHaveAttribute('data-view', 'home');
    await expect(page).toHaveURL(/\/\?error=access_denied/);
});
test('session-only login stays out of persistent storage and rejects an external return',async({page})=>{await fixture(page);await page.goto('/prijava?next=https%3A%2F%2Fevil.example');await page.locator('#email').fill('account@example.test');await page.locator('#password').fill('password');await page.locator('[name="remember"]').uncheck();await page.locator('#loginForm [type="submit"]').click();await expect(page).toHaveURL(/dashboard/);expect(await page.evaluate(()=>localStorage.getItem('sb-placeholder-auth-token'))).toBeNull();expect(await page.evaluate(()=>sessionStorage.getItem('sb-placeholder-auth-token'))).toBeTruthy();});
test('magic login does not create accounts and recovery only reports accepted sending',async({page})=>{const f=await fixture(page);await page.goto('/prijava');await page.locator('#email').fill('account@example.test');await page.locator('[data-email-link]').click();await expect(page.locator('[data-account-status]')).toContainText('povezavo');expect(f.requests.find(r=>r.path.endsWith('/otp')).body.create_user).toBe(false);await page.goto('/pozabljeno-geslo');await page.locator('#email').fill('account@example.test');await page.locator('[type="submit"]').click();await expect(page.locator('[data-account-status]')).toContainText('Če račun obstaja');expect(f.requests.some(r=>r.path.endsWith('/recover'))).toBe(true);});
test('password reset checks session and confirmation before updating',async({page})=>{const f=await fixture(page,{signed:true});await page.goto('/ponastavi-geslo');await page.locator('#password').fill('NewPassword123!');await page.locator('#confirmPassword').fill('OtherPassword123!');await page.locator('[type="submit"]').click();await expect(page.locator('[data-account-error]')).toContainText('ujemata');expect(f.requests.filter(r=>r.path==='/auth/v1/user'&&r.method==='PUT')).toHaveLength(0);await page.locator('#confirmPassword').fill('NewPassword123!');await page.locator('[type="submit"]').click();await expect(page.locator('[data-account-status]')).toContainText('shranjeno');expect(f.requests.find(r=>r.method==='PUT').body.password).toBe('NewPassword123!');});
test('private onboarding opens results and saves optional choices without dropping profile data', async ({page}) => {
    const f = await fixture(page, {signed: true});
    await page.goto('/zacetek');
    await page.locator('[data-intent="buy"]').click();
    await expect(page.locator('[data-intro-form] [type="submit"]')).toHaveText('Poglej oglase');
    await expect(page.locator('.ah-intro-options')).not.toHaveAttribute('open', '');
    await page.locator('.ah-intro-options summary').click();
    await page.locator('[data-intro-brand="Toyota"]').click();
    await page.locator('[data-intro-category="moto"]').click();
    await page.locator('[data-intro-brand="Honda"]').click();
    await page.locator('[data-intro-category="avto"]').click();
    await expect(page.locator('[data-intro-brand="Toyota"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[name="createSearch"]').check();
    await page.locator('[name="searchName"]').fill('Moja Toyota');
    await page.locator('[data-intro-form] [type="submit"]').click();
    await expect(page).toHaveURL(/\/oglasi\?/);
    await expect(page.locator('.listing-card')).toHaveAttribute('data-car-id', 'toyota');
    expect(f.prefs()).toMatchObject({
        sentinel: 'keep', vehicles: [{id: 'car-keep'}], favourites: [{listingId: 'keep'}],
        autohubOnboarding: {
            completed: true, savedSearch: {name: 'Moja Toyota'},
            choices: {moto: {brands: ['Honda']}},
        },
    });
    const savedSearch = f.prefs().autohubOnboarding.savedSearch;
    await page.goto('/zacetek');
    await page.locator('[data-intro-category="moto"]').click();
    await page.locator('[data-intro-form] [type="submit"]').click();
    await expect(page).toHaveURL(/\/oglasi\?cat=moto/);
    expect(f.prefs().autohubOnboarding.savedSearch).toEqual(savedSearch);
});
test('Google onboarding requires consent and returns to a safe original destination', async ({page}) => {
    const f = await fixture(page, {signed: true, google: true});
    await page.goto('/zacetek?next=%2Fprofil%3Ftab%3Dgarage');
    const terms = page.locator('[name="terms"]');
    const buy = page.locator('[data-intent="buy"]');
    await page.locator('[data-intro-skip]').click();
    await expect(terms).toBeVisible();
    expect(f.prefs().autohubOnboarding).toBeUndefined();
    await terms.check();
    await buy.press('Space');
    await expect(terms).toBeChecked();
    await expect(buy).toBeFocused();
    await expect(buy).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-intro-form] [type="submit"]').click();
    await expect(page).toHaveURL(/\/profil\?tab=garage/);
    expect(f.prefs().autohubOnboarding.termsAcceptedAt).toBeTruthy();
    await page.goto('/zacetek?next=https%3A%2F%2Fexample.test%2F');
    await expect(page).toHaveURL(/localhost:4173\/oglasi$/);
});
test('failed onboarding write preserves input and does not claim completion',async({page})=>{const f=await fixture(page,{signed:true,failSave:true});await page.goto('/zacetek');await page.locator('[data-intent="sell"]').click();await page.locator('[type="submit"]').click();await expect(page.locator('[data-intro-error]')).toContainText('zavrnjeno');await expect(page.locator('[data-intent="sell"]')).toHaveAttribute('aria-pressed','true');expect(f.prefs().autohubOnboarding).toBeUndefined();});
async function company(page){await page.goto('/poslovni-uvod');for(const [key,value] of Object.entries({name:'Testno podjetje',taxId:'12345678',address:'Testna ulica 1',city:'Ljubljana',phone:'+38641123456'}))await page.locator(`[name="${key}"]`).fill(value);await page.locator('[name="authority"]').check();await page.locator('[type="submit"]').click();}
test('enrolled MFA requires a real challenge and verification response',async({page})=>{const f=await fixture(page,{mfa:true});await page.goto('/prijava?next=%2Fprofil');await page.locator('#email').fill('account@example.test');await page.locator('#password').fill('password');await page.locator('#loginForm [type="submit"]').click();await expect(page.locator('[name="code"]')).toBeVisible();expect(f.verified()).toBe(false);await page.locator('[name="code"]').fill('123456');await page.locator('[type="submit"]').click();await expect.poll(()=>f.verified()).toBe(true);await expect(page).toHaveURL(url=>url.pathname==='/profil');expect(f.requests.find(r=>r.path.endsWith('/verify')).body.code).toBe('123456');});
test('registration supports English and normal-motion entry with no page errors',async({page})=>{await fixture(page);const errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('/registracija');await page.evaluate(()=>localStorage.setItem('avto_lang','en'));await page.reload();await expect(page.locator('#googleRegisterBtn')).toContainText('Continue with Google');await expect(page.locator('[name="terms"]').locator('..')).toContainText('I agree');expect(await page.locator('.ah-account-panel').evaluate(el=>getComputedStyle(el).animationDuration)).toBe('0.28s');await page.evaluate(()=>document.fonts.ready);await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.target?.matches?.('.ah-account-panel,.ah-onboarding-card')).map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:'scratch/autohub-qa/account-register-desktop.png',fullPage:true});expect(errors).toEqual([]);});
test('business drafts survive reload and creation cannot grant verification',async({page})=>{const f=await fixture(page,{signed:true});await company(page);await expect(page.locator('[data-business-role="dealer"]')).toBeVisible();expect(f.business()).toBeNull();await page.reload();await expect(page.locator('[data-business-role="dealer"]')).toBeVisible();await page.locator('[data-business-role="dealer"]').click();await page.locator('[data-business-role="mechanic"]').click();await page.locator('[name="primaryRole"]').selectOption('mechanic');await page.locator('[type="submit"]').click();await expect(page.locator('.ah-onboarding-card')).toContainText('Podjetje še ni potrjeno');expect(f.prefs().businessRoles).toEqual(['mechanic','dealer']);expect(f.prefs().businessTier).toBe('unverified');expect(f.business().tier).toBeUndefined();expect(f.business().role).toBe('mechanic');await page.locator('[type="submit"]').click();await page.locator('[data-business-step="profile"]').click();await page.locator('[name="tagline"]').fill('Servis v Ljubljani');await expect(page.locator('[data-preview-tagline]')).toHaveText('Servis v Ljubljani');await page.locator('[type="submit"]').click();await expect.poll(()=>f.business().data.tagline).toBe('Servis v Ljubljani');await expect(page.locator('[data-business-step="services"]')).toBeVisible();await page.locator('[data-business-step="services"]').click();await page.locator('[name="template"][value="0"]').check();await page.locator('[name="price_0"]').fill('89');await page.locator('[type="submit"]').click();await expect.poll(()=>f.services().length).toBe(1);await expect(page.locator('[data-business-step="services"]')).toBeVisible();expect(f.services()[0].active).toBe(false);expect(f.services()[0].price).toBe(89);await page.locator('[data-business-step="services"]').click();await expect(page.locator('[name="template"][value="0"]')).toBeDisabled();await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.target?.matches?.('.ah-account-panel,.ah-onboarding-card')).map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:'scratch/autohub-qa/business-prices.png',fullPage:true});});
test('account pages fit mobile and respect reduced motion',async({page})=>{await fixture(page);await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/registracija');await expect(page.locator('#registerForm')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await page.locator('.ah-account-panel').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.target?.matches?.('.ah-account-panel,.ah-onboarding-card')).map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:'scratch/autohub-qa/account-register-mobile.png',fullPage:true});});
test('partially saved price templates retry without duplicates',async({page})=>{const f=await fixture(page,{signed:true,partialServices:true});await company(page);await page.locator('[data-business-role="mechanic"]').click();await page.locator('[type="submit"]').click();await expect(page.locator('.ah-onboarding-card')).toContainText('Podjetje še ni potrjeno');await page.locator('[type="submit"]').click();await page.locator('[data-business-step="services"]').click();await page.locator('[name="template"][value="0"]').check();await page.locator('[name="template"][value="1"]').check();await page.locator('[type="submit"]').click();await expect(page.locator('[data-business-error]')).toContainText('zavrnjena');expect(f.services()).toHaveLength(1);await page.locator('[type="submit"]').click();await expect(page.locator('[data-business-step="services"]')).toBeVisible();expect(f.services()).toHaveLength(2);expect(new Set(f.services().map(service=>service.name)).size).toBe(2);});
test('mobile onboarding has a readable dark form and opens results from the first view', async ({browser}) => {
    const context = await browser.newContext({hasTouch: true, viewport: {width: 390, height: 844}});
    try {
        const page = await context.newPage();
        await fixture(page, {signed: true});
        await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
            document.body.classList.add('dark-mode');
        }, {once: true}));
        await page.setViewportSize({width: 390, height: 844});
        await page.goto('http://localhost:4173/zacetek');
        const submit = page.locator('[data-intro-form] [type="submit"]');
        await expect(submit).toBeInViewport();
        await expect(page.locator('.ah-onboarding-card')).toHaveCSS('background-color', 'rgb(19, 35, 58)');
        const buy = page.locator('[data-intent="buy"]');
        await buy.tap();
        await expect(buy).toHaveAttribute('aria-pressed', 'true');
        await page.locator('[data-intro-category="moto"]').tap();
        await expect(page.locator('.ah-intro-options')).not.toHaveAttribute('open', '');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await submit.tap();
        await expect(page).toHaveURL(/\/oglasi\?cat=moto/);
    } finally {
        await context.close();
    }
});
test('a different signed-in account cannot confirm the pending registration', async ({page}) => {
  await fixture(page, {signed:true});
  await registration(page);
  await page.locator('#registerForm [type="submit"]').click();
  await expect(page).toHaveURL(/potrdi-eposto/);
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.ah-account-email')).toHaveText('new@example.test');
  await expect(page.locator('[data-resend]')).toBeVisible();
});
const navtika = 'http://localhost:4174';
const marina = { name: 'Marina Test', taxId: 'SI12345678', address: 'Obala 1, Koper', roles: ['dealer'] };
test('MojaNavtika registration waits for the confirmed e-mail and keeps the company', async ({page}) => {
    const f = await fixture(page);
    await page.goto(navtika + '/registracija');
    await page.locator('#tab-business').click();
    for (const [id, value] of Object.entries({
        fullname: 'Testna oseba', email: 'marina@example.test', password: 'StrongPassword123!', 'confirm-password': 'StrongPassword123!',
        'company-name': marina.name, 'tax-id': marina.taxId, address: marina.address,
    })) await page.locator('#biz-' + id).fill(value);
    await page.locator('#bizTerms').check();
    await page.locator('#bizNext1').click();
    await page.locator('label[for="role-dealer"]').click();
    await page.locator('#bizSubmit').click();
    await expect(page).toHaveURL(navtika + '/potrdi-eposto?kind=business');
    const {data} = f.requests.find(r => r.path.endsWith('/signup')).body;
    expect(data).toMatchObject({autohub_intro: 'business', company: marina});
    expect(data.terms_accepted_at).toBeTruthy();
    // The database refuses every write of a person without a session.
    expect(f.requests.filter(r => r.method !== 'GET' && /profiles|businesses/.test(r.path))).toHaveLength(0);
});
test('the first signed-in visit stores the company from registration, once', async ({page}) => {
    const f = await fixture(page, {signed: true, intro: 'business', company: marina});
    await page.goto(navtika + '/zacetek?kind=business');
    await expect(page).toHaveURL(navtika + '/b2b');
    expect(f.business()).toMatchObject({id: uid, owner_id: uid, platform: 'navtika', name: marina.name, data: {taxId: marina.taxId, contact: {address: marina.address}}});
    expect(f.prefs()).toMatchObject({sentinel: 'keep', sellerType: 'business', businessRoles: ['dealer']});
    await page.goto(navtika + '/dashboard');
    await expect(page).toHaveURL(navtika + '/b2b');
    expect(f.requests.filter(r => r.path === '/rest/v1/businesses' && r.method === 'POST')).toHaveLength(1);
});
test('MojaNavtika tells an unconfirmed person what to do', async ({page}) => {
    await fixture(page, {fail: 'unconfirmed'});
    await page.goto(navtika + '/prijava');
    await page.locator('#email').fill('account@example.test');
    await page.locator('#password').fill('StrongPassword123!');
    await page.locator('#loginForm [type="submit"]').click();
    await expect(page.locator('#error-message')).toContainText('še ni potrjena');
    await page.locator('#error-message a').click();
    await expect(page.locator('.ah-account-email')).toHaveText('account@example.test');
});

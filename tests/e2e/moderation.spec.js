import { test, expect } from '@playwright/test';

test.describe.configure({mode:'parallel'});
const uid = '22222222-2222-4222-8222-222222222222';
const listingId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const seller = '11111111-1111-4111-8111-111111111111';
const when = '2026-10-13T08:00:00Z';

const attack = '"><img src=x onerror="window.__xss=1">';
async function fixture(page, platform, role, aal='aal2', hostile=false, own={}) {
  const user = {id:uid,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',
    email_confirmed_at:when,user_metadata:{display_name:'QA',terms_accepted_at:when}};
  const row = {id:listingId,owner_id:seller,platform,status:'active',title:'Primer oglasa',
    brand:'Test',model:'ABC',year:2021,price:20000,item_type:'vehicle',created_at:when,
    data:{category:platform==='avto'?'avto':'colni',contact:{name:'Prodajalec'},images:{exterior:[],interior:[]},...own}};
  if (hostile) {
    Object.assign(row,{title:'Oglas'+attack,brand:'Znamka'+attack,images:['https://x.test/a.webp?'+attack]});
    Object.assign(row.data,{condition:attack,fuel:attack,variant:attack,engineStroke:attack,engineType:attack,batteryKwh:attack,
      images:{exterior:['https://x.test/a.webp?'+attack],interior:[attack]}});
  }
  const profile = {id:uid,is_admin:role==='admin',display_name:'QA',prefs:{role}};
  const writes = [];
  let cases = [{id:'33333333-3333-4333-8333-333333333333',listing_id:listingId,seller_id:seller,
    platform,status:'open',target_type:'user',reason:'scam',created_at:when,note:'<b>Nezaupanja vreden opis</b>'}];
  await page.addInitScript(({user,aal}) => {
    const enc = x => btoa(JSON.stringify(x)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
    const exp = Math.floor(Date.now()/1000)+3600;
    localStorage.setItem('sb-placeholder-auth-token',JSON.stringify({user,expires_at:exp,expires_in:3600,
      access_token:enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:user.id,aud:'authenticated',role:'authenticated',exp,aal})+'.fixture',
      refresh_token:'fixture',token_type:'bearer'}));
    localStorage.setItem('avto_lang','sl');
  }, {user,aal});
  await page.route(/cdn\.jsdelivr\.net/,r=>r.abort());
  await page.route(/\/api\//,r=>r.fulfill({json:r.request().url().includes('security')?{blocks:[]}:r.request().url().endsWith('/view')?{today:2,week:7,total:1234}:row}));
  await page.route(/supabase\.co/,r=>{
    const req=r.request(),path=new URL(req.url()).pathname;
    let json=[];
    if(path==='/auth/v1/user') json=user;
    if(path==='/rest/v1/rpc/seller_summary') json={email:true,identity:false,count:2,average:4,eligible:true};
    if(path==='/rest/v1/rpc/rate_seller') writes.push(req.postDataJSON());
    if(path==='/rest/v1/profiles') json=profile;
    if(path==='/rest/v1/taxonomy_proposals'&&hostile) json=[{id:listingId,status:'pending',created_at:when,payload:{type:attack,brand:attack,value:attack}}];
    if(path==='/rest/v1/listings') json=[row];
    if(path==='/rest/v1/reports'){
      json=cases;
      if(req.method()==='POST'||req.method()==='PATCH'){
        writes.push(req.postDataJSON());
        if(req.method()==='PATCH'){
          json={...cases[0],...writes.at(-1),decided_at:when,decided_by:uid};
          cases=[];
        }
      }
    }
    return r.fulfill({json,headers:{'content-range':path==='/rest/v1/reports'&&!cases.length?'*/0':'0-0/1','access-control-expose-headers':'Content-Range'}});
  });
  return writes;
}

for(const [platform,base] of [['avto','http://localhost:4173'],['navtika','http://localhost:4174']]){
  test(platform+' staff must step up',async({page})=>{
    await fixture(page,platform,'admin','aal1');
    await page.goto(base+'/admin');
    await expect(page.getByRole('heading',{name:'Dvostopenjska prijava'})).toBeVisible();
    await expect(page.locator('#adm-content')).toHaveCount(0);
  });
  test(platform+' listing shows recorded views only',async({page})=>{
    await fixture(page,platform,'user');
    await page.goto(base+'/oglas?id='+listingId);
    await expect(page.locator('.lp-view-num')).toHaveText(['2','7','1.234']);
    await expect(page.locator('.lp-views-card')).toBeVisible();
    await page.route(/\/view$/,r=>r.fulfill({status:503,json:{error:'unavailable'}}));
    const failed=page.waitForResponse(/\/view$/);
    await page.reload();
    await failed;
    await expect(page.locator('.lp-title-make, h1').first()).toBeVisible();
    await expect(page.locator('.lp-views-card')).toBeHidden();
  });
  test(platform+' hostile listing and proposal text stays text',async({page})=>{
    await fixture(page,platform,'admin','aal2',true);
    for(const path of ['/oglas?id='+listingId,'/oglasi','/dashboard','/','/admin']){
      await page.goto(base+path,{waitUntil:'networkidle'});
      expect(await page.evaluate(()=>window.__xss),path).toBeUndefined();
    }
    await page.evaluate(()=>window.__adminNav('taxonomy'));
    await page.locator('[data-tax-cat="predlogi"], [data-tax-cat="proposals"]').first().click();
    await expect(page.locator('tr[data-proposal-id]')).toHaveCount(1);
    expect(await page.evaluate(()=>window.__xss)).toBeUndefined();
  });
  test(platform+' administrator verifies a business and can withdraw it',async({page})=>{
    await fixture(page,platform,'admin');
    const business={id:seller,owner_id:seller,platform,name:'Servis '+attack,role:attack,tier:'unverified',created_at:when,updated_at:when,
      data:{taxId:'12345678',website:attack,contact:{address:'Testna 1',phone:'040 000 000'}},profiles:{email:'servis@example.invalid',display_name:attack}};
    const log=[],updates=[];
    let stale=true;
    await page.route(/rest\/v1\/businesses/,r=>{
      const url=new URL(r.request().url()),patch=r.request().method()==='PATCH';
      if(patch){
        updates.push([r.request().postDataJSON().tier,url.searchParams.get('id'),url.searchParams.get('updated_at')]);
        if(stale){stale=false;return r.fulfill({json:[]});}
        business.tier=r.request().postDataJSON().tier;
        return r.fulfill({json:[{id:business.id}]});
      }
      return r.fulfill({json:url.searchParams.get('tier')==='eq.'+business.tier?[business]:[]});
    });
    await page.route(/rpc\/log_admin_action/,r=>{log.push(r.request().postDataJSON());return r.fulfill({status:204});});
    await page.goto(base+'/admin');
    await page.locator('[data-section=businesses]').click();
    const row=page.locator('[data-business]');
    await expect(row).toContainText('12345678');
    await expect(row.locator('img')).toHaveCount(0);
    const decide=async name=>{await row.getByRole('button',{name}).click();await page.locator('#adm-modal-confirm').click();};
    await decide('Potrdi');
    await expect(page.getByText('Podatki podjetja so se medtem spremenili')).toBeVisible();
    expect(log).toEqual([]);
    await decide('Potrdi');
    await expect(page.getByText('Nobeno podjetje ne čaka na potrditev.')).toBeVisible();
    await page.locator('#biz-filter').selectOption('verified');
    await decide('Prekliči potrditev');
    await expect(page.getByText('Ni potrjenih podjetij.')).toBeVisible();
    expect(updates.map(u=>u[0])).toEqual(['verified','verified','unverified']);
    expect(updates[0].slice(1)).toEqual(['eq.'+seller,'eq.'+when]);
    expect(log.map(l=>[l.p_action,l.p_target])).toEqual([['BUSINESS_VERIFIED',seller],['BUSINESS_UNVERIFIED',seller]]);
    expect(await page.evaluate(()=>window.__xss)).toBeUndefined();
  });
  test(platform+' rating after contact',async({page})=>{
    const writes=await fixture(page,platform,'user');
    await page.goto(base+'/oglas?id='+listingId);
    await expect(page.getByText('Identiteta ni preverjena')).toBeVisible();
    await page.getByLabel('Ocena stika',{exact:true}).selectOption('4');
    page.once('dialog',d=>d.accept());
    await page.getByRole('button',{name:'Oceni stik'}).click();
    await expect.poll(()=>writes).toEqual([{listing:listingId,score:4}]);
  });
  test(platform+' only a confirmed company is named as such',async({page})=>{
    await fixture(page,platform,'user','aal2',false,{sellerType:'business'});
    const asked=[];let confirmed=[];
    await page.route(/rest\/v1\/businesses/,r=>{asked.push(Object.fromEntries(new URL(r.request().url()).searchParams));return r.fulfill({json:confirmed});});
    await page.goto(base+'/oglas?id='+listingId);
    await expect(page.getByText('Identiteta ni preverjena')).toBeVisible();
    await expect(page.getByText('Potrjeno podjetje')).toHaveCount(0);
    confirmed=[{id:uid,name:'Avtohiša '+attack}];
    await page.reload();
    await expect(page.getByText('Potrjeno podjetje')).toBeVisible();
    await expect(page.getByText('Identiteta ni preverjena')).toHaveCount(0);
    await expect(page.locator('a[href="/poslovni-profil?id='+uid+'"]').filter({hasText:'Avtohiša '+attack}).last()).toBeVisible();
    expect(asked.at(-1)).toMatchObject({owner_id:'eq.'+seller,platform:'eq.'+platform,tier:'eq.verified'});
    expect(await page.evaluate(()=>window.__xss)).toBeUndefined();
  });
  test(platform+' seller report goes through the source listing', async({page})=>{
    const writes=await fixture(page,platform,'user');
    await page.goto(base+'/oglas?id='+listingId);
    await page.locator('#lpReportBtn').first().click();
    await page.locator('#reportTarget').selectOption('user');
    await page.locator('[name=reportReason][value=scam]').check();
    await page.locator('#reportNote').fill('test');
    await page.locator('#reportSubmitBtn').click();
    await expect(page.locator('#reportFeedback')).toContainText('10');
    await page.locator('#reportNote').fill('Zahteva za predplačilo');
    await page.locator('#reportSubmitBtn').click();
    await expect(page.locator('#reportDoneBtn')).toBeVisible();
    expect(writes).toEqual([{reporter_id:uid,target_id:listingId,target_type:'user',reason:'scam',status:'open',note:'Zahteva za predplačilo'}]);
  });
  for (const role of ['admin','moderator','user']) test(platform+' review permissions '+role, async({page})=>{
    const writes=await fixture(page,platform,role);
    await page.setViewportSize({width:390,height:844});
    await page.goto(base+'/admin');
    if(role==='user'){
      await expect(page).not.toHaveURL(/\/admin$/);
      await expect(page.locator('#adm-content')).toHaveCount(0);
      return;
    }
    if(role==='admin') await page.locator('#adm-review-link').click({timeout:14000});
    const card=page.locator('#reports-table article');
    await expect(card).toBeVisible({timeout:10000});
    await expect(card.locator('blockquote')).toHaveText('<b>Nezaupanja vreden opis</b>');
    await expect(card.locator('blockquote b')).toHaveCount(0);
    await expect(card.locator('[data-decision=remove]')).toHaveCount(role==='admin'?1:0);
    page.once('dialog',d=>d.accept());
    await card.locator('[data-decision='+(role==='admin'?'remove':'dismiss')+']').click();
    await expect(page.locator('#reports-table')).toContainText('Ni prijav');
    expect(writes).toEqual([{status:role==='admin'?'resolved':'dismissed'}]);
  });
}

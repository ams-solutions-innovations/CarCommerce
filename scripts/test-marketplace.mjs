// Run only with the disposable fixture container in CI. The browser requests
// the production bundle, and each RPC is executed under PostgreSQL's anon role.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';
import { resolve, sep } from 'node:path';
import { statSync } from 'node:fs';

const origin = 'https://marketplace.test';
// Keep one SQL session open so process startup does not block asset requests.
const db = spawn('docker', ['exec','-i','cc8-db','psql','-U','postgres','-XqAt','-v','ON_ERROR_STOP=1'],
  { stdio:['pipe','pipe','inherit'] });
const lines = createInterface({input:db.stdout})[Symbol.asyncIterator]();
async function query(text) {
  db.stdin.write(text + '\n');
  const line = await lines.next();
  if (line.done) throw new Error('Fixture database closed');
  return line.value;
}
function json(value) {
  return "convert_from(decode('" + Buffer.from(JSON.stringify(value)).toString('hex') + "','hex'),'UTF8')::jsonb";
}

const browser = await chromium.launch();
try {
  for (const n of [50,1000,10000]) {
    await query('reset role; select seed(' + n + ');');
    for (const portal of ['avto','navtika']) {
      const root = resolve('dist-' + portal);
      const samples = [];
      const repeats = Number(process.env.MARKETPLACE_RUNS || 1);
      for (let i=0; i<repeats; i++) {
        const page = await browser.newPage({ viewport: { width:390, height:844 }, isMobile:true, hasTouch:true });
        const errors = [];
        const calls = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/*', async route => {
          const request = route.request();
          const url = new URL(request.url());
          if (url.pathname === '/rest/v1/rpc/marketplace_page') {
            const {p_platform,p_filters,p_cursor,p_size} = request.postDataJSON();
            assert.equal(p_platform,portal);
            assert.equal(p_size,24);
            calls.push(p_filters);
            const cursor = p_cursor ? json(p_cursor) : 'null';
            const payload = await query("set role anon; select marketplace_page('" + portal + "'," +
              json(p_filters) + "," + cursor + ",24);");
            return route.fulfill({ contentType:'application/json',body:payload });
          }
          if (url.pathname === '/rest/v1/listings') errors.push('Unexpected inventory scan');
          if (url.origin !== origin) return route.abort();
          const file = resolve(root, '.' + decodeURIComponent(url.pathname));
          if (file.startsWith(root+sep) && statSync(file,{throwIfNoEntry:false})?.isFile()) return route.fulfill({path:file});
          if (request.isNavigationRequest()) return route.fulfill({path:resolve(root,'index.html')});
          return route.fulfill({status:404,body:''});
        });
        const cards = page.locator('#carListingsContainer .listing-card');
        try {
          await page.goto(origin+'/oglasi', { waitUntil:'commit' });
          await cards.first().waitFor({state:'visible',timeout:12000});
          samples.push(Math.round(await page.evaluate(()=>performance.now())));
          assert.equal(await cards.count(),24);
          const count = page.locator(portal==='avto' ? '.ah-results-count' : '.results-header h1 span').first();
          assert.equal(Number((await count.innerText()).replace(/\D/g,'')),n);
          assert.equal(calls.length,1, 'Expected one request before first render');
          if (i===0) {
            await page.locator('#vehicleResultsMore').click({timeout:4000});
            await cards.nth(47).waitFor({state:'attached',timeout:8000});
            assert.equal(new Set(await cards.evaluateAll(rows=>rows.map(r=>r.dataset.carId))).size,48);
            assert.equal(calls.length,2);
            const search = portal==='avto' ? 'make=VW&model=Golf&priceFrom=12000&priceTo=16000'
              : 'make=Bavaria&lengthFrom=10&lengthTo=10';
            await page.goto(origin+'/oglasi?'+search, {waitUntil:'commit'});
            await cards.first().waitFor({state:'visible',timeout:10000});
            assert.equal(Number((await count.innerText()).replace(/\D/g,'')),portal==='avto'?n/5:Math.floor((n+2)/3));
          }
          assert.deepEqual(errors,[]);
        } catch(e) {
          console.error(portal,n,calls,errors,(await page.locator('#carListingsContainer').innerText({timeout:2000})).slice(0,100));
          throw e;
        } finally { await page.close(); }
      }
      samples.sort((a,b)=>a-b);
      console.log(portal,n,'first cards ms',samples,'p75',samples[Math.ceil(samples.length*.75)-1]);
    }
  }
} finally { db.stdin.end(); await browser.close(); }

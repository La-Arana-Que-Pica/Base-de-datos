/* Local integration checks; no production requests or data writes. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
let chromium;
try { ({chromium} = require('playwright')); }
catch { ({chromium} = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))); }
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req,res) => {
  const pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const source = process.env.SPDB_PREVIEW && pathname.includes('/spider-patch-db/')
    ? path.resolve(root, process.env.SPDB_PREVIEW) : root;
  const target = path.resolve(source, '.'+pathname, pathname.endsWith('/')?'index.html':'');
  if (!target.startsWith(root+path.sep) || !fs.existsSync(target)) {res.writeHead(404, {'Content-Type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(path.join(root,'404.html')));}
  res.setHeader('Content-Type', ({'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.csv':'text/plain; charset=utf-8','.webp':'image/webp'})[path.extname(target)] || 'application/octet-stream');
  fs.createReadStream(target).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.LAQP_TEST_BROWSER || undefined});
 try {

 for (const [lang,width] of [['es',1360],['ar',390],['en',375],['it',1024],['pt',360]]) {
   const phone = width < 700;
   const page=await browser.newPage({viewport:{width,height:850}, ...(phone ? {
     isMobile:true,hasTouch:true,
     userAgent:'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
   } : {})});
   page.setDefaultTimeout(5000);
   const errors=[], requests=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',route=>{
     const url=route.request().url();
     requests.push(url);
     return url.startsWith(base+'/') ? route.continue() : route.abort();
   });
   const home=base+(lang==='es'?'':'/'+lang)+'/spider-patch-db/';
   const checkWidth=async()=>{
     const size=await page.evaluate(()=>document.documentElement.scrollWidth);
     assert.ok(size<=width+1, page.url()+' overflow '+size);
   };
   const playerURL=home+'players/j-bisanz-1664/';
   const source=await (await page.request.get(playerURL)).text();
   // La apariencia viaja una sola vez, compacta; test_player_pages.py la compara con la base.
   assert.equal((source.match(/id="spdb-look" type="text\/plain">[^<]+</g)||[]).length,1);
   await page.goto(playerURL);
   await page.locator('.sp-editor').waitFor({timeout:12000}).catch(e=>{throw new Error(errors.join('; ')+e)});
   await checkWidth();
   assert.equal(await page.locator('html').getAttribute('dir'),lang==='ar'?'rtl':'ltr');
   assert(!requests.some(url=>url.includes('appearances.csv')));
   const rows=await page.locator('.sp-editor .face-data-row').evaluateAll(rows=>rows.map(r=>[r.firstElementChild.textContent.trim(),r.lastElementChild.textContent.trim()]));
   assert.ok(rows.length>80);
   assert(rows.every(row=>row[0]&&row[1]&&!/undefined|NaN/.test(row[1])));
   assert.equal(await page.locator('.sp-editor .face-section.active .face-subsection:visible').count(),1);
   const stats=page.locator('#tab-stats .stat-row');
   const original=await stats.allTextContents();
   await page.locator('.sp-stat-mode button').last().click();
   assert.equal(await stats.count(), original.length);
   await page.locator('.sp-stat-mode button').first().click();
   assert.deepEqual(await stats.allTextContents(), original);
   if (!phone) {
     assert.equal(await page.locator('[data-recreate],dialog.sp-guide').count(),0);
     await page.setViewportSize({width:390,height:850});
     await page.reload();
     await page.locator('.sp-editor').waitFor({timeout:12000});
     assert.equal(await page.locator('[data-recreate],dialog.sp-guide').count(),0);
     await page.setViewportSize({width,height:850});
   } else {
     await page.locator('.player-hero [data-recreate]').click();
     const dialog=page.locator('dialog.sp-guide[open]');
     await dialog.locator('select').selectOption('1');
     const values=dialog.locator('.face-data-row');
     assert.equal(await values.count(),16);
     await values.first().locator('img').click();
     await page.locator('.sp-kit-preview[open] button').click();
     await values.nth(2).click();
     await dialog.locator('footer .sp-action').click();
     assert.equal(await dialog.locator('output').textContent(),'4 / 16');
     await dialog.locator('footer button').first().click();
     assert.equal(await dialog.locator('output').textContent(),'3 / 16');
     await page.keyboard.press('Escape');
     await page.locator('.player-hero [data-recreate]').click();
     assert.equal(await dialog.locator('output').textContent(),'3 / 16');
     await dialog.locator('header button').click();
   }
   if (!process.argv.includes('--players-only')) {
     await page.goto(home+'players/l-messi-7511/');
     await page.locator('.sp-editor').waitFor({timeout:12000});
     assert.equal(await page.locator('.appearance-section-btn').count(),3);
     await page.goto(home);
     await page.locator('#sp-faces-list a').first().waitFor({timeout:12000}).catch(e=>{throw new Error(errors.join('; ')+e)});
     await checkWidth();
     assert.equal(await page.locator('#sidebar').count(),0);
     assert.equal(await page.locator('#sp-faces-list a').count(),6);
     assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(17, 17, 17)');
     const cards=await page.locator('#sp-faces-list a').evaluateAll(items=>items.map(item=>item.offsetTop));
     assert.equal(new Set(cards).size,width>=1000?1:3);
     const search=page.locator('.db-home-search input');
     await search.fill('Bisanz');
     await page.locator('.sp-suggestions a').first().waitFor();
     await search.press('Escape');
     await search.press('Enter');
     await page.locator('#search-view .db-search-result').first().waitFor();
     await page.locator('.db-search-return').click();
     await page.locator('#sp-all-faces').click();
     assert.equal(await page.locator('#flt-face-edited').inputValue(),'yes');
     await checkWidth();
     for(const path of ['teams/real-madrid-109/','competitions/bundesliga-210/']){
       await page.goto(home+path);
       if (path.startsWith('teams/')) {
         const rail = page.locator('.club-kits');
         const dimensions = await rail.evaluate(el=>[el.clientHeight,el.clientWidth,el.scrollWidth]);
         console.log('kits', ...dimensions);
         assert.ok(dimensions[0] > 0 && dimensions[0] < 220);
         const overflowing = dimensions[2] > dimensions[1] + 1;
         assert.equal(await page.locator('.sp-kit-controls').isVisible(), !phone && overflowing);
         if (!phone && overflowing) {
           await page.locator('.sp-kit-controls button').last().click();
           await page.waitForFunction(()=>Math.abs(document.querySelector('.club-kits').scrollLeft)>20);
         }
         await page.locator('.club-kit button').first().click();
         await page.locator('.sp-kit-preview[open] button').click();
       } else await page.locator('.sp-league-list a').first().waitFor();
       await checkWidth();
     }
   }
   assert.deepEqual(errors,[]);
   console.log('PASS',lang,width);
   await page.close();
 }
 } finally {await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

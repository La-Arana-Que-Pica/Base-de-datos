'use strict';
// Isolated, local browser test. No production requests or writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')); }
const root = path.resolve(__dirname, '../..');
const api = require('../../js/pes2018-overall.js');

(async()=>{
  const server = http.createServer((request,response)=>{
    const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    const file=path.resolve(root,'.'+pathname,pathname.endsWith('/')?'index.html':'');
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){response.writeHead(404).end();return;}
    response.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.csv':'text/csv; charset=utf-8','.json':'application/json'})[path.extname(file)]||'application/octet-stream');
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser=await playwright.chromium.launch({headless:true,channel:'chrome'});
    const context=await browser.newContext();
    await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    const page=await context.newPage();
    const errors=[];const missing=[];
    page.on('response',response=>{if(response.url().startsWith(base+'/')&&response.status()>=400)missing.push(response.status()+' '+response.url());});
    page.on('pageerror',e=>errors.push(e.message));

 await page.setViewportSize({width:1366,height:768});
 await page.goto(base+'/tools/pes-2018-rating-calculator/');await page.waitForSelector('#media-calc-selected-score');
 // En local no hay aviso de cookies: sólo aparece en el dominio publicado.
 assert.equal(await page.locator('[data-cookie-choice]').count(),0);
 const stats=page.locator('[data-media-key]');
 const vals=()=>stats.evaluateAll(inputs=>inputs.map(i=>i.value));
 assert.equal(await stats.count(),23);
 assert.equal(await page.locator('input[type=range],.media-calc-tabs,.seo-content-block,.media-calc-presets,.mc-main details').count(),0);
 assert.equal(await page.locator('#media-calc-selected-score').textContent(),'—');
 assert.equal(await page.locator('.mc-pitch').evaluate(el=>getComputedStyle(el).backgroundImage),'none');
 for(const pseudo of ['::before','::after'])assert.equal(await page.locator('.mc-pitch').evaluate((el,p)=>getComputedStyle(el,p).content,pseudo),'none');
 assert.ok((await vals()).every(v=>v===''));
 await page.locator('[data-media-adjust="1"]').click();assert.ok((await vals()).every(v=>v===''));
 const fill=async(v,s)=>{await page.locator('#media-calc-fill-value').fill(String(v));await page.locator('#media-calc-fill-scope').selectOption(s);await page.locator('#media-calc-fill-form button[type=submit]').click();};
 await fill(70,'field');assert.equal(await page.locator('#media-stat-speed').inputValue(),'70');assert.equal(await page.locator('#media-stat-goalkeeper').inputValue(),'');assert.equal(await page.locator('#media-calc-selected-score').textContent(),'—');
 await fill(80,'goalkeeper');assert.equal(await page.locator('#media-stat-goalkeeper').inputValue(),'80');assert.equal(await page.locator('#media-stat-speed').inputValue(),'70');
 await fill(80,'all');assert.equal(await page.locator('[data-media-position-score="LB"]').textContent(),'89');
 const verifyAll=()=>page.evaluate(()=>mediaCalcPositionResults().every(r=>Number(document.querySelector(`[data-media-position-score="${r.position}"]`).textContent)===r.rounded));
 assert.equal(await verifyAll(),true);
 await page.evaluate(()=>{window.originalSpeedInput=document.getElementById('media-stat-speed');});
 await page.locator('[data-media-position-cell="CB"]').click();
 assert.equal(await page.evaluate(()=>window.originalSpeedInput===document.getElementById('media-stat-speed')),true);
 assert.equal(await page.locator('[data-media-position-cell="CB"]').getAttribute('aria-pressed'),'true');
 await page.locator('#media-stat-defensive_prowess').fill('99');assert.ok(Number(await page.locator('#media-calc-selected-score').textContent())>87);assert.equal(await verifyAll(),true);
 await page.locator('#media-stat-speed').fill('');assert.equal(await page.locator('#media-calc-selected-score').textContent(),'—');
 await page.locator('#media-stat-speed').fill('4');assert.equal(await page.locator('#media-stat-speed').getAttribute('aria-invalid'),'true');
 await page.locator('#media-stat-speed').press('Enter');assert.equal(await page.locator('#media-stat-speed').inputValue(),'40');
 for(const delta of [-5,-1,1,5]){await fill(70,'all');await page.locator(`[data-media-adjust="${delta}"]`).click();assert.ok((await vals()).every(v=>Number(v)===70+delta));}
 await fill(99,'all');await page.locator('[data-media-adjust="5"]').click();assert.ok((await vals()).every(v=>v==='99'));
 await page.locator('[data-media-action="clear"]').click();assert.ok((await vals()).every(v=>v===''));
 await page.locator('#media-calc-player-search').fill('messi');await page.waitForSelector('[data-media-player]');
 const copied=await page.evaluate(()=>{const id=document.querySelector('[data-media-player]').dataset.mediaPlayer;const p=mediaCalcDatabase.players.find(p=>p.id===id);return {stats:mediaCalcCopiedStats(p.raw),position:p.position};});
 await page.locator('[data-media-player]').first().click();
 assert.equal(await page.locator('#media-calc-player-search').inputValue(),'');assert.equal(await page.evaluate(()=>mediaCalcState.loadedPlayer),null);
 assert.deepEqual(await page.evaluate(()=>mediaCalcState.stats),copied.stats);assert.equal(await page.locator('.media-calc-player-identity').count(),0);
 assert.deepEqual(Object.keys(await page.evaluate(()=>JSON.parse(localStorage.getItem('laqp.mediaCalculator.v2')))).sort(),['selectedPosition','stats']);
 await page.locator('#media-stat-speed').fill('77');await page.locator('#media-stat-speed').press('Enter');
 await page.reload();await page.waitForSelector('#media-calc-selected-score');
 assert.equal(await page.locator('#media-stat-speed').inputValue(),'77');assert.equal(await page.evaluate(()=>mediaCalcState.loadedPlayer),null);assert.equal(await page.locator('#media-calc-player-search').inputValue(),'');
 assert.equal(await page.locator('h1').count(),1);assert.equal(await page.locator('main').count(),1);
 assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://laqp.website/tools/pes-2018-rating-calculator/');
 assert.equal(JSON.parse(await page.locator('script[type="application/ld+json"]').textContent())['@type'],'WebApplication');
 assert.equal(await stats.evaluateAll(inputs=>inputs.every(i=>i.labels?.length===1)),true);
 assert.ok(await page.locator('#header a[href="/tools/pes-2018-rating-calculator/"]').count());assert.ok(await page.locator('#site-footer [data-laqp-language]').count());
 const localLinks=await page.locator('a[href]').evaluateAll(links=>[...new Set(links.map(a=>a.getAttribute('href')).filter(h=>h.startsWith('/')&&!h.startsWith('//')))]);
 for(const link of localLinks){const r=await context.request.get(base+link);assert.ok(r.ok(),`broken local link ${link}`);}
 for(const [width,height] of [[1920,1080],[1650,900],[1366,768],[768,1024],[390,844],[360,800]]){
  await page.setViewportSize({width,height});await page.locator('[data-media-action="clear"]').click();await fill(80,'all');
  const g=await page.evaluate(()=>{const rects=[...document.querySelectorAll('[data-media-key]')].map(el=>el.getBoundingClientRect());return {overflow:document.documentElement.scrollWidth>innerWidth+1,bottom:Math.max(...rects.map(r=>r.bottom)),tiny:rects.some(r=>r.width<30||r.height<28),ids:document.querySelectorAll('[id]').length===new Set([...document.querySelectorAll('[id]')].map(e=>e.id)).size};});
  assert.equal(g.overflow,false,`overflow ${width}`);assert.equal(g.tiny,false);assert.equal(g.ids,true);
  if(width>=1366)assert.ok(g.bottom<height,`stats need scroll ${width}: ${g.bottom}`);
  await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0);});await page.waitForTimeout(300);
  await page.screenshot({path:path.join(require('./externo.cjs').SALIDAS,`calculadora-${width}.png`),fullPage:true});
 }
 await page.locator('.header-menu-toggle').click();
 assert.equal(await page.locator('.header-menu-toggle').getAttribute('aria-expanded'),'true');
 await page.locator('[data-nav-group="tools"] summary').click();
 assert.equal(await page.locator('#header a[href="/tools/pes-2018-rating-calculator/"]').isVisible(),true);
 await page.keyboard.press('Escape');
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('.header-menu-toggle').getAttribute('aria-expanded'),'false');
 await page.setViewportSize({width:1366,height:900});
 const languageBaseline=await page.evaluate(()=>({stats:JSON.stringify(mediaCalcState.stats),position:mediaCalcState.selectedPosition,scores:mediaCalcPositionResults().map(r=>r.rounded),map:Object.fromEntries([...document.querySelectorAll('[data-media-position-cell]')].map(e=>[e.dataset.mediaPositionCell,{column:getComputedStyle(e).gridColumnStart,row:getComputedStyle(e).gridRowStart}]))}));
 // Cada idioma tiene su URL: el cambio navega y los valores cargados deben seguir iguales.
 for(const lang of ['en','pt','it','es']){
  await page.locator('#site-footer [data-laqp-language="'+lang+'"]').click();await page.waitForURL(u=>u.pathname===(lang==='es'?'':'/'+lang)+'/tools/pes-2018-rating-calculator/');await page.waitForSelector('#media-calc-selected-score');
  assert.equal(await page.locator('html').getAttribute('lang'),lang);assert.equal(await stats.count(),23);
  const publicado=fs.readFileSync(path.join(root,lang==='es'?'':lang,'tools/pes-2018-rating-calculator/index.html'),'utf8').replace(/&#x27;/g,"'");
  assert.equal(await page.locator('h1').textContent(),publicado.match(/<h1[^>]*>([^<]*)/)[1]);
  const localized=await page.evaluate(()=>({stats:JSON.stringify(mediaCalcState.stats),position:mediaCalcState.selectedPosition,scores:mediaCalcPositionResults().map(r=>r.rounded),labels:[...document.querySelectorAll('[data-media-key]')].every(i=>i.labels[0].textContent===mediaCalcStatLabel(i.dataset.mediaKey)),positions:[...document.querySelectorAll('[data-media-position-cell]')].every(e=>e.querySelector('span').textContent===i18nLookup('positions',e.dataset.mediaPositionCell)),dir:document.documentElement.dir,title:document.title,description:document.querySelector('meta[name=description]').content,fill:document.getElementById('media-calc-fill-value').value,map:Object.fromEntries([...document.querySelectorAll('[data-media-position-cell]')].map(e=>[e.dataset.mediaPositionCell,{column:getComputedStyle(e).gridColumnStart,row:getComputedStyle(e).gridRowStart}]))}));
  assert.equal(localized.stats,languageBaseline.stats);assert.equal(localized.position,languageBaseline.position);assert.deepEqual(localized.scores,languageBaseline.scores);assert.deepEqual(localized.map,languageBaseline.map);assert.equal(localized.labels,true);assert.equal(localized.positions,true);assert.equal(localized.dir,'ltr');
  assert.equal(localized.title,publicado.match(/<title>([^<]*)/)[1]);
  assert.equal(localized.description,publicado.match(/name="description" content="([^"]*)/)[1]);
  assert.equal(await page.locator('.mc-estimate').textContent(),publicado.match(/class="mc-estimate"[^>]*>([^<]*)/)[1]);
  await page.locator('#media-calc-fill-value').fill('100');
  assert.equal(await page.locator('#media-calc-fill-value').evaluate(el=>el.validationMessage),await page.evaluate(()=>t('calculator.validValue')));
  await page.locator('#media-calc-fill-value').fill('80');

  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.mc-stat label')].every(l=>l.textContent&&!l.textContent.startsWith('calculator.'))),true);
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  assert.equal(await page.locator('[data-media-key]').evaluateAll(inputs=>inputs.every(i=>i.getBoundingClientRect().width>=40)),true);
  await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0);});
  await page.screenshot({path:path.join(require('./externo.cjs').SALIDAS,`calculadora-final-${lang}-390.png`),fullPage:true});
  await page.setViewportSize({width:1366,height:900});
  await page.screenshot({path:path.join(require('./externo.cjs').SALIDAS,`calculadora-final-${lang}-1366.png`),fullPage:true});
 }
 await page.locator('#media-stat-speed').focus();await page.keyboard.press('ArrowUp');assert.equal(await page.locator('#media-stat-speed').inputValue(),'81');
 await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.dataset.mediaKey),'explosive_power');
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.mc-position').first().evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
 await page.locator('[data-media-action="clear"]').click();await page.reload();await page.waitForSelector('#media-calc-selected-score');assert.ok((await vals()).every(v=>v===''));
 assert.deepEqual(errors,[]);assert.deepEqual(missing,[]); 
 console.log('Calculator UI passed: blank/manual input, scopes, adjustments, copy-only base, v2 persistence, positions, keyboard, 4 live languages, semantic HTML, local links, six viewports; no page errors.');

  } finally { if(browser)await browser.close();await new Promise(resolve=>server.close(resolve)); }
})().catch(error=>{console.error(error);process.exitCode=1;});

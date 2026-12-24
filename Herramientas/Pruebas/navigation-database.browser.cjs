/* Local browser checks. Usage: NODE_PATH=<playwright packages> node this-file.
   Start a static server on 8765 first. Never touches production. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')); }
const root = path.resolve(__dirname, '../..');
let base = process.env.GUIDES_TEST_URL;
const output = path.join(require('./externo.cjs').SALIDAS, 'navegacion-busqueda');
const guides = JSON.parse(fs.readFileSync(path.join(root, 'database/guias.json'), 'utf8'));

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const target = path.resolve(root, '.' + pathname, pathname.endsWith('/') ? 'index.html' : '');
    if (!target.startsWith(root + path.sep) || !fs.existsSync(target)) { response.writeHead(404).end(); return; }
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
    response.setHeader('Content-Type', types[path.extname(target)] || 'application/octet-stream');
    fs.createReadStream(target).pipe(response);
  });
  if (!base) { await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}`; }
  const browser = await playwright.chromium.launch(process.env.LAQP_CHROMIUM ? { executablePath: process.env.LAQP_CHROMIUM } : { headless: true, channel: process.env.GUIDES_BROWSER || 'msedge' });
  try {
    const context = await browser.newContext({locale:'es-AR'});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await context.addInitScript(() => localStorage.setItem('laqp_cookie_consent_v1', JSON.stringify({choice:'reject',analytics:false})));
    await page.goto(base+'/spider-patch-db/'); await page.waitForFunction(()=>typeof DB!=='undefined'&&DB.loaded);
    assert.equal(await page.locator('#header #search-container').count(),0);
    assert.equal(await page.locator('.db-home-search input').count(),1);
    const actualPlayers=await page.evaluate(()=>DB.players.filter(p=>window.LAQPDatabaseSearch.normalize(p.Name)==='j alvarez').map(p=>({id:p.ID,name:p.Name,team:p._team.displayName})));
    console.log('Published compatible records',JSON.stringify(actualPlayers));assert.ok(actualPlayers.length);
    await page.evaluate(()=>showAllPlayersAndFocusSearch());
    assert.equal(await page.locator('#flt-name').isVisible(),true);
    for(const q of ['J. Álvarez','J Alvarez','j. alvarez','J Álvarez','Álvarez']){
      await page.locator('#flt-name').fill(q);
      const result=await page.evaluate(()=>_allPlayersList.map(p=>({id:p.ID,name:p.Name})));
      assert.ok(result.length,'No results for '+q);assert.equal(new Set(result.map(p=>p.id)).size,result.length);
      console.log('PASS players',q,JSON.stringify(result));
    }
    await page.locator('#flt-name').fill('River Plate');
    assert.equal(await page.evaluate(()=>_allPlayersList.length),0);
    await page.locator('#flt-name').fill('');
    await page.evaluate(()=>togglePlayerFilters());
    const club=await page.evaluate(()=>DB.teams.find(team=>/river plate/i.test(team.displayName))?.id);
    assert.ok(club);await page.locator('#flt-club').selectOption(club);
    assert.ok(await page.evaluate(()=>_allPlayersList.length>0&&_allPlayersList.every(p=>p._team.id===_advFilters.club)));
    await page.evaluate(()=>showTeamsView());assert.equal(await page.locator('#team-flt-name').isVisible(),true);
    await page.locator('#team-flt-name').fill('River Plate');
    assert.ok(await page.evaluate(()=>_teamsFilteredList.length>0&&_teamsFilteredList.every(team=>/river plate/i.test(team.displayName))));
    await page.locator('#team-flt-name').fill('');assert.ok(await page.evaluate(()=>_teamsFilteredList.length>1));
    await page.evaluate(()=>showLeaguesView());await page.locator('#leagues-search-input').fill('PREMIER');
    assert.ok(await page.locator('#leagues-grid-cards .db-league-card').count()>0);
    assert.equal(await page.locator('#leagues-view input[type=text]').count(),1);
    await page.evaluate(()=>showDatabaseHome());
    // Las sugerencias del inicio quedan ocultas en el DOM: sólo cuentan los resultados.
    await page.locator('.db-home-search input').fill('River Plate');await page.locator('.db-home-search input').press('Enter');
    assert.ok(await page.locator('#search-view [data-entity-type=team]').count()>0);
    assert.equal(await page.locator('#search-view [data-entity-type=player]').count(),0);
    await page.evaluate(()=>runGeneralSearch('J Alvarez'));
    assert.ok(await page.locator('#search-view [data-entity-type=player]').count()>0);
    assert.equal(await page.locator('#search-view [data-entity-type=team]').count(),0);
    await page.reload();await page.waitForFunction(()=>typeof DB!=='undefined'&&DB.loaded);
    assert.ok(await page.locator('#search-view [data-entity-type=player]').count()>0);
    console.log('PASS strict entities, club filters, clear and restored general query');
    await page.setViewportSize({width:1440,height:900});
    const groups=page.locator('.site-nav-group');assert.equal(await groups.count(),2);
    assert.deepEqual(await page.locator('.site-nav-group summary').allTextContents(),['Explorar','Herramientas']);
    assert.deepEqual(await Promise.all((await groups.all()).map(group=>group.locator('.site-nav-panel a').count())),[3,6]);
    assert.equal(await page.locator('.header-nav a[href="/squad-organizer.html"]').count(),0);
    assert.equal(await page.locator('.site-discord-link').count(),0);
    const summary=page.locator('[data-nav-group=explore] summary');await summary.focus();await page.keyboard.press('Enter');
    await page.locator('[data-nav-group=explore][open]').waitFor();
    const panel=page.locator('[data-nav-group=explore] .site-nav-panel');assert.ok((await panel.boundingBox()).height<260);
    await page.screenshot({path:path.join(output,'header-desktop.png')});
    await page.keyboard.press('Escape');assert.equal(await summary.evaluate(el=>el===document.activeElement),true);
    console.log('PASS exact menu structure, compact panel and keyboard');
    for(const width of [320,360,390,768,1024,1440]){
      await page.setViewportSize({width,height:900});await page.goto(base+'/spider-patch-db/');await page.waitForFunction(()=>DB.loaded);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert.equal(overflow,false,'database overflow '+width);
      if(width<=1100){await page.locator('.header-menu-toggle').click();assert.equal(await page.locator('.header-nav').isVisible(),true);await page.locator('[data-nav-group=tools] summary').click();assert.equal(await page.locator('[data-nav-group=tools] .site-nav-panel').isVisible(),true);await page.keyboard.press('Escape');await page.keyboard.press('Escape');}
      await page.evaluate(()=>showAllPlayers());assert.equal(await page.locator('#flt-name').isVisible(),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'players overflow '+width);
      if(width===390)await page.screenshot({path:path.join(output,'players-390.png')});
      console.log('PASS responsive',width);
    }
    for(const route of ['/spider-patch-db/players/','/spider-patch-db/teams/','/spider-patch-db/competitions/']){
      await page.goto(base+route);await page.waitForFunction(()=>DB.loaded);assert.equal(await page.locator('#header #search-container').count(),0);
      const id=route.includes('players')?'#flt-name':route.includes('teams')?'#team-flt-name':'#leagues-search-input';assert.equal(await page.locator(id).isVisible(),true);
    }
    for(const route of ['/index.html','/spider-patch/','/guides/configure-kits-pes-2018/','/account/','/spider-patch-db/players/l-messi-7511/']){
      await page.goto(base+route);await page.locator('[data-nav-group=tools]').waitFor();assert.equal(await page.locator('.site-nav-group').count(),2);
    }
    const touchContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'es-AR'});
    await touchContext.addInitScript(()=>localStorage.setItem('laqp_cookie_consent_v1',JSON.stringify({choice:'reject',analytics:false})));
    const touch=await touchContext.newPage();await touch.goto(base+'/spider-patch-db/');await touch.waitForFunction(()=>DB.loaded);
    await touch.locator('.header-menu-toggle').tap();await touch.locator('[data-nav-group=explore] summary').tap();
    assert.equal(await touch.locator('[data-nav-group=explore] .site-nav-panel').isVisible(),true);
    await touch.locator('[data-nav-group=tools] summary').tap();assert.equal(await touch.locator('[data-nav-group=tools] .site-nav-panel').isVisible(),true);
    await touch.locator('[data-nav-group=explore]:not([open])').waitFor();
    assert.equal(await touch.locator('[data-nav-group=explore] .site-nav-panel').isVisible(),false);
    await touchContext.close();assert.equal((await page.request.get(base+'/draft/')).status(),200);
    console.log('PASS touch disclosures and existing Draft entry');
    assert.deepEqual(errors,[]);console.log('PASS directories, global pages and no JS errors');
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

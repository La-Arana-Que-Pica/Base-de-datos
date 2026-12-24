'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const os=require('node:os');
let playwright;try{playwright=require('playwright');}catch{playwright=require(path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));}
const {chromium}=playwright;
const root=path.resolve(__dirname,'../..');
const out=process.argv.find(x=>x.startsWith('--screenshots='))?.slice(14)||path.join(os.tmpdir(),'laqp-builder-views');
(async()=>{
 const server=http.createServer((q,s)=>{const url=new URL(q.url,'http://localhost'),file=path.resolve(root,'.'+decodeURIComponent(url.pathname),url.pathname.endsWith('/')?'index.html':'');if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){s.writeHead(404).end();return;}s.setHeader('Content-Type',({'.html':'text/html;charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp'})[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(s);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;let browser;
 try{
 browser=await chromium.launch({headless:true,executablePath:process.env.BUILDER_CHROME||path.join(process.env.ProgramFiles||'C:/Program Files','Google/Chrome/Application/chrome.exe')});
 const context=await browser.newContext({viewport:{width:1440,height:1050}});await context.addInitScript(()=>{if(!sessionStorage.getItem('fixture')){sessionStorage.setItem('fixture','1');localStorage.setItem('laqp_squad_builder_ui_v1',JSON.stringify({guideMode:'hidden',placementMode:'free',futurePreference:42}));}});await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/tools/football-lineup-builder/');await page.waitForSelector('#builder-app:not([hidden])');
 const cookie=page.locator('[data-cookie-choice=reject]');if(await cookie.count())await cookie.click();
 const teams=await page.locator('#builder-team option').evaluateAll(xs=>xs.map(x=>({value:x.value,text:x.textContent})));const team=teams.find(x=>/river plate/i.test(x.text));assert.ok(team);await page.selectOption('#builder-team',team.value);await page.locator('#builder-load-team-lineup').click();await page.waitForSelector('.builder-slot[data-has-player]');await page.locator('#builder-formation').selectOption('4-3-1-2');
 await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(700);fs.mkdirSync(out,{recursive:true});
 if(process.argv.includes('--baseline')){await page.locator('#builder-pitch').screenshot({style:'#header,#header *,.builder-toolbar,.builder-toolbar *,.builder-toast{visibility:hidden!important}',path:path.join(out,'draft-before.png')});console.log('Baseline Draft saved',errors);return;}
 if(process.argv.includes('--captures-only')){for(const view of ['classic','tactical','draft']){await page.locator('[data-builder-view="'+view+'"]').click();await page.waitForTimeout(250);await page.locator('#builder-pitch').screenshot({style:'#header,#header *,.builder-toolbar,.builder-toolbar *,.builder-toast{visibility:hidden!important}',path:path.join(out,view+'.png')});}console.log('Clean screenshots saved');return;}
 const alignEditor=async()=>{await page.locator('.builder-workspace').evaluate(e=>scrollTo(0,e.getBoundingClientRect().top+scrollY-160));};
 for(const size of [{width:1920,height:900},{width:1366,height:768},{width:1280,height:600}]){
  await page.setViewportSize(size);
  for(const view of ['classic','tactical']){
   await page.locator('[data-builder-view="'+view+'"]').click();await alignEditor();
   const box=await page.locator('#builder-pitch').boundingBox();assert.ok(box.height/box.width>1,'flat pitch must retain portrait proportions');assert.ok(box.width>=Math.min(500,size.width*.35),'pitch must remain readable');
   assert.equal(await page.locator('.builder-slot[data-slot-role="CB"] .builder-flat-position').first().textContent(),'DEC');
   await page.locator('#builder-toast').evaluate(e=>e.style.visibility='hidden');await page.screenshot({path:path.join(out,view+'-'+size.width+'-full.png')});
   const before=await page.evaluate(()=>scrollY);await page.locator('#builder-squad-list').hover();await page.mouse.wheel(0,250);await page.waitForTimeout(100);assert.ok(Math.abs(await page.evaluate(()=>scrollY)-before)<=2,'squad scrolling must keep the pitch in place');
  }
 }
 await page.setViewportSize({width:1280,height:600});
 for(const formation of ['4-3-1-2','4-3-3','3-4-2-1','5-3-2']){
  await page.locator('#builder-formation').selectOption(formation);
  for(const view of ['classic','tactical']){
   await page.locator('[data-builder-view="'+view+'"]').click();await alignEditor();
   const names=await page.locator('#builder-pitch .builder-flat-name').evaluateAll(es=>{const rs=es.map(e=>e.getBoundingClientRect());return rs.some((a,i)=>rs.slice(i+1).some(b=>Math.min(a.right,b.right)>Math.max(a.left,b.left)+3&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+3));});assert.equal(names,false,'short-window labels '+formation+' '+view);
   if(formation==='5-3-2')await page.screenshot({path:path.join(out,view+'-5-3-2-short.png')});
  }
 }
 await page.locator('#builder-panel-collapse').click();await page.screenshot({path:path.join(out,'classic-panel-collapsed.png')});await page.locator('#builder-panel-collapse').click();
 await page.locator('#builder-formation').selectOption('4-3-1-2');
 await page.setViewportSize({width:1440,height:1050});await page.locator('[data-builder-view="draft"]').click();
 for(const view of ['classic','tactical']){
  await page.locator('[data-builder-view="'+view+'"]').click();
  await page.locator('.builder-bench').scrollIntoViewIfNeeded();
  const bench=await page.locator('.builder-bench').boundingBox(),wrap=await page.locator('.builder-pitch-wrap').boundingBox();assert.ok(bench.y>=wrap.y+wrap.height-1,'bench must follow the whole pitch and caption');
  const portraits=await page.locator('.builder-bench .builder-classic-face').evaluateAll(es=>es.map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})));assert.ok(portraits.every(r=>r.w<=65&&r.h<=65),'bench portraits must stay compact');
  await page.screenshot({path:path.join(out,view+'-bench-full.png')});
 }
 if(process.argv.includes('--layout-only'))return;
 await page.locator('[data-builder-view="draft"]').click();
 const snapshot=()=>page.evaluate(()=>localStorage.getItem('laqp_squad_builder_draft_v1'));
 const lineup=async()=>JSON.parse(await snapshot());
 const ids=s=>Object.values(s.xi).concat(s.bench).filter(Boolean).map(p=>p.playerId).sort();
 const switchView=async view=>{const before=await snapshot();const members=await page.locator('[data-assigned-player-id]').evaluateAll(es=>es.map(e=>e.dataset.assignedPlayerId));await page.locator('[data-builder-view="'+view+'"]').click();assert.equal(await snapshot(),before,'switch must not persist or mutate lineup');assert.deepEqual(await page.locator('[data-assigned-player-id]').evaluateAll(es=>es.map(e=>e.dataset.assignedPlayerId)),members);assert.equal(await page.locator('#builder-pitch').getAttribute('data-view'),view);assert.equal(await page.locator('.builder-view-selector').evaluate(e=>e.nextElementSibling?.classList.contains('builder-toolbar')),true,'selector stays above configuration in every view');assert.equal(await page.locator('[data-builder-view="'+view+'"]').getAttribute('aria-pressed'),'true');};
 assert.equal(await page.locator('#builder-pitch').getAttribute('data-view'),'draft');
 await page.locator('#builder-name').fill('Equipo de prueba Ñ');await page.locator('#builder-budget').fill('150');await page.locator('#builder-squad-query').fill('a');
 const controls=()=>page.evaluate(()=>['builder-name','builder-budget','builder-league','builder-team','builder-squad-query','builder-global-query','builder-global-team','builder-global-overall'].map(id=>document.getElementById(id).value));
 const baselineControls=await controls();
 for(const view of ['classic','tactical','draft']){
  await switchView(view);assert.deepEqual(await controls(),baselineControls);
  assert.equal(await page.locator('#builder-pitch .builder-slot-card').count(),view==='draft'?11:0);
  assert.equal(await page.locator('#builder-pitch img').count(),view==='tactical'?0:view==='classic'?11:await page.locator('#builder-pitch img').count());
  assert.equal(await page.locator('#builder-pitch .builder-tactical-rating').count(),view==='tactical'?11:0);
  // True pointer drag, round-trip through each view's inverse projection.
  const slot=page.locator('.builder-slot[data-has-player]:not([data-slot-locked])').first(),id=await slot.getAttribute('data-target-id');
  await slot.scrollIntoViewIfNeeded();const r=await slot.boundingBox(),pitch=await page.locator('#builder-pitch').boundingBox();
  const at=await page.evaluate(v=>window.LAQPBuilderViews.project(v,46,40,window.LAQPBuilderDraftView),view);
  await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(pitch.x+pitch.width*at.x/100,pitch.y+pitch.height*at.y/100,{steps:8});
  assert.equal(await page.locator('.builder-landing-marker').count(),1);assert.equal(await page.locator('.builder-drag-preview img').count(),view==='tactical'?0:view==='classic'?1:await page.locator('.builder-drag-preview img').count());
  await page.mouse.up();let moved=(await lineup()).slots[id];assert.ok(Math.abs(moved.x-46)<.3&&Math.abs(moved.y-40)<.3,view+' inverse projection');assert.equal(await page.locator('#builder-guides-overlay > *').count(),0);
  await page.waitForTimeout(500);await slot.focus();await page.keyboard.press('ArrowRight');let next=(await lineup()).slots[id];assert.ok(next.x>moved.x,view+' keyboard movement');
  // Change player through the existing picker, drawing from the bench (substitution).
  const playersBefore=ids(await lineup());await slot.click();await page.locator('[data-player-slot-action="change"]').click();await page.waitForSelector('#builder-dialog-list .builder-player-row');
  const benchPlayer=(await lineup()).bench.find(Boolean).playerId;
  await page.locator('#builder-dialog-list .builder-player-row[data-player-id="'+benchPlayer+'"]').click();assert.deepEqual(ids(await lineup()),playersBefore,'substitution preserves membership');
  // Export a real canvas preview with the current presentation.
  await page.locator('#builder-export').click();await page.locator('#builder-preview-export').click();await page.waitForSelector('#builder-export-preview img');assert.match(await page.locator('#builder-export-preview img').getAttribute('src'),/^data:image\/png/);await page.locator('#builder-export-dialog').evaluate(d=>d.close());
  await page.locator('#builder-reset-formation').click();
  await page.locator('#builder-toast').evaluate(e=>e.style.visibility='hidden');await page.locator('#builder-pitch').screenshot({style:'#header,#header *,.builder-toolbar,.builder-toolbar *,.builder-toast{visibility:hidden!important}',path:path.join(out,view+'.png')});
 }
 console.log('Three modes: state, pointer, keyboard, substitutions, PNG passed');
 const inventory=ids(await lineup());
 for(const formation of ['4-3-1-2','4-3-3','3-4-2-1','5-3-2']){
  await page.locator('#builder-formation').selectOption(formation);assert.deepEqual(ids(await lineup()),inventory);
  for(const view of ['classic','tactical','draft']){
   await switchView(view);assert.equal(await page.locator('.builder-slot[data-has-player]').count(),11);
   for(const width of [1440,820,390,320]){
    await page.setViewportSize({width,height:1000});await page.locator('#builder-pitch').scrollIntoViewIfNeeded();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,view+' page overflow '+width);
    if(view!=='draft')assert.equal(await page.locator('.builder-field-scroll').evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
    // Check actual visible markers, not the larger hit boxes.
    const overlaps=await page.locator(view==='classic'?'.builder-classic-stats':view==='tactical'?'.builder-tactical-rating':'.builder-slot-card').evaluateAll(es=>{const rs=es.filter(e=>e.closest('#builder-pitch')).map(e=>e.getBoundingClientRect());let n=0;rs.forEach((a,i)=>rs.slice(i+1).forEach(b=>{if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>4&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>4)n++;}));return n;});
    assert.equal(overlaps,0,formation+' '+view+' marker overlap at '+width);
    if(width===390)await page.locator('#builder-pitch').screenshot({style:'#header,#header *,.builder-toolbar,.builder-toolbar *,.builder-toast{visibility:hidden!important}',path:path.join(out,view+'-'+formation+'-mobile.png')});
   }
   await page.setViewportSize({width:1440,height:1050});
  }
 }
 console.log('4 formations × 3 views × 4 resolutions passed');
 // Cada idioma tiene su URL: el cambio navega y la alineación debe seguir igual.
 const cambiarIdioma=async lang=>{if(await page.locator('html').getAttribute('lang')===lang)return;const destino=(lang==='es'?'':'/'+lang)+'/tools/football-lineup-builder/';await page.locator('#site-footer [data-laqp-language="'+lang+'"]').click();await page.waitForURL(u=>u.pathname===destino);await page.locator('.builder-slot').first().waitFor();};
 const languageState=await snapshot();
 for(const lang of ['es','en','pt','it','ar']){
  const members=await page.locator('[data-assigned-player-id]').count();await cambiarIdioma(lang);await page.waitForFunction(n=>document.querySelectorAll('[data-assigned-player-id]').length===n,members);assert.equal(await page.locator('html').getAttribute('lang'),lang);assert.equal(await page.locator('html').getAttribute('dir'),lang==='ar'?'rtl':'ltr');
  for(const view of ['classic','tactical','draft']){await switchView(view);assert.equal(await snapshot(),languageState);const label=await page.locator('.builder-slot[data-slot-role="GK"]').getAttribute('aria-label');assert.ok(!label.startsWith('GK:'),lang+' localized full position name');}
 }
 await cambiarIdioma('es');
 await switchView('tactical');await page.reload();await page.waitForSelector('#builder-app:not([hidden])');assert.equal(await page.locator('#builder-pitch').getAttribute('data-view'),'tactical');assert.deepEqual(ids(await lineup()),inventory);
 const prefs=await page.evaluate(()=>JSON.parse(localStorage.getItem('laqp_squad_builder_ui_v1')));assert.equal(prefs.futurePreference,42);assert.equal(prefs.guideMode,'hidden');assert.equal(prefs.placementMode,'free');
 const freeBench=async()=>{await page.locator('.builder-bench-slot[data-has-player]').last().click();await page.locator('[data-player-slot-action="remove"]').click();};
 await freeBench();
 // Long custom name, local photo upload (including alpha) and missing-photo fallback.
 await page.locator('[data-player-tab="squad"]').focus();await page.keyboard.press('ArrowRight');assert.equal(await page.locator('[data-player-tab="search"]').getAttribute('aria-selected'),'true');await page.locator('#builder-create-custom').click();
 await page.locator('#builder-custom-name').fill('Alejandro Maximiliano de la Cruz Fernández');await page.locator('#builder-custom-overall').fill('82');await page.locator('#builder-custom-photo').setInputFiles(path.join(root,'img/players/default.webp'));await page.locator('#builder-custom-form button[type="submit"]').click();await page.waitForFunction(()=>!document.getElementById('builder-custom-dialog').open);
 await page.locator('#builder-global-query').fill('Alejandro Maximiliano');await page.waitForSelector('#builder-search-list .builder-player-row');await page.locator('#builder-search-list .builder-player-row').first().click();await page.locator('.builder-slot:not([data-slot-locked])').first().click();assert.ok(ids(await lineup()).some(id=>id.startsWith('custom_')));
 await freeBench();await page.locator('#builder-global-query').fill('Messi');await page.waitForSelector('#builder-search-list .builder-player-row');await page.locator('#builder-search-list .builder-player-row').first().click();await page.locator('.builder-slot:not([data-slot-locked])').nth(1).click();
 await switchView('classic');
 await page.evaluate(()=>{document.querySelectorAll('#builder-pitch img[data-player-id]').forEach(i=>i.dataset.minifaceCurrentSrc='img/players/fixture-missing.webp');window.LAQPMinifaces.refresh(document.getElementById('builder-pitch'));});await page.waitForFunction(()=>Array.from(document.querySelectorAll('#builder-pitch img[data-player-id]')).every(i=>i.complete&&i.src.endsWith('/default.webp')));
 await page.locator('#builder-pitch').screenshot({style:'#header,#header *,.builder-toolbar,.builder-toolbar *,.builder-toast{visibility:hidden!important}',path:path.join(out,'classic-fallback-long-name.png')});
 console.log('Languages, RTL, reload, preferences, custom player and transfer passed');
 // The existing save/retrieve boundary is stubbed in memory; network remains local-only.
 await page.evaluate(()=>{
  const rows=[];window.testSaves=rows;window.LAQPAuth={user:{id:'fixture-user'}};
  window.LAQP_SUPABASE={from(table){if(table!=='saved_lineups')throw Error('Unexpected table');let payload,mode='select',filters={};const q={insert(p){payload=p;mode='insert';return q;},update(p){payload=p;mode='update';return q;},select(){return q;},eq(k,v){filters[k]=v;return q;},order(){return Promise.resolve({data:rows,error:null});},single(){if(mode==='insert')rows.push({...payload,id:'11111111-1111-4111-8111-111111111111',created_at:'2026-10-31T12:00:00Z'});else Object.assign(rows[0],payload);return Promise.resolve({data:rows[0],error:null});},maybeSingle(){return Promise.resolve({data:rows.find(r=>r.id===filters.id),error:null});}};return q;}};
 });
 await page.locator('#builder-save').click();await page.waitForFunction(()=>window.testSaves.length===1&&!document.getElementById('builder-save').disabled);const savedIds=ids(await lineup());
 await page.locator('#builder-clear').click();await page.locator('#builder-confirm-clear').click();assert.equal(ids(await lineup()).length,0);await switchView('tactical');await page.locator('#builder-saved').click();await page.locator('[data-save-action="load"]').click();await page.waitForFunction(()=>!document.getElementById('builder-saved-dialog').open);await page.locator('#builder-name').dispatchEvent('input');assert.deepEqual(ids(await lineup()),savedIds);assert.equal(await page.locator('#builder-pitch').getAttribute('data-view'),'tactical');
 console.log('Save/retrieve with isolated fixture passed');
 await page.locator('#builder-create-custom-team').click();await page.locator('#builder-custom-team-name').fill('Club local de prueba');await page.locator('#builder-custom-team-budget').fill('321');await page.locator('#builder-custom-team-form button[type="submit"]').click();
 assert.equal((await lineup()).customTeam.name,'Club local de prueba');assert.equal((await lineup()).budget,321e6);assert.deepEqual(ids(await lineup()),savedIds);for(const view of ['classic','tactical','draft'])await switchView(view);
 // Real touch input in a separate mobile context, seeded only with the local fixture.
 const fixture=await snapshot();const touchContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});await touchContext.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 await touchContext.addInitScript(fixture=>{localStorage.setItem('laqp_squad_builder_draft_v1',fixture);localStorage.setItem('laqp_squad_builder_ui_v1',JSON.stringify({viewMode:'classic',placementMode:'free'}));localStorage.setItem('laqpDatabaseLanguage','es');},fixture);
 const touchPage=await touchContext.newPage();await touchPage.goto(base+'/tools/football-lineup-builder/');await touchPage.waitForSelector('#builder-app:not([hidden])');if(await touchPage.locator('[data-cookie-choice=reject]').count())await touchPage.locator('[data-cookie-choice=reject]').click();const cdp=await touchContext.newCDPSession(touchPage);
 for(const view of ['classic','tactical','draft']){
  await touchPage.locator('[data-builder-view="'+view+'"]').tap();const player=touchPage.locator('.builder-slot[data-slot-role="CF"]').first();await player.scrollIntoViewIfNeeded();const r=await player.boundingBox(),id=await player.getAttribute('data-target-id');const before=await touchPage.evaluate(id=>JSON.parse(localStorage.getItem('laqp_squad_builder_draft_v1')).slots[id],id);
  const x=Math.min(365,Math.max(25,r.x+r.width/2)),y=r.y+r.height/2;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await touchPage.waitForTimeout(220);await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+28}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const after=await touchPage.evaluate(id=>JSON.parse(localStorage.getItem('laqp_squad_builder_draft_v1')).slots[id],id);assert.ok(after.y>before.y,view+' mobile touch movement');assert.equal(await touchPage.locator('#builder-guides-overlay > *').count(),0);
 }
 await touchContext.close();console.log('Custom team and real mobile touch passed');
 // Indexable baseline, metadata and accessibility naming.
 const nojs=await browser.newContext({javaScriptEnabled:false});await nojs.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());const staticPage=await nojs.newPage();await staticPage.goto(base+'/tools/football-lineup-builder/');assert.equal(await staticPage.locator('main').count(),1);assert.equal(await staticPage.locator('h1').count(),1);assert.ok((await staticPage.locator('.builder-intro').textContent()).length>100);assert.ok(await staticPage.locator('nav a[href="/tools/football-lineup-builder/"]').count());assert.equal(await staticPage.locator('link[rel="canonical"]').getAttribute('href'),'https://laqp.website/tools/football-lineup-builder/');assert.equal(await staticPage.locator('meta[property="og:url"]').getAttribute('content'),'https://laqp.website/tools/football-lineup-builder/');assert.equal(await staticPage.locator('dialog:not([aria-labelledby])').count(),0);await nojs.close();
 assert.deepEqual(errors,[]);console.log('Builder browser checks passed');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});

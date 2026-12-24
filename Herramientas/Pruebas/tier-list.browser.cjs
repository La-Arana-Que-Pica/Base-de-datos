// Tier List de juegos y de jugadores: catálogo, tocar y elegir, arrastre con mouse y con el dedo, teclado, categorías,
// versiones, carátula propia, copias anteriores, imagen y saneo de datos guardados.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),http=require('node:http');
const {chromium}=require(path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const ROOT=path.resolve(__dirname,'../..'),KEY='laqp-football-tier-list-v1',PKEY='laqp-player-tier-list-v1';
const db=JSON.parse(fs.readFileSync(path.join(ROOT,'database/builder-player-index.json'),'utf8'));
const squad=name=>{const t=db.teams.find(t=>t.name===name);assert.ok(t,name);return {id:String(t.id),ids:t.playerIds.map(String)};};
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml'};
(async()=>{
 const requests=[],server=http.createServer((req,res)=>{const url=new URL(req.url,'http://local');requests.push(url.pathname);let p=path.resolve(ROOT,'.'+decodeURIComponent(url.pathname));if(!p.startsWith(ROOT+path.sep))return res.writeHead(403).end();try{if(fs.statSync(p).isDirectory())p=path.join(p,'index.html');res.setHeader('Content-Type',mime[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(res);}catch{res.writeHead(404).end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;let browser;
 try{
  browser=await chromium.launch(process.env.LAQP_CHROMIUM?{executablePath:process.env.LAQP_CHROMIUM}:{channel:'msedge',headless:true});
  const open=async options=>{const c=await browser.newContext({acceptDownloads:true,...options});await c.route('**/*',r=>r.request().url().startsWith(base)||/^(data|blob):/.test(r.request().url())?r.continue():r.abort());const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));return {c,p,errors};};
  const row=(p,n,board='#board')=>p.locator(`${board} .tl-row:nth-child(${n}) .tl-card`).evaluateAll(es=>es.map(e=>e.dataset.item));
  const png=async(p,button)=>{const [d]=await Promise.all([p.waitForEvent('download'),p.locator(button).click()]);assert.equal(fs.readFileSync(await d.path()).subarray(0,8).toString('hex'),'89504e470d0a1a0a');};
  const cat=(p,id)=>p.locator(`#tl-catalog .cat-game[data-item="${id}"]`);
  const PES13='LAQP-GAME-0199',FIFA14='LAQP-GAME-0201';
  {
   const {c,p,errors}=await open({viewport:{width:1440,height:1000}});
   await p.goto(base+'/games/tier-list/#tier-list');await p.locator('.cat-game').first().waitFor();
   assert.equal(await p.locator('#jugadores').isVisible(),false);assert.ok(!requests.some(r=>r.endsWith('builder-player-index.json')),'La base de jugadores no se baja en la de juegos');
   assert.equal(await p.locator('#board .tl-row').count(),6);assert.equal(await p.locator('#export-png').isDisabled(),true);
   // Buscar, tocar la portada y elegir categoría.
   const find=async(q,id)=>{await p.fill('[data-cat-search]',q);await p.waitForFunction(q=>document.querySelector('#tl-catalog [data-cat-grid]').dataset.query===q,q);await cat(p,id).waitFor();};
   await find('fifa14',FIFA14);await cat(p,FIFA14).click();assert.equal(await p.locator('#tier-tray .tray-tiers button').count(),6);await p.locator('.tray-tiers button').first().click();
   assert.deepEqual(await row(p,1),[FIFA14]);assert.equal(await cat(p,FIFA14).locator('i').textContent(),'S');assert.equal(await p.locator('#tier-tray').isVisible(),false);
   // Arrastre desde el catálogo; soltar sobre una ficha la pone antes.
   await find('pes 2013',PES13);await cat(p,PES13).dragTo(p.locator('#board .tl-row').nth(1).locator('.tl-cards'));assert.deepEqual(await row(p,2),[PES13]);
   await p.locator(`#board [data-item="${PES13}"]`).dragTo(p.locator(`#board [data-item="${FIFA14}"]`));assert.deepEqual(await row(p,1),[PES13,FIFA14]);
   assert.equal(await p.locator('#tier-tray').isVisible(),false,'Arrastrar no selecciona');
   // Un juego ya ubicado no se duplica desde el catálogo.
   await cat(p,PES13).click();await p.locator('.tray-tiers button').nth(2).click();assert.deepEqual(await row(p,3),[PES13]);assert.deepEqual(await row(p,1),[FIFA14]);
   // Seleccionar y tocar una fila.
   await p.locator(`#board [data-item="${PES13}"]`).click();await p.locator('#board .tl-row').nth(3).locator('.tl-cards').click({position:{x:400,y:40}});assert.deepEqual(await row(p,4),[PES13]);
   // Teclado: Enter abre la bandeja con foco en las categorías; Escape la cierra.
   await p.locator(`#board [data-item="${PES13}"]`).focus();await p.keyboard.press('Enter');assert.equal(await p.evaluate(()=>document.activeElement.parentElement.className),'tray-tiers');await p.keyboard.press('Enter');assert.deepEqual(await row(p,1),[FIFA14,PES13]);assert.equal(await p.evaluate(()=>document.activeElement.dataset.item),PES13);
   await p.keyboard.press('Enter');await p.locator('.tray-actions [aria-label="Mover antes"]').click();assert.deepEqual(await row(p,1),[PES13,FIFA14]);await p.keyboard.press('Escape');assert.equal(await p.locator('#tier-tray').isVisible(),false);
   // Versiones y carátula propia.
   const details=async id=>{await p.locator(`#board [data-item="${id}"]`).click();await p.locator('.tray-link',{hasText:'Detalles'}).click();await p.locator('#game-dialog[open]').waitFor();};
   await details(FIFA14);await p.locator('#change-version').click();await p.locator(`.lr-version[data-version="${FIFA14}:PS3"]`).click();assert.deepEqual(await row(p,1),[PES13,FIFA14+':PS3']);
   await details(FIFA14+':PS3');await p.locator('#add-version').click();assert.equal(await p.locator(`.lr-version[data-version="${FIFA14}:PS3"]`).isDisabled(),true);await p.locator(`.lr-version[data-version="${FIFA14}:PS4"]`).click();assert.deepEqual(await row(p,1),[PES13,FIFA14+':PS3',FIFA14+':PS4']);
   await details(FIFA14+':PS4');await p.locator('#custom-cover').setInputFiles(path.join(ROOT,'img/logo.webp'));await p.waitForFunction(([k,id])=>JSON.parse(localStorage.getItem(k)).covers[id],[KEY,FIFA14+':PS4']);await p.locator('#remove-cover').click();assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).covers,KEY),{});await p.keyboard.press('Escape');
   await p.locator(`#board [data-item="${FIFA14}:PS4"]`).click();await p.locator('.tray-link',{hasText:'Quitar'}).click();assert.deepEqual(await row(p,1),[PES13,FIFA14+':PS3']);
   // Categorías: nombre, color, orden, vaciar, borrar.
   await p.locator('.tl-tier-head').first().click();await p.fill('#tier-name','Leyendas');await p.locator('#tier-swatches button').nth(6).click();await p.locator('#tier-down').click();await p.keyboard.press('Escape');assert.equal(await p.locator('.tl-tier-head').nth(1).textContent(),'Leyendas');assert.deepEqual(await row(p,2),[PES13,FIFA14+':PS3']);
   await p.locator('#add-tier').click();await p.fill('#tier-name','Olvidables');await p.keyboard.press('Enter');assert.equal(await p.locator('.tl-tier-head').nth(6).textContent(),'Olvidables');
   await p.locator('.tl-tier-head').nth(1).click();await p.locator('#tier-delete').click();assert.equal(await p.locator('#board .tl-row').count(),6);assert.equal(await p.locator('#pool .tl-card').count(),2,'Al borrar una categoría sus juegos no se pierden');
   // Recarga, imagen, copia y restauración idénticas.
   await p.fill('#list-title','Mi lista');const saved=await p.evaluate(k=>localStorage.getItem(k),KEY);await p.reload();await p.locator('#pool .tl-card').first().waitFor();assert.equal(await p.inputValue('#list-title'),'Mi lista');assert.equal(await p.evaluate(k=>localStorage.getItem(k),KEY),saved);
   await png(p,'#export-png');await p.locator('#tl-menu summary').click();const [copy]=await Promise.all([p.waitForEvent('download'),p.locator('#backup').click()]),file=await copy.path();assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),JSON.parse(saved));
   p.on('dialog',d=>d.accept());await p.locator('#tl-menu summary').click();await p.locator('#reset').click();assert.equal(await p.locator('#board .tl-card, #pool .tl-card').count(),0);
   await p.locator('#restore').setInputFiles({name:'copia.json',mimeType:'application/json',buffer:fs.readFileSync(file)});await p.locator('#pool .tl-card').first().waitFor();assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY),JSON.parse(saved));
   await p.locator('#restore').setInputFiles({name:'mala.json',mimeType:'application/json',buffer:Buffer.from('{')});await p.locator('#tl-status').filter({hasText:'Copia incompatible'}).waitFor();
   // Copias de versiones anteriores del sitio.
   const old={version:1,title:'Antigua',tiers:[{id:'tier-0',label:'S',color:'#ff7d86',games:[FIFA14+':PC',FIFA14,'old-catalog-id']}],covers:{}};await p.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[KEY,old]);await p.reload();await p.locator('#board .tl-card').first().waitFor();assert.deepEqual(await row(p,1),[FIFA14+':PC',FIFA14]);await p.getByText('Título no disponible: old-catalog-id').waitFor();
   // Un guardado ilegible se conserva sin pisar.
   await p.evaluate(k=>localStorage.setItem(k,'{roto'),KEY);await p.reload();await p.locator('#tl-status').filter({hasText:'No se pudo recuperar'}).waitFor();await cat(p,await p.locator('.cat-game').first().getAttribute('data-item')).click();await p.locator('.tray-tiers button').first().click();assert.equal(await p.evaluate(k=>localStorage.getItem(k),KEY),'{roto');
   assert.deepEqual(errors,[]);await c.close();
  }
  {
   const {c,p,errors}=await open({viewport:{width:1440,height:1000}}),boca=squad('CA BOCA JUNIORS'),river=squad('CA RIVER PLATE');
   await p.goto(base+'/games/tier-list/');await p.locator('[data-mode-link=jugadores]').click();await p.locator('.pt-team').first().waitFor();
   const team=async(q,name)=>{await p.fill('#pt-team-search',q);await p.locator('.pt-team',{hasText:name}).first().click();await p.locator('#pt-editor').waitFor();};
   await p.fill('#pt-team-search','zzqqxx');await p.locator('#pt-team-hint').filter({hasText:'No encontramos'}).waitFor();
   await team('boca juniors','CA BOCA JUNIORS');const ids=()=>p.locator('#pt-editor [data-item]').evaluateAll(es=>es.map(e=>e.dataset.item).sort());assert.deepEqual(await ids(),[...boca.ids].sort());
   const pool=await p.locator('#pt-pool .tl-card').evaluateAll(es=>es.map(e=>e.dataset.item)),card=id=>p.locator(`#pt-editor [data-item="${id}"]`);
   assert.equal(await p.evaluate(k=>Object.keys(JSON.parse(localStorage.getItem(k)).lists).length,PKEY),0,'Mirar un equipo no lo marca como guardado');
   await card(pool[0]).dragTo(p.locator('#pt-board .tl-cards').first());await card(pool[1]).click();await p.locator('.tray-tiers button').nth(2).click();await card(pool[2]).dragTo(card(pool[0]));
   assert.deepEqual(await row(p,1,'#pt-board'),[pool[2],pool[0]]);assert.deepEqual(await row(p,3,'#pt-board'),[pool[1]]);assert.equal(await p.locator('#pt-tray-title span').textContent(),String(boca.ids.length-3));
   await card(pool[0]).click();assert.match(await p.locator('.tray-link',{hasText:'Ver ficha'}).getAttribute('href'),new RegExp('id='+pool[0]));await p.keyboard.press('Escape');
   await p.locator('#pt-board .tl-tier-head').first().click();await p.fill('#tier-name','Ídolos');await p.keyboard.press('Enter');await p.fill('#pt-title','Mi Boca');
   await p.locator('#pt-change-team').click();await team('river plate','CA RIVER PLATE');assert.deepEqual(await ids(),[...river.ids].sort());
   await p.locator('#pt-change-team').click();await p.fill('#pt-team-search','boca juniors');await p.locator('.pt-team',{hasText:'CA BOCA JUNIORS'}).first().locator('.pt-team-saved').waitFor();await p.locator('.pt-team',{hasText:'CA BOCA JUNIORS'}).first().click();assert.deepEqual(await row(p,1,'#pt-board'),[pool[2],pool[0]]);assert.equal(await p.inputValue('#pt-title'),'Mi Boca');assert.equal(await p.locator('#pt-board .tl-tier-head').first().textContent(),'Ídolos');
   await p.evaluate(([k,t,id])=>{const s=JSON.parse(localStorage.getItem(k));s.lists[t].tiers[1].games.push('999999999',id);localStorage.setItem(k,JSON.stringify(s));},[PKEY,boca.id,river.ids.find(id=>!boca.ids.includes(id))]);await p.reload();await p.locator('#pt-board .tl-card').first().waitFor();assert.deepEqual(await ids(),[...boca.ids].sort(),'Los ids ajenos se descartan');
   await png(p,'#pt-export');p.on('dialog',d=>d.accept());await p.locator('#pt-menu summary').click();await p.locator('#pt-reset').click();assert.equal(await p.locator('#pt-board .tl-card').count(),0);
   assert.ok(!requests.some(r=>/football-rankings\/(api|config)/.test(r)),'La Tier List no habla con el ranking');
   await p.goto(base+'/games/tier-list/#community');await p.waitForURL('**/games/football-games-ranking/#community');
   assert.deepEqual(errors,[]);await c.close();
  }
  for(const lang of ['','ar/']){
   const {c,p,errors}=await open({viewport:{width:390,height:844},hasTouch:true,isMobile:true});await p.goto(base+'/'+lang+'games/tier-list/');await p.locator('.cat-game').first().waitFor();const no=p.locator('[data-cookie-choice="reject"]');if(await no.isVisible())await no.tap();
   const over=()=>p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.ok(await over()<=1);
   const id=await p.locator('.cat-game').first().getAttribute('data-item');await p.locator('.cat-game').first().tap();assert.ok((await p.locator('.tray-tiers button').first().boundingBox()).height>=44);await p.locator('.tray-tiers button').first().tap();assert.deepEqual(await row(p,1),[id]);
   // Mantener apretado y arrastrar; deslizar sin mantener sigue moviendo la página.
   await p.evaluate(()=>scrollTo(0,document.querySelector('#board').getBoundingClientRect().top+scrollY-120));const cdp=await c.newCDPSession(p),touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
   const from=await p.locator('#board .tl-card').first().boundingBox(),to=await p.locator('#board .tl-cards').nth(3).boundingBox(),x=from.x+20,y=from.y+20,before=await p.evaluate(()=>scrollY);
   await touch('touchStart',x,y);await p.waitForTimeout(320);await touch('touchMove',x,y+40);await touch('touchMove',to.x+to.width/2,to.y+20);assert.equal(await p.locator('.tl-ghost').count(),1);await touch('touchEnd');assert.deepEqual(await row(p,4),[id]);assert.equal(await p.evaluate(()=>scrollY),before);assert.equal(await p.locator('.tl-ghost').count(),0);
   const again=await p.locator('#board .tl-card').first().boundingBox();await touch('touchStart',again.x+20,again.y+20);for(let i=1;i<9;i++)await touch('touchMove',again.x+20,again.y+20-i*20);await touch('touchEnd');await p.waitForTimeout(300);assert.ok(await p.evaluate(()=>scrollY)>before+40,'Deslizar mueve la página');assert.deepEqual(await row(p,4),[id]);
   assert.ok(await over()<=1);assert.deepEqual(errors,[]);await c.close();
  }
  console.log('Tier List OK: juegos, jugadores, arrastre con mouse y dedo, teclado, versiones, categorías, copias, imagen, móvil es/ar.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});

import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import {resolve} from 'node:path';
import {mkdir,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {database,localServer,ROOT} from './rankings-local-lib.mjs';
const require=createRequire(import.meta.url),{chromium}=require(resolve(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const db=await database(),server=await localServer(db),browser=await chromium.launch(process.env.LAQP_CHROMIUM?{executablePath:process.env.LAQP_CHROMIUM}:{channel:'msedge',headless:true});
const SHOTS=resolve(ROOT,'../../LAqP-externo/temporales/laqp-rankings/screens');await mkdir(SHOTS,{recursive:true});
const isolate=ctx=>ctx.route('**/*',r=>r.request().url().startsWith(server.base)||r.request().url().startsWith('data:')?r.continue():r.abort());
// Open the picker from a slot, type like a visitor and pick the expected game/version.
async function search(p,query,expectId){
 await p.locator('#picker-search').fill(query);
 await p.waitForFunction(([q,id])=>document.querySelector('#picker-results').dataset.query===q&&(id?document.querySelector('#picker-results .lr-result')?.dataset.game===id:!!document.querySelector('#picker-results .lr-result')),[query,expectId]);
}
async function pickInto(p,slot,query,expectId,versionId){
 await p.locator(`#top-order [data-index="${slot}"] .lr-slot-add`).click();await p.locator('#game-picker[open]').waitFor();
 await search(p,query,expectId);
 await p.locator('#picker-results .lr-result:not([aria-disabled="true"])').first().click();
 if(await p.locator('#picker-versions').isVisible())await (versionId?p.locator(`.lr-version[data-version="${versionId}"]`):p.locator('.lr-version:not(:disabled)').first()).click();
 await p.locator('#game-picker').waitFor({state:'hidden'});
}
const order=p=>p.locator('#top-order .lr-slot').evaluateAll(es=>es.map(e=>e.dataset.version||null));
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});await isolate(context);
 const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(server.base+'/games/football-games-ranking/');
 assert.equal(await p.locator('#community').isVisible(),true,'Se entra por el ranking');
 await p.locator('.fr-tabs a[href="#top"]').click();await p.locator('#top-order .lr-slot-add').first().waitFor();
 if(await p.locator('[data-cookie-choice="reject"]').isVisible())await p.locator('[data-cookie-choice="reject"]').click();
 await p.getByText('PRUEBAS LOCALES · los votos no salen de esta computadora',{exact:true}).waitFor();
 assert.equal(await p.locator('#top').isVisible(),true);assert.equal(await p.locator('#tier-list, #board').count(),0,'La Tier List ya no está dentro del Ranking');
 // Dos apartados con nombre, sin pasos numerados.
 assert.deepEqual(await p.locator('.fr-tabs a').allTextContents(),['Ranking','Armá tu Top']);assert.equal(await p.locator('.fr-tabs a b').count(),0);
 // Empty Top 5: five numbered, visible positions with a "+".
 assert.equal(await p.locator('#top-order .lr-empty-slot').count(),5);
 assert.deepEqual(await p.locator('#top-order .lr-rank').allTextContents(),['1','2','3','4','5']);
 assert.equal(await p.locator('#vote-top').isDisabled(),true);
 // "+" on position 3 fills exactly position 3. Search is flexible ("PES 2013"), versions are chosen in the picker.
 await p.locator('#top-order [data-index="2"] .lr-slot-add').click();await p.locator('#game-picker[open]').waitFor();
 assert.equal(await p.locator('#picker-title').textContent(),'Puesto 3');
 await search(p,'PES 2013','LAQP-GAME-0199');await p.screenshot({path:resolve(SHOTS,'picker-desktop.png')});
 await p.locator('#picker-results .lr-result').first().click();await p.locator('#picker-versions').waitFor();
 assert.ok(await p.locator('.lr-version').count()>1);await p.locator('.lr-version[data-version="LAQP-GAME-0199:PS3"]').click();
 assert.deepEqual(await order(p),[null,null,'LAQP-GAME-0199:PS3',null,null]);
 // Abbreviations, aliases and typos.
 for(const [q,id] of [['PES13','LAQP-GAME-0199'],['pro evo 2013','LAQP-GAME-0199'],['fifa14','LAQP-GAME-0201'],['fiffa 14','LAQP-GAME-0201'],['FM 2024','LAQP-GAME-0270']]){await p.locator('#top-order [data-index="0"] .lr-slot-add').click();await search(p,q,id);await p.locator('#picker-close').click();}
 // Approximate alternatives instead of an empty list; nonsense says so without inventing games.
 await p.locator('#top-order [data-index="0"] .lr-slot-add').click();await search(p,'winnig eleven');assert.match(await p.locator('#picker-results .lr-result strong').first().textContent(),/Winning Eleven/);
 await p.locator('#picker-search').fill('zzqqxx');await p.locator('#picker-hint').filter({hasText:'No encontramos'}).waitFor();assert.equal(await p.locator('#picker-results .lr-result').count(),0);
 // One game per Top: another platform of PES 2013 is blocked, with a clear notice and a shortcut to change its platform.
 await search(p,'PES 2013','LAQP-GAME-0199');const taken=p.locator('#picker-results .lr-result').first();assert.equal(await taken.getAttribute('aria-disabled'),'true');assert.match(await taken.textContent(),/puesto 3/);
 await taken.click({force:true});await p.locator('#picker-hint .lr-notice').filter({hasText:'ya está en el puesto 3 (PS3)'}).waitFor();
 await p.locator('.lr-notice-action').click();await p.locator('#picker-versions').waitFor();assert.equal(await p.locator('#picker-title').textContent(),'Elegí la versión');
 assert.match(await p.locator('.lr-version[data-version="LAQP-GAME-0199:PS3"]').textContent(),/Actual/);await p.locator('.lr-version[data-version="LAQP-GAME-0199:PS2"]').click();await p.locator('#game-picker').waitFor({state:'hidden'});
 assert.deepEqual(await order(p),[null,null,'LAQP-GAME-0199:PS2',null,null],'cambiar la plataforma no crea un duplicado');
 // Regional alias + change version from the platform chip.
 await pickInto(p,0,'FIFA Soccer 96','LAQP-GAME-0045','LAQP-GAME-0045:PC');
 await p.locator('#top-order [data-index="0"] .lr-platform').click();await p.locator('#picker-versions').waitFor();await p.locator('.lr-version[data-version="LAQP-GAME-0045:PS1"]').click();
 assert.equal((await order(p))[0],'LAQP-GAME-0045:PS1');
 await pickInto(p,1,'FIFA 14','LAQP-GAME-0201','LAQP-GAME-0201:PS3');
 await pickInto(p,3,'Sensible Soccer');
 assert.equal(await p.locator('#vote-top').isDisabled(),true);
 await pickInto(p,4,'ISS Pro Evolution');
 // Completing the Top invites to add it to the ranking. «Ahora no» closes it for this session; the vote card stays.
 await p.locator('#vote-prompt[open]').waitFor();assert.match(await p.locator('#vote-prompt-eyebrow').textContent(),/Top 5 está completo/);assert.equal(await p.locator('#vote-prompt-list li').count(),5);await p.screenshot({path:resolve(SHOTS,'vote-prompt.png')});
 await p.locator('#vote-prompt-no').click();await p.locator('#vote-prompt').waitFor({state:'hidden'});assert.equal((await server.rpc('laqp_rankings_results',{})).ballots,0,'«Ahora no» no vota');
 assert.equal(await p.locator('#top-order .lr-empty-slot').count(),0);assert.match(await p.locator('#top-progress').textContent(),/5 de 5/);
 // Catálogo lateral: ocupa el primer puesto libre y marca lo que ya está en el Top.
 await p.locator('#top-order [data-index="4"] button[aria-label^="Quitar"]').click();await p.locator('#fr-catalog [data-cat-search]').fill('pes 6');await p.locator('#fr-catalog .cat-game[data-game="LAQP-GAME-0148"]').click();await p.locator('.lr-version').first().click();assert.match((await order(p))[4],/0148/);assert.match(await p.locator('#fr-catalog .cat-game[data-game="LAQP-GAME-0148"] i').textContent(),/5/);
 // Keyboard-only flow: Enter picks the first result.
 await p.locator('#top-order [data-index="3"] button[aria-label^="Quitar"]').click();assert.equal(await p.locator('#top-order .lr-empty-slot').count(),1);
 await p.locator('#top-order [data-index="3"] .lr-slot-add').focus();await p.keyboard.press('Enter');await p.locator('#game-picker[open]').waitFor();await p.keyboard.type('captain tsubasa');await p.waitForFunction(()=>document.querySelector('#picker-results .lr-result strong')?.textContent==='Captain Tsubasa');await p.keyboard.press('Enter');
 if(await p.locator('#picker-versions').isVisible())await p.locator('.lr-version:not(:disabled)').first().press('Enter');
 await p.locator('#game-picker').waitFor({state:'hidden'});assert.equal(await p.locator('#top-order .lr-empty-slot').count(),0);
 // Reorder: buttons, keyboard on the number handle and drag & drop.
 const firstId=(await order(p))[0];await p.locator('#top-order button[aria-label^="Bajar"]').first().click();assert.equal((await order(p))[1],firstId);
 await p.locator('#top-order [data-index="1"] .lr-handle').focus();await p.keyboard.press('ArrowDown');assert.equal((await order(p))[2],firstId);
 await p.locator('#top-order [data-index="2"] .lr-handle').dragTo(p.locator('#top-order [data-index="4"]'));assert.equal((await order(p))[4],firstId);
 await p.locator('#save-top').click();await p.locator('#fr-status').filter({hasText:'Mis Tops'}).waitFor();
 const id=await p.evaluate(()=>localStorage.getItem('laqp-football-voter-v1'));const ordered=await order(p);
 await p.reload();await p.locator('#top-order .fr-position').first().waitFor();assert.equal(await p.evaluate(()=>localStorage.getItem('laqp-football-voter-v1')),id);assert.deepEqual(await order(p),ordered);
 const [png]=await Promise.all([p.waitForEvent('download'),p.locator('#top-png').click()]);assert.equal((await readFile(await png.path())).subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 for(const id of ['#top-json','#top-import','#new-top'])assert.equal(await p.locator(id).count(),0,'Sin '+id);
 await p.locator('#top-order button[aria-label^="Quitar"]').first().click();p.once('dialog',d=>d.accept());await p.locator('#saved-tops').selectOption({index:1});await p.locator('#fr-status').filter({hasText:'Abriste'}).waitFor();assert.deepEqual(await order(p),ordered);
 await p.screenshot({path:resolve(SHOTS,'top-desktop.png'),fullPage:true});
 // Vote: rule required, then counted once.
 await p.locator('#vote-top').click();await p.locator('#fr-status').filter({hasText:'confirmá'}).waitFor();assert.equal((await server.rpc('laqp_rankings_results',{})).ballots,0);
 await p.locator('#vote-rule').check();await p.locator('#vote-top').click();await p.locator('#fr-status').filter({hasText:'Tu primer Top ya aportó puntos'}).waitFor();
 let global=await server.rpc('laqp_rankings_results',{});assert.equal(global.ballots,1);assert.equal(global.rows.reduce((n,r)=>n+r.points,0),30);
 await p.reload();await p.locator('#vote-state').filter({hasText:'Tu voto ya está'}).waitFor();assert.equal(await p.locator('#vote-top').isVisible(),false);
 // Top 5 ↔ Top 10 without losing progress: positions 6-10 are kept when going back to Top 5.
 await p.locator('#mode-10').click();assert.equal(await p.locator('#top-order .lr-slot').count(),10);assert.deepEqual((await order(p)).slice(0,5),ordered);
 await pickInto(p,7,'FIFA 98');await pickInto(p,5,'FIFA Street');const ten=await order(p);
 await p.locator('#mode-5').click();assert.equal(await p.locator('#top-order .lr-slot').count(),5);await p.locator('#fr-status').filter({hasText:'puestos 6 a 10'}).waitFor();
 await p.reload();await p.locator('#top-order .fr-position').first().waitFor();await p.locator('#mode-10').click();assert.deepEqual(await order(p),ten);
 assert.equal(await p.locator('#vote-top').isDisabled(),true);
 // A second independent anonymous browser contributes a Top 10.
 const second=await browser.newContext();await isolate(second);const q=await second.newPage();
 await q.goto(server.base+'/games/football-games-ranking/#top');await q.locator('#top-order .lr-slot-add').first().waitFor();await q.locator('#mode-10').click();
 for(let i=0;i<10;i++)await pickInto(q,i,'fifa');
 await q.locator('#vote-prompt[open]').waitFor();await q.locator('#vote-prompt-yes').click();await q.locator('#fr-status').filter({hasText:'Tu primer Top ya aportó puntos'}).waitFor();assert.equal(await q.locator('#vote-prompt').isVisible(),false);
 global=await server.rpc('laqp_rankings_results',{});assert.equal(global.ballots,2);assert.equal(global.rows.reduce((n,r)=>n+r.points,0),85);
 // Global ranking: podium + list + filters.
 await p.locator('.fr-tabs a[href="#community"]').click();await p.locator('#community-status').filter({hasText:'2 votaciones válidas'}).waitFor();
 assert.equal(await p.locator('.lr-podium-item').count(),3);assert.ok(await p.locator('.fr-standing').count()>5);
 assert.equal(await p.locator('.lr-podium-item.lr-p1 .lr-medal').textContent(),'1');
 // One row per canonical game; the platform breakdown adds up to the total.
 const gameIds=await p.locator('#community-podium [data-game], #community-list [data-game]').evaluateAll(es=>es.map(e=>e.dataset.game));assert.equal(new Set(gameIds).size,gameIds.length);
 const firstRow=p.locator('#community-list .fr-standing').first();await firstRow.locator('.lr-standing-head').click();assert.equal(await firstRow.locator('.lr-standing-head').getAttribute('aria-expanded'),'true');await firstRow.locator('.lr-breakdown').waitFor();
 const total=Number((await firstRow.locator('.lr-score .fr-score').textContent()).match(/[0-9]+/)[0]),parts=(await firstRow.locator('.lr-breakdown li strong').allTextContents()).map(t=>Number(t.match(/[0-9]+/)[0]));assert.equal(parts.reduce((a,b)=>a+b,0),total);
 await p.locator('#community-platform').selectOption('PC');assert.equal(await p.locator('.lr-podium-item').count(),0);for(const row of await p.locator('#community-list .fr-standing').all())assert.equal(await row.locator('.lr-breakdown li[data-version$=":PC"]').count(),1);assert.ok((await p.locator('#community-list .fr-score').allTextContents()).every(t=>t.endsWith('en PC')));await p.locator('#community-platform').selectOption('');
 await p.locator('#community-search').fill('fifa14');assert.ok(await p.locator('.fr-standing').count()>=1);assert.ok((await p.locator('.fr-standing h3').allTextContents()).every(t=>t==='FIFA 14'));await p.locator('#community-search').fill('');
 await p.screenshot({path:resolve(SHOTS,'community-desktop.png'),fullPage:true});
 // Tier List starts empty and never adds votes.
 await p.goto(server.base+'/games/tier-list/#juegos');await p.locator('#board .tl-row').first().waitFor();assert.equal(await p.locator('#board .tl-card').count(),0);
 await p.locator('.cat-game[data-item="LAQP-GAME-0234"]').click();await p.locator('.tray-tiers button').first().click();
 assert.equal(await p.locator('[data-tier="tier-0"] [data-item="LAQP-GAME-0234"]').count(),1);assert.equal((await server.rpc('laqp_rankings_results',{})).ballots,2);
 // Enlaces anteriores (/games/tier-list/#community) llevan al Ranking.
 await p.goto(server.base+'/games/tier-list/#community');await p.waitForFunction(()=>location.pathname==='/games/football-games-ranking/'&&location.hash==='#community');await p.locator('#community-status').filter({hasText:'votaciones válidas'}).waitFor();
 await p.goto(server.base+'/games/football-games-ranking/#top');await p.locator('#top-order .fr-position').first().waitFor();
 // Mobile: no horizontal scroll, full-screen picker, sticky bar to the next empty position.
 await p.setViewportSize({width:390,height:844});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const emptyBefore=await p.locator('#top-order .lr-empty-slot').count();assert.ok(emptyBefore>0);
 await p.locator('#top-bar-action').filter({hasText:'Puesto'}).click();await p.locator('#game-picker[open]').waitFor();
 const box=await p.locator('#game-picker').boundingBox();assert.ok(box.x>=0&&box.width<=390&&box.height<=844);
 await search(p,'Sensible Soccer');await p.screenshot({path:resolve(SHOTS,'mobile-picker.png')});
 await p.locator('#picker-results .lr-result:not([aria-disabled="true"])').first().click();if(await p.locator('#picker-versions').isVisible())await p.locator('.lr-version:not(:disabled)').first().click();
 assert.equal(await p.locator('#top-order .lr-empty-slot').count(),emptyBefore-1);
 await p.screenshot({path:resolve(SHOTS,'top-mobile.png'),fullPage:true});await p.locator('#top-order button[aria-label^="Subir"]:not([disabled])').first().click();await p.locator('#top-order button[aria-label^="Quitar"]').first().click();assert.equal(await p.locator('#top-order .lr-empty-slot').count(),emptyBefore);
 await p.locator('.fr-tabs a[href="#community"]').click();await p.screenshot({path:resolve(SHOTS,'community-mobile.png'),fullPage:true});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 // A Top saved before the one-game rule opens without the duplicate (keeps the higher position).
 const legacy=await browser.newContext();await isolate(legacy);const lg=await legacy.newPage();await lg.goto(server.base+'/games/football-games-ranking/#top');await lg.evaluate(()=>localStorage.setItem('laqp-football-tops-v1',JSON.stringify({version:1,mode:5,title:'Viejo',choices:['LAQP-GAME-0199:PS3','LAQP-GAME-0201:PS3','LAQP-GAME-0199:PS2']})));await lg.reload();await lg.locator('#top-order .fr-position').first().waitFor();
 assert.deepEqual(await order(lg),['LAQP-GAME-0199:PS3','LAQP-GAME-0201:PS3',null,null,null]);await lg.locator('#fr-status').filter({hasText:'repetido en otra plataforma'}).waitFor();await legacy.close();
 // Disabled real config never contacts the remote project and does not pretend to be global.
 const offline=await browser.newContext();let attempted=0;await offline.route('**/*',r=>{const url=r.request().url();if(url.endsWith('/js/football-rankings/config.js'))return r.fulfill({contentType:'text/javascript',body:"export default {enabled:false};"});if(!url.startsWith(server.base)&&!url.startsWith('data:')){attempted++;return r.abort();}return r.continue();});const off=await offline.newPage();await off.goto(server.base+'/games/football-games-ranking/#community');await off.locator('#backend-state').filter({hasText:'pendiente de habilitar'}).waitFor();assert.equal(await off.locator('#vote-top').isVisible(),false);assert.equal(await off.locator('.fr-standing').count(),0);await off.locator('#community-list .lr-empty').waitFor();
 assert.deepEqual(errors,[]);await second.close();await offline.close();await context.close();
 console.log('Edge OK: puestos con +, buscador flexible (abreviaturas, alias, errores), versiones, cambio de versión, teclado, orden por botones/teclado/arrastre, Mis Tops/PNG, guardado/recarga, Top 5↔10 sin pérdida, identidad, dos votos anónimos, puntajes reales, bloqueo de segundo voto, podio y filtros, Tier List desde cero, móvil.');
}finally{await browser.close();await server.close();await db.close();}

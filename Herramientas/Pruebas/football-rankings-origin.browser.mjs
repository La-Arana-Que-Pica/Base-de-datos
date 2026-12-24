// Browser regression against the real local server, with a hard block on production vote requests.
// Valid votes are sent exclusively to the in-memory PostgreSQL handler below.
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import {resolve} from 'node:path';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import config from '../../js/football-rankings/config.js';
import {catalogVersions,TOP_KEY,VOTER_KEY} from '../../js/football-rankings/model.mjs';
import {database,rpcFor,ROOT} from './rankings-local-lib.mjs';
import {createHandler} from '../../supabase/functions/football-rankings/handler.mjs';
const require=createRequire(import.meta.url),{chromium}=require(resolve(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const BASE='http://127.0.0.1:5500',before=process.argv.includes('--expect-blocked');
const games=JSON.parse(await readFile(resolve(ROOT,'database/football-games.json'),'utf8')).games;
const choices=catalogVersions(games).slice(0,10).map(v=>v.id),browser=await chromium.launch({channel:'msedge',headless:true});
const report={origin:BASE,productionVotes:0,productionStatusReads:0,network:[],console:[],isolatedVotes:0};let db;
async function contextFor(mode,handler){
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.addInitScript(({key,top})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(top));localStorage.setItem('laqp_cookie_consent_v1',JSON.stringify({choice:'reject',analytics:false}));},{key:TOP_KEY,top:{version:1,title:'Fixture de integración local',mode,choices:choices.slice(0,mode)}});
 await context.route('**/*',async route=>{
  const req=route.request(),url=req.url();
  if(url.startsWith(config.endpoint)){
   if(handler){
    const headers=new Headers(req.headers());headers.set('Origin',BASE);
    const response=await handler(new Request(url,{method:req.method(),headers,...(req.method()==='POST'?{body:req.postData()}:{})}));
    const body=await response.text();
    if(req.method()==='POST'&&JSON.parse(req.postData()||'{}').action==='vote')console.log('Voto aislado:',response.status,body);
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
   }
   if(req.method()==='POST'){
    const body=JSON.parse(req.postData()||'{}');
    if(body.action!=='status'){report.productionVotes++;return route.abort();}
    report.productionStatusReads++;
   }
   assert.equal(req.headers().authorization,undefined);assert.equal(req.headers().cookie,undefined);
   return route.continue();
  }
  if(url.startsWith(BASE+'/')||url.startsWith('data:'))return route.continue();
  return route.abort();
 });
 return context;
}
try{
 const context=await contextFor(5),page=await context.newPage();
 page.on('console',m=>{if(m.type()==='error'&&/cors|supabase|fetch/i.test(m.text()))report.console.push(m.text());});
 page.on('response',r=>{if(r.url().startsWith(config.endpoint))report.network.push({method:r.request().method(),status:r.status()});});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(BASE+'/games/football-games-ranking/');
 await page.locator('#backend-state').filter({hasText:'Votación anónima'}).waitFor();
 if(before){
  await page.waitForFunction(()=>document.querySelector('#community-status').textContent.includes('No se pudo conectar'));
  report.beforeMessage=await page.locator('#community-status').textContent();assert.ok(report.console.some(x=>/cors/i.test(x)),JSON.stringify(report));
 }else{
  await page.waitForFunction(()=>document.querySelector('#community-status').textContent.includes('votaciones válidas'));
  await page.locator('.fr-tabs a[href="#community"]').click();await page.locator('#community-status').filter({hasText:'votaciones válidas'}).waitFor();
  report.liveResults=await page.locator('#community-status').textContent();
  await page.locator('.fr-tabs a[href="#top"]').click();assert.equal(await page.locator('#top-order .fr-position').count(),5);
  const stored=await page.evaluate(key=>localStorage.getItem(key),TOP_KEY),id=await page.evaluate(key=>localStorage.getItem(key),VOTER_KEY);
  await page.reload();await page.waitForFunction(()=>document.querySelector('#community-status').textContent.includes('votaciones válidas'));
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),TOP_KEY),stored);assert.equal(await page.evaluate(key=>localStorage.getItem(key),VOTER_KEY),id);
  await context.route(config.endpoint+'**',r=>r.abort());
  await page.locator('.fr-tabs a[href="#community"]').click();await page.locator('#community-status').filter({hasText:'No se pudo conectar'}).waitFor();
  assert.ok((await page.locator('#community-status').textContent()).includes(BASE));assert.equal(await page.evaluate(key=>localStorage.getItem(key),TOP_KEY),stored);
  assert.deepEqual(errors,[]);
 }
 await context.close();
 if(!before){
  db=await database();await db.exec('set role service_role');const rpc=rpcFor(db);
  const handler=createHandler({rpc,origins:[BASE],rateSecret:'isolated-origin-regression-key-256-bit-fixture',localTest:true});
  for(const mode of [5,10]){
   const ctx=await contextFor(mode,handler),p=await ctx.newPage();await p.goto(BASE+'/games/football-games-ranking/#top');
   await p.locator('#top-order .fr-position').first().waitFor();assert.equal(await p.locator('#top-order .fr-position').count(),mode);
   await p.locator('#vote-rule').check();await p.locator('#vote-top').click();
   try{await p.locator('#vote-top').filter({hasText:'ya fue contado'}).waitFor({timeout:10000});}catch(error){console.error('Estado aislado:',await p.locator('#fr-status').textContent(),await p.locator('#vote-state').textContent());throw error;}
   const after=await rpc('laqp_rankings_results',{});assert.equal(after.ballots,mode===5?1:2);assert.equal(after.rows.reduce((n,r)=>n+r.points,0),mode===5?30:85);
   const retry=await p.evaluate(async({endpoint,key,ids})=>{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'vote',mode:10,choices:ids,voterId:localStorage.getItem(key)})});return response.json();},{endpoint:config.endpoint,key:VOTER_KEY,ids:choices});
   assert.equal(retry.alreadyVoted,true);assert.equal((await rpc('laqp_rankings_results',{})).ballots,after.ballots);
   await p.reload();await p.locator('#vote-top').filter({hasText:'ya fue contado'}).waitFor();await ctx.close();
  }
  report.isolatedVotes=2;
 }
 assert.equal(report.productionVotes,0);
 await mkdir(resolve(ROOT,'../../LAqP-externo/temporales/laqp-rankings/connection'),{recursive:true});
 await writeFile(resolve(ROOT,'../../LAqP-externo/temporales/laqp-rankings/connection',before?'browser-before.json':'browser-after.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
}finally{await browser.close();if(db)await db.close();}

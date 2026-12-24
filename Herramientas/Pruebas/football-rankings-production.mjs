// No remote writes: native PostgreSQL + real PostgREST + Deno entrypoint + Edge browser.
// No external verification provider or Auth session is used.
import {createRequire} from 'node:module';
import {mkdtemp,readFile,writeFile,symlink,stat} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {tmpdir,homedir} from 'node:os';
import {randomBytes,createHmac} from 'node:crypto';
import assert from 'node:assert/strict';
import {ROOT} from './rankings-local-lib.mjs';
const require=createRequire(import.meta.url),{Client}=require(resolve(ROOT,'../../LAqP-externo/Dependencias-de-pruebas/laqp-rankings/node_modules/pg'));
const {chromium}=require(resolve(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const workspace=await mkdtemp(resolve(tmpdir(),'laqp-rankings-production-')),native=resolve(workspace,'native'),dataDir=resolve(workspace,'db');
await symlink(resolve(ROOT,'../../LAqP-externo/Dependencias-de-pruebas/laqp-rankings/node_modules/@embedded-postgres/windows-x64/native'),native,'junction');
const bin=resolve(native,'bin'),children=[];let pgStarted=false,browser,owner,gateway;
const env={...process.env,PATH:bin+';'+process.env.PATH};
function run(name,args){const r=spawnSync(resolve(bin,name+'.exe'),args,{encoding:'utf8',windowsHide:true,timeout:30000,env});if(r.status!==0)throw Error(name+' failed: '+r.stderr);}
async function freePort(){const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));return port;}
function start(exe,args,settings={}){const child=spawn(exe,args,{windowsHide:true,stdio:['ignore','pipe','pipe'],env,...settings});let log='';child.stdout.on('data',d=>{log+=d;});child.stderr.on('data',d=>{log+=d;});child.failure=()=>log.slice(-1200);children.push(child);return child;}
async function ready(url,child){for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('Local service exited: '+child.failure());try{await fetch(url,{signal:AbortSignal.timeout(300)});return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Local service not ready: '+child.failure());}
try{
 const pgPort=await freePort(),restPort=await freePort(),edgePort=await freePort();
 run('initdb',['-D',dataDir,'-U','rankings_test','--auth=trust','--no-locale','--encoding=UTF8']);
 run('pg_ctl',['-D',dataDir,'-l',resolve(workspace,'pg.log'),'-o','-h 127.0.0.1 -p '+pgPort,'-w','start']);pgStarted=true;
 const connect=async()=>{const c=new Client({host:'127.0.0.1',port:pgPort,user:'rankings_test',database:'postgres'});await c.connect();return c;};
 owner=await connect();await owner.query('create role anon;create role authenticated;create role service_role bypassrls;');
 await owner.query(await readFile(resolve(ROOT,'supabase/rankings.sql'),'utf8'));await owner.query(await readFile(resolve(ROOT,'supabase/rankings-catalog.sql'),'utf8'));await owner.query(await readFile(resolve(ROOT,'supabase/rankings-games.sql'),'utf8'));
 const secret=randomBytes(32).toString('hex');
 const token=role=>{const payload=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+1800})).toString('base64url')].join('.');return payload+'.'+createHmac('sha256',secret).update(payload).digest('base64url');};
 const serviceToken=token('service_role');
 const restConfig=resolve(workspace,'postgrest.conf');
 await writeFile(restConfig,`db-uri = "postgresql://rankings_test@127.0.0.1:${pgPort}/postgres"\ndb-schemas = "public"\ndb-anon-role = "anon"\njwt-secret = "${secret}"\nserver-host = "127.0.0.1"\nserver-port = ${restPort}\n`);
 const restURL='http://127.0.0.1:'+restPort;
 const rest=start(resolve(ROOT,'../../LAqP-externo/Dependencias-de-pruebas/laqp-rankings/production/postgrest/postgrest.exe'),[restConfig]);await ready(restURL,rest);
 // Supabase gateway's /rest/v1 prefix, with real PostgREST role/JWT handling behind it.
 gateway=createServer(async(req,res)=>{try{const body=[];for await(const c of req)body.push(c);const headers={...req.headers};delete headers.host;delete headers['content-length'];const response=await fetch(restURL+req.url.replace(/^\/rest\/v1/,''),{method:req.method,headers,...(body.length?{body:Buffer.concat(body)}:{})});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));}catch{res.writeHead(503).end();}});
 await new Promise(r=>gateway.listen(0,'127.0.0.1',r));const backendURL='http://127.0.0.1:'+gateway.address().port;
 const source=pathToFileURL(resolve(ROOT,'supabase/functions/football-rankings/index.ts')).href;
 const harness=resolve(workspace,'edge-test.ts');
 await writeFile(harness,`const serve=Deno.serve;Deno.serve=((handler)=>serve({hostname:'127.0.0.1',port:${edgePort}},handler)) as typeof Deno.serve;await import(${JSON.stringify(source)});`);
 const edgeEnv={...env,SUPABASE_URL:backendURL,SUPABASE_SERVICE_ROLE_KEY:serviceToken,RANKINGS_RATE_SECRET:randomBytes(32).toString('hex'),RANKINGS_ALLOWED_ORIGINS:'https://laqp.website,https://www.laqp.website'};
 const edge=start('deno',['run','--allow-env','--allow-net=127.0.0.1','--allow-read='+ROOT,harness],{env:edgeEnv});const edgeURL='http://127.0.0.1:'+edgePort;await ready(edgeURL,edge);
 const origin='https://laqp.website',post=body=>fetch(edgeURL,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const preflight=await fetch(edgeURL,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'apikey,content-type'}});assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
 assert.equal((await fetch(edgeURL,{headers:{Origin:'https://attacker.invalid'}})).status,403);
 assert.equal((await fetch(edgeURL,{headers:{Origin:'https://www.laqp.website'}})).status,200);
 assert.equal((await (await fetch(edgeURL,{headers:{Origin:origin}})).json()).ballots,0);
 const choices=(await owner.query('select id from laqp_rankings_private.versions order by id limit 10')).rows.map(r=>r.id);
 const payload={action:'vote',voterId:'a'.repeat(43),mode:5,choices:choices.slice(0,5),points:[999,999,999,999,999]};
 assert.equal((await post({...payload,choices:[]})).status,400);
 const simultaneous=await Promise.all(Array.from({length:8},()=>post(payload).then(r=>r.json())));assert.equal(simultaneous.filter(r=>r.accepted).length,1);
 assert.equal((await (await post(payload)).json()).alreadyVoted,true);
 assert.equal((await (await post({...payload,voterId:'b'.repeat(43),mode:10,choices})).json()).accepted,true);
 let result=await (await fetch(edgeURL,{headers:{Origin:origin}})).json();assert.equal(result.ballots,2);assert.equal(result.rows.reduce((n,r)=>n+r.points,0),85);
 // Real PostgREST denies browsers RPC execution and access to private tables, even with an account JWT.
 for(const role of ['anon','authenticated']){
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+token(role)};
  for(const name of ['laqp_rankings_results','laqp_rankings_vote','laqp_rankings_gate','laqp_rankings_status']){
   const args=name.endsWith('vote')?{p_hash:'f'.repeat(64),p_mode:5,p_choices:choices.slice(0,5)}:name.endsWith('gate')?{p_bucket:'f'.repeat(64)}:name.endsWith('status')?{p_hash:'f'.repeat(64)}:{};
   assert.ok([401,403].includes((await fetch(restURL+'/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args)})).status));
  }
  assert.equal((await fetch(restURL+'/ballots',{headers:{...headers,'Accept-Profile':'laqp_rankings_private'}})).status,406);
  assert.equal((await fetch(restURL+'/totals',{method:'POST',headers:{...headers,'Content-Profile':'laqp_rankings_private'},body:'{"points":999}'})).status,406);
 }
 // Persist through an actual database restart; unlike the in-memory preview this survives process lifetime.
 await owner.end();owner=null;run('pg_ctl',['-D',dataDir,'-m','fast','-w','stop']);pgStarted=false;run('pg_ctl',['-D',dataDir,'-l',resolve(workspace,'pg.log'),'-o','-h 127.0.0.1 -p '+pgPort,'-w','start']);pgStarted=true;
 owner=await connect();const persisted=(await owner.query('select count(*)::int n from laqp_rankings_private.ballots')).rows[0].n;assert.equal(persisted,2);
 // Serve actual local files under the real Pages/Supabase origins, never send traffic to those hosts.
 browser=await chromium.launch({channel:'msedge',headless:true});const context=await browser.newContext();const errors=[];
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='npyvbqzgcdoujfxefsdr.supabase.co'){const response=await context.request.fetch(edgeURL,{method:route.request().method(),headers:{...route.request().headers(),Origin:origin},data:route.request().postData()||undefined});return route.fulfill({response});}
  if(url.hostname!=='laqp.website')return route.abort();
  if(url.pathname==='/js/football-rankings/config.js')return route.fulfill({contentType:'text/javascript',body:"export default {enabled:true,endpoint:'https://npyvbqzgcdoujfxefsdr.supabase.co/functions/v1/football-rankings',publishableKey:'sb_publishable_fixture'};"});
  if(url.pathname.includes('..')||/^\/(supabase|Herramientas|Desarrollo|\.tmp)/.test(url.pathname))return route.abort();
  const file=resolve(ROOT,'.'+url.pathname);try{if(!(await stat(file)).isFile())return route.abort();return route.fulfill({path:file,contentType:extname(file)==='.mjs'?'text/javascript':undefined});}catch{return route.abort();}
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/games/football-games-ranking/');await page.locator('#top-order .lr-slot-add').first().waitFor();
 if(await page.locator('[data-cookie-choice="reject"]').isVisible())await page.locator('[data-cookie-choice="reject"]').click();
 for(let i=0;i<5;i++){await page.locator('#top-order .lr-slot-add').first().click();await page.locator('#picker-search').fill('fifa');await page.waitForFunction(()=>document.querySelector('#picker-results').dataset.query==='fifa');await page.locator('#picker-results .lr-result:not([aria-disabled="true"])').first().click();if(await page.locator('#picker-versions').isVisible())await page.locator('.lr-version:not(:disabled)').first().click();await page.locator('#game-picker').waitFor({state:'hidden'});}await page.locator('#vote-prompt[open]').waitFor();await page.locator('#vote-prompt-yes').click();await page.locator('#fr-status').filter({hasText:'Tu primer Top ya aportó puntos'}).waitFor();
 await page.reload();await page.locator('#vote-top').filter({hasText:'ya fue contado'}).waitFor();assert.equal((await owner.query('select count(*)::int n from laqp_rankings_private.ballots')).rows[0].n,3);
 await context.route('https://npyvbqzgcdoujfxefsdr.supabase.co/**',r=>r.abort());await page.locator('.fr-tabs a[href="#community"]').click();await page.locator('#community-status').filter({hasText:'No se pudo conectar'}).waitFor();assert.equal(await page.locator('.fr-standing').count(),0);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('laqp-football-tops-v1')).choices.length),5);assert.deepEqual(errors,[]);
 await context.close();console.log('Producción aislada OK: SQL + PostgREST 16.5 + Deno real + orígenes Pages/Supabase en Edge; sin cuentas; CORS, permisos, puntos, concurrencia, persistencia tras reinicio y caída de red. Sin CAPTCHA ni proveedor externo; ningún voto remoto.');
}finally{
 if(browser)await browser.close();if(owner)await owner.end();
 for(const child of children.reverse()){if(child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r));}}
 if(gateway)await new Promise(r=>gateway.close(r));
 if(pgStarted)run('pg_ctl',['-D',dataDir,'-m','fast','-w','stop']);
}

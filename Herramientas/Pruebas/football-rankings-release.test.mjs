import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,posix} from 'node:path';
import {createRequire} from 'node:module';
import config from '../../js/football-rankings/config.js';
import {validateConfig,createApi} from '../../js/football-rankings/api.mjs';
import {catalogVersions} from '../../js/football-rankings/model.mjs';
const ROOT=resolve(import.meta.dirname,'../..'),read=p=>readFile(resolve(ROOT,p),'utf8');
test('Pages: HTML, módulos, catálogo, portadas y semilla coinciden',async()=>{
 const runtime=new Set(['games/football-games-ranking/index.html','games/tier-list/index.html','database/football-games.json','database/builder-player-index.json','js/site.js']);
 for(const page of ['games/football-games-ranking/index.html','games/tier-list/index.html'])for(const m of (await read(page)).matchAll(/<(?:script|link|img)\b[^>]*?(?:src|href)="(\/[^"#?]+)[^"]*"/g))runtime.add(m[1].slice(1));
 const queue=[...runtime];for(let i=0;i<queue.length;i++){const path=queue[i];assert.ok((await stat(resolve(ROOT,path))).isFile(),path);if(!/\.m?js$/.test(path))continue;const source=await read(path);for(const m of source.matchAll(/(?:from\s+|import\()['"]([^'"?#]+)[^'"]*['"]/g)){const target=m[1].startsWith('/')?m[1].slice(1):posix.normalize(posix.join(posix.dirname(path),m[1]));if(!runtime.has(target)){runtime.add(target);queue.push(target);}}}
 const catalog=JSON.parse(await read('database/football-games.json')).games;const versions=catalogVersions(catalog);
 for(const g of catalog)if(g.cover?.src)assert.ok((await stat(resolve(ROOT,g.cover.src.slice(1)))).isFile(),'Portada: '+g.id);
 const sql=await read('supabase/rankings-catalog.sql');const seed=JSON.parse(sql.split('$catalog$')[1]);assert.equal(seed.length,versions.length);assert.equal(new Set(seed.map(r=>r.id)).size,versions.length);assert.deepEqual(seed.map(r=>r.id),versions.map(v=>v.id));
 const require=createRequire(import.meta.url),release=require('../Mantenimiento/repository-release.cjs');
 for(const file of runtime)assert.equal(release.publicPath(file),true,'Actualizador debe incluir '+file);
 for(const file of ['supabase/rankings.sql','supabase/functions/football-rankings/index.ts'])assert.equal(release.publicPath(file),false,'Backend fuera de Pages');
 const updater=await read('Herramientas/Mantenimiento/repository-release.cjs');for(const file of ['supabase/rankings.sql','supabase/rankings-catalog.sql','supabase/config.toml','supabase/functions/football-rankings/index.ts','supabase/functions/football-rankings/service.mjs','supabase/functions/football-rankings/handler.mjs','supabase/SETUP.md'])assert.ok(updater.includes("'"+file+"'"),'Fuente backend incluida en el procedimiento: '+file);
 assert.match(await read('_config.yml'),/\n\s*- supabase\b/);assert.equal((await read('CNAME')).trim(),'laqp.website');
 for(const p of runtime){const source=await read(p).catch(()=>null);if(source&&/\.(m?js|html|css|json)$/.test(p)){assert.doesNotMatch(source,/sb_secret_[A-Za-z0-9_-]{20,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/);for(const m of source.matchAll(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g))assert.equal(JSON.parse(Buffer.from(m[0].split('.')[1],'base64url')).role,'anon');}}
});
test('Configuración pública habilitada y claves privilegiadas rechazadas',()=>{
 assert.equal(config.enabled,true);assert.equal(config.endpoint,'https://npyvbqzgcdoujfxefsdr.supabase.co/functions/v1/football-rankings');assert.match(config.publishableKey,/^sb_publishable_/);
 const page={hostname:'laqp.website',origin:'https://laqp.website'},valid={...config};
 assert.equal(validateConfig(valid,page).protocol,'https:');
 for(const value of ['sb_secret_invalid','eyJlegacy.privileged.jwt','service_role'])assert.throws(()=>validateConfig({...valid,publishableKey:value},page));
 assert.throws(()=>validateConfig({...valid,endpoint:'http://untrusted.test/functions/v1/football-rankings'},page));
 assert.throws(()=>validateConfig({...valid,localTest:true},page));
});
test('Cliente anónimo: CORS sin cookies/JWT, respuesta inválida y fallo de red recuperables',async t=>{
 const originalLocation=globalThis.location,originalFetch=globalThis.fetch;t.after(()=>{globalThis.location=originalLocation;globalThis.fetch=originalFetch;});
 globalThis.location={hostname:'laqp.website',origin:'https://laqp.website'};
 const api=createApi({...config,enabled:true});
 globalThis.fetch=async(url,init)=>{assert.equal(init.credentials,'omit');assert.equal(init.headers.Authorization,undefined);assert.equal(init.headers.Cookie,undefined);assert.ok(String(url).startsWith(config.endpoint));return Response.json({accepted:true,alreadyVoted:false});};
 assert.equal((await api('vote',{voterId:'a'.repeat(43),mode:5,choices:[]})).accepted,true);
 globalThis.fetch=async()=>Response.json({});await assert.rejects(api('results'),/incompatible/);await assert.rejects(api('vote',{}),/confirmar/);
 globalThis.fetch=async()=>{throw Error('network');};await assert.rejects(api('results'),/Tu Top sigue guardado/);
 globalThis.fetch=async()=>new Response('unavailable',{status:503});await assert.rejects(api('results'),/no respondió correctamente/);
});

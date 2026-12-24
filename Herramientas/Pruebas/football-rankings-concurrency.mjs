// Optional Windows verification with actual independent PostgreSQL connections.
// Uses only a new cluster in the OS temporary directory, on loopback. No existing databases or connection secrets.
import {createRequire} from 'node:module';
import {mkdtemp,readFile,symlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {ROOT} from './rankings-local-lib.mjs';
const require=createRequire(import.meta.url),{Client}=require(resolve(ROOT,'../../LAqP-externo/Dependencias-de-pruebas/laqp-rankings/node_modules/pg'));
const workspace=await mkdtemp(resolve(tmpdir(),'laqp-rankings-pg-'));
// PG's Windows bootstrap scripts also embed the executable path: use an ASCII junction.
const native=resolve(workspace,'native');
await symlink(resolve(ROOT,'../../LAqP-externo/Dependencias-de-pruebas/laqp-rankings/node_modules/@embedded-postgres/windows-x64/native'),native,'junction');
const bin=resolve(native,'bin'),dir=resolve(workspace,'cluster');
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
function run(command,args){const r=spawnSync(resolve(bin,command+'.exe'),args,{encoding:'utf8',windowsHide:true,timeout:30000});if(r.status!==0)throw Error(command+' failed: '+r.stderr+' '+r.stdout);}
let started=false;const clients=[];
try{
 run('initdb',['-D',dir,'-U','laqp_rankings_test','--auth=trust','--no-locale','--encoding=UTF8']);
 run('pg_ctl',['-D',dir,'-l',resolve(dir,'server.log'),'-o','-h 127.0.0.1 -p '+port,'-w','start']);started=true;
 for(let i=0;i<14;i++){const client=new Client({host:'127.0.0.1',port,user:'laqp_rankings_test',database:'postgres'});await client.connect();clients.push(client);}
 const owner=clients[0];await owner.query('create role anon;create role authenticated;create role service_role bypassrls;');
 await owner.query(await readFile(resolve(ROOT,'supabase/rankings.sql'),'utf8'));
 await owner.query(await readFile(resolve(ROOT,'supabase/rankings-catalog.sql'),'utf8'));
 await owner.query(await readFile(resolve(ROOT,'supabase/rankings-games.sql'),'utf8'));
 const choices=(await owner.query('select id from laqp_rankings_private.versions order by id limit 10')).rows.map(r=>r.id);
 for(const c of clients)await c.query('set role service_role');
 const vote=(c,hash,list)=>c.query('select public.laqp_rankings_vote($1, $2::smallint, $3::text[]) as vote',[hash,list.length,list]);
 // Hold the first accepted ballot open so other sessions contend on the unique key.
 await owner.query('begin');const first=await vote(owner,'a'.repeat(64),choices.slice(0,5));assert.equal(first.rows[0].vote.accepted,true);
 const waiting=clients.slice(1).map(c=>vote(c,'a'.repeat(64),choices.slice(0,5)));
 await new Promise(r=>setTimeout(r,200));await owner.query('commit');
 const retries=await Promise.all(waiting);assert.ok(retries.every(r=>r.rows[0].vote.alreadyVoted));
 assert.equal((await owner.query('select public.laqp_rankings_results() as r')).rows[0].r.ballots,1);
 // Different voters with reversed orders share aggregate rows but never deadlock.
 const contributions=clients.slice(1).map((c,i)=>vote(c,(i+100).toString(16).padStart(64,'0'),i%2?choices:choices.slice().reverse()));
 assert.ok((await Promise.all(contributions)).every(r=>r.rows[0].vote.accepted));
 const global=(await owner.query('select public.laqp_rankings_results() as r')).rows[0].r;
 assert.equal(global.ballots,14);assert.equal(global.rows.reduce((n,r)=>n+r.points,0),30+13*55);
 console.log('PostgreSQL nativo OK: 14 conexiones independientes, un solo voto ante conflicto simultáneo, 13 aportes solapados sin deadlocks, totales exactos.');
}finally{
 await Promise.allSettled(clients.map(c=>c.end()));
 if(started)run('pg_ctl',['-D',dir,'-m','fast','-w','stop']);
}

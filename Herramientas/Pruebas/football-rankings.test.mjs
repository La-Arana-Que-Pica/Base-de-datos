import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {database,rpcFor,ROOT} from './rankings-local-lib.mjs';
import {createHandler} from '../../supabase/functions/football-rankings/handler.mjs';
import {createService} from '../../supabase/functions/football-rankings/service.mjs';
import {catalogVersions,initial,validateTop,reorder,voterId,dedupeGames,POINTS,VOTER_KEY} from '../../js/football-rankings/model.mjs';
const catalog=JSON.parse(await readFile(resolve(ROOT,'database/football-games.json'),'utf8')).games;
// Un Top válido tiene juegos canónicos distintos: una versión de cada uno de los primeros 10 juegos.
const versions=catalogVersions(catalog),known=new Map(versions.map(v=>[v.id,v])),choices=catalog.slice(0,10).map(g=>catalogVersions([g])[0].id);
const multi=catalog.filter(g=>g.platforms.length>=2).slice(0,3),[gA,gB]=multi,vA=catalogVersions([gA]),vB=catalogVersions([gB]);
const fillers=catalog.filter(g=>!multi.includes(g)).slice(20,40).map(g=>catalogVersions([g])[0].id);
test('CORS: origen local exacto y dominios públicos incluso con configuración anterior',async()=>{
 const handler=createService(name=>name==='RANKINGS_ALLOWED_ORIGINS'?'https://laqp.website,https://www.laqp.website':undefined,()=>{throw Error('OPTIONS must not access the database');});
 for(const origin of ['http://127.0.0.1:5500','https://laqp.website','https://www.laqp.website']){
  const response=await handler(new Request('https://service.invalid/',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,apikey'}}));
  assert.equal(response.status,204);assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin);assert.notEqual(response.headers.get('Access-Control-Allow-Origin'),'*');
 }
 for(const origin of ['http://127.0.0.1:5501','http://localhost:5500','https://127.0.0.1:5500','https://laqp.website.attacker.test','null'])assert.equal((await handler(new Request('https://service.invalid/',{method:'OPTIONS',headers:{Origin:origin}}))).status,403);
});
test('Top 5/10, variantes canónicas, reordenamiento y persistencia anónima',()=>{
 const top=initial();top.choices=choices.slice(0,5);validateTop(top,known,true);reorder(top.choices,0,4);assert.equal(top.choices[4],choices[0]);
 top.mode=10;top.choices=choices.slice();validateTop(top,known,true);top.choices[9]=top.choices[0];assert.throws(()=>validateTop(top,known,true));
 // Un juego por Top, aunque sea en otra plataforma; las copias viejas conservan el puesto más alto.
 top.choices=[vA[0].id,vA[1].id,...choices.slice(2,10)];assert.throws(()=>validateTop(top,known,true),/mismo juego/);
 const d=dedupeGames([vA[1].id,null,vA[0].id,choices[3]],known);assert.deepEqual(d.choices,[vA[1].id,null,null,choices[3]]);assert.deepEqual(d.removed,[vA[0].id]);
 const storage=new Map();storage.getItem=k=>storage.get(k);storage.setItem=(k,v)=>storage.set(k,v);const id=voterId(storage);assert.match(id,/^[a-zA-Z0-9_-]{43}$/);assert.equal(voterId(storage),id);assert.equal(storage.get(VOTER_KEY),id);
 assert.equal(new Set(versions.map(v=>v.id)).size,versions.length);assert.deepEqual(POINTS[5],[10,8,6,4,2]);assert.deepEqual(POINTS[10],[10,9,8,7,6,5,4,3,2,1]);
});
test('SQL real: acumulación, concurrencia, validación y permisos/RLS',async t=>{
 const db=await database();t.after(()=>db.close());await db.exec('set role service_role');const rpc=rpcFor(db);
 const vote=(hash,mode,list)=>rpc('laqp_rankings_vote',{p_hash:hash.repeat(64),p_mode:mode,p_choices:list});
 const results=await Promise.all(Array.from({length:16},()=>vote('a',5,choices.slice(0,5))));assert.equal(results.filter(r=>r.accepted).length,1);
 assert.equal((await vote('a',10,choices)).accepted,false); // one contribution across both modes
 assert.equal((await vote('b',10,choices)).accepted,true);
 let global=await rpc('laqp_rankings_results',{});assert.equal(global.ballots,2);
 for(let i=0;i<10;i++){const row=global.rows.find(r=>r.game_id===known.get(choices[i]).gameId);assert.equal(row.points,POINTS[10][i]+(POINTS[5][i]||0));assert.equal(row.voters,i<5?2:1);}
 for(const [mode,list] of [[5,choices.slice(0,4)],[10,[...choices.slice(0,9),'UNKNOWN']],[5,Array(5).fill(choices[0])],[6,choices.slice(0,6)],[5,[...choices.slice(0,4),null]]])await assert.rejects(vote('c',mode,list),/INVALID_TOP/);
 await assert.rejects(vote('c',5,[vA[0].id,vA[1].id,...choices.slice(2,5)]),/DUPLICATE_GAME/);
 assert.equal((await rpc('laqp_rankings_results',{})).ballots,2,'invalid payloads never consume the first vote');
 // A third voter contributes once, and a database error cannot leave partial totals.
 await db.exec('reset role');await db.exec("create function laqp_rankings_private.fail_fixture() returns trigger language plpgsql as $$ begin raise exception 'rollback fixture'; end $$; create trigger fail_fixture before update on laqp_rankings_private.totals for each row execute function laqp_rankings_private.fail_fixture();");
 await db.exec('set role service_role');await assert.rejects(vote('c',5,choices.slice(0,5)),/rollback fixture/);assert.equal((await rpc('laqp_rankings_results',{})).ballots,2);
 await db.exec('reset role; drop trigger fail_fixture on laqp_rankings_private.totals;');
 const security=await db.query("select relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='laqp_rankings_private' and c.relkind='r'");assert.equal(security.rows.length,5);assert.ok(security.rows.every(r=>r.relrowsecurity));
 for(const role of ['anon','authenticated']){
  await db.exec('set role '+role);
  for(const table of ['versions','scoring','ballots','totals','throttles'])await assert.rejects(db.query('select * from laqp_rankings_private.'+table),/permission denied/);
  await assert.rejects(db.query("insert into laqp_rankings_private.totals values('x',999,999)"),/permission denied/);
  for(const call of ["laqp_rankings_vote('"+'c'.repeat(64)+"',5::smallint,array['x'])","laqp_rankings_status('x')","laqp_rankings_gate('x')","laqp_rankings_results()"] )await assert.rejects(db.query('select public.'+call),/permission denied/);
  await db.exec('reset role');
 }
});
test('Ranking por juego canónico: suma de plataformas, votantes únicos y votos históricos',async t=>{
 const db=await database();t.after(()=>db.close());await db.exec('set role service_role');const rpc=rpcFor(db);
 const vote=(hash,mode,list)=>rpc('laqp_rankings_vote',{p_hash:hash.repeat(64),p_mode:mode,p_choices:list});
 // Dos votantes eligen plataformas distintas del mismo juego: una sola entrada con los puntos sumados.
 assert.equal((await vote('1',5,[vA[0].id,...fillers.slice(0,4)])).accepted,true);
 assert.equal((await vote('2',5,[vA[1].id,...fillers.slice(4,8)])).accepted,true);
 // Un tercero pone otra plataforma del mismo juego en 2.º lugar (Top 10).
 assert.equal((await vote('3',10,[fillers[8],vA[1].id,vB[0].id,...fillers.slice(9,16)])).accepted,true);
 let res=await rpc('laqp_rankings_results',{});const rowA=res.rows.find(r=>r.game_id===gA.id);
 assert.equal(res.aggregation,'game');assert.equal(res.rows.filter(r=>r.game_id===gA.id).length,1,'una entrada por juego');
 assert.equal(rowA.points,10+10+9);assert.equal(rowA.voters,3);assert.equal(rowA.id,gA.id);
 assert.deepEqual(rowA.platforms.map(p=>[p.id,p.points,p.voters]),[[vA[1].id,19,2],[vA[0].id,10,1]]);
 for(const r of res.rows)assert.equal(r.platforms.reduce((n,p)=>n+p.points,0),r.points,'total = suma por plataforma: '+r.game_id);
 assert.equal(res.rows.reduce((n,r)=>n+r.points,0),30+30+55);
 assert.deepEqual(res.rows.map(r=>r.position),res.rows.map((_,i)=>i+1));
 assert.ok(res.rows.findIndex(r=>r.game_id===gA.id)===0,'el juego con más puntos sumados queda primero');
 // Juegos distintos con nombres parecidos no se fusionan: cada game_id es su propia fila.
 assert.equal(new Set(res.rows.map(r=>r.game_id)).size,res.rows.length);assert.ok(res.rows.find(r=>r.game_id===gB.id));
 // Voto histórico (anterior a la regla) con el mismo juego dos veces: cuenta solo la aparición con más puntos.
 await db.exec('reset role');
 await db.query("insert into laqp_rankings_private.ballots(voter_hash,mode,choices,points) values($1,5,$2,array[10,8,6,4,2]::smallint[])",['e'.repeat(64),[fillers[16],vB[1].id,vB[0].id,fillers[17],fillers[18]]]);
 await db.exec('set role service_role');
 res=await rpc('laqp_rankings_results',{});const rowB=res.rows.find(r=>r.game_id===gB.id);
 assert.equal(rowB.points,8+8,'8 de la votación histórica (puesto 2, su aparición más alta) + 8 del Top 10');assert.equal(rowB.voters,2);
 assert.deepEqual(rowB.platforms.map(p=>[p.id,p.points,p.voters]).sort(),[[vB[0].id,8,1],[vB[1].id,8,1]].sort());
 assert.equal(res.ballots,4,'los votos existentes se conservan');
 // Nada se borró: las filas originales siguen intactas.
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from laqp_rankings_private.ballots')).rows[0].n,4);
 // La migración es reversible: el rollback vuelve al ranking por versión sin tocar datos.
 await db.exec(await readFile(resolve(ROOT,'supabase/rankings-games-rollback.sql'),'utf8'));await db.exec('set role service_role');
 const old=await rpc('laqp_rankings_results',{});assert.ok(old.rows.every(r=>r.platform&&!r.platforms));assert.equal(old.ballots,4);
 await db.exec('reset role');await db.exec(await readFile(resolve(ROOT,'supabase/rankings-games.sql'),'utf8'));
});
test('HTTP: voto sin cuentas ni CAPTCHA, origen, frecuencia y error cerrado',async t=>{
 const db=await database();t.after(()=>db.close());await db.exec('set role service_role');const rpc=rpcFor(db),origin='https://local.test';
 const settings={rpc,origins:[origin],rateSecret:'this-is-an-isolated-test-rate-secret'};
 const handler=createHandler(settings),id='q'.repeat(43);
 const req=(body,extra={})=>new Request(origin+'/vote',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','x-forwarded-for':'192.0.2.1',...extra},body:JSON.stringify(body)});
 const payload={action:'vote',mode:5,choices:choices.slice(0,5),voterId:id};
 const concurrent=await Promise.all(Array.from({length:8},()=>handler(req(payload))));const data=await Promise.all(concurrent.map(r=>r.json()));assert.equal(data.filter(r=>r.accepted).length,1);
 assert.equal((await (await handler(req(payload))).json()).alreadyVoted,true);
 assert.deepEqual(await (await handler(req({action:'status',voterId:id}))).json(),{alreadyVoted:true});
 const global=await (await handler(new Request(origin+'/vote',{headers:{Origin:origin}}))).json();assert.equal(global.ballots,1);assert.ok(!JSON.stringify(global).includes('voter_hash'));assert.ok(!JSON.stringify(global).includes(id));
 assert.equal((await handler(req(payload,{Origin:'https://evil.test'}))).status,403);
 assert.equal((await handler(req({...payload,mode:5,choices:choices}))).status,400);
 assert.equal((await handler(new Request(origin+'/vote',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'x'.repeat(9000)}))).status,413);
 let last;for(let i=0;i<25;i++)last=await handler(req({action:'status',voterId:id}));assert.equal(last.status,429);
 for(let i=0;i<30;i++)assert.equal((await handler(req({action:'status',voterId:String(i).padStart(43,'Z')}))).status,200,'shared IP must not block independent visitors');
 const buckets=(await db.query('select bucket,expires_at from laqp_rankings_private.throttles')).rows;assert.ok(buckets.every(b=>/^[a-f0-9]{64}$/.test(b.bucket)));assert.ok(!JSON.stringify(buckets).includes('192.0.2.1'));
 const disabled=createHandler({...settings,rateSecret:''});assert.equal((await disabled(req(payload))).status,503);
 const publicRead=await disabled(new Request(origin+'/vote',{headers:{Origin:origin}}));assert.equal(publicRead.status,200);const disabledBody=await publicRead.json();assert.equal(disabledBody.ballots,1,'missing rate secret blocks writes, not public aggregates');assert.equal(disabledBody.votingEnabled,false);assert.equal(global.votingEnabled,true);
});

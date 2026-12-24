import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createIndex,normalize} from '../../js/football-rankings/search.mjs';
const ROOT=resolve(import.meta.dirname,'../..');
const games=JSON.parse(await readFile(resolve(ROOT,'database/football-games.json'),'utf8')).games;
const index=createIndex(games);
const first=q=>index.search(q,{limit:5})[0]?.game.title;
const top=(q,n=5)=>index.search(q,{limit:n}).map(r=>r.game.title);

test('normalización: mayúsculas, acentos, signos y números pegados',()=>{
 assert.equal(normalize('PES13'),'pes 13');assert.equal(normalize('FIFA14'),'fifa 14');assert.equal(normalize('PC Fútbol 7.0'),'pc futbol 7 0');
 assert.equal(normalize('The F.A. Premier League'),'the fa premier league');assert.equal(normalize('Kick-Off!'),'kick off');
});
test('ejemplos del pedido: abreviaturas, alias y nombres frecuentes',()=>{
 for(const [q,expected] of [['PES 2013','Pro Evolution Soccer 2013'],['PES13','Pro Evolution Soccer 2013'],['pes 2013','Pro Evolution Soccer 2013'],['Pro Evo 2013','Pro Evolution Soccer 2013'],['Winning Eleven 2013','Pro Evolution Soccer 2013'],['WE 2013','Pro Evolution Soccer 2013'],['FIFA14','FIFA 14'],['FIFA Street','FIFA Street'],['FC Mobile','EA SPORTS FC Mobile (antes FIFA Mobile)'],['FM 2024','Football Manager 2024'],['fm07','Football Manager 2007'],['e football','eFootball'],['FIFA 24','EA SPORTS FC 24']])assert.equal(first(q),expected,q);
 assert.ok(top('FIFA Street',4).every(t=>t.startsWith('FIFA Street')));
 assert.ok(top('DLS',3).every(t=>t.startsWith('Dream League Soccer')));
 assert.ok(top('supercampeones',3).every(t=>t.startsWith('Captain Tsubasa')));
});
test('errores tipográficos y búsquedas incompletas',()=>{
 for(const [q,expected] of [['pro evolutoin socer 2013','Pro Evolution Soccer 2013'],['fiffa 14','FIFA 14'],['champioship manager','Championship Manager'],['captain tsubas','Captain Tsubasa'],['sensible soc','Sensible Soccer']])assert.equal(first(q),expected,q);
 assert.ok(top('winnig eleven').every(t=>/Winning Eleven/.test(t)));
});
test('no confunde títulos distintos y ordena por relevancia',()=>{
 assert.equal(first('FIFA 15'),'FIFA 15');assert.notEqual(first('FIFA 14'),'FIFA 15');
 assert.equal(first('pes 6'),'Pro Evolution Soccer 6');
 const fm=top('FM 2024',4);assert.equal(fm[0],'Football Manager 2024');assert.ok(fm.every(t=>t.startsWith('Football Manager 2024')));
 // Similar games still appear as alternatives, below the exact title.
 const pes=top('PES 2013',3);assert.equal(pes[0],'Pro Evolution Soccer 2013');assert.ok(pes.length>1);
 // Nothing invented for nonsense.
 assert.deepEqual(top('zzzz qqqq'),[]);assert.deepEqual(top(''),[]);
 for(const r of index.search('fifa',{limit:Infinity}))assert.ok(games.includes(r.game));
});
test('rendimiento: índice y consultas locales rápidas',()=>{
 const t0=performance.now();const fresh=createIndex(games);const built=performance.now()-t0;
 const queries=['pes 2013','fifa14','pro evolutoin','fm 2024','winning eleven','dls','captain tsubasa','fiffa 14','sensible','e football'];
 const t1=performance.now();for(let i=0;i<5;i++)for(const q of queries)fresh.search(q);const avg=(performance.now()-t1)/(queries.length*5);
 assert.ok(built<1500,'índice '+built.toFixed(0)+' ms');assert.ok(avg<60,'consulta media '+avg.toFixed(1)+' ms');
});

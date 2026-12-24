// Partido automático v4 de LAqP Draft: alargue, penales, cambios, perfil de los DT y guion de la transmisión.
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveQuickMatch,quickMatchRecord,QUICK_MATCH_VERSION} from '../../draft/js/core/quickMatch.js';
import {createTournament,recordRoundResult,advanceTournament,getUserMatch,getNextOpponent,resolveNextTie,USER_TEAM_ID} from '../../draft/js/core/tournament.js';
import {coachStyle,styleDecision} from '../../draft/js/core/coachStyle.js';
import {COACHES} from '../../draft/js/data/coaches.js';
import {getTeamsByRegion,getRivalSquad} from '../../draft/js/data/adapter.js';
import {buildProgram,programLength} from '../../draft/js/ui/broadcast/program.js';

const teams=getTeamsByRegion('EUROPA').map(t=>getRivalSquad(t.id)).filter(t=>t?.startingXI.length===11);
const pair=i=>[{...teams[i%teams.length],coachId:String(i%50+1)},teams[(i*7+3)%teams.length]];
const sample=Array.from({length:140},(_,i)=>({i,p:pair(i)})).filter(({p})=>p[0].id!==p[1].id).map(({i,p})=>({p,seed:i*7919+11,r:resolveQuickMatch(...p,i*7919+11)}));

test('marcador, goles y estadísticas coinciden',()=>{
 for(const {r} of sample){
  const goals=side=>r.events.filter(e=>e.type==='goal'&&e.side===side).length;
  assert.equal(goals('user'),r.userScore);assert.equal(goals('rival'),r.rivalScore);
  assert.equal(r.stats.user.possession+r.stats.rival.possession,100);assert.ok(r.stats.user.onTarget<=r.stats.user.shots);
  assert.ok(r.events.every((e,i)=>!i||e.minute>=r.events[i-1].minute),'orden cronológico');
 }
});
test('el alargue aparece sólo si hay empate a los 90 y los penales sólo si sigue a los 120',()=>{
 let extra=0,shootouts=0;
 for(const {r} of sample){
  const at90=side=>r.events.filter(e=>e.type==='goal'&&e.side===side&&e.minute<=90).length,tied=at90('user')===at90('rival');
  assert.equal(r.extraTime,tied);assert.equal(r.duration,tied?120:90);assert.equal(!!r.penalties,tied&&r.userScore===r.rivalScore);
  assert.equal(r.events.filter(e=>e.type==='extra-time').length,tied?2:0);extra+=tied;
  if(r.penalties){shootouts++;const n=side=>r.penalties.kicks.filter(k=>k.side===side&&k.scored).length;assert.equal(n('user'),r.penalties.user);assert.equal(n('rival'),r.penalties.rival);assert.notEqual(n('user'),n('rival'));assert.equal(r.userWon,n('user')>n('rival'));assert.ok(r.penalties.kicks.every(k=>k.scored===(k.result==='goal')));}
 }
 assert.ok(extra>8&&extra<sample.length*.45,'alargues: '+extra);assert.ok(shootouts>2,'tandas: '+shootouts);
});
test('los cambios respetan el reglamento y quien entra juega de verdad',()=>{
 for(const {r} of sample)for(const [k,side] of ['user','rival'].entries()){
  const subs=r.events.filter(e=>e.type==='substitution'&&e.side===side),out=new Set();
  assert.ok(subs.length<=(r.extraTime?6:5));assert.ok(new Set(subs.filter(s=>s.minute!==46).map(s=>s.minute)).size<=(r.extraTime?4:3),'ventanas');
  for(const s of subs){assert.ok(!out.has(s.incomingId),'no vuelve a entrar');out.add(s.outgoingId);assert.ok(s.reason);if(s.minute<r.duration)assert.ok(r.performances[k][s.incomingId].minutes>0);}
 }
});
test('misma semilla, mismo partido; las versiones anteriores siguen andando',()=>{
 const {p,seed,r}=sample[3];assert.deepEqual(resolveQuickMatch(...p,seed),r);assert.equal(QUICK_MATCH_VERSION,4);
 for(const v of [1,2,3])assert.equal(resolveQuickMatch(...p,seed,v).duration,90);
});
test('cada DT decide distinto ante la misma situación',()=>{
 const id=a=>COACHES.find(c=>c.archetype===a).id,at=(a,o)=>styleDecision(coachStyle(id(a)),{energy:80,...o});
 assert.equal(at('Ofensivo',{minute:85,margin:1}).tactic,'OFFENSIVE');assert.equal(at('Defensivo',{minute:85,margin:1}).tactic,'DEFENSIVE');
 assert.equal(at('Revulsivo',{minute:60,margin:-1}).reason,'chase');assert.notEqual(at('Defensivo',{minute:60,margin:-1}).reason,'chase');
 assert.ok(coachStyle(id('Revulsivo')).firstSub<coachStyle(id('Defensivo')).firstSub);
 for(const c of COACHES)assert.ok(coachStyle(c.id).bars.every(b=>b>=1&&b<=5));
});
test('la transmisión muestra todos los goles, cambios y penales a un ritmo tranquilo',()=>{
 for(const {p,seed} of sample.slice(0,60)){
  const m=quickMatchRecord(...p,seed,'Final'),program=buildProgram(m),seconds=programLength(program)/1000,count=(k,t)=>program.filter(s=>s.kind===k&&(!t||s.event.type===t)).length;
  assert.equal(count('scene','goal'),m.userScore+m.rivalScore);assert.equal(program.filter(s=>s.kind==='subs').flatMap(s=>s.events).length,m.events.filter(e=>e.type==='substitution').length);
  assert.equal(count('kick'),m.penalties?.kicks.length??0);assert.equal(program.at(-1).kind,'final');
  assert.ok(seconds>=60&&seconds<=(m.penalties?250:m.extraTime?200:160),'duración '+seconds);
  let minute=0;for(const s of program)if(s.kind==='flow'){assert.equal(s.from,minute);minute=s.to;}assert.equal(minute,m.duration);
 }
});
test('torneos completos con los cruces ajenos adelantados de a uno',()=>{
 let champions=0;
 for(let n=0;n<4;n++){
  const t=createTournament('EUROPA',500+n,{quick:true}),mine={...teams[n],id:USER_TEAM_ID,startingXI:teams[n].startingXI.map(p=>({...p,overall:n%2?96:p.overall})),coachId:String(n*9+1)};let round=0;
  while(t.status==='active'){while(resolveNextTie(t));assert.ok(!getUserMatch(t).result);assert.ok(t.rounds[t.roundIndex].matches.every(m=>m.result||m.homeId===USER_TEAM_ID));
   recordRoundResult(t,resolveQuickMatch(mine,getNextOpponent(t),t.seed+round++*1009));if(t.status==='active')advanceTournament(t);}
  assert.ok(t.championId);assert.ok(t.rounds.every(r=>r.matches.every(m=>m.result&&m.winnerId)));champions+=t.status==='champion';
 }
 assert.ok(champions<=4);
});

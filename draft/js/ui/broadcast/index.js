// Transmisión del partido automático: marcador, reloj y una sola escena con un mensaje por vez.
// Parte de la presentación original del Draft: el minuto corre y cada ocasión se cuenta en pasos hasta el desenlace.
import {escapeHtml as e} from '../html.js';
import {USER_CREST} from '../matchView.js';
import {coachPortraitHtml} from '../staff.js';
import {teamKits} from './kits.js';
import {buildProgram,periodOf} from './program.js';
import {createSound,soundOn} from './sound.js';

const PLACEHOLDER='../img/players/default.webp';
const PERIOD={first:'Primer tiempo',second:'Segundo tiempo','extra-first':'Prórroga · Primer tiempo','extra-second':'Prórroga · Segundo tiempo',penalties:'Penales',half:'Entretiempo',end:'Final'};
export const REASON={injury:'Lesión',rating:'Bajo rendimiento',chase:'Más ataque',protect:'Cuidar la ventaja',booked:'Riesgo de expulsión',fatigue:'Cansancio'};
const photo=p=>'<img class="live-photo" src="'+e(p?.image||PLACEHOLDER)+'" alt="" onerror="this.onerror=null;this.src=\''+PLACEHOLDER+'\'">';
const other=side=>side==='user'?'rival':'user',clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const STAGE_X={exit:24,midfield:49,progression:71,finish:86};
const PITCH='<svg class="live-pitch" viewBox="0 0 105 68" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".35" vector-effect="non-scaling-stroke"><path d="M1 1H104V67H1ZM52.500 1V67M1 14H17.500V54H1M1 25H6.500V43H1M104 14H87.500V54H104M104 25H98.500V43H104"/><circle cx="52.500" cy="34" r="9"/></g></svg>';
let speed=1; // Se conserva durante toda la campaña.

export function mountBroadcast(container,match,finish,reducedMotion){
 const kits=teamKits(match.rivalId),names={user:match.userTeamName||'Mi Draft',rival:match.rivalTeamName},crests={user:USER_CREST,rival:match.rivalCrest||'../img/teams/default.webp'},directors=match.directors;
 const players={user:new Map(match.getAllPlayers(true).map(p=>[p.id,p])),rival:new Map(match.getAllPlayers(false).map(p=>[p.id,p]))},total=match.duration??90;
 const crest=side=>'<img class="live-crest" src="'+e(crests[side])+'" alt="" onerror="this.hidden=true">';
 const team=side=>'<div class="live-team" data-side="'+side+'">'+crest(side)+'<strong>'+e(names[side])+'</strong><ul data-scorers="'+side+'"></ul></div>';
 container.innerHTML='<section class="live'+(match.roundLabel.toLowerCase()==='final'?' is-final':'')+'" aria-labelledby="live-round" style="--own:'+kits.user+';--rival:'+kits.rival+'"><h1 id="live-round">'+e(match.roundLabel)+'</h1>'+
  '<header class="live-score">'+team('user')+'<div class="live-center"><b class="live-goals" data-quick-score><span data-goals="user">0</span><i>–</i><span data-goals="rival">0</span></b><p class="live-clock"><b data-quick-clock>0′</b> <span data-period>'+PERIOD.first+'</span></p></div>'+team('rival')+'</header>'+
  '<div class="live-line" aria-hidden="true"><i></i></div>'+
  '<div class="live-stage" data-mode="play">'+PITCH+'<i class="live-ball" aria-hidden="true"></i><div class="live-message" aria-live="polite"></div></div>'+
  '<div class="live-controls"><button type="button" class="draft-btn" data-quick-speed aria-pressed="'+(speed===2)+'">'+(speed===2?'Velocidad normal':'Acelerar ×2')+'</button><button type="button" class="draft-btn" data-sound aria-pressed="'+soundOn()+'">'+(soundOn()?'Silenciar':'Activar sonido')+'</button><button type="button" class="draft-btn draft-btn-primary" data-quick-skip>Ver resultado</button></div></section>';
 const root=container.firstElementChild,$=s=>root.querySelector(s),stage=$('.live-stage'),message=$('.live-message'),ballNode=$('.live-ball'),line=$('.live-line');
 const sound=createSound(),program=buildProgram(match),score={user:0,rival:0},ball={x:50,y:50,tx:50,ty:50,pull:2.4};
 let index=-1,segment=null,elapsed=0,step=0,frame=0,previous=0,done=false,minute=0,lastPeriod='',cursor=0,point=0,nextPoint=0,nextTalk=0,talk='';

 const animate=(node,frames,options)=>{if(!reducedMotion)node.animate(frames,{easing:'cubic-bezier(.2,.8,.2,1)',...options,duration:options.duration/speed});};
 function setClock(m,period){
  minute=m;$('[data-quick-clock]').textContent=Math.floor(m)+'′';line.firstElementChild.style.transform='scaleX('+Math.min(1,m/total)+')';
  if(period!==lastPeriod){lastPeriod=period;$('[data-period]').textContent=PERIOD[period];root.dataset.period=period;}
 }
 const mark=(m,side,type)=>{const node=document.createElement('b');node.dataset.type=type;node.dataset.side=side;node.style.insetInlineStart=clamp(m/total*100,1,99)+'%';line.append(node);animate(node,[{scale:0},{scale:1.8},{scale:1}],{duration:500});};
 /** El único mensaje en pantalla. mode define el clima de la escena; side, el color. */
 function say(mode,html,side=''){
  if(mode!=='goal')stage.querySelector('.live-burst')?.remove();
  stage.dataset.mode=mode;stage.dataset.side=side;message.innerHTML=html;
  animate(message,mode==='play'?[{opacity:0},{opacity:1}]:[{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:mode==='play'?380:420});
 }
 const move=(side,x,y,pull=2.4)=>{ball.tx=side==='rival'?100-x:x;ball.ty=side==='rival'?100-y:y;ball.pull=pull;};
 const nameOf=(side,id)=>players[side].get(id)?.name??'';
 const portrait=side=>directors[side].coachId?coachPortraitHtml(directors[side].coachId):crest(side);
 const result=(note='')=>'<p class="live-result">'+crest('user')+'<b>'+score.user+' – '+score.rival+'</b>'+crest('rival')+'</p>'+note;
 function addGoal(event){
  score[event.side]++;const cell=$('[data-goals="'+event.side+'"]');cell.textContent=score[event.side];animate(cell,[{transform:'scale(1.9)'},{transform:'scale(1)'}],{duration:800});
  const list=$('[data-scorers="'+event.side+'"]');let li=[...list.children].find(x=>x.dataset.id===String(event.scorerId));
  if(!li){li=document.createElement('li');li.dataset.id=event.scorerId;li.innerHTML='<span>'+e(nameOf(event.side,event.scorerId))+'</span> <time></time>';list.append(li);}
  const time=li.querySelector('time');time.textContent+=(time.textContent?', ':'')+event.minute+'′';mark(event.minute,event.side,'goal');
 }
 function burst(side){
  if(reducedMotion)return;const box=document.createElement('div');box.className='live-burst';box.setAttribute('aria-hidden','true');box.innerHTML=Array.from({length:26},(_,i)=>'<i style="--a:'+(i*137.5%360).toFixed(0)+'deg;--d:'+(210+i*53%210)+';--w:'+(i%5*50)+'ms;--c:'+(i%3?'var(--'+(side==='user'?'own':'rival')+')':'#fff')+'"></i>').join('');stage.append(box);
 }
 function dots(upTo){
  const kicks=match.penalties.kicks.slice(0,upTo),row=side=>{const mine=kicks.filter(k=>k.side===side),shown=mine.slice(-5),blanks=Math.max(0,5-shown.length);return '<div data-side="'+side+'">'+crest(side)+'<ol>'+shown.map(k=>'<li data-result="'+(k.scored?'goal':'miss')+'">'+(k.scored?'✓':'✕')+'</li>').join('')+'<li></li>'.repeat(blanks)+'</ol><b>'+mine.filter(k=>k.scored).length+'</b></div>';};
  return '<div class="live-dots">'+row('user')+row('rival')+'</div>';
 }

 // --- Expectativa: cada ocasión avanza por pasos y nunca anticipa el final. ---
 function tension(s){
  const ev=s.event,side=ev.shotBy??ev.side,shooter=nameOf(side,ev.shooterId??ev.scorerId??ev.playerId),keeper=[...players[other(side)].values()].find(p=>p.id===(ev.type==='save'?ev.playerId:ev.keeperId))?.name;
  const penalty=ev.goalKind==='penalty'||ev.type==='penalty-miss',free=ev.goalKind==='direct-free-kick',corner=ev.play?.cross==='corner',lane=ev.play?.steps?.at(-1)?.[1]??50;
  const lines=penalty?['¡Penal para '+names[side]+'!',shooter+' acomoda la pelota','Toma carrera…']:free?['Tiro libre para '+names[side],shooter+' mide la distancia','¡Le pega al arco!']:corner?['Córner para '+names[side],'La pelota viaja al área','¡Cabezazo de '+shooter+'!']:['¡Ataca '+names[side]+'!',shooter+' recibe cerca del área','¡Remata '+shooter+'!'];
  if(penalty||free)move(side,penalty?88:76,free?34:50,3.4);else if(corner)move(side,step===0?99:90,step===0?1:46,3.6);else move(side,[62,80,86][step],step===2?50+(lane-50)*.25:lane,2.8);
  say('tension','<p class="live-tension" data-step="'+step+'">'+e(lines[step])+'</p>',side);if(step===2)sound.play('kick',.9);else if(step===0&&(penalty||free))sound.play('whistle',.5);
 }
 function outcome(s){
  const ev=s.event,side=ev.shotBy??ev.side,goal=ev.type==='goal',saved=ev.type==='save'||ev.saved;
  if(goal){
   move(side,99.5,50+(ev.minute%7-3)*1.6,11);addGoal(ev);burst(side);sound.play('net',.9);sound.roar(3.2,side==='user'?.6:.32);
   const own=score[side],their=score[other(side)],late=ev.minute>=85&&own-their<=1&&own>=their,mood=ev.minute>90?'¡En la prórroga!':late&&own>their?'¡Sobre el final!':own===their?'¡Lo empata!':own-their===1&&their?'¡Se pone arriba!':'';
   say('goal','<div class="live-goal"><span class="live-shout">¡GOL!</span>'+photo(players[side].get(ev.scorerId))+'<div><strong>'+e(nameOf(side,ev.scorerId))+'</strong><small>'+e(ev.assistName?'Asistencia de '+ev.assistName:names[side])+'</small>'+(mood?'<em>'+mood+'</em>':'')+'</div></div>',side);return;
  }
  const by=saved||ev.type==='block'?other(side):side,who=ev.type==='penalty-miss'?(saved?ev.keeperId:ev.playerId):ev.playerId;
  if(saved){move(side,94,42,8);sound.play('save',1);sound.play('miss',.4);}else if(ev.type==='block'){move(side,78,62,7);sound.play('miss',.35);}else{move(side,100,ev.minute%2?24:76,8);sound.play('miss',.6);}
  say(saved?'save':'miss','<div class="live-outcome">'+photo(players[by].get(who))+'<div><strong>'+(ev.type==='penalty-miss'?(saved?'¡Penal atajado!':'¡Penal desviado!'):saved?'¡Atajada!':ev.type==='block'?'¡Lo bloquean!':ev.clear?'¡Se lo perdió!':'¡Afuera!')+'</strong><small>'+e(nameOf(by,who))+'</small></div></div>',by);
 }
 function kick(s){
  const k=s.kick,p=players[k.side].get(k.playerId);move('user',88,50,4);
  say('tension',dots(s.index)+'<div class="live-kicker">'+photo(p)+'<p class="live-tension" data-step="'+(step+1)+'"><small>'+(k.suddenDeath?'Muerte súbita':'Penal '+k.round)+'</small>'+e(step?'Toma carrera…':k.name)+'</p></div>',k.side);if(step)sound.play('kick',.8);
 }
 function kickResult(s){
  const k=s.kick;if(k.scored){move('user',99.5,50+(s.index%2?8:-8),11);sound.play('net',.8);sound.roar(1.3,k.side==='user'?.4:.22);}else{move('user',k.result==='saved'?95:100,k.result==='saved'?44:80,9);sound.play(k.result==='saved'?'save':'miss',.8);}
  say(k.scored?'goal':'miss',dots(s.index+1)+'<p class="live-verdict">'+(k.scored?'¡Gol!':k.result==='saved'?'¡Atajado!':'¡Afuera!')+'</p><p>'+e(k.name)+'</p>',k.side);
 }
 const enter={
  intro(){setClock(0,'first');const corner=side=>'<div>'+crest(side)+'<strong>'+e(names[side])+'</strong>'+(directors[side].coachId?coachPortraitHtml(directors[side].coachId):'')+(directors[side].name?'<small>'+e(directors[side].name)+'</small>':'')+'</div>';say('break','<div class="live-versus">'+corner('user')+'<b>VS</b>'+corner('rival')+'</div>');sound.open();},
  flow(s){cursor=0;point=0;nextPoint=0;nextTalk=index===1||stage.dataset.mode!=='play'?0:500;root.classList.toggle('is-tense',s.tense);},
  scene(s){setClock(s.minute,periodOf(s.minute,match.extraTime));root.classList.toggle('is-tense',s.decisive);tension(s);},
  kick(s){setClock(120,'penalties');kick(s);},
  red(s){const ev=s.event;mark(ev.minute,ev.side,'red');sound.play('whistle',.7);say('red','<div class="live-outcome"><i class="live-card"></i><div><strong>Expulsado</strong><small>'+e(nameOf(ev.side,ev.playerId))+'</small></div></div>',ev.side);},
  subs(s){setClock(s.minute,periodOf(s.minute,match.extraTime));const d=directors[s.side];say('subs','<div class="live-bench">'+portrait(s.side)+'<div><small>'+e(d.name??names[s.side])+' mueve el banco</small>'+s.events.map(ev=>'<p><b class="in">'+e(nameOf(s.side,ev.incomingId))+'</b><span class="out">'+e(nameOf(s.side,ev.outgoingId))+'</span>'+(ev.reason?'<em>'+REASON[ev.reason]+'</em>':'')+'</p>').join('')+'</div></div>',s.side);},
  tactic(s){const ev=s.event,d=directors[ev.side];setClock(s.minute,periodOf(s.minute,match.extraTime));say('subs','<div class="live-bench">'+portrait(ev.side)+'<div><small>'+e(d.name??names[ev.side])+'</small><strong>'+(ev.reason==='chase'?'Sale a buscar el resultado':'Cuida la ventaja')+'</strong></div></div>',ev.side);},
  half(){setClock(45,'half');move('user',50,50);sound.play('end',.7);say('break','<h2>Entretiempo</h2>'+result());},
  extra(s){setClock(s.minute,s.second?'extra-second':'extra-first');move('user',50,50);sound.play('end',.7);say('extra',s.second?'<h2>Últimos 15 minutos</h2>'+result():'<h2>¡Hay prórroga!</h2>'+result('<p>Dos tiempos de 15 minutos</p>'));},
  'shootout-intro'(){setClock(120,'penalties');move('user',88,50);sound.play('end',.7);root.classList.add('is-tense');say('extra','<h2>Definición por penales</h2>'+dots(0));},
  'shootout-end'(){root.classList.remove('is-tense');const won=match.userWon;if(won)burst('user');sound.roar(2.6,won?.6:.22);say(won?'goal':'break','<h2>'+(won?'¡Ganamos en los penales!':'Se escapó en los penales')+'</h2>'+dots(match.penalties.kicks.length),won?'user':'');},
  final(){root.classList.remove('is-tense');setClock(total,'end');sound.play('end',.8);if(match.userWon&&!match.penalties)burst('user');say('break','<h2>Final del partido</h2>'+result(match.penalties?'<p>Penales: '+match.penalties.user+' – '+match.penalties.rival+'</p>':''));},
 };
 function next(){segment=program[++index];elapsed=0;step=0;if(!segment)return end();enter[segment.kind](segment);}

 /** Entre ocasiones: la pelota recorre las zonas de las jugadas reales y una sola frase cuenta qué pasa. */
 function flow(s){
  const progress=s.ms?Math.min(1,elapsed/s.ms):1,now=s.from+(s.to-s.from)*progress;setClock(now,periodOf(Math.max(1,Math.ceil(now)),match.extraTime));
  if(elapsed>=nextPoint&&s.plays.length){
   while(cursor<s.plays.length-1&&s.plays[cursor].minute<now){cursor++;point=0;}
   const p=s.plays[cursor],at=p.steps[Math.min(point,p.steps.length-1)];move(p.side,(STAGE_X[at[0]]??50)+(cursor*5+point*3)%7-3,clamp(at[1]+(cursor*11%13)-6,8,92));
   if(elapsed>=nextTalk){
    const [zone,lane,attacker,defender,won]=at,name=nameOf(p.side,attacker);talk=!won&&defender?nameOf(other(p.side),defender)+' recupera la pelota':zone==='exit'?names[p.side]+' sale desde el fondo':zone==='midfield'?name+' maneja el juego':lane===50?name+' avanza por el centro':name+' encara por la banda';
    say('play','<p>'+e(talk)+'</p>',p.side);nextTalk=elapsed+2700;
   }
   point++;if(point>=p.steps.length&&cursor<s.plays.length-1){cursor++;point=0;}nextPoint=elapsed+820;
  }
  if(progress>=1)next();
 }
 function advance(ms){
  elapsed+=ms;const s=segment;if(!s)return;
  const k=1-Math.exp(-ms/1000*ball.pull);ball.x+=(ball.tx-ball.x)*k;ball.y+=(ball.ty-ball.y)*k;if(!reducedMotion)ballNode.style.transform='translate('+ball.x*stage.clientWidth/100+'px,'+ball.y*stage.clientHeight/100+'px)';
  if(s.kind==='flow'){flow(s);return;}
  const rate=reducedMotion?.7:1;
  if(s.steps&&step<s.steps.length){
   if(elapsed<s.steps[step]*rate)return;elapsed=0;step++;
   if(step<s.steps.length)(s.kind==='kick'?kick:tension)(s);else(s.kind==='kick'?kickResult:outcome)(s);
  }else if(elapsed>=s.ms*rate)next();
 }
 function loop(now){if(!root.isConnected||done)return;const ms=Math.min(100,now-previous);previous=now;advance(ms*speed);if(!done)frame=requestAnimationFrame(loop);}
 function end(){if(done)return;dispose();finish();}
 function dispose(){done=true;cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',visibility);sound.dispose();}
 const visibility=()=>{sound.pause(document.hidden);previous=performance.now();};
 $('[data-quick-speed]').onclick=ev=>{speed=speed===1?2:1;ev.currentTarget.setAttribute('aria-pressed',String(speed===2));ev.currentTarget.textContent=speed===1?'Acelerar ×2':'Velocidad normal';};
 $('[data-sound]').onclick=ev=>{const on=sound.toggle();ev.currentTarget.setAttribute('aria-pressed',String(on));ev.currentTarget.textContent=on?'Silenciar':'Activar sonido';};
 $('[data-quick-skip]').addEventListener('click',end,{once:true});$('[data-quick-skip]').focus({preventScroll:true});document.addEventListener('visibilitychange',visibility);
 next();previous=performance.now();frame=requestAnimationFrame(loop);
 return {dispose,advance,get state(){return {index,kind:segment?.kind,minute,program};}};
}

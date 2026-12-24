import {escapeHtml as e} from './html.js';
import {quickMatchPresentation} from '../core/quickMatch.js';
import {USER_CREST} from './matchView.js';

const placeholder='../img/players/default.webp';
const highlights=new Set(['goal','substitution','save','block','chance','yellow-card']);

export function mountQuickMatch(container, match, finish, reducedMotion) {
  const final=match.roundLabel.toLowerCase()==='final';
  container.innerHTML = `<section class="quick-match ${final?'quick-match-final':''}" aria-labelledby="quick-round">
    <header><h1 id="quick-round">${e(match.roundLabel)}</h1><span data-quick-clock>0′ · En juego</span></header>
    <div class="quick-score">
      <strong><img src="${e(USER_CREST)}" alt="">${e(match.userTeamName||'Mi Draft')}</strong>
      <b data-quick-score>0 – 0</b>
      <strong>${match.rivalCrest?`<img src="${e(match.rivalCrest)}" alt="">`:''}${e(match.rivalTeamName)}</strong>
    </div>
    <div class="quick-pitch">
      <span class="quick-center" aria-hidden="true"></span><span class="quick-box home" aria-hidden="true"></span><span class="quick-box away" aria-hidden="true"></span>
      <span class="quick-play-marker" aria-hidden="true"></span>
      <div class="quick-highlight"><img alt="" hidden><span data-quick-event>Comienza el partido</span></div>
    </div>
    ${match.stats?.user?'<div class="quick-live-stat"><b data-quick-home-shots>0</b><span>Remates al arco</span><b data-quick-away-shots>0</b></div>':''}
    <ol class="quick-timeline" aria-label="Últimos acontecimientos"></ol>
    <div class="quick-controls">
      <button type="button" class="draft-btn" data-quick-speed aria-pressed="false">Acelerar ×2</button>
      <button type="button" class="draft-btn draft-btn-primary" data-quick-skip>Ver resultado</button>
    </div>
  </section>`;
  const section=container.firstElementChild;
  const score=section.querySelector('[data-quick-score]'), clock=section.querySelector('[data-quick-clock]');
  const label=section.querySelector('[data-quick-event]'), pitch=section.querySelector('.quick-pitch');
  const list=section.querySelector('.quick-timeline'), photo=pitch.querySelector('img');
  const speedButton=section.querySelector('[data-quick-speed]');
  const shots=['home','away'].map(side=>section.querySelector('[data-quick-'+side+'-shots]'));
  const onTarget=[0,0];
  const {duration}=quickMatchPresentation(match.events,match.penalties);
  const regular=duration-(match.penalties?1900:850);
  const players=[new Map(match.getAllPlayers(true).map(p=>[p.id,p])),new Map(match.getAllPlayers(false).map(p=>[p.id,p]))];
  let frame, shown=0, home=0, away=0, elapsed=0, previous=performance.now(), speed=1, lastMinute=-1, shootoutShown=false;
  let lastHighlight=-Infinity;

  function show(event) {
    const goal=event.type==='goal';
    if(goal||event.type==='save'){
      const attackingSide=event.shotBy||event.side;
      const index=attackingSide==='user'?0:1;
      onTarget[index]++;
      if(shots[index])shots[index].textContent=onTarget[index];
    }
    if(goal){
      if(event.side==='user')home++;else away++;
      score.textContent=home+' – '+away;
      if(!reducedMotion)score.animate([{transform:'scale(1.15)',color:'#72f3bd'},{transform:'scale(1)'}],{duration:300});
    }
    if(!highlights.has(event.type))return;
    const text=event.text+(event.assistName?' · Asistencia de '+event.assistName:'');
    if(goal||event.type==='substitution'||event.type==='save'||event.type==='yellow-card'){
      const row=document.createElement('li');
      row.textContent=event.minute+'′ · '+text;
      if(list.children.length===3)list.firstElementChild.remove();
      list.append(row);
    }
    if(!goal&&elapsed-lastHighlight<800)return;
    lastHighlight=elapsed;
    label.textContent=event.minute+'′ · '+text;
    pitch.dataset.attack=event.shotBy||event.side;
    pitch.dataset.event=event.type;
    const player=players[event.side==='user'?0:1].get(event.playerId??event.scorerId??event.incomingId);
    photo.hidden=!player;
    if(player)photo.src=player.image||placeholder;
    if(!reducedMotion)pitch.querySelector('.quick-highlight').animate([{opacity:.45},{opacity:1}],{duration:220});
  }

  function update(now) {
    if(!section.isConnected)return;
    elapsed+=(now-previous)*speed;
    previous=now;
    const minute=Math.min(90,Math.floor(elapsed/regular*90));
    while(shown<match.events.length&&match.events[shown].minute<=minute)show(match.events[shown++]);
    if(minute!==lastMinute){
      clock.textContent=minute+'′ · '+(minute>=90?(match.penalties?'Penales':'Tiempo cumplido'):minute>=46?'Segundo tiempo':'Primer tiempo');
      lastMinute=minute;
    }
    if(match.penalties&&!shootoutShown&&elapsed>=regular+400){
      shootoutShown=true;
      photo.hidden=true;
      label.textContent='Penales · '+match.penalties.user+' – '+match.penalties.rival;
    }
    if(elapsed>=duration)finish();
    else frame=requestAnimationFrame(update);
  }
  photo.onerror=()=>{if(!photo.src.endsWith(placeholder.slice(2)))photo.src=placeholder;};
  speedButton.onclick=()=>{speed=speed===1?2:1;speedButton.setAttribute('aria-pressed',String(speed===2));speedButton.textContent=speed===1?'Acelerar ×2':'Velocidad normal';};
  const skip=section.querySelector('[data-quick-skip]');
  skip.addEventListener('click',finish,{once:true});
  skip.focus({preventScroll:true});
  frame=requestAnimationFrame(update);
  return {dispose(){cancelAnimationFrame(frame);}};
}

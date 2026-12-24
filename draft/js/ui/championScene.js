// Consagración: el capitán levanta la copa con el equipo detrás. Se ve una vez por campaña y siempre se puede pasar.
import {escapeHtml as e} from './html.js';
import {getCoach} from '../data/coaches.js';
import {coachPortraitHtml} from './staff.js';
import {createSound} from './broadcast/sound.js';
const PLACEHOLDER='../img/players/default.webp';
const photo=(p,extra='')=>'<img '+extra+' src="'+e(p.image||PLACEHOLDER)+'" alt="'+e(p.name)+'" onerror="this.onerror=null;this.src=\''+PLACEHOLDER+'\'">';
export function mountChampion(container,state,finish,reducedMotion){
 const squad=state.getStartingXIList(),captain=state.matchCaptain?.()??squad[0],mates=squad.filter(p=>p.id!==captain?.id),coach=getCoach(state.staff?.coachId),r=state.lastMatchResult,match=state.activeMatch;
 // Orden de foto: los más destacados de la campaña quedan cerca del capitán.
 const rated=[...mates].sort((a,b)=>(state.campaignStats[b.id]?.averageRating??0)-(state.campaignStats[a.id]?.averageRating??0)),left=[],right=[];rated.forEach((p,i)=>(i%2?right:left).push(p));
 const row=[...left.reverse().map((p,i,a)=>[p,i-a.length]),...right.map((p,i)=>[p,i+1])];
 container.innerHTML='<section class="glory" aria-labelledby="glory-title"><div class="glory-rays" aria-hidden="true"></div><div class="glory-confetti" aria-hidden="true">'+Array.from({length:54},(_,i)=>'<i style="--x:'+(i*61.8%100).toFixed(1)+'%;--t:'+(3.2+i%6*.45)+'s;--w:'+(3.4+i%11*.27).toFixed(2)+'s;--c:'+['#ff8b2b','#19c9b7','#ffe08f','#ffffff'][i%4]+'"></i>').join('')+'</div>'+
  (r&&match?'<p class="glory-score">'+e(match.userTeamName)+' '+r.userScore+' – '+r.rivalScore+' '+e(match.rivalTeamName)+(r.penalties?' <small>Penales: '+r.penalties.user+' – '+r.penalties.rival+'</small>':'')+'</p>':'')+
  '<h1 id="glory-title">¡CAMPEONES!</h1><div class="glory-team"><img class="glory-cup" src="img/draft-cup.svg" alt="Copa LAqP Draft">'+row.map(([p,i])=>photo(p,'class="glory-mate" style="--i:'+i+';--n:'+Math.abs(i)+'"')).join('')+(captain?photo(captain,'class="glory-captain"'):'')+'</div>'+
  '<div class="glory-close">'+(coach?'<div class="glory-coach">'+coachPortraitHtml(coach.id)+'<p><small>El DT campeón</small><strong>'+e(coach.name)+'</strong></p></div>':'')+(captain?'<p class="glory-captain-name"><small>Capitán</small><strong>'+e(captain.name)+'</strong></p>':'')+'</div><button type="button" class="draft-btn draft-btn-primary" data-glory-continue>Ver la campaña</button></section>';
 const root=container.firstElementChild,button=root.querySelector('[data-glory-continue]'),sound=createSound(),timers=[];let done=false;
 const dispose=()=>{if(done)return;done=true;timers.forEach(clearTimeout);sound.dispose();};
 button.addEventListener('click',()=>{dispose();finish();},{once:true});button.focus({preventScroll:true});
 sound.open();if(!reducedMotion){timers.push(setTimeout(()=>sound.roar(3.6,.4),900),setTimeout(()=>{sound.fanfare();sound.roar(5,.65);},2500));}else sound.roar(2.5,.5);
 return {dispose};
}

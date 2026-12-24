import {staffSummaryHtml} from './staff.js';
import {escapeHtml as e} from './html.js';
import {getCampaignSummary} from '../core/campaignStats.js';
import {renderMatchStatsHtml,matchStatValue,matchStatShare} from './matchPanels.js';
import {renderFinalShootout} from './shootoutPresentation.js';
import {USER_CREST} from './matchView.js';
import {getNextOpponent} from '../core/tournament.js';
const photo=p=>'<img class="final-player-photo" src="'+e(p?.image||'../img/players/default.webp')+'" alt="" onerror="this.onerror=null;this.src=\'../img/players/default.webp\'">';
const crest=(src,name)=>'<img class="final-crest" src="'+e(src||'../img/teams/default.webp')+'" alt="Escudo de '+e(name)+'" onerror="this.onerror=null;this.src=\'../img/teams/default.webp\'">';
export function finalScoreHtml(state){
 const r=state.lastMatchResult,m=state.activeMatch;if(!r)return '';
 return '<div class="final-score">'+crest(USER_CREST,m?.userTeamName||'Mi Draft')+'<strong>'+e(m?.userTeamName||'Mi Draft')+'</strong><b>'+r.userScore+' <span>—</span> '+r.rivalScore+'</b><strong>'+e(m?.rivalTeamName||state.rivalSquad?.name||'Rival')+'</strong>'+crest(m?.rivalCrest||state.rivalSquad?.crest,m?.rivalTeamName||'Rival')+'</div><p class="final-period">FINAL DEL PARTIDO · '+r.duration+'′'+(r.extraTime?' · PRÓRROGA':'')+(r.penalties?' · Penales: '+r.penalties.user+' — '+r.penalties.rival:'')+'</p>';
}
export function matchFigure(match){
 if(!match)return null;
 const from=(records,user)=>Object.values(records).map(record=>({...record,user}));
 const records=[...from(match.playerPerformance,true),...from(match.rivalPerformance,false)].filter(p=>p.minutes>0&&Number.isFinite(p.rating)).sort((a,b)=>b.rating-a.rating||(b.goals||0)-(a.goals||0)||(b.assists||0)-(a.assists||0)||String(a.id).localeCompare(String(b.id)));
 const record=records[0];if(!record)return null;
 const player=match.getAllPlayers(record.user).find(p=>p.id===record.id);
 return {...player,...record};
}
function figureContribution(p){
 const parts=[[p.goals,'gol','goles'],[p.assists,'asistencia','asistencias'],[p.saves,'atajada','atajadas'],
   [p.blocks,'bloqueo','bloqueos'],[p.control,'acción de control','acciones de control']];
 return parts.filter(([count])=>count>0).map(([count,one,many])=>count+' '+(count===1?one:many)).join(' · ');
}
function figureHtml(p,label,average=false){return '<section class="final-panel final-figure"><h3>'+label+'</h3>'+(p?'<div class="figure-body">'+photo(p)+'<div><strong>'+e(p.name)+'</strong><small>'+e(p.position||p.primaryPosition||'')+'</small><p>'+e(figureContribution(p))+'</p></div><b class="figure-rating">'+(average?p.averageRating:p.rating).toFixed(1)+'</b></div>':'<p>No hay actuaciones registradas suficientes.</p>')+'</section>';}
function statsHtml(match){if(match?.quickVersion)return '';return '<section class="final-panel final-match-stats"><h3>RESUMEN DEL ENCUENTRO</h3>'+[['Possession','Posesión'],['Shots','Remates'],['ShotsOnTarget','Remates al arco'],['ClearChances','Ocasiones claras']].map(([key,label])=>{const a=matchStatValue(match,key,true),b=matchStatValue(match,key,false),share=matchStatShare(match,key)??50;return '<div class="final-stat"><span>'+a+'</span><strong>'+label+'</strong><span>'+b+'</span><div class="final-stat-track"><i style="width:'+share+'%"></i></div></div>';}).join('')+'</section>';}
function quickStatsHtml(match){
 if(!match?.stats?.user||!match.stats.rival)return '';
 return '<section class="final-panel final-match-stats"><h3>ESTADÍSTICAS DEL PARTIDO</h3>'+
 [['possession','Posesión','%'],['shots','Remates',''],['onTarget','Remates al arco',''],['saves','Atajadas',''],['blocks','Bloqueos','']].map(([key,label,unit])=>{
   const a=match.stats.user[key],b=match.stats.rival[key],share=a+b?Math.round(100*a/(a+b)):50;
   return `<div class="final-stat"><span>${a}${unit}</span><strong>${label}</strong><span>${b}${unit}</span><div class="final-stat-track"><i style="width:${share}%"></i></div></div>`;
 }).join('')+'</section>';
}
function quickFinalDetails(match){
 return match?.quickVersion>=3?'<div class="victory-panels"><div>'+figureHtml(matchFigure(match),'JUGADOR DEL PARTIDO')+finalTimelineHtml(match)+'</div>'+quickStatsHtml(match)+'</div>':'';
}
function nextRoundHtml(state){
 const tournament=state.tournament;
 if(!tournament?.quickVersion)return '';
 const roundIndex=tournament.roundIndex+1;
 const round=tournament.rounds[roundIndex];
 const rival=round&&getNextOpponent({...tournament,roundIndex});
 return rival?`<p class="final-period">${e(round.label)} · Próximo rival: <strong>${e(rival.name)}</strong></p>`:'';
}
export function finalTimelineHtml(match){
 const important=new Set(['goal','red-card','penalties','penalty-kick','save','yellow-card','chance','injury','penalty-goal','penalty-miss']);
 if(match?.quickVersion)important.add('substitution');
 const all=(match?.events||[]).filter(ev=>important.has(ev.type)&&!ev.presentationOnly);
 const saves=new Set(all.filter(ev=>ev.type==='save').slice(-3));
 const events=match?.quickVersion>=3?all.filter(ev=>['goal','substitution','yellow-card'].includes(ev.type)||saves.has(ev)):all.reverse().slice(-9);
 return '<section class="final-panel final-timeline"><h3>ACONTECIMIENTOS DESTACADOS</h3><ol>'+events.map(ev=>'<li class="event-'+e(ev.type)+'"><time>'+ev.minute+'′</time><span>'+e(ev.text)+(ev.assistName?' · Asistencia de '+e(ev.assistName):'')+'</span></li>').join('')+'</ol>'+(!events.length?'<p>No hubo acontecimientos destacados registrados.</p>':'')+'</section>';
}
function actionButtons(state){return '<button type="button" class="draft-btn" data-final-stats="match">VER ESTADÍSTICAS</button>'+(state.survival?'':'<button type="button" class="draft-btn" data-cup-path>CAMINO A LA COPA</button>');}
export function victoryHtml(state){const match=state.activeMatch;return '<section class="campaign-finale finale-victory"><header><p class="final-kicker">LAqP DRAFT · '+e(state.round)+'</p>'+staffSummaryHtml(state)+'<h1>¡VICTORIA!</h1>'+finalScoreHtml(state)+'</header><div class="victory-panels"><div>'+figureHtml(matchFigure(match),'JUGADOR DEL PARTIDO')+finalTimelineHtml(match)+'</div>'+(match?.quickVersion?quickStatsHtml(match):statsHtml(match))+'</div>'+nextRoundHtml(state)+'<footer class="final-actions">'+actionButtons(state)+(state.getPendingReward()?'<button type="button" class="draft-btn draft-btn-primary" id="btn-go-steal">'+(state.getPendingReward()?.type==='RECRUIT'?'ELEGIR REFUERZO · PICK':'ELEGIR RECOMPENSA')+'</button>':'<button type="button" class="draft-btn draft-btn-primary" id="btn-advance-tournament">CONTINUAR CAMPAÑA</button>')+'</footer></section>';}
function summaryMetrics(s,round){return '<div class="campaign-metrics">'+[['Ronda alcanzada',round],['Partidos disputados',s.played],['Victorias',s.wins],['Eliminaciones',s.losses],['Goles a favor',s.goalsFor],['Goles en contra',s.goalsAgainst]].map(([label,value])=>'<div class="final-panel"><small>'+label+'</small><strong>'+e(value)+'</strong></div>').join('')+'</div>';}
function campaignPlayer(state,record){if(!record)return null;const player=state.getFullSquad().find(p=>p.id===record.id);return {...record,...player,averageRating:record.averageRating,goals:record.goals,assists:record.assists};}
function journeyHtml(state){return '<ol class="final-journey">'+(state.tournament?.history||[]).map(m=>{const team=state.tournament.teams[m.opponentId];return '<li>'+crest(team?.crest,team?.name||'Rival')+'<small>'+e(m.label)+'</small><strong>'+m.userScore+' — '+m.rivalScore+'</strong>'+(m.penalties?'<small>Pen. '+m.penalties.user+' — '+m.penalties.rival+'</small>':'')+'</li>';}).join('')+'</ol>';}
function awardsHtml(state,s){const awards=[['Goleador',s.topScorer?.goals>0?s.topScorer:null],['Figura de campaña',s.bestPlayer],['Máximo asistidor',s.topAssister]],unique=new Map();for(const [label,record]of awards)if(record){if(!unique.has(record.id))unique.set(record.id,{record,labels:[]});unique.get(record.id).labels.push(label);}return '<div class="campaign-awards">'+[...unique.values()].map(({record,labels})=>{const p=campaignPlayer(state,record);return '<article class="final-panel campaign-award">'+photo(p)+'<div><small>'+labels.join(' · ')+'</small><strong>'+e(p.name)+'</strong><span>'+p.goals+' goles · '+(p.assists||0)+' asistencias · Nota '+p.averageRating.toFixed(1)+'</span>'+(Number.isFinite(p.overall)?'<span>'+p.overall+' OVR de campaña</span>':'')+'</div></article>';}).join('')+'</div>';}
function confettiHtml(){return '<div class="cup-confetti" aria-hidden="true">'+Array.from({length:32},(_,i)=>'<i style="--x:'+(i*37%100)+'%;--delay:'+(i%7*.13)+'s;--rotation:'+(i*47%180)+'deg"></i>').join('')+'</div>';}
export function campaignEndHtml(state){
 const s=getCampaignSummary(state),champion=state.tournament?.status==='champion';
 return '<section class="campaign-finale '+(champion?'finale-champion':'finale-eliminated')+'">'+(champion?confettiHtml():'')+'<header><p class="final-kicker">LAqP DRAFT · '+e(state.round)+'</p>'+staffSummaryHtml(state)+(champion?'<span class="champion-crown" aria-hidden="true">♛</span>':'')+'<h1>'+(champion?'¡CAMPEONES!':'ELIMINADO')+'</h1><p class="final-subtitle">'+(champion?'¡CONQUISTASTE LAqP DRAFT!':'ELIMINADO EN '+e(state.round).toUpperCase())+'</p></header><div class="campaign-end-main">'+(champion?'<div class="champion-trophy"><img src="img/draft-cup.svg" alt="Copa LAqP Draft"></div>':figureHtml(campaignPlayer(state,s.bestPlayer),'FIGURA DE LA CAMPAÑA',true))+'<div class="champion-info">'+finalScoreHtml(state)+summaryMetrics(s,state.round)+(champion?awardsHtml(state,s):'')+'</div></div>'+quickFinalDetails(state.activeMatch)+journeyHtml(state)+'<footer class="final-actions"><button type="button" class="draft-btn draft-btn-primary" id="btn-final-menu" data-menu-home>VOLVER AL MENÚ</button><button type="button" class="draft-btn" data-final-stats="campaign">'+(champion?'VER RESUMEN COMPLETO':'VER ESTADÍSTICAS')+'</button>'+(state.activeMatch?.quickVersion>=3?'<button type="button" class="draft-btn" data-final-stats="match">NOTAS DEL PARTIDO</button>':'')+'<button type="button" class="draft-btn" data-cup-path>CAMINO A LA COPA</button></footer></section>';
}
function performanceDetails(p){
 const keys=[['duels','Duelos disputados'],['duelsWon','Duelos ganados'],['dribblesAttempted','Regates intentados'],['dribblesCompleted','Regates completados'],['tacklesAttempted','Entradas intentadas'],['tacklesWon','Entradas exitosas'],['interceptions','Intercepciones'],['recoveries','Recuperaciones'],['keyPasses','Pases clave'],['shots','Remates'],['shotsOnTarget','Al arco'],['saves','Atajadas'],['blocks','Bloqueos'],['control','Acciones de control'],['misses','Remates desviados'],['errors','Errores'],['yellowCards','Amonestaciones']];
 const present=keys.filter(([key])=>Number.isFinite(p[key]));
 return present.length?'<details class="final-performance-details"><summary>Rendimiento deportivo</summary><dl>'+present.map(([key,label])=>'<div><dt>'+label+'</dt><dd>'+p[key]+'</dd></div>').join('')+'</dl></details>':'';
}
export function expandedFinalStatsHtml(state,scope='match'){
 const match=state.activeMatch;
 if(scope==='match'&&match){const side=(records,label)=>'<section><h3>'+label+'</h3><ul class="final-ratings">'+Object.values(records).filter(p=>p.minutes>0).sort((a,b)=>b.rating-a.rating||String(a.id).localeCompare(String(b.id))).map(p=>'<li><strong>'+e(p.name)+'</strong><span>'+p.rating.toFixed(1)+' · '+p.minutes+'′ · '+p.goals+' G · '+(p.assists||0)+' A</span>'+performanceDetails(p)+'</li>').join('')+'</ul></section>';return '<h2>ESTADÍSTICAS DEL PARTIDO</h2>'+finalScoreHtml(state)+(match.quickVersion?quickStatsHtml(match):renderMatchStatsHtml(match)+renderFinalShootout(state.lastMatchResult?.penalties,match))+'<div class="final-rating-columns">'+side(match.playerPerformance,match.userTeamName)+side(match.rivalPerformance,match.rivalTeamName)+'</div>'+finalTimelineHtml(match);}
 const s=getCampaignSummary(state);return '<h2>RESUMEN DE CAMPAÑA</h2>'+summaryMetrics(s,state.round)+awardsHtml(state,s)+journeyHtml(state)+'<ul class="final-ratings">'+Object.values(state.campaignStats).sort((a,b)=>b.averageRating-a.averageRating||String(a.id).localeCompare(String(b.id))).map(p=>'<li><strong>'+e(p.name)+'</strong><span>'+p.matches+' partidos · '+p.goals+' goles · '+(p.assists||0)+' asistencias · Nota '+p.averageRating.toFixed(1)+'</span>'+performanceDetails(p)+'</li>').join('')+'</ul>';
}

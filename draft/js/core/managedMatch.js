// Partido automático v4: el motor deportivo completo (energía, duelos, tarjetas, prórroga, penales) dirigido por los
// dos DT. Devuelve el resultado, los acontecimientos y las jugadas reales para que el visor las dibuje.
import {MatchEngine} from './matchEngine.js';
import {coachStyle, squadStyle} from './coachStyle.js';
import {TEAM_COACHES} from '../data/teamCoaches.js';
import {getCoach} from '../data/coaches.js';

const SIDE=user=>user?'user':'rival';

/** Quién dirige a un club: su DT en la base y, si es uno de los 50 del Draft, también su ficha. */
export function teamDirector(team,takenCoachId=null){
 if(team.coachId)return {coachId:team.coachId,name:getCoach(team.coachId)?.name??null};
 const [name=null,coachId=null]=TEAM_COACHES[team.id]??[];
 return coachId&&coachId===takenCoachId?{coachId:null,name:null}:{coachId,name};
}

export function createManagedMatch(home,away,seed){
 const own=teamDirector(home),other=teamDirector(away,own.coachId);
 const styles={user:own.coachId?coachStyle(own.coachId):squadStyle(home,away),rival:other.coachId?coachStyle(other.coachId):squadStyle(away,home)};
 const match=new MatchEngine({
  userTeam:{name:home.name,starters:home.startingXI,bench:home.bench??[],formationId:home.formationId??home.formation??'4-3-3',coachId:own.coachId,captainId:home.captainId??null},
  rivalTeam:{...away,coachId:other.coachId},userChemistry:home.chemistry??50,seed});
 if(!home.startingXI.some(p=>p.slotId))for(const p of match.userStarters)p.matchChemistry=10;
 match.coachStyles=styles;match.directors={user:own,rival:other};
 match.userAutoSubstitutions=match.userAutoTactics=true;
 for(const side of ['user','rival']){match[side+'Tactic']=styles[side].tactic;match[side+'Intensity']=styles[side].intensity;}
 return match;
}

const EVENT={goal:'goal',save:'save',defense:'block',shot:'chance','yellow-card':'yellow-card','red-card':'red-card',injury:'injury',sub:'substitution',tactic:'tactic',halftime:'halftime','extra-time':'extra-time',corner:'corner',penalty:'penalty','penalty-miss':'penalty-miss'};

/** Traduce el registro del motor a acontecimientos y, por minuto, a la jugada que los produjo. */
function narrate(match){
 const names=new Map([...match.getAllPlayers(true),...match.getAllPlayers(false)].map(p=>[p.id,p.name])),name=id=>names.get(id)??'';
 const events=[],plays=[],halftimeSubs=[];let play=null;
 const open=(a,extra)=>{play={minute:a.minute,side:a.team,steps:[],...extra};plays.push(play);};
 for(const a of match.actions){
  if(a.type==='possession')open(a,{lane:a.lane,transition:a.transition||undefined});
  else if(a.type==='duel'&&play)play.steps.push([a.stage,a.lane,a.attackerId,a.defenderId,a.attackingWon?1:0]);
  else if(a.type==='set-piece-cross')open(a,{lane:50,cross:a.source,takerId:a.playerId});
  else if(a.type==='penalty')open(a,{lane:50,penalty:true,takerId:a.playerId});
  else if(a.type==='chance'&&play&&a.creatorId!==undefined)play.shooterId=a.playerId;
  const type=EVENT[a.type];if(!type)continue;
  if(a.type==='defense'&&a.source)continue; // Despeje de un centro: no hubo remate.
  if(a.type==='tactic'&&!a.changed)continue;
  const side=a.team,event={type,side,minute:a.minute,text:a.text};
  if(type==='goal'){
   const kind={penalty:' de penal','direct-free-kick':' de tiro libre'}[a.goalKind]??'';
   Object.assign(event,{scorerId:a.scorerId,playerId:a.scorerId,goalKind:a.goalKind,text:'Gol'+kind+' de '+name(a.scorerId)});
   if(a.assistId!=null)Object.assign(event,{assistId:a.assistId,assistName:name(a.assistId)});
  }else if(type==='save')Object.assign(event,{playerId:a.playerId,shooterId:a.shooterId,shotBy:side==='user'?'rival':'user',clear:a.chanceKind==='clear',text:'Atajada de '+name(a.playerId)+' ante '+name(a.shooterId)});
  else if(type==='block')Object.assign(event,{playerId:a.playerId,shooterId:play?.shooterId,shotBy:side==='user'?'rival':'user',text:'Bloqueo de '+name(a.playerId)});
  else if(type==='chance')Object.assign(event,{playerId:a.playerId,shooterId:a.playerId,shotBy:side,clear:a.chanceKind==='clear',text:'Remate desviado de '+name(a.playerId)});
  else if(type==='yellow-card')Object.assign(event,{playerId:a.playerId,text:'Amonestación para '+name(a.playerId)});
  else if(type==='red-card')Object.assign(event,{playerId:a.playerId,text:'Expulsión de '+name(a.playerId)});
  else if(type==='injury')Object.assign(event,{playerId:a.playerId,text:'Lesión de '+name(a.playerId)});
  else if(type==='penalty')Object.assign(event,{playerId:a.playerId,text:'Penal para '+(side==='user'?match.userTeamName:match.rivalTeamName)});
  else if(type==='penalty-miss')Object.assign(event,{playerId:a.playerId,shooterId:a.playerId,keeperId:a.keeperId,shotBy:side,saved:a.result==='saved',text:a.result==='saved'?name(a.keeperId)+' le ataja el penal a '+name(a.playerId):'Penal desviado de '+name(a.playerId)});
  else if(type==='corner')event.text='Córner para '+(side==='user'?match.userTeamName:match.rivalTeamName);
  else if(type==='tactic')Object.assign(event,{tactic:a.tactic,reason:a.reason});
  else if(type==='halftime')event.text='Entretiempo';
  else if(type==='extra-time')event.text=a.minute===90?'Prórroga':'Segundo tiempo de la prórroga';
  else if(type==='substitution')Object.assign(event,{outgoingId:a.playerOutId,incomingId:a.playerInId,reason:a.reason??null,text:'Entra '+name(a.playerInId)+' por '+name(a.playerOutId)});
  if(['goal','save','block','chance','penalty-miss'].includes(type)&&play&&play.minute===a.minute)event.play=play;
  // Los cambios del descanso se anuncian al volver, no antes de que termine el primer tiempo.
  if(type==='substitution'&&a.halftime){event.minute=46;halftimeSubs.push(event);continue;}
  events.push(event);
  if(type==='halftime')events.push(...halftimeSubs.splice(0));
 }
 return {events,plays};
}

const statsFor=(match,side)=>{
 const s=match.stats,get=key=>s[side+key]??0;
 return {possession:Math.round(get('Possession')),shots:get('Shots'),onTarget:get('ShotsOnTarget'),saves:get('Saves'),blocks:get('Blocks'),corners:get('Corners'),fouls:get('Fouls'),bookings:get('YellowCards'),control:get('PassesCompleted')};
};

/** Cada penal errado se cuenta como atajado o desviado: sale de la semilla, no cambia el resultado. */
function shootoutKicks(kicks,seed){
 return kicks.map((k,i)=>({...k,side:k.side==='home'?'user':'rival',result:k.scored?'goal':((seed>>>0)+i*7919)%10<7?'saved':'wide'}));
}

export function resolveManagedMatch(home,away,seed){
 const match=createManagedMatch(home,away,seed);
 const initialTactics={user:match.userTactic,rival:match.rivalTactic};
 while(!match.isFinished)match.tick();
 const {events,plays}=narrate(match),{userScore,rivalScore}=match;
 const penalties=match.penalties?{user:match.penalties.user,rival:match.penalties.rival,kicks:shootoutKicks(match.penalties.kicks,seed)}:null;
 const stats={user:statsFor(match,'user'),rival:statsFor(match,'rival')};
 stats.rival.possession=100-stats.user.possession;
 for(const user of [true,false])for(const p of match.getAllPlayers(user)){const r=(user?match.playerPerformance:match.rivalPerformance)[p.id];if(r)r.finalEnergy=Math.round(p.energy??100);}
 return {userScore,rivalScore,penalties,events,plays,stats,initialTactics,extraTime:match.extraTime,duration:match.minute,
  userWon:userScore>rivalScore||(penalties!==null&&penalties.user>penalties.rival),
  directors:Object.fromEntries(['user','rival'].map(side=>[side,{...match.directors[side],archetype:match.coachStyles[side].archetype??null,plan:match.coachStyles[side].plan,bars:match.coachStyles[side].bars}])),
  performances:[match.playerPerformance,match.rivalPerformance]};
}

import {createRng} from './matchEngine.js';
import {isNaturalPosition,isCompatiblePosition} from './positions.js';
import {getCoach} from '../data/coaches.js';
import {quickCoachProfile, coachApproach, coachSubstitution} from './quickCoaching.js';
import {matchUnits, recordQuickActions, skill} from './quickMatchActions.js';
import {resolveManagedMatch} from './managedMatch.js';
import {getFatiguePerformanceModifier, staminaDrain} from './fatigue.js';

export const QUICK_MATCH_VERSION = 4;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function quickCoachBonus(coachId) {
  const coach = getCoach(coachId);
  return {defensive:coach?.family === 'defense', bonus:coach ? clamp(Math.abs(coach.effect || 0) * 10, 0.25, 0.8) : 0};
}

function profile(team) {
  const starters = team.startingXI;
  const overall = starters.reduce((sum, p) => sum + p.overall, 0) / starters.length;
  const misplaced = starters.reduce((sum,p)=>{
    const position=p.slotPosition ?? p.primaryPosition;
    return sum+(isNaturalPosition(p,position)?0:isCompatiblePosition(p,position)?0.5:1);
  },0);
  const {defensive,bonus} = quickCoachBonus(team.coachId);
  return {
    strength: overall + (clamp(team.chemistry ?? 50, 0, 100) - 50) * 0.065 - misplaced * 0.7,
    attack: defensive ? 0 : bonus,
    defense: defensive ? bonus : 0,
  };
}

function fatigueCost(team, minute, change) {
  return team.startingXI.reduce((sum,starter)=>{
    const rested=change&&minute>=change.minute&&starter.id===change.outgoing.id;
    const player=rested?change.incoming:starter;
    const minutes=rested?minute-change.minute:minute;
    const energy=(player.energy??100)-minutes*staminaDrain(player);
    return sum+player.overall*(1-getFatiguePerformanceModifier({...player,energy}));
  },0)/team.startingXI.length;
}

function goals(expected, rng) {
  const limit = Math.exp(-expected);
  let product = rng(), count = 0;
  while (product > limit) {
    count++;
    product *= rng();
  }
  return count;
}

function performance(team, score, side, rng, useAttributes=false) {
  const players = team.startingXI.map(p => ({id:p.id, name:p.name, minutes:90, goals:0, benchEntries:0, rating:6}));
  const weights = team.startingXI.map(p => {
    const position = p.slotPosition ?? p.primaryPosition;
    return position === 'GK' ? 0 : (/^(CF|SS|LWF|RWF)$/.test(position) ? 4 : /MF$/.test(position) ? 2 : 0.6) *
      (useAttributes ? (p.overall+skill(p,'finishing'))/2 : p.overall);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  const events = Array.from({length:score}, () => {
    let remaining = rng() * total;
    const index = weights.findIndex(weight => (remaining -= weight) < 0);
    const player = players[index < 0 ? 0 : index];
    player.goals++;
    player.rating = Math.min(10, 6 + player.goals);
    return {type:'goal', side, scorerId:player.id, minute:1 + Math.floor(rng() * 90), text:'Gol de ' + player.name};
  });
  return {events, players:Object.fromEntries(players.map(p => [p.id, p]))};
}

function resolveVersionOne(home, away, seed) {
  const rng = createRng(seed);
  const a = profile(home), b = profile(away);
  const gap = a.strength - b.strength;
  const scoringRate = advantage => clamp(1.35 * Math.exp(advantage / 17), 0.23, 4.2);
  const userScore = goals(scoringRate(gap + a.attack - b.defense), rng);
  const rivalScore = goals(scoringRate(-gap + b.attack - a.defense), rng);
  let penalties = null;
  if (userScore === rivalScore) {
    const probability = clamp(0.5 + gap * 0.008, 0.33, 0.67);
    const attempt = chance => Array.from({length:5}, () => rng() < chance).filter(Boolean).length;
    penalties = {user:attempt(0.75+(probability-0.5)/2), rival:attempt(0.75-(probability-0.5)/2)};
    if (penalties.user === penalties.rival) penalties[rng() < probability ? 'user' : 'rival']++;
  }
  const user = performance(home, userScore, 'user', rng);
  const rival = performance(away, rivalScore, 'rival', rng);
  const events = [...user.events, ...rival.events].sort((x,y) => x.minute - y.minute);
  return {
    userScore, rivalScore, penalties, duration:90, extraTime:false, events,
    userWon: userScore > rivalScore || (penalties !== null && penalties.user > penalties.rival),
    performances:[user.players, rival.players],
  };
}

export function resolveQuickMatch(home, away, seed, version=QUICK_MATCH_VERSION) {
  if(version>=4)return resolveManagedMatch(home,away,seed);
  if(version===1)return resolveVersionOne(home,away,seed);
  const rng=createRng(seed), teams=[home,away], coaches=teams.map(team=>quickCoachProfile(team.coachId));
  const strengths=teams.map(team=>profile(team).strength);
  const units=version>=3?teams.map(matchUnits):null;
  const sides=['user','rival'], scores=[0,0], events=[];
  const records=teams.map(team=>Object.fromEntries(team.startingXI.map(p=>[p.id,
    {id:p.id,name:p.name,minutes:90,goals:0,benchEntries:0,rating:6}])));
  const play=(from,to,strategies,changes=[])=>{
    const fatigue=units?teams.map((team,i)=>fatigueCost(team,(from+to)/2,changes[i])):[0,0];
    teams.forEach((team,i)=>{
      const other=1-i, change=changes[i];
      const impact=change ? clamp((change.incoming.overall-change.outgoing.overall+2)/11,-0.65,0.65)*(to-change.minute)/45 : 0;
      const opposite=changes[other];
      const resistance=opposite ? clamp((opposite.incoming.overall-opposite.outgoing.overall+2)/11,-0.65,0.65)*(to-opposite.minute)/45 : 0;
      const quality=units ? clamp((
        units[i].finishing-units[other].finishing +
        0.6*(units[i].control-units[other].control) +
        0.7*(units[i].defense-units[other].defense) +
        0.7*(units[i].keeping-units[other].keeping) -
        3*(strengths[i]-strengths[other])
      )/18,-2.5,2.5) : 0;
      const edge=strengths[i]-strengths[other]+strategies[i].attack+strategies[other].exposure+
        impact-resistance+quality-fatigue[i]+fatigue[other];
      const scored=goals(clamp(1.35*Math.exp(edge/17),0.23,4.2)*(to-from)/90,rng);
      scores[i]+=scored;
      for(let n=0;n<scored;n++){
        const minute=from+1+Math.floor(rng()*(to-from));
        const startingXI=change&&minute>=change.minute ? team.startingXI.map(p=>p.id===change.outgoing.id?change.incoming:p) : team.startingXI;
        const {events:[goal]}=performance({startingXI},1,sides[i],rng,!!units);
        const record=records[i][goal.scorerId];
        record.goals++;
        record.rating=Math.min(10,6+record.goals);
        events.push({...goal,minute});
      }
    });
  };
  play(0,45,coaches.map((coach,i)=>coachApproach(coach,coaches[1-i])));
  const margins=scores.map((score,i)=>score-scores[1-i]);
  const changes=teams.map((team,i)=>coachSubstitution(team,coaches[i],margins[i]));
  changes.forEach((change,i)=>{
    if(!change)return;
    const {outgoing,incoming,minute}=change;
    records[i][outgoing.id].minutes=minute-1;
    records[i][incoming.id]={id:incoming.id,name:incoming.name,minutes:91-minute,goals:0,benchEntries:1,rating:6};
    events.push({type:'substitution',side:sides[i],minute,outgoingId:outgoing.id,incomingId:incoming.id,text:'Entra '+incoming.name+' por '+outgoing.name});
  });
  play(45,90,coaches.map((coach,i)=>coachApproach(coach,coaches[1-i],margins[i])),changes);
  const [userScore,rivalScore]=scores;
  let penalties=null;
  if(userScore===rivalScore){
    const chance=clamp(0.5+(strengths[0]-strengths[1])*0.008,0.33,0.67);
    const attempts=p=>Array.from({length:5},()=>rng()<p).filter(Boolean).length;
    penalties={user:attempts(0.75+(chance-0.5)/2),rival:attempts(0.75-(chance-0.5)/2)};
    if(penalties.user===penalties.rival)penalties[rng()<chance?'user':'rival']++;
  }
  const stats=units?recordQuickActions(teams,units,strengths,records,events,scores,seed):undefined;
  events.sort((a,b)=>a.minute-b.minute||Number(b.type==='substitution')-Number(a.type==='substitution'));
  return {userScore,rivalScore,penalties,events,...(stats?{stats}:{}),extraTime:false,duration:90,
    userWon:userScore>rivalScore||(penalties!==null&&penalties.user>penalties.rival),performances:records};
}

export function quickMatchPresentation(events, penalties) {
  if(events.some(e=>e.shotBy)){
    const duration = Math.min(14000, 8400 + events.length * 95 + (penalties ? 1100 : 0));
    return {duration,interval:(duration-1200)/(events.length+1)};
  }
  const duration = Math.min(9000, 5000 + events.length * 550 + (penalties ? 900 : 0));
  return {duration, interval: (duration - (penalties ? 1500 : 800)) / (events.length + 1)};
}

export function quickMatchRecord(home, away, seed, roundLabel, version=QUICK_MATCH_VERSION) {
  const {performances, ...result} = resolveQuickMatch(home, away, seed,version);
  return {
    quickVersion:version, seed, roundLabel, result, ...result, minute:result.duration, isFinished:false, stats:result.stats ?? {},
    userTeamName:home.name, rivalTeamName:away.name, rivalCrest:away.crest, rivalId:String(away.id),
    userStarters:home.startingXI, userBench:home.bench ?? [], userSentOff:[],
    rivalStarters:away.startingXI, rivalBench:away.bench ?? [], rivalSentOff:[],
    playerPerformance:performances[0], rivalPerformance:performances[1],
    getPlanningSquad(user) {
      return structuredClone(user ? {starters:this.userStarters, bench:this.userBench} :
        {starters:this.rivalStarters, bench:this.rivalBench});
    },
    getAllPlayers(user=true) {
      return user ? [...this.userStarters, ...this.userBench] : [...this.rivalStarters, ...this.rivalBench];
    },
  };
}

import {createRng} from './matchEngine.js';
import {COLLECTION_ATTRIBUTES} from '../data/collection-attributes.js';

const position = p => p.slotPosition ?? p.primaryPosition;
const midfield = p => /MF$/.test(position(p));
const defender = p => /^(CB|LB|RB|DMF)$/.test(position(p));
const forward = p => /^(CF|SS|LWF|RWF|AMF)$/.test(position(p));
const cap = (v,min,max) => Math.max(min,Math.min(max,v));
const sides = ['user','rival'];
export const skill = (p,key) => p.pesStats?.[key] ?? COLLECTION_ATTRIBUTES[p.id]?.stats?.[key] ?? p.overall;
const average = (p,keys) => keys.reduce((sum,key)=>sum+skill(p,key),0)/keys.length;
export function matchUnits(team) {
  const unit = (role,keys) => {
    const players = team.startingXI.filter(role);
    const members = players.length ? players : team.startingXI;
    return members.reduce((sum,p)=>sum+average(p,keys),0)/members.length;
  };
  return {
    finishing:unit(forward,['finishing','attacking_prowess']),
    control:unit(midfield,['low_pass','ball_control']),
    defense:unit(defender,['defensive_prowess','ball_winning']),
    keeping:unit(p=>position(p)==='GK',['goalkeeping','reflexes']),
  };
}

// Record the actions behind the scoreline. A separate stream keeps the result
// and penalty draw independent from the amount of detail shown on screen.
export function recordQuickActions(teams, units, strengths, records, events, scores, seed) {
  const rng = createRng((seed ^ 0xc4ceb9fe) >>> 0);
  const changes = sides.map(side=>events.find(e=>e.side===side&&e.type==='substitution'));
  const squads = teams.map((team,i)=>{
    const change=changes[i];
    const outgoing=team.startingXI.find(p=>p.id===change?.outgoingId);
    return [...team.startingXI,...(team.bench ?? []).map(p=>p.id===change?.incomingId?
      {...p,slotPosition:position(outgoing)}:p)];
  });
  const stats = teams.map(()=>({shots:0,onTarget:0,saves:0,blocks:0,bookings:0,possession:50,control:0}));
  const active = (i,minute) => squads[i].filter(p=>{
    const record = records[i][p.id], change = changes[i];
    return record && (record.benchEntries ? minute>=change.minute : minute<=record.minutes);
  });
  const pick = (players, weigh) => {
    const weights=players.map(weigh);
    let roll=rng()*weights.reduce((a,b)=>a+b,0);
    return players.find((_,i)=>(roll-=weights[i])<0) ?? players[0];
  };
  const emit = (type,i,minute,p,text,extra={}) => events.push({type,side:sides[i],minute,playerId:p.id,text,...extra});
  const add = (i,p,key) => {
    const r=records[i][p.id];
    r[key]=(r[key] ?? 0)+1;
  };
  for(const event of [...events]){
    if(event.type!=='goal')continue;
    const i=sides.indexOf(event.side);
    event.playerId=event.scorerId;
    stats[i].shots++;
    stats[i].onTarget++;
    const scorer=records[i][event.scorerId];
    scorer.shots=(scorer.shots??0)+1;
    scorer.shotsOnTarget=(scorer.shotsOnTarget??0)+1;
    const support=active(i,event.minute).filter(p=>p.id!==event.scorerId&&position(p)!=='GK');
    if(support.length&&rng()<0.75){
      const assister=pick(support,p=>(midfield(p)?2.7:1)*skill(p,'low_pass')**2);
      event.assistId=assister.id;
      event.assistName=assister.name;
      add(i,assister,'assists');
    }
    const backs=active(1-i,event.minute).filter(defender);
    if(backs.length&&rng()<0.22){
      const defender=pick(backs,p=>105-skill(p,'defensive_prowess'));
      add(1-i,defender,'errors');
      emit('error',1-i,event.minute,defender,'Error defensivo de '+defender.name);
    }
  }
  const controlBias = cap(0.5+(units[0].control-units[1].control)/95+
    (strengths[0]-strengths[1])/250,0.26,0.74);
  for(let n=0;n<48;n++){
    const minute=1+Math.floor(rng()*90);
    const i=rng()<controlBias?0:1;
    const players=active(i,minute).filter(p=>position(p)!=='GK');
    if(!players.length)continue;
    const organizer=pick(players,p=>(midfield(p)?4:1)*skill(p,'ball_control')**2);
    add(i,organizer,'control');
    stats[i].control++;
  }
  teams.forEach((_,i)=>{
    const j=1-i;
    const attempts=Math.round(cap(7+(strengths[i]-strengths[j])/7+rng()*6,4,16));
    for(let n=0;n<attempts;n++){
      const minute=1+Math.floor(rng()*90);
      const attackers=active(i,minute).filter(p=>position(p)!=='GK');
      const opposition=active(j,minute);
      if(!attackers.length)continue;
      const shooter=pick(attackers,p=>(forward(p)?4:midfield(p)?2:0.7)*skill(p,'finishing')**2);
      const backs=opposition.filter(p=>position(p)!=='GK');
      const keeper=opposition.find(p=>position(p)==='GK');
      const eligible=backs.filter(p=>!records[j][p.id].yellowCards);
      if(eligible.length&&rng()<0.07){
        const booked=pick(eligible,p=>defender(p)?3:1);
        add(j,booked,'yellowCards');
        stats[j].bookings++;
        emit('yellow-card',j,minute,booked,'Amarilla para '+booked.name);
        continue;
      }
      stats[i].shots++;
      add(i,shooter,'shots');
      if(backs.length&&rng()<cap(0.3+(units[j].defense-units[i].finishing)/110,0.16,0.48)){
        const blocker=pick(backs,p=>(defender(p)?6:1)*skill(p,'defensive_prowess')**2);
        stats[j].blocks++;
        add(j,blocker,'blocks');
        emit('block',j,minute,blocker,'Bloqueo de '+blocker.name,{shotBy:sides[i]});
      }else if(keeper&&rng()<cap(0.56+(skill(shooter,'finishing')-units[j].keeping)/120,0.34,0.72)){
        stats[i].onTarget++;
        add(i,shooter,'shotsOnTarget');
        stats[j].saves++;
        add(j,keeper,'saves');
        emit('save',j,minute,keeper,'Atajada de '+keeper.name,{shotBy:sides[i]});
      }else{
        add(i,shooter,'misses');
        emit('chance',i,minute,shooter,'Remate desviado de '+shooter.name,{shotBy:sides[i]});
      }
    }
  });
  const totalControl=stats[0].control+stats[1].control;
  stats[0].possession=totalControl?Math.round(100*stats[0].control/totalControl):50;
  stats[1].possession=100-stats[0].possession;
  teams.forEach((_,i)=>{
    for(const p of squads[i]){
      const r=records[i][p.id];
      if(!r)continue;
      const relative=cap((p.overall-strengths[i])/35,-0.35,0.35);
      const margin=cap((scores[i]-scores[1-i])*0.16,-0.78,0.55);
      const opposition=cap((strengths[1-i]-strengths[i])/80,-0.25,0.25);
      const exposure=position(p)==='GK'||defender(p)?scores[1-i]*0.12:0;
      const impact=r.goals*1.08+(r.assists||0)*0.72+(r.saves||0)*0.36+(r.blocks||0)*0.62+
        Math.min(1.4,(r.control||0)*0.20)-(r.misses||0)*0.13-(r.errors||0)*0.72-(r.yellowCards||0)*0.24;
      r.rating=Math.round(cap(6.05+(relative+margin+opposition-exposure)*r.minutes/90+impact,3,10)*10)/10;
    }
  });
  return { user:stats[0], rival:stats[1] };
}

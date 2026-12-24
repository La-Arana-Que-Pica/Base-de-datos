// Guion del partido: qué se cuenta, en qué orden y con cuánto tiempo. No decide nada deportivo.
// Milisegundos a velocidad normal. El minuto dura menos que en el Draft original (600 ms) porque las escenas detienen el reloj.
export const RHYTHM={
 intro:3200,minute:420,closing:620,
 tension:[1000,1150,950],decisive:[1200,1400,1250],goal:3900,save:1900,miss:1700,
 red:2600,subs:2600,rivalSubs:1900,tactic:2100,half:3600,extra:3800,shootoutIntro:3200,kick:[1300,1100],kickResult:1500,shootoutEnd:3200,final:3400,
 scenes:3,extraScenes:2,gap:7,
};
const SCENES=new Set(['goal','save','chance','block','penalty-miss']);
export const periodOf=(minute,extraTime)=>minute<=45?'first':minute<=90||!extraTime?'second':minute<=105?'extra-first':'extra-second';

/** Goles y penales siempre; del resto, sólo las ocasiones más claras y bien repartidas. */
export function pickScenes(events,{limit,gap}){
 const chosen=events.filter(e=>e.type==='goal'||e.type==='penalty-miss');
 const value=e=>(e.type==='save'?2:e.type==='chance'?1.2:.4)+(e.clear?1.6:0)+(e.minute>=80?.9:0);
 const pool=events.filter(e=>['save','chance','block'].includes(e.type)).sort((a,b)=>value(b)-value(a)||a.minute-b.minute);
 let left=limit;
 for(const e of pool){if(!left)break;if(chosen.some(c=>Math.abs(c.minute-e.minute)<gap))continue;chosen.push(e);left--;}
 return new Set(chosen);
}

export function buildProgram(match,rhythm=RHYTHM){
 const events=match.events,program=[{kind:'intro',ms:rhythm.intro}],regular=e=>e.minute<=90;
 const scenes=new Set([...pickScenes(events.filter(regular),{limit:rhythm.scenes,gap:rhythm.gap}),...pickScenes(events.filter(e=>!regular(e)),{limit:rhythm.extraScenes,gap:rhythm.gap})]);
 let minute=0;const score={user:0,rival:0};
 const close=()=>Math.abs(score.user-score.rival)<=1;
 /** El tiempo corre más lento cuando se define: últimos minutos con el resultado abierto. */
 const flow=to=>{
  while(minute<to){
   const end=minute<80?Math.min(to,80):minute<90?Math.min(to,90):minute<112?Math.min(to,112):to,tense=close()&&(minute>=80&&minute<90||minute>=112);
   program.push({kind:'flow',from:minute,to:end,tense,ms:(end-minute)*(tense?rhythm.closing:rhythm.minute),plays:match.plays.filter(p=>p.minute>minute&&p.minute<=end&&p.steps.length)});minute=end;
  }
 };
 for(let i=0;i<events.length;i++){
  const e=events[i];
  if(SCENES.has(e.type)&&scenes.has(e)){
   flow(e.minute);const decisive=e.minute>=80&&close();
   program.push({kind:'scene',event:e,minute:e.minute,decisive,steps:decisive?rhythm.decisive:rhythm.tension,ms:e.type==='goal'?rhythm.goal:e.type==='save'||e.saved?rhythm.save:rhythm.miss});
   if(e.type==='goal')score[e.side]++;
  }else if(e.type==='red-card'){flow(e.minute);program.push({kind:'red',event:e,ms:rhythm.red,minute:e.minute});}
  else if(e.type==='substitution'){
   const group=[e];while(events[i+1]?.type==='substitution'&&events[i+1].side===e.side&&events[i+1].minute===e.minute)group.push(events[++i]);
   flow(e.minute===46?45:e.minute);program.push({kind:'subs',side:e.side,events:group,ms:(e.side==='user'?rhythm.subs:rhythm.rivalSubs)+(group.length-1)*500,minute:e.minute});
  }else if(e.type==='tactic'&&(e.reason==='chase'||e.reason==='protect')){flow(e.minute);program.push({kind:'tactic',event:e,ms:rhythm.tactic,minute:e.minute});}
  else if(e.type==='halftime'){flow(45);program.push({kind:'half',ms:rhythm.half,minute:45});}
  else if(e.type==='extra-time'){flow(e.minute);program.push({kind:'extra',second:e.minute===105,ms:e.minute===105?rhythm.half:rhythm.extra,minute:e.minute});}
 }
 flow(match.duration??90);
 if(match.penalties?.kicks?.length){
  program.push({kind:'shootout-intro',ms:rhythm.shootoutIntro});
  match.penalties.kicks.forEach((kick,index)=>program.push({kind:'kick',kick,index,steps:rhythm.kick,ms:rhythm.kickResult}));
  program.push({kind:'shootout-end',ms:rhythm.shootoutEnd});
 }
 program.push({kind:'final',ms:rhythm.final});
 return program;
}
/** Duración total de un guion, con sus pasos de expectativa. */
export const programLength=program=>program.reduce((sum,s)=>sum+s.ms+(s.steps??[]).reduce((a,b)=>a+b,0),0);

// Cómo dirige cada DT. Todo sale de la planilla aprobada de los 50 entrenadores (arquetipo, condición y efecto de
// data/coaches.js): no se agregan rasgos personales inventados. El efecto propio de cada uno lo aplica coaching.js.
import {getCoach} from '../data/coaches.js';

// tactic/intensity: plan inicial · firstSub: minuto del primer cambio · chase: cuánto arriesga si pierde (0-1)
// protect: cuánto se cierra si gana (0-1) · rotation: cuánto le importa el cansancio · bars: ataque, defensa, presión, juego, banco (1-5)
const BASE={
 Posesion:{tactic:'BALANCED',intensity:'NORMAL',firstSub:62,chase:.5,protect:.35,rotation:1,bars:[3,3,3,5,3],plan:'Tener la pelota y elegir el momento'},
 Ofensivo:{tactic:'OFFENSIVE',intensity:'NORMAL',firstSub:58,chase:.95,protect:.05,rotation:1,bars:[5,2,3,4,3],plan:'Atacar siempre, aun con ventaja'},
 Defensivo:{tactic:'DEFENSIVE',intensity:'NORMAL',firstSub:67,chase:.35,protect:1,rotation:.9,bars:[2,5,3,2,2],plan:'Cerrar espacios y cuidar la ventaja'},
 'Presion Alta':{tactic:'OFFENSIVE',intensity:'HIGH',firstSub:55,chase:.8,protect:.2,rotation:1.25,bars:[4,3,5,3,4],plan:'Ahogar al rival y renovar piernas temprano'},
 Transiciones:{tactic:'BALANCED',intensity:'NORMAL',firstSub:62,chase:.55,protect:.65,rotation:1,bars:[4,4,3,2,3],plan:'Robar y salir rápido al espacio'},
 Estratega:{tactic:'BALANCED',intensity:'NORMAL',firstSub:60,chase:.65,protect:.6,rotation:1.05,bars:[3,4,3,4,4],plan:'Leer el partido y corregir sobre la marcha'},
 Copero:{tactic:'BALANCED',intensity:'NORMAL',firstSub:65,chase:.6,protect:.9,rotation:.95,bars:[3,4,3,3,3],plan:'Administrar el resultado en los momentos clave'},
 Motivador:{tactic:'BALANCED',intensity:'NORMAL',firstSub:60,chase:.85,protect:.4,rotation:1,bars:[4,3,4,3,3],plan:'Empujar al equipo cuando el partido se complica'},
 Revulsivo:{tactic:'BALANCED',intensity:'NORMAL',firstSub:50,chase:.95,protect:.35,rotation:1.15,bars:[4,3,3,3,5],plan:'Cambiar el partido desde el banco'},
 'Gestor Fisico':{tactic:'BALANCED',intensity:'NORMAL',firstSub:57,chase:.55,protect:.5,rotation:1.4,bars:[3,3,4,3,5],plan:'Dosificar energías y rotar a tiempo'},
 'Balon Parado':{tactic:'BALANCED',intensity:'NORMAL',firstSub:62,chase:.6,protect:.55,rotation:1,bars:[3,4,3,3,3],plan:'Hacer valer cada falta y cada córner'},
};
export const STYLE_BARS=['Ataque','Defensa','Presión','Juego','Banco'];
const CONDITION_TACTIC={offensive:'OFFENSIVE',defensive:'DEFENSIVE',balanced:'BALANCED'};
const FAMILY_BAR={creation:0,conversion:0,defense:1,fatigue:4,substitute:4,set_piece:0};
const NEUTRAL={tactic:'BALANCED',intensity:'NORMAL',firstSub:61,chase:.6,protect:.55,rotation:1,bars:[3,3,3,3,3],plan:'Planteamiento equilibrado',archetype:null};

export function coachStyle(coachId){
 const c=getCoach(coachId),base=c&&BASE[c.archetype];
 if(!base)return {...NEUTRAL,bars:[...NEUTRAL.bars]};
 const bars=[...base.bars],i=FAMILY_BAR[c.family];
 if(i!==undefined&&Math.abs(c.effect)>=(c.family==='fatigue'?.08:c.family==='set_piece'?.12:.045))bars[i]=Math.min(5,bars[i]+1);
 // Quien gana con un plan determinado arranca con ese plan: así su habilidad entra en juego.
 return {...base,bars,archetype:c.archetype,tactic:CONDITION_TACTIC[c.condition]??base.tactic,
  chase:['trailing','late_trailing'].includes(c.condition)?Math.max(.9,base.chase):base.chase,
  protect:c.condition==='leading'?Math.max(.95,base.protect):base.protect};
}

const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
/** Equipos cuyo DT no tiene ficha: el plan sale del plantel y de la diferencia con el rival, sin atribuirle rasgos al DT. */
export function squadStyle(team,other){
 const xi=team.startingXI,all=mean(xi.map(p=>p.overall)),gap=all-mean(other.startingXI.map(p=>p.overall));
 const lean=mean(xi.filter(isAttacker).map(p=>p.overall))-mean(xi.filter(isDefender).map(p=>p.overall))+gap*.6;
 if(lean>=3)return {...NEUTRAL,tactic:'OFFENSIVE',chase:.8,protect:.3,bars:[4,3,3,3,3],plan:'Apoyarse en su ataque'};
 if(lean<=-3)return {...NEUTRAL,tactic:'DEFENSIVE',chase:.45,protect:.8,bars:[2,4,3,3,3],plan:'Esperar atrás y salir rápido'};
 return {...NEUTRAL,bars:[...NEUTRAL.bars]};
}

const TIRED=48;
/** Plan que corresponde ahora: marcador, minuto, energía, hombres en cancha y carácter del DT. */
export function styleDecision(style,{minute,margin,energy,shortHanded=false,extraTime=false}){
 let tactic=style.tactic,intensity=style.intensity,reason='plan';
 const chaseFrom=82-34*style.chase,protectFrom=95-32*style.protect;
 if(margin<0&&(minute>=chaseFrom||margin<=-2&&minute>=chaseFrom-12)){tactic='OFFENSIVE';intensity=style.chase>=.6||minute>=80?'HIGH':'NORMAL';reason='chase';}
 else if(margin>0&&minute>=protectFrom&&style.protect>.15){tactic='DEFENSIVE';intensity=margin>1?'LOW':'NORMAL';reason='protect';}
 else if(margin>=3&&minute>=60){intensity='LOW';reason='rest';}
 else if(shortHanded&&margin>=0){tactic='DEFENSIVE';intensity='NORMAL';reason='short';}
 else if(extraTime&&margin===0){tactic=style.chase>=.8?'OFFENSIVE':style.protect>=.9?'DEFENSIVE':'BALANCED';intensity='NORMAL';reason='extra';}
 if(energy<TIRED&&intensity!=='LOW'){intensity=reason==='chase'?'NORMAL':'LOW';if(reason==='plan')reason='tired';}
 return {tactic,intensity,reason};
}
export const DECISION_TEXT={plan:'vuelve a su plan',chase:'sale a buscar el resultado',protect:'cuida la ventaja',rest:'baja el ritmo',short:'se reordena con uno menos',extra:'ajusta para la prórroga',tired:'baja la intensidad por el cansancio'};
const ATTACK=/^(CF|SS|LWF|RWF|AMF)$/,DEFENCE=/^(CB|LB|RB|DMF)$/;
export const isAttacker=p=>ATTACK.test(p.slotPosition||p.primaryPosition),isDefender=p=>DEFENCE.test(p.slotPosition||p.primaryPosition);

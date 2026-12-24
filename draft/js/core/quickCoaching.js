import {getCoach} from '../data/coaches.js';
import {isNaturalPosition,isCompatiblePosition} from './positions.js';

// Positive exposure increases the opponent's chances. All values are in OVR points.
const profiles = {
  balanced: {label:'Equilibrado', attack:0, exposure:0, response:0.65, minute:67},
  attacking: {label:'Ofensivo', attack:0.95, exposure:0.95, response:0.25, minute:58},
  defensive: {label:'Defensivo', attack:-0.9, exposure:-0.9, response:0.45, minute:72},
  pressing: {label:'Presión alta', attack:0.85, exposure:0.65, response:0.4, minute:55},
  possession: {label:'Posesión', attack:-0.25, exposure:-0.35, response:0.55, minute:68},
  counter: {label:'Contragolpe', attack:0.15, exposure:0.15, response:0.45, minute:63},
};
const styles = {
  Ofensivo:'attacking', Defensivo:'defensive', 'Presion Alta':'pressing',
  Posesion:'possession', Transiciones:'counter', Revulsivo:'attacking', 'Gestor Fisico':'pressing',
};
const matchups = {attacking:'defensive', defensive:'pressing', pressing:'possession',
  possession:'counter', counter:'attacking'};
const descriptions = {
  balanced:'Ajusta el riesgo con más decisión según el marcador.',
  attacking:'Busca más ocasiones y deja más espacios.',
  defensive:'Cierra espacios y resigna ocasiones propias.',
  pressing:'Fuerza ocasiones, deja espacios y recurre antes al banco.',
  possession:'Controla el ritmo y reduce el intercambio de ocasiones.',
  counter:'Aprovecha los espacios de los rivales ofensivos.',
};

export function quickCoachProfile(coachId) {
  const style = styles[getCoach(coachId)?.archetype] ?? 'balanced';
  return {...profiles[style], style, description:descriptions[style]};
}

export function coachApproach(coach, opponent, margin=null) {
  const matchup = matchups[coach.style] === opponent.style ? 0.65 :
    matchups[opponent.style] === coach.style ? -0.65 : 0;
  const adjustment = margin === null ? 0 : -Math.sign(margin) * coach.response;
  return {attack:coach.attack+matchup+adjustment, exposure:coach.exposure+adjustment};
}

export function coachSubstitution(team, coach, margin) {
  let best = null;
  for (const outgoing of team.startingXI) {
    const position = outgoing.slotPosition ?? outgoing.primaryPosition;
    if (position === 'GK') continue;
    const attacking = /^(CF|SS|LWF|RWF|AMF)$/.test(position);
    const preferred = margin < 0 ? attacking : margin > 0 && !attacking;
    for (const incoming of team.bench ?? []) {
      if (incoming.primaryPosition === 'GK' || !isCompatiblePosition(incoming, position)) continue;
      const gain = incoming.overall - outgoing.overall + (preferred ? 2 : 0) +
        (isNaturalPosition(outgoing, position) ? 0 : 4) - (isNaturalPosition(incoming, position) ? 0 : 2);
      if (gain >= (coach.style === 'pressing' ? -4 : -2) && (!best || gain > best.gain)) {
        best = {incoming:{...incoming,slotPosition:position}, outgoing, gain, minute:coach.minute};
      }
    }
  }
  return best;
}

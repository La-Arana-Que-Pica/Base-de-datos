import {getSpecialEditionPlayers,getPlayerById,playerPersonId} from '../data/adapter.js';
import {argentinaPreviewEnabled} from '../data/argentina-specials.js';
import {isNaturalPosition,isCompatiblePosition} from './positions.js';

const rates = {
  CLASSIC:[0.04,0.075,0.0035], SURVIVAL:[0.035,0.065,0.003],
  BRONZE:[0.03,0.055,0.0025], SILVER:[0.03,0.055,0.0025],
  GOLD:[0.04,0.07,0.0035], PLATINUM:[0.05,0.085,0.0045], ELITE:[0.05,0.085,0.0045],
  PACK:[0.12,0.225,0.005], CHAMPION:[0.14,0.30,0.01],
};

export function withArgentinaSpecial(offer, position, usedIds, rng, region, rules, {maxOverall=Infinity}={}) {
  if (!argentinaPreviewEnabled() || offer.some(player=>player.specialType==='LEGEND')) return offer;
  let roll = rng();
  const type = ['FUTURE','MOMENT','ICON'][rates[rules].findIndex(probability => (roll -= probability) < 0)];
  if (!type) return offer;
  const excluded = new Set(offer.map(playerPersonId));
  for (const id of usedIds) {
    const player = getPlayerById(id);
    excluded.add(player ? playerPersonId(player) : String(id));
  }
  const eligible = getSpecialEditionPlayers().filter(p => p.specialType === type && p.overall <= maxOverall &&
    (type==='ICON'||region==='WORLD'||(region==='EUROPA')===(p.region==='EUROPA')) &&
    !excluded.has(playerPersonId(p)) && (!position || (position === 'GK' ? p.primaryPosition === 'GK' : isCompatiblePosition(p, position))));
  if (!eligible.length) return offer;
  const natural = position ? eligible.filter(p=>isNaturalPosition(p,position)) : eligible;
  const pool = natural.length ? natural : eligible;
  const result = [...offer];
  result[Math.floor(rng()*result.length)] = pool[Math.floor(rng()*pool.length)];
  return result;
}

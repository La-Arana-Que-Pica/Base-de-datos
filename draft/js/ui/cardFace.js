import {escapeHtml as e} from './html.js';
import {COLLECTION_ATTRIBUTES} from '../data/collection-attributes.js';

const families = {
  bronze:'Bronce', silver:'Plata', gold:'Oro', ruby:'Élite',
  future:'Joya del Futuro', moment:'Momento Histórico', icon:'Ícono',
  metegol:'Metegol', o11ce:'O11CE', character:'Personaje especial',
};

export function cardFamily(player) {
  switch (player.specialType) {
    case 'FUTURE': return 'future';
    case 'MOMENT': return 'moment';
    case 'ICON': return 'icon';
    case 'LEGEND': return player.legendFranchise==='METEGOL'?'metegol':'o11ce';
    case 'CHARACTER': return 'character';
    default: return player.overall<=65?'bronze':player.overall<=74?'silver':player.overall<=81?'gold':'ruby';
  }
}

const outfield = [
  ['VEL','Velocidad','speed'], ['TIR','Definición','finishing'], ['PAS','Pase raso','low_pass'],
  ['REG','Regate','dribbling'], ['DEF','Capacidad defensiva','defensive_prowess'], ['FÍS','Contacto físico','physical_contact'],
];
const keeper = [
  ['POR','Portería','goalkeeping'], ['BLO','Blocaje','catching'], ['DES','Despeje','clearing'],
  ['REF','Reflejos','reflexes'], ['COB','Cobertura','coverage'], ['SAL','Salto','jump'],
];

const ornament = '<svg class="card-ornament" viewBox="0 0 120 180" preserveAspectRatio="none" aria-hidden="true"><path class="card-facets" d="M7 32 18 21 12 85 5 103ZM113 32 102 21 108 85 115 103ZM9 130 23 148 39 155 23 136ZM111 130 97 148 81 155 97 136Z"/><path class="card-jewel" d="M60 5 66 12 60 19 54 12ZM60 163 64 167 60 172 56 167Z"/><path class="card-wreath" d="M29 153q-17-5-20-24m12 20-9-3m5-1-8-6m4 0-7-7m12 12-1-8m-3 3-2-8m79 22q17-5 20-24m-12 20 9-3m-5-1 8-6m-4 0 7-7m-12 12 1-8m3 3 2-8"/><path class="card-star" d="M60 148l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/></svg>';

export function renderCardFace(player, {compact=false, name=player.name, hidden=false, crest=null}={}) {
  const kind=cardFamily(player);
  const stats=player.pesStats || COLLECTION_ATTRIBUTES[player.id]?.stats;
  const fields=player.primaryPosition==='GK'?keeper:outfield;
  const flag=/^\d+$/.test(player.countryId||'')?'../img/flags/'+player.countryId+'.webp':'';
  const emblem=player.leagueEmblem||crest||(player.teamId?'../img/teams/'+player.teamId+'.webp':'');
  const image=url=>e(url?.startsWith('img/')?'../'+url:url);
  const club=player.teamName||player.leagueName||'';
  const positions=[player.naturalPositions?.length?'A: '+player.naturalPositions.join(' · '):'',player.secondaryPositions?.length?'B: '+player.secondaryPositions.join(' · '):''].filter(Boolean).join(' | ');
  const summary=fields.map(([abbr,label,key])=>'<span title="'+e(label)+'"><small>'+abbr+'</small><b>'+(Number.isFinite(stats?.[key])?stats[key]:'—')+'</b></span>').join('');
  const isMetal=['bronze','silver','gold','ruby'].includes(kind);
  return '<span class="draft-card-face card-family-'+kind+(compact?' draft-card-compact':'')+'" data-card-family="'+kind+'"'+(positions&&!hidden?' title="'+e(positions)+'"':'')+'>'+
    '<span class="card-bevel"></span><span class="card-surface"></span>'+ornament+
    '<span class="card-rating"><strong>'+player.overall+'</strong><span>'+e(player.primaryPosition)+'</span></span>'+
    '<span class="card-marks">'+(!hidden&&flag?'<img src="'+e(flag)+'" alt="'+e(player.nationality||'')+'" decoding="async" onerror="this.hidden=true">':'')+
    (emblem?'<img src="'+image(emblem)+'" alt="'+e(club)+'" decoding="async" onerror="this.hidden=true">':'')+'</span>'+
    '<img class="card-portrait'+(compact?' team-card-photo':'')+'" src="'+image(!hidden&&player.image||'../img/players/default.webp')+'" alt="" decoding="async" onerror="this.onerror=null;this.src=\'../img/players/default.webp\'">'+
    '<strong class="card-caption">'+e(hidden?'Por descubrir':name)+'</strong>'+
    (!isMetal?'<span class="card-banner">'+e(families[kind])+(kind==='moment'&&player.edition?'<small>'+e(player.edition.split(' · ')[0])+'</small>':'')+'</span>':'')+
    (!hidden&&!compact&&fields.some(([, ,key])=>Number.isFinite(stats?.[key]))?'<span class="card-summary">'+summary+'</span>':'')+'</span>';
}

import '../../../js/pes2018-overall.js';
import {CAREER_CATALOG} from './career-catalog.js';
import {ALBUM_SOURCE} from './album-catalog.js';
import {argentinaJoyas} from './argentina-joyas.js';
import {argentinaMomentos} from './argentina-momentos.js';
import {argentinaIconos} from './argentina-iconos.js';
import {argentinaRevisions,thaielPeralta} from './argentina-revisions.js';

export const ARGENTINA_EDITION = 'argentina-v1';
export const ARGENTINA_LEAGUE_EMBLEM = '../img/leagues/144.webp';
export const argentinaPreviewEnabled = () => ['localhost','127.0.0.1','[::1]'].includes(globalThis.location?.hostname);

const clubs = new Map([...ALBUM_SOURCE.teams, ...CAREER_CATALOG.teams].map(team => [String(team.id), team]));
const base = new Map(CAREER_CATALOG.players.map(player => [String(player.id), player]));
const statsForMatch = {
  finishing:'finishing', goalkeeping:'goalkeeping', stamina:'stamina', lowPass:'low_pass',
  loftedPass:'lofted_pass', placeKicking:'set_piece_taking', controlledSpin:'curve',
  kickingPower:'kicking_power', defensiveProwess:'defensive_prowess', ballWinning:'ball_winning',
};

const catalogue = [
  ['FUTURE',argentinaJoyas], ['MOMENT',argentinaMomentos], ['ICON',argentinaIconos],
];

function editionPlayer(specialType, row, revision) {
  const {originalOverall:sourceOverall, ...edition} = row;
  const icon = specialType === 'ICON';
  const id = revision + ':' + row.key;
  const person = row.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
  const current = base.get(String(row.sourcePlayerId));
  const teamName = row.historicalClub ?? row.teamName ?? clubs.get(String(row.teamId))?.name;
  if (!icon && (!row.teamId || !teamName)) throw Error('Club pendiente para ' + id);
  return {
    ...edition,
    sourceOverall,
    id,
    editionSet:ARGENTINA_EDITION,
    specialType,
    personId:String(row.sourcePlayerId || 'historical-person:' + person),
    teamId:icon ? '' : String(row.teamId),
    teamName:icon ? 'Liga Argentina' : teamName,
    historicalClub:teamName,
    leagueId:icon?'144':String(row.leagueId ?? '144'),
    leagueName:icon?'Liga Argentina':row.leagueName ?? 'Liga Argentina',
    region:'SUDAMERICA',
    nationality:row.nationality ?? current?.nationality ?? 'Argentina',
    countryId:String(row.countryId ?? current?.countryId ?? '144'),
    iconLeague:icon ? '144' : undefined,
    leagueEmblem:icon ? ARGENTINA_LEAGUE_EMBLEM : undefined,
    image:'img/players/default.webp',
    overall:globalThis.PES2018Overall.pes2018Overall(row.pesStats,row.primaryPosition),
    hasSuperSub:row.skills?.includes('Super-sub') || row.playerSkills?.includes('Super-sub') || current?.hasSuperSub === true,
    ...Object.fromEntries(Object.entries(statsForMatch).map(([field, key])=>[field,row.pesStats[key]])),
  };
}

// Existing addresses remain immutable for saves, opened packs and collections.
export const ARCHIVED_ARGENTINA_SPECIALS = catalogue.flatMap(([type, rows]) =>
  rows.map(row => editionPlayer(type,row,ARGENTINA_EDITION)));
export const ARGENTINA_SPECIALS = catalogue.flatMap(([type, rows]) => rows.map(row => {
  const revised = row.key === 'facundo-kalinger' ? thaielPeralta :
    {...row,pesStats:{...row.pesStats,...argentinaRevisions[row.key]}};
  return editionPlayer(type,revised,'argentina-v2');
}));

export function argentinaSpecialLabel(player) {
  if (player?.editionSet !== ARGENTINA_EDITION) return '';
  return {FUTURE:'Joya del Futuro', MOMENT:'Momento Histórico', ICON:'Ícono'}[player.specialType];
}

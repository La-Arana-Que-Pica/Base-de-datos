'use strict';
/* Scouting Master League · datos. Arma clubes, jugadores y tácticas a partir de la base de Spider Patch o de una
   partida importada (partida.js). No dibuja nada ni decide nada: el criterio está en tactica.js y motor.js. */
(root => {
  const POSITIONS = ['GK', 'CB', 'LB', 'RB', 'DMF', 'CMF', 'LMF', 'RMF', 'AMF', 'LWF', 'RWF', 'SS', 'CF'];
  const NATIONAL = new Set(['9001', '9002', '9006', '9007', '9008', '9009']);
  // Clubes de fantasía del parche: ni se eligen ni venden jugadores.
  const SPECIAL_IDS = new Set(['2703', '2704']), SPECIAL_NAMES = /halcones dorados|metegol|clas|fantasy/;
  const NO_RIVAL = '262143';
  // Confederación por país: Sudamérica, Norte y Centroamérica, y Europa. El resto queda sin región.
  const REGIONS = [[144, 153, 'S'], [104, 143, 'N'], [189, 239, 'E'], [241, 241, 'E'], [303, 311, 'E'], [44, 95, 'A'], [7, 38, 'I'], [240, 240, 'I']];
  const COUNTRIES = {
    7: 'China', 8: 'Hong Kong', 9: 'India', 10: 'Indonesia', 11: 'Irán', 12: 'Irak', 13: 'Japón', 14: 'Jordania',
    15: 'Corea del Norte', 16: 'Corea del Sur', 17: 'Kuwait', 19: 'Líbano', 21: 'Malasia', 26: 'Omán',
    28: 'Palestina', 29: 'Filipinas', 30: 'Catar', 31: 'Arabia Saudita', 32: 'Singapur', 34: 'Siria', 36: 'Tailandia',
    37: 'Emiratos Árabes Unidos', 38: 'Vietnam', 44: 'Argelia', 45: 'Angola', 46: 'Benín', 48: 'Burkina Faso',
    49: 'Burundi', 50: 'Camerún', 51: 'Cabo Verde', 52: 'República Centroafricana', 54: 'Comoras', 55: 'RD del Congo',
    56: 'Costa de Marfil', 58: 'Egipto', 59: 'Guinea Ecuatorial', 62: 'Gabón', 63: 'Gambia', 64: 'Ghana',
    65: 'Guinea', 66: 'Guinea-Bisau', 67: 'Kenia', 70: 'Libia', 71: 'Madagascar', 73: 'Malí', 74: 'Mauritania',
    76: 'Marruecos', 77: 'Mozambique', 79: 'Níger', 80: 'Nigeria', 83: 'Senegal', 85: 'Sierra Leona', 87: 'Sudáfrica',
    90: 'Tanzania', 91: 'Togo', 92: 'Túnez', 94: 'Zambia', 95: 'Zimbabue', 98: 'Congo', 110: 'Canadá',
    112: 'Costa Rica', 120: 'Haití', 121: 'Honduras', 122: 'Jamaica', 124: 'México', 128: 'Panamá',
    135: 'Estados Unidos', 140: 'Curazao', 144: 'Argentina', 145: 'Bolivia', 146: 'Brasil', 147: 'Chile',
    148: 'Colombia', 149: 'Ecuador', 150: 'Paraguay', 151: 'Perú', 152: 'Uruguay', 153: 'Venezuela', 162: 'Australia',
    166: 'Nueva Zelanda', 189: 'Israel', 190: 'Turquía', 191: 'Albania', 193: 'Armenia', 194: 'Austria',
    196: 'Bielorrusia', 197: 'Bélgica', 198: 'Bosnia y Herzegovina', 199: 'Bulgaria', 200: 'Croacia', 201: 'Chipre',
    202: 'Rep. Checa', 203: 'Dinamarca', 204: 'Inglaterra', 205: 'Estonia', 207: 'Finlandia', 208: 'Francia',
    209: 'Georgia', 210: 'Alemania', 211: 'Grecia', 212: 'Hungría', 213: 'Islandia', 214: 'Irlanda', 215: 'Italia',
    216: 'Kazajistán', 217: 'Letonia', 219: 'Lituania', 220: 'Luxemburgo', 221: 'Macedonia del Norte',
    223: 'Moldavia', 224: 'Países Bajos', 225: 'Irlanda del Norte', 226: 'Noruega', 227: 'Polonia', 228: 'Portugal',
    229: 'Rumania', 230: 'Rusia', 232: 'Escocia', 234: 'Eslovaquia', 235: 'Eslovenia', 236: 'España', 237: 'Suecia',
    238: 'Suiza', 239: 'Ucrania', 240: 'Uzbekistán', 241: 'Gales', 303: 'Serbia', 304: 'Montenegro', 311: 'Kosovo',
    3: 'Bangladés', 53: 'Chad', 69: 'Liberia', 78: 'Namibia', 88: 'Sudán', 107: 'Barbados', 115: 'Rep. Dominicana',
    116: 'El Salvador', 118: 'Guadalupe', 123: 'Martinica', 129: 'Puerto Rico', 130: 'San Cristóbal y Nieves',
    133: 'Trinidad y Tobago', 138: 'Guayana Francesa', 139: 'Surinam', 165: 'Nueva Caledonia', 192: 'Andorra',
    206: 'Islas Feroe', 222: 'Malta',
  };
  const CLUB_ACRONYMS = new Set(['FC', 'AC', 'CF', 'CA', 'SC', 'RC', 'CD', 'UD', 'AD', 'SD', 'AFC', 'ACF', 'PSG', 'PSV', 'AS', 'SS', 'SSC', 'US', 'AJ', 'AEK', 'JK', 'BSC', 'FSV', 'CSD', 'CR', 'SL', 'CP', 'RB', 'RCD', 'OGC', 'LOSC', 'VFB', 'VFL', 'TSG', 'SV', 'FK', 'SK', 'NK', 'KV', 'KRC', 'RSC', 'LA', 'EC', 'BC', 'QPR', 'LDU', 'PAOK', 'PFC', 'SCO', 'ESTAC', 'FCO', 'GNK', 'FF', 'CSKA', 'CFC', 'SPAL', 'FCSB', 'KAA', 'UANL', 'CE', 'SDE']);
  const NAME_LINKS = new Set(['de', 'del', 'y', 'do', 'da']);

  function parseCSV(text) {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().split('\n');
    if (lines.length < 2) return [];
    const delimiter = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
    const parseLine = line => {
      const values = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        const next = line[i + 1];
        if (char === '"' && inQuotes && next === '"') {
          current += '"';
          i++;
        } else if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === delimiter && !inQuotes) {
          values.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      values.push(current.trim());
      return values;
    };
    const headers = parseLine(lines[0].replace(/^\uFEFF/, ''));
    return lines.slice(1).map(line => {
      if (!line.trim()) return null;
      const values = parseLine(line);
      const row = {};
      headers.forEach((header, index) => { row[header] = values[index] !== undefined ? values[index] : ''; });
      return row;
    }).filter(Boolean);
  }

  function titleCase(value) {
    return String(value || '').toLocaleLowerCase('es').replace(/\u0307/g, '').split(' ').filter(Boolean).map((word, index) => {
      const upper = word.toLocaleUpperCase('es').replace(/[^\p{L}\p{N}]/gu, '');
      if (index && NAME_LINKS.has(word)) return word;
      if ((CLUB_ACRONYMS.has(upper) && !(index && upper === 'LA')) || /^\p{L}\.(\p{L}\.)+$/u.test(word)) return word.toLocaleUpperCase('es');
      return word.replace(/(?:^|[-/])\P{L}*\p{L}/gu, letter => letter.toLocaleUpperCase('es'));
    }).join(' ');
  }

  function rankEscape(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function statColor(value) {
    const v = parseInt(value, 10);
    if (isNaN(v)) return '#d33d35';
    if (v >= 95) return '#00ff87';
    if (v >= 90) return '#62ff51';
    if (v >= 80) return '#a8ff00';
    if (v >= 70) return '#e5dc00';
    if (v >= 60) return '#e59f01';
    return '#d33d35';
  }

  const normalize = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const stat = (row, key) => { const value = parseInt(row[key], 10); return Number.isFinite(value) ? value : 0; };
  const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const region = country => { const id = Number(country); return REGIONS.find(([from, to]) => id >= from && id <= to)?.[2] || ''; };
  const countryName = country => COUNTRIES[Number(country)] || '';
  const real = (id, name) => !SPECIAL_IDS.has(id) && !SPECIAL_NAMES.test(normalize(name));

  /** Ligas y clubes en el orden de Spider Patch DB. Alcanza para elegir club sin esperar a los jugadores. */
  function buildClubs(teams, leagues) {
    const byId = new Map(teams.map(row => [row.Id, row])), result = [];
    for (const league of leagues) {
      if (NATIONAL.has(league.league_id)) continue;
      const clubs = String(league.team_ids || '').split(',').map(id => byId.get(id.trim())).filter(row => row && row.Name && row.Name !== '-' && row.Type !== '2' && real(row.Id, row.Name)).map(row => {
        const name = titleCase(row.Name);
        return {
          id: row.Id, name, country: String(row.Country || ''), leagueId: league.league_id, leagueName: league.league_name,
          rivals: [row.Rival1, row.Rival2, row.Rival3].filter(id => id && id !== NO_RIVAL), search: normalize(`${name} ${row.Abbreviation || ''}`), squad: [], lineup: null, tactic: null,
        };
      });
      if (clubs.length) result.push({ id: league.league_id, name: league.league_name, clubs });
    }
    return result;
  }

  function makePlayer(row, club) {
    const code = String(row.POS ?? '');
    return { id: String(row.Id), name: row.Name || '', age: stat(row, 'Age'), country: String(row.Country || ''), pos: POSITIONS[code] || code, style: stat(row, 'PlayingStyle'), overall: root.PES2018Overall.overallFromLaqpRow(row), club, row, contract: row.contract || 0, linked: true, cache: {} };
  }

  const levelOf = squad => mean(squad.map(player => player.overall).sort((a, b) => b - a).slice(0, 11));

  /** Base completa de Spider Patch. */
  function buildBase(players, squads, formations, leagues) {
    const rows = new Map(players.map(row => [row.Id, row])), squadOf = new Map(squads.map(row => [row.Id, row])), formationOf = new Map(formations.map(row => [row.Id, row]));
    const clubs = leagues.flatMap(league => league.clubs), all = [];
    for (const club of clubs) {
      const squad = squadOf.get(club.id);
      if (!squad) continue;
      const slots = Array.from({ length: 32 }, (_, index) => rows.get(squad[`Player ${index + 1}`]));
      const made = slots.map(row => row ? makePlayer(row, club) : null);
      club.squad = made.filter(player => player && player.overall);
      club.level = levelOf(club.squad);
      all.push(...club.squad);
      const formation = formationOf.get(club.id);
      if (formation) {
        club.tactic = root.ScoutingTactica.fromRow(formation);
        club.lineup = club.tactic.slots.map((_, index) => made[stat(formation, `Indice Jugador ${index + 1}`)] || null);
      }
    }
    return { source: 'base', leagues, clubs: new Map(clubs.filter(club => club.squad.length >= 14).map(club => [club.id, club])), players: all };
  }

  const letters = text => normalize(text).replace(/ı/g, 'i').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/æ/g, 'ae').replace(/ß/g, 'ss');
  const compact = text => letters(text).replace(/[^a-z0-9]/g, '');
  /** «H. Elliot» y «H. Elliott», «Alex Amorim» y «Amorim»: el mismo apellido con otra grafía entre versiones del parche. */
  function sameName(a, b) {
    if (compact(a) === compact(b)) return true;
    const words = text => letters(text).split(/[^a-z0-9]+/).filter(word => word.length >= 3), first = words(a), second = words(b);
    const close = (x, y) => {
      if (x === y) return true;
      if (Math.min(x.length, y.length) < 5 || Math.abs(x.length - y.length) > 1) return false;
      let i = 0, j = 0, faults = 0;
      while (i < x.length && j < y.length) { if (x[i] === y[j]) { i++; j++; continue; } if (++faults > 1) return false; if (x.length >= y.length) i++; if (y.length >= x.length) j++; }
      return true;
    };
    return first.some(x => second.some(y => close(x, y)));
  }
  /** Además del ID, tiene que coincidir el apellido y, si cambió la grafía, también el país. */
  const samePlayer = (row, twin) => compact(row.Name) === compact(twin.name) || sameName(row.Name, twin.name) && String(row.Country) === twin.country;

  /** Liga Master importada. Un ID sólo se une a Spider Patch si es la misma persona: otros parches reutilizan IDs. */
  function buildSave(partida, base) {
    const known = new Map(base.players.map(player => [player.id, player])), clubs = new Map();
    for (const team of partida.teams) {
      const twin = base.clubs.get(team.id), linked = twin && sameName(twin.name, team.name);
      clubs.set(team.id, {
        id: team.id, name: linked ? twin.name : titleCase(team.name), linked: Boolean(linked), country: linked ? twin.country : '', leagueId: linked ? twin.leagueId : '', leagueName: linked ? twin.leagueName : '',
        rivals: linked ? twin.rivals : [], tactic: linked ? twin.tactic : null, search: normalize(team.name), squad: [], lineup: null,
      });
    }
    let matched = 0, recent = 0;
    const players = [];
    for (const row of partida.players) {
      const club = clubs.get(row.clubId);
      if (!club || !row.Name) continue;
      const player = makePlayer(row, club), twin = known.get(player.id);
      player.linked = Boolean(twin && samePlayer(row, twin));
      if (player.linked) player.page = twin.name;
      if (player.linked) { matched++; if (twin.age <= 22) recent++; }
      player.before = row.fromId && row.fromId !== row.clubId && clubs.get(row.fromId)?.name || '';
      club.squad.push(player);
      players.push(player);
    }
    for (const [id, club] of clubs) { if (club.squad.length < 14 || !real(id, club.name)) clubs.delete(id); else club.level = levelOf(club.squad); }
    // Los jugadores de 2017 tienen el mismo ID en cualquier PES 2018. Los de 22 años o menos sólo existen con ese ID en Spider Patch.
    const spider = matched >= 2500 && recent >= 200;
    // En la partida de Spider Patch sólo se recomiendan jugadores que también están en la base; en las demás, todos los de la partida.
    return { source: 'save', spider, matched, recent, date: partida.date, clubId: clubs.has(partida.clubId) ? partida.clubId : '', clubName: partida.clubName, leagues: [], clubs, players: players.filter(player => clubs.has(player.club.id) && (!spider || player.linked)) };
  }

  root.ScoutingDatos = { POSITIONS, COUNTRIES, parseCSV, titleCase, rankEscape, statColor, normalize, stat, mean, region, countryName, sameName, samePlayer, buildClubs, buildBase, buildSave };
  if (typeof module === 'object' && module.exports) module.exports = root.ScoutingDatos;
})(globalThis);

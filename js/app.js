/**
 * Base de datos Option File PES 2018–2026
 * Main Application Script
 *
 * Architecture:
 *  1. Boot indexer: loads all CSV files on startup from global exports
 *  2. In-memory indexes for players, teams
 *  3. UI rendering for player list and player profile
 */

'use strict';

// ─── Image helpers ────────────────────────────────────────────────────────────

function handleMinifaceError(img, playerId) {
  img.onerror = null;
  img.src = 'img/players/default.webp';
}

// ─── In-memory indexes ────────────────────────────────────────────────────────
const DB = {
  teams: [],      // [{ id, folder, displayName, type, teamData, players, appearanceMap }]
  players: [],    // flat list for global search
  leagues: [],    // [{ id, name, teamIds }]
  playersByKey: Object.create(null),
  appearanceMap: Object.create(null), // playerId → appearanceData (global)
  loaded: false,
};

// ─── Translations (UI display only) ──────────────────────────────────────────

// Stats: CSV column name → Spanish display label
const STAT_LABELS = {
  'Attacking Prowess': 'Ataque',
  'Ball Control':      'Control de balón',
  'Dribbling':         'Drible',
  'Low Pass':          'Pase al ras',
  'Lofted Pass':       'Pase bombeado',
  'Finishing':         'Finalización',
  'Place Kicking':     'Balón parado',
  'Controlled Spin':   'Efecto',
  'Header':            'Cabeza',
  'Defensive Prowess': 'Defensa',
  'Ball Winning':      'Recup. de balón',
  'Kicking Power':     'Potencia de tiro',
  'Speed':             'Velocidad',
  'Explosive Power':   'Fuerza explosiva',
  'Body Control':      'Control corporal',
  'Physical Contact':  'Contacto físico',
  'Jump':              'Salto',
  'Goalkeeping':       'Capac. de portero',
  'Catching':          'Atajar',
  'Clearing':          'Despejar',
  'Reflexes':          'Reflejos',
  'Coverage':          'Alcance',
  'Stamina':           'Resistencia',
  'Weak Foot Usage':   'Uso de pie malo',
  'Weak Foot Acc.':    'Precisión de pie malo',
  'Form':              'Estabilidad',
  'Injury Resistance': 'Resist. a lesiones',
};

// Positions: PES abbreviation → Spanish UI label
const POSITION_LABELS = {
  'GK':  'PT',
  'CB':  'DEC',
  'LB':  'LI',
  'RB':  'LD',
  'DMF': 'MCD',
  'CMF': 'MC',
  'LMF': 'MDI',
  'RMF': 'MDD',
  'AMF': 'MO',
  'LWF': 'EXI',
  'RWF': 'EXD',
  'SS':  'SD',
  'CF':  'CD',
};

const NATIONALITY_NAMES = {
  '7':   'China',        '8':   'Hong Kong',    '9':   'India',
  '10':  'Indonesia',   '11':  'Irán',
  '12':  'Irak',         '13':  'Japón',        '14':  'Jordania',
  '54':  'Comoras',         '67':  'Kenia',        '98':  'Congo',
  '29':  'Filipinas',         '28':  'Palestina',        '220':  'Luxemburgo',
  '216':  'Kazajistán',         '205':  'Estonia',        '140':  'Curazao',
  '15':  'Corea del Norte', '16': 'Corea del Sur', '17': 'Kuwait',
  '21':  'Malasia', '32':  'Singapur', '34':  'Siria', 
  '19':  'Líbano',       '26':  'Omán',         '30':  'Qatar',
  '31':  'Arabia Saudita', '36': 'Tailandia',   '37':  'Emiratos Árabes Unidos',
  '38':  'Vietnam',
  '44':  'Argelia',      '45':  'Angola',       '46':  'Benín',
  '48':  'Burkina Faso', '49':  'Burundi',
  '50':  'Camerún',      '51':  'Cabo Verde',   '52':  'República Centroafricana',
  '55':  'Congo DR',     '56':  'Costa de Marfil', '58': 'Egipto',
  '62':  'Gabón',
  '59':  'Guinea Ecuatorial',      '63':  'Gambia',       '64':  'Ghana',
  '65':  'Guinea',       '66':  'Guinea-Bisáu', '70':  'Libia',
  '71':  'Madagascar',   '73':  'Malí',         '74':  'Mauritania',
  '76':  'Marruecos',    '77':  'Mozambique',
  '79':  'Níger',        '80':  'Nigeria',      '83':  'Senegal',
  '85':  'Sierra Leona', '87':  'Sudáfrica',    '90':  'Tanzania',
  '91':  'Togo',         '92':  'Túnez',
  '94':  'Zambia',       '95':  'Zimbabue',     '110': 'Canadá',
  '112': 'Costa Rica',   '115': 'Rep. Dominicana', '120': 'Haití',
  '121': 'Honduras',     '122': 'Jamaica',      '124': 'México',
  '128': 'Panamá',       '133': 'Trinidad y Tobago',    '135': 'Estados Unidos',
  '139': 'Surinam',      '144': 'Argentina',    '145': 'Bolivia',
  '146': 'Brasil',       '147': 'Chile',        '148': 'Colombia',
  '149': 'Ecuador',      '150': 'Paraguay',     '151': 'Perú',
  '152': 'Uruguay',      '153': 'Venezuela',    '162': 'Australia',
  '166': 'Nueva Zelanda','189': 'Israel',       '190': 'Turquía',
  '191': 'Albania',      '193': 'Armenia',      '194': 'Austria',
  '196': 'Bielorrusia',  '197': 'Bélgica',      '198': 'Bosnia y Herzegovina',
  '199': 'Bulgaria',     '200': 'Croacia',       '201': 'Chipre',
  '202': 'Rep. Checa',   '203': 'Dinamarca',    '204': 'Inglaterra',
  '207': 'Finlandia',    '208': 'Francia',      '209': 'Georgia',
  '210': 'Alemania',     '211': 'Grecia',       '212': 'Hungría',
  '213': 'Islandia',     '214': 'Irlanda',      '215': 'Italia',
  '217': 'Letonia',
  '219': 'Lituania',     '221': 'Macedonia del Norte', '223': 'Moldavia',
  '224': 'Países Bajos', '225': 'Irlanda del Norte', '226': 'Noruega',
  '227': 'Polonia',      '228': 'Portugal',     '229': 'Rumanía',
  '230': 'Rusia',        '232': 'Escocia',      '234': 'Eslovaquia',
  '235': 'Eslovenia',    '236': 'España',       '237': 'Suecia',
  '238': 'Suiza',        '239': 'Ucrania',      '240': 'Uzbekistán',
  '241': 'Gales',        '303': 'Serbia',       '304': 'Montenegro',
  '311': 'Kosovo', '129': 'Puerto Rico', '206': 'Islas Feroe',
};

/** Nombre visible: las selecciones, en el idioma de la página; los clubes, siempre igual. */
function localTeamName(row) {
  const own = toTitleCaseName(row['Name'] || '');
  if (row['Type'] !== '2' || getCurrentLanguage() === 'es') return own;
  const country = nationalityName(row['Country']);
  return country && !/^\d+$/.test(country) ? country : own;
}

function nationalityName(countryId) {
  if (!countryId) return '–';
  const key = String(countryId);
  const localized = typeof i18nLookup === 'function' ? i18nLookup('countries', key, '') : '';
  if (localized && localized !== key) return localized;
  return NATIONALITY_NAMES[key] || key;
}

// Team type → Spanish group label
const TYPE_LABELS = {
  '0': 'Clubes',
  '1': 'Equipos especiales',
  '2': 'Selecciones',
};

const PLAYING_STYLE_LABELS = {
  '1':'Cazagoles','2':'Señuelo','3':'Hombre de área','4':'Extremo prolífico',
  '5':'Diez clásico','6':'Jugador de huecos','7':'Omnipresente','8':'Medio escudo',
  '9':'El destructor','10':'Atacante extra','11':'Lateral ofensivo','12':'Lateral defensivo',
  '13':'Referente','14':'Creador de jugadas','15':'Creación','16':'Portero ofensivo',
  '17':'Portero defensivo',
};

const PLAYER_SKILLS_LABELS = [
  ['S01','Tijera'],['S02','Gambeta'],['S03','Marsellesa'],['S04','Sombrerito'],
  ['S05','Amago por detrás'],['S06','Rebote interior'],['S07','Cabeceador'],
  ['S08','Cañonero'],['S09','Tiro con empeine'],['S10','Finaliz. acrobática'],
  ['S11','Taconazo'],['S12','Remate primer toque'],['S13','Pase al primer toque'],
  ['S14','Pase a profundidad'],['S15','Pase cruzado'],['S16','Centro con rosca'],
  ['S17','Rabona'],['S18','Pase bombeado bajo'],['S19','Trayect. en picada'],
  ['S20','Saque largo de banda'],['S21','Saq. meta largo'],['S22','Malicia'],
  ['S23','Marcar hombre'],['S24','Delantero atrasado'],['S25','Despeje acrobático'],
  ['S26','Capitanía'],['S27','Super refuerzo'],['S28','Espíritu de lucha'],
];

const COM_STYLES_LABELS = [
  ['P01','Mago del balón'],['P02','Esquivo'],['P03','Misil con el balón'],
  ['P04','Llegador'],['P05','Experto pases largos'],['P06','Centrador'],['P07','Cañonero'],
];

function translateStat(csvCol) {
  return typeof i18nLookup === 'function' ? i18nLookup('stats', csvCol, csvCol) : (STAT_LABELS[csvCol] || csvCol);
}

function translatePosition(pesPos) {
  return typeof i18nLookup === 'function' ? i18nLookup('positions', pesPos, pesPos) : (POSITION_LABELS[pesPos] || pesPos);
}

function teamTypeLabel(type) {
  return typeof i18nLookup === 'function' ? i18nLookup('types', String(type), TYPE_LABELS[type] || '') : (TYPE_LABELS[type] || '');
}

function playingStyleLabel(value) {
  return typeof i18nLookup === 'function' ? i18nLookup('playingStyles', String(value), PLAYING_STYLE_LABELS[value] || value) : (PLAYING_STYLE_LABELS[value] || value);
}

function playerSkillLabels() {
  return typeof i18nPairs === 'function' ? i18nPairs('playerSkills') : PLAYER_SKILLS_LABELS;
}

function comStyleLabels() {
  return typeof i18nPairs === 'function' ? i18nPairs('comStyles') : COM_STYLES_LABELS;
}

const DEFENSIVE_POSITION_COLOR = '#3EBEC8';
const DEFENSIVE_POSITIONS = new Set(['CB', 'CT', 'DFC', 'LB', 'LI', 'RB', 'LD', 'LWB', 'RWB']);

function isDefensivePosition(pesPos) {
  return DEFENSIVE_POSITIONS.has(String(pesPos || '').toUpperCase());
}

function positionGroupColor(pesPos) {
  if (pesPos === 'GK') return '#f9d901';
  if (isDefensivePosition(pesPos)) return DEFENSIVE_POSITION_COLOR;
  if (['DMF', 'CMF', 'LMF', 'RMF', 'AMF'].includes(pesPos)) return '#57e42b';
  if (['LWF', 'RWF', 'SS', 'CF'].includes(pesPos)) return '#ff2c77';
  return '#8b949e';
}

function positionBadgeStyle(pesPos) {
  if (isDefensivePosition(pesPos)) {
    return `color:${DEFENSIVE_POSITION_COLOR};border-color:${DEFENSIVE_POSITION_COLOR};background:${DEFENSIVE_POSITION_COLOR}18`;
  }
  const color = positionGroupColor(pesPos);
  return `color:${color};border-color:${color};background:${color}18`;
}

// Stat bar range for standard attributes (PES stats go from 40 to 99)
const STAT_MIN = 40;
const STAT_MAX = 99;

// Attributes that use special ranges and should NOT use standard bars
const SPECIAL_ATTRS = {
  'Weak Foot Usage':   { max: 4 },
  'Weak Foot Acc.':    { max: 4 },
  'Form':              { max: 8 },
  'Injury Resistance': { max: 3 },
};

function statFilterKey(csvCol) {
  return csvCol
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
}

const STAT_FILTERS = Object.entries(STAT_LABELS).map(([csvCol, label]) => {
  const key = statFilterKey(csvCol);
  const special = SPECIAL_ATTRS[csvCol];
  return {
    csvCol,
    label: translateStat(csvCol),
    minKey: `statMin_${key}`,
    maxKey: `statMax_${key}`,
    min: special ? 0 : STAT_MIN,
    max: special ? special.max : STAT_MAX,
  };
});

// ─── Utilities ────────────────────────────────────────────────────────────────

/**
 * Parse a semicolon-delimited CSV string into an array of objects.
 * Handles Windows-style line endings and UTF-8 BOM.
 */
function parseCSV(text) {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().split('\n');
  if (lines.length < 2) return [];
  const headers = lines[0].split(';').map(h => h.trim());
  const result = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const values = line.split(';').map(v => v.trim());
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = values[idx] !== undefined ? values[idx] : '';
    });
    result.push(obj);
  }
  return result;
}

function pickValue(obj, keys, fallback = '') {
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') {
      return obj[key];
    }
  }
  return fallback;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeText(input) {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function toTitleCaseName(value) {
  const raw = String(value || '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  const keepUpper = new Set(['FC', 'AC', 'CF', 'CD', 'CA', 'SC', 'RC', 'AFC', 'BSC', 'PSG', 'PSV', 'UFC', 'UD', 'SD']);
  const lowerWords = new Set(['de', 'del', 'da', 'das', 'do', 'dos', 'y', 'e']);
  return raw.toLocaleLowerCase('es').split(' ').map((word, index) => {
    const clean = word.replace(/[^\p{L}\p{N}]/gu, '').toLocaleUpperCase('es');
    if (keepUpper.has(clean)) return clean;
    if (index > 0 && lowerWords.has(word)) return word;
    return word.split('-').map(part => part ? part.charAt(0).toLocaleUpperCase('es') + part.slice(1) : part).join('-');
  }).join(' ');
}

function tokenizeSearchText(input) {
  const normalized = normalizeText(input);
  if (!normalized) return [];
  return normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

// PES numeric POS → abbreviated name
// Order matches: GK;CB;LB;RB;DMF;CMF;LMF;RMF;AMF;LWF;RWF;SS;CF
const PES_POSITIONS = ['GK', 'CB', 'LB', 'RB', 'DMF', 'CMF', 'LMF', 'RMF', 'AMF', 'LWF', 'RWF', 'SS', 'CF'];

/**
 * Normalize a raw CSV player row:
 * - Convert numeric POS to PES position abbreviation
 * - Add convenience aliases (ID, Name, Position, Nationality, Overall)
 * - Keep all original CSV column names unchanged
 */
function normalizePlayerRow(row) {
  const rawPos = row['POS'] || '';
  const posIdx = parseInt(rawPos, 10);
  const pesPosition = /^\d+$/.test(rawPos) && posIdx >= 0 && posIdx < PES_POSITIONS.length
    ? PES_POSITIONS[posIdx]
    : rawPos;

  return {
    ...row,
    ID: row['Id'] || '',
    Name: row['Name'] || '',
    Position: pesPosition,
    Nationality: row['Country'] || '',
    Overall: row['OverallStats'] || '',
  };
}

function getPlayerKey(teamId, playerId) {
  return `${teamId}:${playerId}`;
}

function indexPlayerForSearch(player) {
  if (!player?.ID || !player._team) return;
  // Keep the existing identity map used by favorites and player navigation.
  DB.playersByKey[getPlayerKey(player._team.id, player.ID)] = player;
  window.LAQPDatabaseSearch.prepare(player.Name);
}

/**
 * Fetch a text file from the given URL. Returns null on 404.
 */
async function fetchText(url) {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    return await resp.text();
  } catch {
    return null;
  }
}

/**
 * Convert a country_id to a flag image filename.
 */
function flagSrc(countryId) {
  if (!countryId) return 'img/flags/default.webp';
  return `img/flags/${countryId}.webp`;
}

/**
 * Get color class for a stat value (0–99).
 */
function statColorClass(value) {
  return window.LAQPRating.classFor(value);
}

/**
 * Get color hex for canvas drawing based on stat value.
 */
function statColor(value) {
  return window.LAQPRating.colorFor(value);
}

function statTextColor(hexColor) {
  return ['#e5dc00', '#a8ff00', '#62ff51', '#00ff87'].includes(hexColor) ? '#111' : '#fff';
}

/**
 * Compute overall badge color.
 */
function overallColor(value) {
  return window.LAQPRating.classFor(value);
}

// ─── Boot / Indexer ───────────────────────────────────────────────────────────

async function boot() {
  await import('/js/database-search.js');
  await import('/js/edited-faces.js');
  await window.LAQPEditedFaces.load(parseCSV);
  document.querySelector('#header #search-container')?.remove();
  if (!document.querySelector('link[data-database-search]')) {
    const styles = document.createElement('link'); styles.rel = 'stylesheet';
    styles.href = '/css/database-search.css?v=20261102a'; styles.dataset.databaseSearch = ''; document.head.appendChild(styles);
  }
  await window.LAQPEnsurePes2018Overall();
  showLoading(t('loading.database'));

  // Load all global CSV files in parallel
  const [teamsText, playersText, squadsText, appearancesText, leaguesText] = await Promise.all([
    fetchText('database/All teams exported.csv'),
    fetchText('database/spdb/players.csv'),
    fetchText('database/All squads exported.csv'),
    fetchText('database/spdb/appearances.csv'),
    fetchText('database/All leagues exported.csv'),
  ]);

  if (!teamsText || !playersText || !squadsText) {
    showError(t('errors.databaseLoad'));
    return;
  }

  // Parse all CSVs
  const teamRows = parseCSV(teamsText);
  const playerRows = parseCSV(playersText);
  playerRows.forEach(row => window.PES2018Overall.assignOverall(row));
  const squadRows = parseCSV(squadsText);
  const appearanceRows = appearancesText ? parseCSV(appearancesText) : [];

  // team_ids in the actual leagues export defines public club membership.
  if (leaguesText) {
    const leagueRows = parseCSV(leaguesText);
    DB.leagues = leagueRows.map(row => ({
      id: row['league_id'] || '',
      name: row['league_name'] || '',
      teamIds: (row['team_ids'] || '').split(',').map(s => s.trim()).filter(Boolean),
    })).filter(l => l.id && l.name);
  }
  const publicTeamIds = new Set(DB.leagues.flatMap(league => league.teamIds));

  // Build global appearance map (playerId → appearanceData)
  const globalAppearanceMap = {};
  appearanceRows.forEach(row => {
    const id = row['Id'];
    if (id) globalAppearanceMap[id] = row;
  });
  DB.appearanceMap = globalAppearanceMap;

  // Build team map (teamId → team object)
  const teamById = {};
  teamRows.forEach(teamRow => {
    const teamId = teamRow['Id'];
    if (!teamId || !publicTeamIds.has(teamId)) return;
    const teamName = teamRow['Name'] || '';
    // Skip placeholder teams with no real name
    if (!teamName || teamName === '-') return;
    const team = {
      id: teamId,
      folder: teamId,
      rawName: teamName,
      slugName: toTitleCaseName(teamName),            // la URL usa siempre el nombre de la base
      displayName: localTeamName(teamRow),
      searchNames: [toTitleCaseName(teamName), localTeamName(teamRow), teamRow['Type'] === '2' ? nationalityName(teamRow['Country']) : ''].filter(Boolean),
      abbreviation: teamRow['Abbreviation'] || '',
      type: teamRow['Type'] || '0',
      teamData: teamRow,
      players: [],
      appearanceMap: globalAppearanceMap,
    };
    teamById[teamId] = team;
    DB.teams.push(team);
  });

  // Sort teams alphabetically
  DB.teams.sort((a, b) => a.displayName.localeCompare(b.displayName, getCurrentLanguage()));

  // Only published teams enter search, autocomplete, navigation and counts.
  const validTeamIds = new Set(DB.teams.map(team => team.id));

  const playerMap = {};
  playerRows.forEach(playerRow => {
    const playerId = playerRow['Id'];
    if (!playerId) return;
    playerMap[playerId] = normalizePlayerRow(playerRow);
  });

  // Assign players to teams using squad data
  squadRows.forEach(squadRow => {
    const teamId = squadRow['Id'];
    if (!validTeamIds.has(teamId)) return;
    const team = teamById[teamId];
    if (!team) return;
    for (let i = 1; i <= 32; i++) {
      const playerId = squadRow[`Player ${i}`];
      if (!playerId || playerId === '0') continue;
      const player = playerMap[playerId];
      if (!player) continue;
      const p = { ...player, _team: team };
      team.players.push(p);
      DB.players.push(p);
      indexPlayerForSearch(p);
    }
  });

  // Mark players who play for both a club/special team and a national team.
  // Club entries (type 0 or 1) get _playsForNational = true when the same
  // player also appears in a national team squad (type 2).
  const playerNationalTeam = new Map(); // playerId → national team
  const playerHasClub = new Set();     // playerIds with a club/special team entry
  DB.players.forEach(p => {
    if (p._team.type === '2') {
      if (!playerNationalTeam.has(p.ID)) playerNationalTeam.set(p.ID, p._team);
    } else {
      playerHasClub.add(p.ID);
    }
  });
  DB.players.forEach(p => {
    if (p._team.type !== '2' && playerNationalTeam.has(p.ID)) {
      p._playsForNational = true;
    }
  });

  if (!DB.teams.length) {
    showError(t('errors.noTeams'));
    return;
  }

  // Normalize identity fields once. Club/nationality stay independent filters.
  DB.teams.forEach(team => window.LAQPDatabaseSearch.prepare(team.displayName));
  DB.leagues.forEach(league => window.LAQPDatabaseSearch.prepare(league.name));
  DB.loaded = true;
  buildDirectoryLinks();
  restoreNavState();
}

// ─── Navigation state (URL + localStorage fallback) ──────────────────────────

const NAV_STATE_KEY = 'pes_nav_state';

/**
 * Build a URL string from a nav state object.
 * Pagination is expressed as `offset` (items skipped), e.g. offset=60 for page 2.
 */
function _stateToUrl(state) {
  const directoryViews = new Set(['players', 'teams', 'leagues']);
  const basePath = directoryViews.has(state && state.view) && typeof laqpDatabaseUrl === 'function'
    ? laqpDatabaseUrl(state.view)
    : (typeof laqpPageUrl === 'function' ? laqpPageUrl('/spider-patch-db/') : window.location.pathname);
  if (!state || !state.view) return basePath;
  const params = new URLSearchParams();
  if (!directoryViews.has(state.view)) params.set('view', state.view);
  if (state.leagueId) params.set('leagueId', state.leagueId);
  if (state.query) params.set('q', state.query);
  if (state.page && state.page > 1) {
    // Store as byte offset so it matches the sofifa-style ?offset=60
    const pageSize = state.view === 'teams' ? TEAMS_PAGE_SIZE : PLAYERS_PAGE_SIZE;
    params.set('offset', (state.page - 1) * pageSize);
  }
  if (state.filters) {
    Object.entries(state.filters).forEach(([k, v]) => {
      if (v !== '') params.set('f_' + k, v);
    });
  }
  if (state.specialPlayers) params.set('special', '1');
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/**
 * Parse the current URL query string into a nav state object.
 * Returns null when no `view` param is present.
 */
function _urlToState() {
  const params = new URLSearchParams(window.location.search);
  let view = params.get('view') || document.querySelector('meta[name="laqp-database-view"]')?.content;
  if (!view) {
    const path = window.location.pathname.replace(/\/+$/, '/').toLowerCase();
    if (path.endsWith('/database/players/') || path.endsWith('/spider-patch-db/players/')) view = 'players';
    if (path.endsWith('/database/teams/') || path.endsWith('/spider-patch-db/teams/')) view = 'teams';
    if (path.endsWith('/database/leagues/') || path.endsWith('/spider-patch-db/competitions/')) view = 'leagues';
  }
  if (!view) return null;
  const state = { view };
  const leagueId = params.get('leagueId');
  if (leagueId) state.leagueId = leagueId;
  const q = params.get('q');
  if (q) state.query = q;
  const offset = parseInt(params.get('offset'), 10);
  if (!isNaN(offset) && offset >= 0) {
    const pageSize = view === 'teams' ? TEAMS_PAGE_SIZE : PLAYERS_PAGE_SIZE;
    state.page = Math.floor(offset / pageSize) + 1;
  }
  const filters = {};
  params.forEach((v, k) => {
    if (k.startsWith('f_')) filters[k.slice(2)] = v;
  });
  if (filters.skill && !filters.skills) {
    filters.skills = filters.skill;
    delete filters.skill;
  }
  if (Object.keys(filters).length) state.filters = filters;
  if (params.get('special') === '1') state.specialPlayers = true;
  return state;
}

// Track which view was last pushed so we use replaceState for same-view changes
let _lastPushedView = null;

function saveNavState(state) {
  // Always keep localStorage in sync as a fallback
  try { localStorage.setItem(NAV_STATE_KEY, JSON.stringify(state)); } catch(e) {}

  // Update the browser URL
  const url = _stateToUrl(state);
  const viewChanged = state.view !== _lastPushedView;
  if (viewChanged) {
    history.pushState(state, '', url);
    _lastPushedView = state.view;
  } else {
    history.replaceState(state, '', url);
  }
  window.LAQPAnalytics?.pageView();
}

function loadNavState() {
  // Prefer explicit URL state. With no query, the database starts at its hub.
  const urlState = _urlToState();
  if (urlState) return urlState;
  return { view: 'home' };
}

/**
 * Apply a nav state object (e.g. from URL or popstate event) to the UI.
 * Does NOT call saveNavState to avoid extra history entries.
 */
function _applyNavState(state) {
  if (!state || !state.view) { showAllPlayers(); return; }
  switch (state.view) {
    case 'home':
      showHome();
      break;
    case 'leagues':
      _showLeaguesViewInternal();
      const leagueFaceFilter = document.getElementById('league-flt-face-edited');
      if (leagueFaceFilter) leagueFaceFilter.value = state.filters?.faceEdited || '';
      if (state.query || state.filters?.faceEdited) {
        const input = document.getElementById('leagues-search-input');
        if (input) { input.value = state.query || ''; filterLeaguesGrid(input.value); }
      }
      break;
    case 'leagueTeams':
      if (state.leagueId) _showLeagueTeamsViewInternal(state.leagueId);
      else _showLeaguesViewInternal();
      break;
    case 'teams':
      _teamFilters.faceEdited = state.filters?.faceEdited || '';
      if (state.filters) Object.assign(_teamFilters, state.filters);
      if (state.query) _teamFilters.name = state.query;
      _showTeamsViewInternal();
      if (state.query) {
        const input = document.getElementById('team-flt-name');
        if (input) input.value = state.query;
        onTeamFilterChange(false);
      }
      if (state.page > 1) goToTeamsPage(state.page, false);
      break;
    case 'players':
      _advFilters.faceEdited = state.filters?.faceEdited || '';
      if (state.filters) Object.assign(_advFilters, state.filters);
      if (state.specialPlayers !== undefined) _showSpecialPlayers = state.specialPlayers;
      if (state.page) _allPlayersPage = state.page;
      _showAllPlayersInternal(false);
      break;
    case 'search':
      runGeneralSearch(state.query || '', false, state.page || 1);
      break;
    case 'favorites':
      _showFavoritesViewInternal();
      break;
    default: showAllPlayers(); break;
  }
}

function restoreNavState() {
  _lastPushedView = null; // reset so first nav uses pushState
  const state = loadNavState();
  if (!state || !state.view) { showDatabaseHome(); return; }
  // Seed _lastPushedView to avoid a spurious pushState on first render
  _lastPushedView = state.view;
  _applyNavState(state);
}

// Directory links are only shown outside the home view.

function buildDirectoryLinks() {
  const main = document.querySelector('#layout #main');
  if (!main || main.querySelector('.sp-directory-links')) return;
  // One bar: four equal section links plus the miniface selector at the end.
  const bar = document.createElement('div');
  bar.className = 'sp-directory-bar';
  const links = document.createElement('nav');
  links.className = 'sp-directory-links';
  links.setAttribute('aria-label', t('common.database'));
  const minifaceHost = document.createElement('div');
  minifaceHost.className = 'sp-directory-tools';
  minifaceHost.setAttribute('data-miniface-control-host', '');
  const existingControl = main.querySelector(':scope > .miniface-mode-control');
  if (existingControl) minifaceHost.append(existingControl);
  bar.append(links, minifaceHost);
  for (const [view,label] of [['','common.home'],['players','common.players'],['teams','common.teams'],['leagues','common.competitions']]) {
    const link = document.createElement('a');
    link.dataset.directory = view || 'home';
    link.href = laqpDatabaseUrl(view);
    link.textContent = t(label);
    links.append(link);
  }
  main.prepend(bar);
}

function markDirectory(view) {
  const active = view === 'leagueTeams' ? 'leagues' : view;
  document.querySelectorAll('.sp-directory-links a').forEach(link => {
    if (link.dataset.directory === active) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
}

function filterAllPlayers(query) {
  if (!query.trim()) {
    showAllPlayers();
    return;
  }
  runSearch(query);
}

// ─── Leagues grid view ────────────────────────────────────────────────────────

let _leaguesForGrid = [];

function faceFilterSelect(id, value, handler, includeFull = false) {
  return `<div class="adv-filter-group"><label for="${id}">${t('filters.faceEdited')}</label><select id="${id}" onchange="${handler}"><option value="">${t('common.allMasc')}</option>${(includeFull ? ['full', 'yes', 'no'] : ['yes', 'no']).map(option => `<option value="${option}"${value === option ? ' selected' : ''}>${t(option === 'full' ? 'faces.full' : option === 'yes' ? 'common.yes' : 'common.no')}</option>`).join('')}</select></div>`;
}

function renderLeagueGridCard(league) {
  const teamCount = (league.teamIds || []).length;
  const leagueId = escapeHtml(league.id);
  const leagueName = escapeHtml(league.name);
  return `
    <button type="button" class="grid-card db-index-card db-league-card" onclick="showLeagueTeamsView('${leagueId}')">
      <img class="grid-card-img"
        src="img/leagues/${leagueId}.webp"
        loading="lazy"
        onerror="this.onerror=null;this.src='img/leagues/default.webp'"
        alt="${leagueName}">
      <span class="grid-card-kicker">${t('db.leagueKicker')}</span>
      <span class="grid-card-name">${leagueName} ${window.LAQPEditedFaces.badge(window.LAQPEditedFaces.fullLeague(league, DB.teams), true)}</span>
      <span class="grid-card-sub">${t('db.teamCount', { count: teamCount })}</span>
      <span class="grid-card-action">${t('db.viewTeams')}</span>
    </button>`;
}

/** Internal: render the leagues grid without saving nav state. */
function _showLeaguesViewInternal() {
  markDirectory('leagues');
  _leaguesForGrid = DB.leagues.slice();
  hideAllViews();
  const view = document.getElementById('leagues-view');
  view.classList.add('active');
  const cardsHtml = DB.leagues.map(renderLeagueGridCard).join('');

  view.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">${t('common.leagues')}</h1>
        <div class="view-subtitle" id="leagues-grid-subtitle">${t('db.leaguesAvailable', { count: DB.leagues.length })}</div>
      </div>
    </div>
    <div class="grid-search-wrap">
      <input type="text" class="grid-search-input" id="leagues-search-input"
        placeholder="Buscar ligas..." aria-label="Buscar ligas" autocomplete="off"
        oninput="filterLeaguesGrid(this.value)">
    </div>
    ${faceFilterSelect('league-flt-face-edited', '', "filterLeaguesGrid(document.getElementById('leagues-search-input').value)", true)}
    <div class="grid-cards" id="leagues-grid-cards">${cardsHtml}</div>
    `;
}

function showLeaguesView() {
  saveNavState({ view: 'leagues' });
  _showLeaguesViewInternal();
}

function filterLeaguesGrid(query) {
  const q = window.LAQPDatabaseSearch.normalize(query);
  const container = document.getElementById('leagues-grid-cards');
  const subtitle = document.getElementById('leagues-grid-subtitle');
  if (!container) return;
  const faceEdited = document.getElementById('league-flt-face-edited')?.value || '';
  saveNavState({ view: 'leagues', query, filters: { faceEdited } });
  const candidates = _leaguesForGrid.filter(league => {
    if (!faceEdited) return true;
    if (faceEdited === 'full') return window.LAQPEditedFaces.fullLeague(league, DB.teams);
    const players = DB.teams.filter(team => league.teamIds.includes(team.id)).flatMap(team => team.players);
    return window.LAQPEditedFaces.matches(players, faceEdited);
  });
  const matches = q ? window.LAQPDatabaseSearch.rank(candidates, query, l => l.name) : candidates;
  const cardsHtml = matches.map(renderLeagueGridCard).join('');
  container.innerHTML = cardsHtml;
  if (subtitle) subtitle.textContent = t('db.leaguesFound', { count: matches.length });
}

function showLeagueTeamsView(leagueId) {
  const league = DB.leagues.find(item => item.id === String(leagueId));
  if (league && typeof laqpLeagueUrl === 'function') {
    window.location.href = laqpLeagueUrl(league.id, league.name);
    return;
  }
  saveNavState({ view: 'leagueTeams', leagueId });
  _showLeagueTeamsViewInternal(leagueId);
}

/** Internal: render a league's teams without saving nav state. */
function _showLeagueTeamsViewInternal(leagueId) {
  markDirectory('leagueTeams');
  const league = DB.leagues.find(l => l.id === leagueId);
  if (!league) return;

  const teamById = {};
  DB.teams.forEach(t => { teamById[t.id] = t; });
  const leagueTeams = league.teamIds.map(id => teamById[id]).filter(Boolean);

  hideAllViews();
  const view = document.getElementById('leagues-view');
  view.classList.add('active');
  const cardsHtml = leagueTeams.map(renderTeamGridCard).join('');

  view.innerHTML = `
    <div class="view-header">
      <img class="grid-card-img" style="width:48px;height:48px;object-fit:contain"
        src="img/leagues/${leagueId}.webp"
        onerror="this.onerror=null;this.src='img/leagues/default.webp'"
        alt="${league.name}">
      <div>
        <div class="view-title">${league.name} ${window.LAQPEditedFaces.badge(window.LAQPEditedFaces.fullLeague(league, DB.teams), true)}</div>
        <div class="view-subtitle">${t('db.teamCount', { count: leagueTeams.length })}</div>
      </div>
    </div>
    <button class="back-btn" onclick="showLeaguesView()" style="margin-bottom:16px">${t('common.backToLeagues')}</button>
    <div class="grid-cards">${cardsHtml}</div>
    `;
}

// ─── Teams grid view ──────────────────────────────────────────────────────────

const TEAMS_PAGE_SIZE = 60;
let _teamsForGrid = [];
let _teamsFilteredList = [];
let _teamsGridPage = 1;
let _teamFilters = {
  name: '',
  league: '',
  country: '',
  type: '',
  minAvg: '',
  maxAvg: '',
  faceEdited: '',
  minPlayers: '',
  maxPlayers: '',
};
let _teamFiltersOpen = false;

function _getLeagueForTeam(teamId) {
  return DB.leagues.find(l => l.teamIds.includes(teamId)) || null;
}

function renderTeamGridCard(team) {
  const teamId = escapeHtml(team.id);
  const teamName = escapeHtml(team.displayName);
  const league = _getLeagueForTeam(team.id);
  const leagueName = league ? escapeHtml(league.name) : t('common.noLeague');
  const avg = teamAvgOvr(team);
  const players = _teamPlayerCount(team);
  const avgHtml = avg !== null
    ? `<span class="team-avg-badge" style="background:${statColor(avg)};color:${statTextColor(statColor(avg))}">${avg}</span>`
    : '';

  return `
    <button type="button" class="grid-card db-index-card db-team-card" onclick="selectTeam('${teamId}')">
      <span class="grid-card-ovr">${avgHtml}</span>
      <img class="grid-card-img"
        src="img/teams/${teamId}.webp"
        loading="lazy"
        onerror="this.onerror=null;this.src='img/teams/default.webp'"
        alt="${teamName}">
      <span class="grid-card-kicker">${t('db.teamKicker')}</span>
      <span class="grid-card-name">${teamName} ${window.LAQPEditedFaces.badge(window.LAQPEditedFaces.full(team.players), true)}</span>
      <span class="grid-card-sub">${leagueName} - ${t('db.playerCount', { count: players })}</span>
      <span class="grid-card-action">${t('db.viewSquad')}</span>
    </button>`;
}

function _teamPlayerCount(team) {
  return (team.players || []).filter(p => p && p.ID).length;
}

function _teamFilterValue(team, key) {
  if (key === 'league') return (_getLeagueForTeam(team.id) || {}).id || '';
  if (key === 'country') return (team.teamData || {}).Country || '';
  if (key === 'type') return team.type || '';
  if (key === 'avg') return teamAvgOvr(team);
  if (key === 'players') return _teamPlayerCount(team);
  return '';
}

function _hasActiveTeamFilters() {
  return Object.values(_teamFilters).some(Boolean);
}

function _buildTeamActiveFiltersSummary() {
  if (!_hasActiveTeamFilters()) {
    return `<div class="active-filters active-filters-empty" id="team-active-filters-summary">${t('common.noActiveFilters')}</div>`;
  }

  const tags = [];
  const add = (label, value) => {
    if (value !== undefined && value !== null && value !== '') tags.push(`${label}: ${value}`);
  };
  const league = DB.leagues.find(l => l.id === _teamFilters.league);
  const country = _teamFilters.country ? nationalityName(_teamFilters.country) : '';
  add(t('common.name'), _teamFilters.name);
  if (_teamFilters.faceEdited) add(t('filters.faceEdited'), t(_teamFilters.faceEdited === 'full' ? 'faces.full' : _teamFilters.faceEdited === 'yes' ? 'common.yes' : 'common.no'));
  add(t('common.league'), league ? league.name : '');
  add(t('common.country'), country);
  add(t('common.type'), teamTypeLabel(_teamFilters.type));
  if (_teamFilters.minAvg || _teamFilters.maxAvg) add(t('common.overall'), `${_teamFilters.minAvg || 0}-${_teamFilters.maxAvg || 109}`);
  if (_teamFilters.minPlayers || _teamFilters.maxPlayers) add(t('common.players'), `${_teamFilters.minPlayers || 0}-${_teamFilters.maxPlayers || 32}`);

  return `
    <div class="active-filters" id="team-active-filters-summary">
      <span class="active-filters-label">${t('common.activeFilters')}</span>
      <div class="active-filter-tags">
        ${tags.map(tag => `<span class="active-filter-tag">${escapeHtml(tag)}</span>`).join('')}
      </div>
    </div>`;
}

function _buildTeamFiltersPanel() {
  const leagues = DB.leagues
    .filter(l => l.name && l.teamIds.some(id => _teamsForGrid.some(t => t.id === id)))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const countries = [...new Set(_teamsForGrid.filter(t => t.players.length > 0).map(t => _teamFilterValue(t, 'country')).filter(Boolean))];
  const types = [...new Set(_teamsForGrid.map(t => t.type).filter(t => TYPE_LABELS[t]))];
  const panelOpen = _teamFiltersOpen || _hasActiveTeamFilters();

  return `
    <div class="adv-filter-panel team-filter-panel"><div class="db-context-search"><label for="team-flt-name">${t('spdb.searchTeams')}</label><input type="search" id="team-flt-name" placeholder="${escapeHtml(t('spdb.searchTeamsPlaceholder'))}" value="${escapeHtml(_teamFilters.name)}" oninput="onTeamFilterChange()" autocomplete="off"></div>
      <div class="filter-panel-head">
        <div>
          <div class="filter-panel-title">${t('filters.teamTitle')}</div>
          <div class="filter-panel-subtitle">${t('filters.teamSubtitle')}</div>
        </div>
        <div class="filter-panel-actions">
          <button type="button" class="advanced-filter-toggle" id="btn-toggle-team-filters" onclick="toggleTeamFilters()">${panelOpen ? t('filters.hide') : t('filters.show')}</button>
          <button type="button" class="adv-filter-reset" id="btn-clear-team-filters" onclick="resetTeamFilters()" ${_hasActiveTeamFilters() ? '' : 'disabled'}>${t('common.cleanFilters')}</button>
        </div>
      </div>
      ${_buildTeamActiveFiltersSummary()}
      <div id="team-filter-body" ${panelOpen ? '' : 'hidden'}>
      <div class="adv-filter-grid basic-filter-grid">

        <div class="adv-filter-group">
          <label>${t('common.league')}</label>
          <select id="team-flt-league" onchange="onTeamFilterChange()">
            <option value="">${t('common.allFem')}</option>
            ${leagues.map(l => `<option value="${l.id}"${_teamFilters.league === l.id ? ' selected' : ''}>${escapeHtml(l.name)}</option>`).join('')}
          </select>
        </div>
        ${window.LAQPCountryFilter.render({ ids: countries, selected: _teamFilters.country, nameFor: nationalityName, locale: getCurrentLanguage(), inputId: 'team-flt-country', label: t('common.country'), allLabel: t('common.allMasc') })}
        <div class="adv-filter-group">
          <label>${t('common.type')}</label>
          <select id="team-flt-type" onchange="onTeamFilterChange()">
            <option value="">${t('common.allMasc')}</option>
            ${types.map(t => `<option value="${t}"${_teamFilters.type === t ? ' selected' : ''}>${escapeHtml(teamTypeLabel(t))}</option>`).join('')}
          </select>
        </div>
        ${faceFilterSelect('team-flt-face-edited', _teamFilters.faceEdited, 'onTeamFilterChange()', true)}
        ${_buildRangeFilter(t('filters.avgRange'), 'team-flt-min-avg', 'team-flt-max-avg', 0, 109, _teamFilters.minAvg, _teamFilters.maxAvg).replaceAll('onAdvFilterChange()', 'onTeamFilterChange()')}
        ${_buildRangeFilter(t('filters.playerQty'), 'team-flt-min-players', 'team-flt-max-players', 0, 32, _teamFilters.minPlayers, _teamFilters.maxPlayers).replaceAll('onAdvFilterChange()', 'onTeamFilterChange()')}
      </div>
      </div>
    </div>`;
}

function _applyTeamFilters() {
  const name = normalizeText(_teamFilters.name);
  _teamsFilteredList = _teamsForGrid.filter(team => {
    if (_teamFilters.league && _teamFilterValue(team, 'league') !== _teamFilters.league) return false;
    if (_teamFilters.country && _teamFilterValue(team, 'country') !== _teamFilters.country) return false;
    if (!window.LAQPEditedFaces.matches(team.players, _teamFilters.faceEdited)) return false;
    if (_teamFilters.type && _teamFilterValue(team, 'type') !== _teamFilters.type) return false;

    const avg = _teamFilterValue(team, 'avg');
    if (_teamFilters.minAvg && (avg === null || avg < parseInt(_teamFilters.minAvg, 10))) return false;
    if (_teamFilters.maxAvg && (avg === null || avg > parseInt(_teamFilters.maxAvg, 10))) return false;

    const players = _teamFilterValue(team, 'players');
    if (_teamFilters.minPlayers && players < parseInt(_teamFilters.minPlayers, 10)) return false;
    if (_teamFilters.maxPlayers && players > parseInt(_teamFilters.maxPlayers, 10)) return false;

    return true;
  });
  if (name) _teamsFilteredList = window.LAQPDatabaseSearch.rank(_teamsFilteredList, _teamFilters.name, team => team.searchNames);
}

/** Internal: render teams grid without saving nav state. */
function _showTeamsViewInternal() {
  markDirectory('teams');
  _teamsForGrid = DB.teams.slice();
  _applyTeamFilters();
  _teamsGridPage = 1;
  if (_hasActiveTeamFilters()) _teamFiltersOpen = true;

  hideAllViews();
  const view = document.getElementById('teams-grid-view');
  view.classList.add('active');
  view.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">${t('common.teams')}</h1>
        <div class="view-subtitle" id="teams-grid-subtitle">${t('db.teamCount', { count: _teamsFilteredList.length })}</div>
      </div>
    </div>
    ${_buildTeamFiltersPanel()}
    <div class="grid-cards" id="teams-grid-cards"></div>
    <div id="teams-grid-pagination"></div>
    `;

  window.LAQPCountryFilter.mount(view.querySelector('[data-country-filter]'), () => onTeamFilterChange());
  _renderTeamsGridPage();
}

function showTeamsView() {
  saveNavState({ view: 'teams' });
  _showTeamsViewInternal();
}

function _renderTeamsGridPage() {
  const container = document.getElementById('teams-grid-cards');
  const paginationEl = document.getElementById('teams-grid-pagination');
  const subtitle = document.getElementById('teams-grid-subtitle');
  if (!container) return;

  const total = _teamsFilteredList.length;
  const start = (_teamsGridPage - 1) * TEAMS_PAGE_SIZE;
  const pageTeams = _teamsFilteredList.slice(start, start + TEAMS_PAGE_SIZE);

  const cardsHtml = pageTeams.map(renderTeamGridCard).join('');

  container.innerHTML = cardsHtml;

  if (paginationEl) {
    paginationEl.innerHTML = _buildPaginationControls(total, _teamsGridPage, TEAMS_PAGE_SIZE, 'goToTeamsPage');
  }

  if (subtitle) {
    const totalPages = Math.ceil(total / TEAMS_PAGE_SIZE) || 1;
    if (total === _teamsForGrid.length) {
      subtitle.textContent = `${t('db.teamCount', { count: total })} · ${t('common.pageOf', { page: _teamsGridPage, pages: totalPages })}`;
    } else {
      subtitle.textContent = `${t('db.teamsFoundPage', { count: total, page: _teamsGridPage, pages: totalPages })}`;
    }
  }
}

/**
 * Navigate to the given page in the teams grid.
 * @param {number} page             - 1-based target page
 * @param {boolean} [scrollToTop=true]
 */
function goToTeamsPage(page, scrollToTop) {
  const totalPages = Math.ceil(_teamsFilteredList.length / TEAMS_PAGE_SIZE) || 1;
  _teamsGridPage = Math.max(1, Math.min(page, totalPages));
  const query = _teamFilters.name || '';
  saveNavState({ view: 'teams', query, filters: { ..._teamFilters }, page: _teamsGridPage });
  _renderTeamsGridPage();
  if (scrollToTop !== false) {
    const view = document.getElementById('teams-grid-view');
    if (view) view.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function filterTeamsGrid(query) {
  _teamFilters.name = query || '';
  onTeamFilterChange(false);
}

function onTeamFilterChange(saveState = true) {
  if (!document.getElementById('teams-grid-cards')) return;
  _teamFilters.name = document.getElementById('team-flt-name')?.value ?? _teamFilters.name ?? '';
  _teamFilters.league = (document.getElementById('team-flt-league') || {}).value || '';
  _teamFilters.country = (document.getElementById('team-flt-country') || {}).value || '';
  _teamFilters.faceEdited = document.getElementById('team-flt-face-edited')?.value || '';
  _teamFilters.type = (document.getElementById('team-flt-type') || {}).value || '';
  _teamFilters.minAvg = (document.getElementById('team-flt-min-avg') || {}).value || '';
  _teamFilters.maxAvg = (document.getElementById('team-flt-max-avg') || {}).value || '';
  _teamFilters.minPlayers = (document.getElementById('team-flt-min-players') || {}).value || '';
  _teamFilters.maxPlayers = (document.getElementById('team-flt-max-players') || {}).value || '';

  _applyTeamFilters();
  _teamsGridPage = 1;
  if (saveState) saveNavState({ view: 'teams', query: _teamFilters.name, filters: { ..._teamFilters }, page: 1 });
  const summary = document.getElementById('team-active-filters-summary');
  if (summary) summary.outerHTML = _buildTeamActiveFiltersSummary();
  const clearBtn = document.getElementById('btn-clear-team-filters');
  if (clearBtn) clearBtn.disabled = !_hasActiveTeamFilters();
  _renderTeamsGridPage();
}

function resetTeamFilters() {
  Object.keys(_teamFilters).forEach(k => { _teamFilters[k] = ''; });
  ['team-flt-face-edited','team-flt-name','team-flt-league','team-flt-country','team-flt-type',
   'team-flt-min-avg','team-flt-max-avg','team-flt-min-players','team-flt-max-players'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  _teamFiltersOpen = false;
  onTeamFilterChange();
  window.LAQPCountryFilter.sync(document.querySelector('#teams-grid-view [data-country-filter]'));
  const body = document.getElementById('team-filter-body');
  const btn = document.getElementById('btn-toggle-team-filters');
  if (body) body.hidden = true;
  if (btn) btn.textContent = t('filters.show');
}

function toggleTeamFilters() {
  _teamFiltersOpen = !_teamFiltersOpen;
  const body = document.getElementById('team-filter-body');
  const btn = document.getElementById('btn-toggle-team-filters');
  if (body) body.hidden = !_teamFiltersOpen;
  if (btn) btn.textContent = _teamFiltersOpen ? t('filters.hide') : t('filters.show');
}


// ─── Views ────────────────────────────────────────────────────────────────────

function hideAllViews() {
  document.documentElement.classList.add('laqp-hydrated');
  document.querySelectorAll('.js-prerender-fallback').forEach(el => {
    el.hidden = true;
  });
  document.querySelectorAll('#home-view, #players-view, #player-view, #search-view, #leagues-view, #teams-grid-view, #favorites-view').forEach(el => {
    el.classList.remove('active');
  });
  const loadingOverlay = document.getElementById('loading-overlay');
  if (loadingOverlay) {
    loadingOverlay.classList.remove('js-hydration-loader');
    loadingOverlay.style.display = 'none';
  }
}

function hasVisiblePrerenderedContent() {
  return !!document.querySelector(
    '#home-view.active > *, #players-view.active .js-prerender-fallback, #leagues-view.active .js-prerender-fallback, #teams-grid-view.active .js-prerender-fallback'
  );
}

function showLoading(message = t('loading.database')) {
  if (hasVisiblePrerenderedContent() && !document.documentElement.classList.contains('laqp-js')) {
    document.documentElement.classList.add('laqp-hydrating');
    const overlay = document.getElementById('loading-overlay');
    if (overlay) overlay.style.display = 'none';
    return;
  }
  hideAllViews();
  const overlay = document.getElementById('loading-overlay');
  if (overlay) {
    overlay.style.display = 'flex';
    const msg = overlay.querySelector('.loading-message');
    if (msg) msg.textContent = message;
  }
}

function showError(message) {
  const main = document.getElementById('main');
  hideAllViews();
  const div = document.createElement('div');
  div.className = 'error-message';
  div.textContent = message;
  main.appendChild(div);
}

function showHomeLegacy() {
  markDirectory('home');
  hideAllViews();
  document.getElementById('home-view').classList.add('active');

  // Public totals are prerendered by database_statistics.py.
  // Show favorites count
  const favCount = getFavoritesCount();
  const statFav = document.getElementById('stat-favorites');
  if (statFav) statFav.textContent = favCount > 0 ? favCount : '⭐';

  // Populate featured leagues + teams section
  const featuredSection = document.getElementById('home-leagues-section');
  if (!featuredSection) return;
  if (!DB.leagues.length) {
    featuredSection.innerHTML = '';
    return;
  }

  const teamById = {};
  DB.teams.forEach(t => { teamById[t.id] = t; });

  const leaguesHtml = DB.leagues.map(l => {
    const safeName = l.name
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const leagueTeams = l.teamIds.map(id => teamById[id]).filter(Boolean);
    const teamsHtml = leagueTeams.map(t => {
      const safeTName = (t.displayName || '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      return `<a class="home-team-crest" href="${typeof laqpTeamUrl === 'function' ? laqpTeamUrl(t.id, t.slugName) : `team.html?id=${t.id.replace(/"/g, '&quot;')}`}" title="${safeTName}">
        <img src="img/teams/${t.id}.webp"
          loading="lazy"
          onerror="this.onerror=null;this.src='img/teams/default.webp'"
          alt="${safeTName}">
      </a>`;
    }).join('');
    return `<div class="home-league-block">
      <div class="home-league-header" data-league-id="${l.id.replace(/"/g, '&quot;')}">
        <img src="img/leagues/${l.id}.webp"
          loading="lazy"
          onerror="this.onerror=null;this.src='img/leagues/default.webp'"
          alt="${safeName}">
        <span>${safeName}</span>
        <span class="home-league-count">${t('db.teamCount', { count: leagueTeams.length })}</span>
      </div>
      ${teamsHtml ? `<div class="home-team-crests-row">${teamsHtml}</div>` : ''}
    </div>`;
  }).join('');

  featuredSection.innerHTML = `<div class="home-section-title">${t('db.leaguesAndTeams')}</div>
    <div class="home-leagues-blocks">${leaguesHtml}</div>`;

  featuredSection.querySelectorAll('.home-league-header').forEach(header => {
    header.addEventListener('click', () => showLeagueTeamsView(header.dataset.leagueId));
  });
}

function formatDbNumber(value) {
  return Number(value || 0).toLocaleString('es-AR');
}

function setDbText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function getHomePlayers(limit = 5) {
  const teamsInLeaguesSet = _getTeamsInLeagues();
  // One entry per player, preferring the club over the national team (type '2').
  const byPlayer = new Map();
  DB.players
    .filter(player => player && player.ID && player._team && player._team.type !== '1' && teamsInLeaguesSet.has(player._team.id))
    .forEach(player => {
      const old = byPlayer.get(player.ID);
      if (!old || (old._team.type === '2' && player._team.type !== '2')) byPlayer.set(player.ID, player);
    });
  return [...byPlayer.values()]
    .sort((a, b) => (parseInt(b.Overall, 10) || 0) - (parseInt(a.Overall, 10) || 0))
    .slice(0, limit);
}

function renderHomePlayerItem(player) {
  const team = player._team || {};
  const playerId = escapeHtml(player.ID);
  const teamId = escapeHtml(team.id);
  const playerName = escapeHtml(player.Name || t('common.player'));
  const teamName = escapeHtml(team.displayName || t('common.team'));
  const nationality = escapeHtml(nationalityName(player.Nationality));
  const position = escapeHtml(translatePosition(player.Position) || player.Position || '-');
  const ovr = player.Overall || '-';
  const ovrColor = statColor(ovr);

  return `
    <button type="button" class="db-player-item" onclick="selectPlayer('${playerId}', '${teamId}')">
      <img class="db-player-face"
        src="${LAQPMinifaces.sourceFor(playerId)}" data-player-id="${playerId}"
        loading="lazy"
        onerror="handleMinifaceError(this,'${playerId}')"
        alt="${playerName}">
      <span class="db-player-main">
        <strong>${playerName}</strong>
        <small>
          <img src="${flagSrc(player.Nationality)}" loading="lazy" onerror="this.onerror=null;this.src='img/flags/default.webp'" alt="">
          ${nationality}
        </small>
      </span>
      <span class="db-player-pos" style="${positionBadgeStyle(player.Position)}">${position}</span>
      <span class="db-player-ovr" style="background:${ovrColor};color:${statTextColor(ovrColor)}">${escapeHtml(ovr)}</span>
      <span class="db-player-team" title="${teamName}">
        <img src="img/teams/${teamId}.webp" loading="lazy" onerror="this.onerror=null;this.src='img/teams/default.webp'" alt="${teamName}">
      </span>
    </button>`;
}

function getFeaturedTeams(limit = 5) {
  const teamsInLeaguesSet = _getTeamsInLeagues();
  return DB.teams
    .filter(team => team && teamsInLeaguesSet.has(team.id))
    .slice()
    .sort((a, b) => (teamAvgOvr(b) || 0) - (teamAvgOvr(a) || 0))
    .slice(0, limit);
}

function renderHomeTeamItem(team) {
  const teamId = escapeHtml(team.id);
  const teamName = escapeHtml(team.displayName);
  const league = _getLeagueForTeam(team.id);
  const leagueName = league ? escapeHtml(league.name) : t('common.noLeague');
  const avg = teamAvgOvr(team);
  const avgHtml = avg !== null ? `<span>${avg}</span>` : '';

  return `
    <button type="button" class="db-feature-team" onclick="selectTeam('${teamId}')">
      ${avgHtml}
      <img src="img/teams/${teamId}.webp"
        loading="lazy"
        onerror="this.onerror=null;this.src='img/teams/default.webp'"
        alt="${teamName}">
      <strong>${teamName}</strong>
      <small>${leagueName}</small>
    </button>`;
}

function renderHomeLeagueItem(league) {
  const leagueId = escapeHtml(league.id);
  const leagueName = escapeHtml(league.name);
  const teamCount = (league.teamIds || []).length;
  return `
    <button type="button" class="db-side-league" onclick="showLeagueTeamsView('${leagueId}')">
      <img src="img/leagues/${leagueId}.webp"
        loading="lazy"
        onerror="this.onerror=null;this.src='img/leagues/default.webp'"
        alt="${leagueName}">
      <span>
        <strong>${leagueName}</strong>
        <small>${t('db.teamCount', { count: teamCount })}</small>
      </span>
    </button>`;
}

function getHomeFavoritePlayers(limit = 6) {
  return getFavorites()
    .map(fav => DB.playersByKey[getPlayerKey(fav.teamId, fav.playerId)])
    .filter(Boolean)
    .slice(-limit)
    .reverse();
}

function renderHomeFavoriteItem(player) {
  const team = player._team || {};
  const playerId = escapeHtml(player.ID);
  const teamId = escapeHtml(team.id);
  const playerName = escapeHtml(player.Name || t('common.player'));
  const teamName = escapeHtml(team.displayName || t('common.team'));
  const position = escapeHtml(translatePosition(player.Position) || player.Position || '-');
  const ovr = player.Overall || '-';
  const ovrColor = statColor(ovr);

  return `
    <button type="button" class="db-favorite-player" onclick="selectPlayer('${playerId}', '${teamId}')">
      <img class="db-favorite-face"
        src="${LAQPMinifaces.sourceFor(playerId)}" data-player-id="${playerId}"
        loading="lazy"
        onerror="handleMinifaceError(this,'${playerId}')"
        alt="${playerName}">
      <span>
        <strong>${playerName}</strong>
        <small>${position} - ${teamName}</small>
      </span>
      <b style="background:${ovrColor};color:${statTextColor(ovrColor)}">${escapeHtml(ovr)}</b>
    </button>`;
}

function renderHomeFavoritesPanel() {
  const container = document.getElementById('db-favorite-players');
  if (!container) return;
  const favorites = getHomeFavoritePlayers();
  if (!favorites.length) {
    container.innerHTML = `
      <div class="db-favorites-empty">
        <strong>${t('db.noFavoritesTitle')}</strong>
        <span>${t('db.noFavoritesText')}</span>
      </div>`;
    return;
  }
  container.innerHTML = favorites.map(renderHomeFavoriteItem).join('');
}

function runHomeDatabaseSearch(value) {
  const query = String(value || '').trim();
  if (!query) return;
  const headerSearch = document.getElementById('search-input');
  if (headerSearch) headerSearch.value = query;
  runGeneralSearch(query);
}

function showHome() {
  markDirectory('home');
  hideAllViews();
  const homeView = document.getElementById('home-view');
  if (!homeView) return;
  if (!homeView.children.length) {
    window.location.href = typeof laqpPageUrl === 'function' ? laqpPageUrl('/spider-patch-db/') : '/spider-patch-db/';
    return;
  }
  homeView.classList.add('active');
  // Keep the official totals generated alongside the homepage.
  const favCount = getFavoritesCount();
  setDbText('stat-favorites', formatDbNumber(favCount));

  const homePlayers = getHomePlayers(DB.players.length);
  setupHomeSuggestions(homeView);
  const cards = document.getElementById('sp-faces-list');
  if (cards) {
    const picks = homePlayers.filter(window.LAQPEditedFaces.isEdited).slice(0, 6);
    cards.parentElement.hidden = !picks.length;
    cards.innerHTML = picks.map(p => {
      const team = p._team;
      return `<a href="${escapeHtml(laqpPlayerUrl(p.ID,team.id,p.Name))}">
        <img class="sp-portrait" src="${LAQPMinifaces.sourceFor(p.ID)}" data-player-id="${p.ID}" alt="" onerror="handleMinifaceError(this,'${p.ID}')">
        <strong>${escapeHtml(p.Name)}</strong>
        <small><img src="img/teams/${team.id}.webp" alt="" width="22" height="22" onerror="this.onerror=null;this.src='img/teams/default.webp'">${escapeHtml(team.displayName)}</small></a>`;
    }).join('');
    document.getElementById('sp-all-faces').onclick = () => {
      Object.keys(_advFilters).forEach(k => { _advFilters[k] = ''; });
      _advFilters.faceEdited = 'yes';
      showAllPlayers(true);
    };
  }
  const latestPlayers = document.getElementById('db-latest-players');
  if (latestPlayers) latestPlayers.innerHTML = homePlayers.slice(0,5).map(renderHomePlayerItem).join('');

  const featuredTeams = document.getElementById('db-featured-teams');
  if (featuredTeams) featuredTeams.innerHTML = getFeaturedTeams().map(renderHomeTeamItem).join('');

  const featuredLeagues = document.getElementById('db-featured-leagues');
  if (featuredLeagues) featuredLeagues.innerHTML = DB.leagues.slice(0, 7).map(renderHomeLeagueItem).join('');

  renderHomeFavoritesPanel();
}

function goHome() {
  if (DB.loaded) showDatabaseHome();
}

function showDatabaseHome() {
  saveNavState({ view: 'home' });
  showHome();
}

function showAllPlayersAndFocusSearch() {
  showAllPlayers(true);
  requestAnimationFrame(() => {
    const input = document.getElementById('flt-name');
    if (input) input.focus();
  });
}

// ─── All-players default view (pagination) ───────────────────────────────────

const PLAYERS_PAGE_SIZE = 60;

// State for the paginated all-players view
let _allPlayersList = [];      // sorted, filtered, deduplicated player array
let _allPlayersPage = 1;       // current page (1-based)
let _showSpecialPlayers = false; // whether to include type-1 (special) team players
let _playerSort = { key: null, dir: null };
let _playerFiltersOpen = false;

// Advanced filter state
const _advFilters = {
  name: '',
  position: '',
  role: '',
  nationality: '',
  league: '',
  club: '',
  minAge: '',
  maxAge: '',
  minHeight: '',
  maxHeight: '',
  minWeight: '',
  maxWeight: '',
  foot: '',
  minOvr: '',
  maxOvr: '',
  hasFaceScan: '',
  faceEdited: '',
  playingStyle: '',
  minSpeed: '',
  maxSpeed: '',
  minShooting: '',
  maxShooting: '',
  minPassing: '',
  maxPassing: '',
  minDribbling: '',
  maxDribbling: '',
  minDefense: '',
  maxDefense: '',
  minPhysical: '',
  maxPhysical: '',
  minStamina: '',
  maxStamina: '',
  skills: '',
  comStyle: '',
};

// Playing role → position group for filter
const ROLE_POSITIONS = {
  'GK':  ['GK'],
  'DEF': ['CB', 'LB', 'RB', 'LWB', 'RWB'],
  'MID': ['DMF', 'CMF', 'LMF', 'RMF', 'AMF'],
  'FWD': ['LWF', 'RWF', 'SS', 'CF'],
};

function _selectedSkillCodes(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  return String(value || '').split(',').map(v => v.trim()).filter(Boolean);
}

STAT_FILTERS.forEach(stat => {
  _advFilters[stat.minKey] = '';
  _advFilters[stat.maxKey] = '';
});

const BASIC_FILTER_KEYS = new Set(['name', 'club', 'league', 'nationality', 'position', 'minOvr', 'maxOvr', 'faceEdited']);
let _advancedFiltersOpen = false;

function _hasActiveBasicFilters() {
  return Array.from(BASIC_FILTER_KEYS).some(key => _advFilters[key] !== '');
}

function _hasActiveAdvancedFilters() {
  return Object.entries(_advFilters).some(([key, value]) => value !== '' && !BASIC_FILTER_KEYS.has(key));
}

function _hasActiveFilters() {
  return Object.values(_advFilters).some(value => value !== '');
}

function _defaultPlayerSort(list) {
  list.sort((a, b) => (parseInt(b.Overall, 10) || 0) - (parseInt(a.Overall, 10) || 0));
}

function _sortValueForPlayer(player, key) {
  if (key === 'name') return normalizeText(player.Name);
  if (key === 'team') return normalizeText((player._team || {}).displayName);
  if (key === 'nationality') return nationalityName(player.Nationality);
  if (key === 'position') return player.Position || '';
  if (key === 'ovr') return parseInt(player.Overall, 10) || 0;
  if (key === 'age') return parseInt(player.Age, 10) || 0;
  if (key === 'rit') return computeRadarAttributes(player).RIT;
  if (key === 'dri') return computeRadarAttributes(player).DRI;
  if (key === 'tir') return computeRadarAttributes(player).TIR;
  if (key === 'pas') return computeRadarAttributes(player).PAS;
  if (key === 'fis') return computeRadarAttributes(player).FIS;
  if (key === 'def') return computeRadarAttributes(player).DEF;
  return player[key] || '';
}

function _applyPlayerSort(list) {
  if (!_playerSort.key || !_playerSort.dir) {
    _defaultPlayerSort(list);
    return;
  }
  const key = _playerSort.key;
  const dir = _playerSort.dir === 'asc' ? 1 : -1;
  list.sort((a, b) => {
    const va = _sortValueForPlayer(a, key);
    const vb = _sortValueForPlayer(b, key);
    if (typeof va === 'number' || typeof vb === 'number') return ((va || 0) - (vb || 0)) * dir;
    return String(va).localeCompare(String(vb), 'es', { sensitivity: 'base' }) * dir;
  });
}

/** Returns the set of team IDs that are assigned to at least one league. */
function _getTeamsInLeagues() {
  const s = new Set();
  if (DB.leagues) DB.leagues.forEach(l => l.teamIds.forEach(id => s.add(id)));
  return s;
}

/**
 * Build (or rebuild) the sorted, deduplicated players array with active filters.
 * Players who appear in both a club team and a national team are shown only
 * under their club team (national team duplicate entries are skipped).
 */
function _prepareAllPlayersList() {
  // Collect all player IDs that have a club/special team entry
  const clubPlayerIds = new Set(
    DB.players.filter(p => p._team.type !== '2').map(p => p.ID)
  );

  const seen = new Set();
  let unique = DB.players.filter(p => {
    // Skip national team entry if the same player also has a club entry
    if (p._team.type === '2' && clubPlayerIds.has(p.ID)) return false;
    if (seen.has(p.ID)) return false;
    seen.add(p.ID);
    return true;
  });

  // Hide type-1 (special) team players unless the toggle is active
  if (!_showSpecialPlayers) {
    unique = unique.filter(p => p._team.type !== '1');
  }

  // Apply advanced filters
  const f = _advFilters;

  if (f.name) {
    unique = window.LAQPDatabaseSearch.rank(unique, f.name, p => p.Name);
  }
  if (f.position) {
    unique = unique.filter(p => p.Position === f.position);
  }
  if (f.role) {
    const rolePosSet = new Set(ROLE_POSITIONS[f.role] || []);
    unique = unique.filter(p => rolePosSet.has(p.Position));
  }
  if (f.nationality) {
    unique = unique.filter(p => (p.Nationality || '') === f.nationality);
  }
  if (f.club) {
    unique = unique.filter(p => p._team.id === f.club);
  }
  if (f.minAge !== '') {
    const min = parseInt(f.minAge, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p['Age'], 10) || 0) >= min);
  }
  if (f.maxAge !== '') {
    const max = parseInt(f.maxAge, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p['Age'], 10) || 0) <= max);
  }
  if (f.minHeight !== '') {
    const min = parseInt(f.minHeight, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p['Height'], 10) || 0) >= min);
  }
  if (f.maxHeight !== '') {
    const max = parseInt(f.maxHeight, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p['Height'], 10) || 0) <= max);
  }
  if (f.minWeight !== '') {
    const min = parseInt(f.minWeight, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p['Weight'], 10) || 0) >= min);
  }
  if (f.maxWeight !== '') {
    const max = parseInt(f.maxWeight, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p['Weight'], 10) || 0) <= max);
  }
  if (f.foot) {
    // Foot column: 'True' = left foot, 'False' = right foot
    if (f.foot === 'left')  unique = unique.filter(p => p['Foot'] === 'True');
    if (f.foot === 'right') unique = unique.filter(p => p['Foot'] === 'False');
  }
  if (f.minOvr !== '') {
    const min = parseInt(f.minOvr, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p.Overall, 10) || 0) >= min);
  }
  if (f.maxOvr !== '') {
    const max = parseInt(f.maxOvr, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p.Overall, 10) || 0) <= max);
  }
  if (f.hasFaceScan !== '') {
    unique = unique.filter(p => {
      const app = DB.appearanceMap ? DB.appearanceMap[p.ID] : null;
      const idFace = app ? (app['Id_Face'] || '0') : '0';
      const hasScan = idFace !== '0' && idFace !== '';
      return f.hasFaceScan === 'yes' ? hasScan : !hasScan;
    });
  }

  if (f.faceEdited) unique = unique.filter(p => window.LAQPEditedFaces.matches([p], f.faceEdited));

  // League filter
  if (f.league) {
    const leagueTeamIds = new Set();
    const league = DB.leagues ? DB.leagues.find(l => l.id === f.league) : null;
    if (league) league.teamIds.forEach(id => leagueTeamIds.add(id));
    unique = unique.filter(p => leagueTeamIds.has(p._team.id));
  }
  // Playing style filter
  if (f.playingStyle) {
    unique = unique.filter(p => (p['PlayingStyle'] || '') === f.playingStyle);
  }
  // Speed filter
  if (f.minSpeed !== '') {
    const min = parseInt(f.minSpeed, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p['Speed'], 10) || 0) >= min);
  }
  if (f.maxSpeed !== '') {
    const max = parseInt(f.maxSpeed, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p['Speed'], 10) || 0) <= max);
  }
  // Shooting filter (Finishing)
  if (f.minShooting !== '') {
    const min = parseInt(f.minShooting, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p['Finishing'], 10) || 0) >= min);
  }
  if (f.maxShooting !== '') {
    const max = parseInt(f.maxShooting, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p['Finishing'], 10) || 0) <= max);
  }
  // Passing filter (Low Pass)
  if (f.minPassing !== '') {
    const min = parseInt(f.minPassing, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p['Low Pass'], 10) || 0) >= min);
  }
  if (f.maxPassing !== '') {
    const max = parseInt(f.maxPassing, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p['Low Pass'], 10) || 0) <= max);
  }
  if (f.minDribbling !== '') {
    const min = parseInt(f.minDribbling, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p['Dribbling'], 10) || 0) >= min);
  }
  if (f.maxDribbling !== '') {
    const max = parseInt(f.maxDribbling, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p['Dribbling'], 10) || 0) <= max);
  }
  if (f.minDefense !== '') {
    const min = parseInt(f.minDefense, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p['Defensive Prowess'], 10) || 0) >= min);
  }
  if (f.maxDefense !== '') {
    const max = parseInt(f.maxDefense, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p['Defensive Prowess'], 10) || 0) <= max);
  }
  if (f.minPhysical !== '') {
    const min = parseInt(f.minPhysical, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p['Physical Contact'], 10) || 0) >= min);
  }
  if (f.maxPhysical !== '') {
    const max = parseInt(f.maxPhysical, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p['Physical Contact'], 10) || 0) <= max);
  }
  if (f.minStamina !== '') {
    const min = parseInt(f.minStamina, 10);
    if (!isNaN(min)) unique = unique.filter(p => (parseInt(p['Stamina'], 10) || 0) >= min);
  }
  if (f.maxStamina !== '') {
    const max = parseInt(f.maxStamina, 10);
    if (!isNaN(max)) unique = unique.filter(p => (parseInt(p['Stamina'], 10) || 0) <= max);
  }
  STAT_FILTERS.forEach(stat => {
    const minValue = f[stat.minKey];
    const maxValue = f[stat.maxKey];
    if (minValue !== '') {
      const min = parseInt(minValue, 10);
      if (!isNaN(min)) unique = unique.filter(p => (parseInt(p[stat.csvCol], 10) || 0) >= min);
    }
    if (maxValue !== '') {
      const max = parseInt(maxValue, 10);
      if (!isNaN(max)) unique = unique.filter(p => (parseInt(p[stat.csvCol], 10) || 0) <= max);
    }
  });
  // Skill filter: selected players must have every selected skill.
  const selectedSkills = _selectedSkillCodes(f.skills);
  if (selectedSkills.length) {
    unique = unique.filter(p => selectedSkills.every(skill => p[skill] === 'True'));
  }
  // COM style filter
  if (f.comStyle) {
    unique = unique.filter(p => p[f.comStyle] === 'True');
  }

  if (!f.name || (_playerSort.key && _playerSort.dir)) _applyPlayerSort(unique);
  _allPlayersList = unique;
}

/**
 * Build pagination controls HTML.
 * @param {number} total      - total number of items
 * @param {number} currentPage - 1-based current page
 * @param {number} pageSize   - items per page
 * @param {string} onPageFn   - name of the JS function to call with a page number
 */
function _buildPaginationControls(total, currentPage, pageSize, onPageFn) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1) return '';

  const WINDOW = 2;
  const pages = [];

  pages.push(1);
  if (currentPage - WINDOW > 2) pages.push('…');
  for (let p = Math.max(2, currentPage - WINDOW); p <= Math.min(totalPages - 1, currentPage + WINDOW); p++) {
    pages.push(p);
  }
  if (currentPage + WINDOW < totalPages - 1) pages.push('…');
  if (totalPages > 1) pages.push(totalPages);

  const pageButtons = pages.map(p => {
    if (p === '…') return `<span class="page-ellipsis">…</span>`;
    return `<button class="page-btn${p === currentPage ? ' active' : ''}" onclick="${onPageFn}(${p})" ${p === currentPage ? 'disabled' : ''}>${p}</button>`;
  }).join('');

  return `
    <div class="pagination">
      <button class="page-btn page-nav" onclick="${onPageFn}(${currentPage - 1})" ${currentPage === 1 ? 'disabled' : ''}>‹ Anterior</button>
      <div class="page-numbers">${pageButtons}</div>
      <button class="page-btn page-nav" onclick="${onPageFn}(${currentPage + 1})" ${currentPage === totalPages ? 'disabled' : ''}>Siguiente ›</button>
    </div>`;
}

/**
 * Render the current page of all-players into the table body and update
 * the pagination controls and subtitle.
 */
function _renderPlayersPage() {
  const tbody = document.getElementById('all-players-tbody');
  const paginationEl = document.getElementById('all-players-pagination');
  if (!tbody) return;

  const total = _allPlayersList.length;
  const start = (_allPlayersPage - 1) * PLAYERS_PAGE_SIZE;
  const pagePlayers = _allPlayersList.slice(start, start + PLAYERS_PAGE_SIZE);

  const table = tbody.closest('table');
  if (table) {
    const oldHead = table.querySelector('thead');
    if (oldHead) oldHead.outerHTML = _buildPlayerTableHead();
  }
  tbody.innerHTML = pagePlayers.map(p => renderPlayerRow(p, p._team)).join('');

  if (paginationEl) {
    paginationEl.innerHTML = _buildPaginationControls(total, _allPlayersPage, PLAYERS_PAGE_SIZE, 'goToPlayersPage');
  }

  const subtitle = document.getElementById('all-players-subtitle');
  if (subtitle) {
    const totalPages = Math.ceil(total / PLAYERS_PAGE_SIZE) || 1;
    subtitle.textContent = t('db.playersPage', { count: total, page: _allPlayersPage, pages: totalPages });
  }
  _syncMobilePlayerSortControls();
}

function sortPlayersBy(key) {
  if (_playerSort.key !== key) {
    _playerSort = { key, dir: (key === 'name' || key === 'team' || key === 'nationality' || key === 'position') ? 'asc' : 'desc' };
  } else if (_playerSort.dir === 'desc') {
    _playerSort.dir = 'asc';
  } else if (_playerSort.dir === 'asc') {
    _playerSort = { key: null, dir: null };
  } else {
    _playerSort.dir = 'desc';
  }
  _prepareAllPlayersList();
  _allPlayersPage = 1;
  _renderPlayersPage();
}

function setMobilePlayerSort(key) {
  if (!key) {
    _playerSort = { key: null, dir: null };
  } else {
    _playerSort = {
      key,
      dir: (key === 'name' || key === 'team' || key === 'nationality' || key === 'position') ? 'asc' : 'desc',
    };
  }
  _prepareAllPlayersList();
  _allPlayersPage = 1;
  _renderPlayersPage();
}

function toggleMobilePlayerSortDir() {
  if (!_playerSort.key) return;
  _playerSort.dir = _playerSort.dir === 'asc' ? 'desc' : 'asc';
  _prepareAllPlayersList();
  _allPlayersPage = 1;
  _renderPlayersPage();
}

function resetMobilePlayerSort() {
  _playerSort = { key: null, dir: null };
  _prepareAllPlayersList();
  _allPlayersPage = 1;
  _renderPlayersPage();
}

function _syncMobilePlayerSortControls() {
  const select = document.getElementById('mobile-player-sort-key');
  const dirBtn = document.getElementById('mobile-player-sort-dir');
  if (select) select.value = _playerSort.key || '';
  if (dirBtn) {
    dirBtn.textContent = _playerSort.dir === 'asc' ? t('sort.directionAsc') : t('sort.directionDesc');
    dirBtn.disabled = !_playerSort.key;
  }
}

function _sortClass(key) {
  return _playerSort.key === key && _playerSort.dir ? ` sort-${_playerSort.dir}` : '';
}

function _sortIcon(key) {
  if (_playerSort.key !== key || !_playerSort.dir) return '↕';
  return _playerSort.dir === 'asc' ? '▲' : '▼';
}

function _buildPlayerTableHead() {
  const th = (key, label, extra = '') =>
    `<th class="sortable${_sortClass(key)} ${extra}" onclick="sortPlayersBy('${key}')">${label}<span class="sort-icon">${_sortIcon(key)}</span></th>`;
  return `
    <thead>
      <tr>
        <th></th><th class="desktop-stat"></th>${th('name', t('common.name'))}${th('nationality', t('common.nationalityShort'))}${th('position', t('common.positionShort'))}
        ${th('team', t('common.teams'), 'mobile-team-col')}${th('ovr', 'OVR')}${th('rit', i18nLookup('radar', 'RIT', 'RIT'), 'desktop-stat')}${th('dri', i18nLookup('radar', 'DRI', 'DRI'), 'desktop-stat')}${th('tir', i18nLookup('radar', 'TIR', 'TIR'), 'desktop-stat')}${th('pas', i18nLookup('radar', 'PAS', 'PAS'), 'desktop-stat')}${th('fis', i18nLookup('radar', 'FIS', 'FIS'), 'desktop-stat')}${th('def', i18nLookup('radar', 'DEF', 'DEF'), 'desktop-stat')}
        <th class="fav-col"></th>
      </tr>
    </thead>`;
}

function applyQuickPlayerFilter(type, value) {
  if (!value) return;
  if (type === 'position') _advFilters.position = value;
  if (type === 'nationality') _advFilters.nationality = value;
  if (type === 'club') _advFilters.club = value;
  _playerFiltersOpen = true;
  _showAllPlayersInternal(true);
  saveNavState({ view: 'players', filters: { ..._advFilters }, specialPlayers: _showSpecialPlayers, page: 1 });
}

/**
 * Navigate to the given page in the all-players view.
 * @param {number} page         - 1-based target page
 * @param {boolean} [scrollToTop=true]
 */
function goToPlayersPage(page, scrollToTop) {
  const totalPages = Math.ceil(_allPlayersList.length / PLAYERS_PAGE_SIZE) || 1;
  _allPlayersPage = Math.max(1, Math.min(page, totalPages));
  saveNavState({ view: 'players', filters: { ..._advFilters }, specialPlayers: _showSpecialPlayers, page: _allPlayersPage });
  _renderPlayersPage();
  if (scrollToTop !== false) {
    const view = document.getElementById('players-view');
    if (view) view.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function _buildRangeFilter(label, minId, maxId, min, max, minValue, maxValue) {
  return `
    <div class="adv-filter-group adv-filter-range">
      <label>${label}</label>
      <div class="range-inputs">
        <input type="number" id="${minId}" placeholder="Min" min="${min}" max="${max}" value="${minValue || ''}" oninput="onAdvFilterChange()">
        <span>-</span>
        <input type="number" id="${maxId}" placeholder="Max" min="${min}" max="${max}" value="${maxValue || ''}" oninput="onAdvFilterChange()">
      </div>
    </div>`;
}

function _buildActiveFiltersSummary() {
  const items = [];
  const f = _advFilters;
  const add = (label, value) => {
    if (value !== undefined && value !== null && value !== '') items.push(`${label}: ${value}`);
  };

  add(t('common.name'), f.name);
  add(t('common.club'), f.club ? (DB.teams.find(t => t.id === f.club) || {}).displayName : '');
  add(t('common.league'), f.league ? (DB.leagues.find(l => l.id === f.league) || {}).name : '');
  add(t('common.nationality'), f.nationality ? nationalityName(f.nationality) : '');
  add(t('common.position'), f.position ? translatePosition(f.position) : '');
  if (f.minOvr || f.maxOvr) add(t('common.overall'), `${f.minOvr || '0'}-${f.maxOvr || '109'}`);
  if (f.role) add(t('filters.role'), f.role);
  if (f.playingStyle) add(t('filters.playingStyle'), playingStyleLabel(f.playingStyle));
  if (f.comStyle) add('COM', (comStyleLabels().find(([key]) => key === f.comStyle) || [null, f.comStyle])[1]);
  if (f.foot) add(t('common.foot'), f.foot === 'left' ? t('filters.left') : t('filters.right'));
  if (f.faceEdited) add(t('filters.faceEdited'), f.faceEdited === 'yes' ? t('common.yes') : t('common.no'));
  if (f.hasFaceScan) add(t('filters.faceScan'), f.hasFaceScan === 'yes' ? t('common.yes') : t('common.no'));
  if (f.minAge || f.maxAge) add(t('common.age'), `${f.minAge || '15'}-${f.maxAge || '50'}`);
  if (f.minHeight || f.maxHeight) add(t('common.height'), `${f.minHeight || '150'}-${f.maxHeight || '220'}`);
  if (f.minWeight || f.maxWeight) add(t('common.weight'), `${f.minWeight || '50'}-${f.maxWeight || '120'}`);

  STAT_FILTERS.forEach(stat => {
    if (f[stat.minKey] || f[stat.maxKey]) {
      add(stat.label, `${f[stat.minKey] || stat.min}-${f[stat.maxKey] || stat.max}`);
    }
  });

  const selectedSkills = _selectedSkillCodes(f.skills)
    .map(code => (playerSkillLabels().find(([key]) => key === code) || [null, code])[1]);
  if (selectedSkills.length) add(t('filters.skills'), selectedSkills.join(', '));

  if (!items.length) {
    return `<div class="active-filters active-filters-empty" id="active-filters-summary">${t('common.noActiveFilters')}</div>`;
  }

  return `
    <div class="active-filters" id="active-filters-summary">
      <span class="active-filters-label">${t('common.activeFilters')}</span>
      <div class="active-filter-tags">
        ${items.map(item => `<span class="active-filter-tag">${escapeHtml(item)}</span>`).join('')}
      </div>
    </div>`;
}

function _buildFilterPanel() {
  const clubPlayerIds = new Set(DB.players.filter(p => p._team.type !== '2').map(p => p.ID));
  const seen = new Set();
  const basePlayers = DB.players.filter(p => {
    if (p._team.type === '2' && clubPlayerIds.has(p.ID)) return false;
    if (seen.has(p.ID)) return false;
    seen.add(p.ID);
    return true;
  });

  const nationalities = [...new Set(basePlayers.map(p => p.Nationality || '').filter(Boolean))];
  const clubTeams = DB.teams
    .filter(t => t.type !== '2' && t.players.length > 0)
    .sort((a, b) => a.displayName.localeCompare(b.displayName, getCurrentLanguage()));

  const f = _advFilters;
  const clubOptions = clubTeams.map(t =>
    `<option value="${t.id}"${f.club === t.id ? ' selected' : ''}>${escapeHtml(t.displayName)}</option>`
  ).join('');
  const leagueOptions = DB.leagues
    .filter(l => l.name && l.id !== '9001' && l.id !== '9002')
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map(l => `<option value="${l.id}"${f.league === l.id ? ' selected' : ''}>${escapeHtml(l.name)}</option>`)
    .join('');
  const posOptions = PES_POSITIONS.map(p =>
    `<option value="${p}"${f.position === p ? ' selected' : ''}>${translatePosition(p)} (${p})</option>`
  ).join('');

  const selectedSkills = new Set(_selectedSkillCodes(f.skills));
  const skillOptions = playerSkillLabels().map(([key, label]) => `
    <label class="skill-check${selectedSkills.has(key) ? ' is-selected' : ''}">
      <input type="checkbox" value="${key}"${selectedSkills.has(key) ? ' checked' : ''} onchange="onAdvFilterChange()">
      <span>${escapeHtml(label)}</span>
    </label>`).join('');

  const statFiltersHtml = STAT_FILTERS.map(stat =>
    _buildRangeFilter(escapeHtml(stat.label), `flt-${stat.minKey}`, `flt-${stat.maxKey}`, stat.min, stat.max, f[stat.minKey], f[stat.maxKey])
  ).join('');

  const advancedOpen = _advancedFiltersOpen || _hasActiveAdvancedFilters();
  const advancedToggleLabel = advancedOpen ? t('filters.hideAdvanced') : t('filters.showAdvanced');
  const panelOpen = _playerFiltersOpen || _hasActiveFilters();

  return `
    <div class="adv-filter-panel" id="adv-filter-panel">
      <div class="db-context-search"><label for="flt-name">${t('db.searchPlayers')}</label><input type="search" id="flt-name" placeholder="${escapeHtml(t('search.players'))}" value="${escapeHtml(f.name)}" oninput="onAdvFilterChange()" autocomplete="off"></div>
      <div class="filter-panel-head">
        <div>
          <div class="filter-panel-title">${t('filters.playerTitle')}</div>
          <div class="filter-panel-subtitle">${t('filters.playerSubtitle')}</div>
        </div>
        <div class="filter-panel-actions">
          <button type="button" class="advanced-filter-toggle" id="btn-toggle-player-filters" onclick="togglePlayerFilters()">${panelOpen ? t('filters.hide') : t('filters.show')}</button>
          <button type="button" class="adv-filter-reset" id="btn-clear-filters" onclick="resetAdvancedFilters()" ${_hasActiveFilters() ? '' : 'disabled'}>${t('common.cleanFilters')}</button>
        </div>
      </div>

      ${_buildActiveFiltersSummary()}

      <div id="player-filter-body" ${panelOpen ? '' : 'hidden'}>
      <section class="filter-section filter-section-basic">
        <div class="filter-section-title">${t('filters.basic')}</div>
        <div class="adv-filter-grid basic-filter-grid">

${faceFilterSelect('flt-face-edited', f.faceEdited, 'onAdvFilterChange()')}
          <div class="adv-filter-group">
            <label>${t('common.club')}</label>
            <select id="flt-club" onchange="onAdvFilterChange()">
              <option value="">${t('common.allMasc')}</option>
              ${clubOptions}
            </select>
          </div>
          <div class="adv-filter-group">
            <label>${t('common.league')}</label>
            <select id="flt-league" onchange="onAdvFilterChange()">
              <option value="">${t('common.allFem')}</option>
              ${leagueOptions}
            </select>
          </div>
          ${window.LAQPCountryFilter.render({ ids: nationalities, selected: f.nationality, nameFor: nationalityName, locale: getCurrentLanguage(), inputId: 'flt-nationality', label: t('common.nationality'), allLabel: t('common.allFem') })}
          <div class="adv-filter-group">
            <label>${t('common.position')}</label>
            <select id="flt-position" onchange="onAdvFilterChange()">
              <option value="">${t('common.allFem')}</option>
              ${posOptions}
            </select>
          </div>
          ${_buildRangeFilter(t('common.overall'), 'flt-min-ovr', 'flt-max-ovr', 0, 109, f.minOvr, f.maxOvr)}
        </div>
      </section>

      <div class="advanced-filter-toggle-row">
        <button type="button" id="btn-toggle-advanced-filters" class="advanced-filter-toggle" onclick="toggleAdvancedFilters()">
          ${advancedToggleLabel}
        </button>
      </div>

      <div id="advanced-filter-section" class="advanced-filter-section${advancedOpen ? ' is-open' : ''}" ${advancedOpen ? '' : 'hidden'}>
        <section class="filter-section">
          <div class="filter-section-title">${t('filters.advancedData')}</div>
          <div class="adv-filter-grid">
            <div class="adv-filter-group">
              <label>${t('filters.role')}</label>
              <select id="flt-role" onchange="onAdvFilterChange()">
                <option value="">${t('common.allMasc')}</option>
                <option value="GK"${f.role === 'GK' ? ' selected' : ''}>${t('filters.goalkeeper')}</option>
                <option value="DEF"${f.role === 'DEF' ? ' selected' : ''}>${t('filters.defender')}</option>
                <option value="MID"${f.role === 'MID' ? ' selected' : ''}>${t('filters.midfielder')}</option>
                <option value="FWD"${f.role === 'FWD' ? ' selected' : ''}>${t('filters.forward')}</option>
              </select>
            </div>
            <div class="adv-filter-group">
              <label>${t('filters.playingStyle')}</label>
              <select id="flt-playing-style" onchange="onAdvFilterChange()">
                <option value="">${t('common.allMasc')}</option>
                ${Object.keys(PLAYING_STYLE_LABELS).map(k => `<option value="${k}"${f.playingStyle === k ? ' selected' : ''}>${escapeHtml(playingStyleLabel(k))}</option>`).join('')}
              </select>
            </div>
            <div class="adv-filter-group">
              <label>${t('filters.comStyle')}</label>
              <select id="flt-com-style" onchange="onAdvFilterChange()">
                <option value="">${t('common.any')}</option>
                ${comStyleLabels().map(([k,v]) => `<option value="${k}"${f.comStyle === k ? ' selected' : ''}>${escapeHtml(v)}</option>`).join('')}
              </select>
            </div>
            <div class="adv-filter-group">
              <label>${t('filters.dominantFoot')}</label>
              <select id="flt-foot" onchange="onAdvFilterChange()">
                <option value="">${t('common.any')}</option>
                <option value="right"${f.foot === 'right' ? ' selected' : ''}>${t('filters.right')}</option>
                <option value="left"${f.foot === 'left' ? ' selected' : ''}>${t('filters.left')}</option>
              </select>
            </div>
            <div class="adv-filter-group">
              <label>${t('filters.faceScan')}</label>
              <select id="flt-facescan" onchange="onAdvFilterChange()">
                <option value="">${t('common.allMasc')}</option>
                <option value="yes"${f.hasFaceScan === 'yes' ? ' selected' : ''}>${t('common.yes')}</option>
                <option value="no"${f.hasFaceScan === 'no' ? ' selected' : ''}>${t('common.no')}</option>
              </select>
            </div>
            ${_buildRangeFilter(t('common.age'), 'flt-min-age', 'flt-max-age', 15, 50, f.minAge, f.maxAge)}
            ${_buildRangeFilter(t('common.height'), 'flt-min-height', 'flt-max-height', 150, 220, f.minHeight, f.maxHeight)}
            ${_buildRangeFilter(t('common.weight'), 'flt-min-weight', 'flt-max-weight', 50, 120, f.minWeight, f.maxWeight)}
          </div>
        </section>

        <section class="filter-section">
          <div class="filter-section-title">${t('filters.playerStats')}</div>
          <div class="adv-filter-grid stat-filter-grid">
            ${statFiltersHtml}
          </div>
        </section>

        <section class="filter-section">
          <div class="filter-section-title">${t('filters.skills')}</div>
          <div class="skill-filter-grid" id="flt-skills">
            ${skillOptions}
          </div>
          <p class="filter-help">${t('filters.skillsHelp')}</p>
        </section>
      </div>
      </div>
    </div>`;
}
function onAdvFilterChange() {
  _advFilters.faceEdited = document.getElementById('flt-face-edited')?.value || '';
  _advFilters.name       = (document.getElementById('flt-name')       || {}).value || '';
  _advFilters.position   = (document.getElementById('flt-position')   || {}).value || '';
  _advFilters.role       = (document.getElementById('flt-role')       || {}).value || '';
  _advFilters.nationality= (document.getElementById('flt-nationality') || {}).value || '';
  _advFilters.club       = (document.getElementById('flt-club')       || {}).value || '';
  _advFilters.foot       = (document.getElementById('flt-foot')       || {}).value || '';
  _advFilters.hasFaceScan= (document.getElementById('flt-facescan')   || {}).value || '';
  _advFilters.minOvr     = (document.getElementById('flt-min-ovr')    || {}).value || '';
  _advFilters.maxOvr     = (document.getElementById('flt-max-ovr')    || {}).value || '';
  _advFilters.minAge     = (document.getElementById('flt-min-age')    || {}).value || '';
  _advFilters.maxAge     = (document.getElementById('flt-max-age')    || {}).value || '';
  _advFilters.minHeight  = (document.getElementById('flt-min-height') || {}).value || '';
  _advFilters.maxHeight  = (document.getElementById('flt-max-height') || {}).value || '';
  _advFilters.minWeight  = (document.getElementById('flt-min-weight') || {}).value || '';
  _advFilters.maxWeight  = (document.getElementById('flt-max-weight') || {}).value || '';
  _advFilters.league       = (document.getElementById('flt-league')         || {}).value || '';
  _advFilters.playingStyle = (document.getElementById('flt-playing-style')  || {}).value || '';
  _advFilters.minSpeed     = (document.getElementById('flt-min-speed')      || {}).value || '';
  _advFilters.maxSpeed     = (document.getElementById('flt-max-speed')      || {}).value || '';
  _advFilters.minShooting  = (document.getElementById('flt-min-shooting')   || {}).value || '';
  _advFilters.maxShooting  = (document.getElementById('flt-max-shooting')   || {}).value || '';
  _advFilters.minPassing   = (document.getElementById('flt-min-passing')    || {}).value || '';
  _advFilters.maxPassing   = (document.getElementById('flt-max-passing')    || {}).value || '';
  _advFilters.minDribbling = (document.getElementById('flt-min-dribbling')  || {}).value || '';
  _advFilters.maxDribbling = (document.getElementById('flt-max-dribbling')  || {}).value || '';
  _advFilters.minDefense   = (document.getElementById('flt-min-defense')    || {}).value || '';
  _advFilters.maxDefense   = (document.getElementById('flt-max-defense')    || {}).value || '';
  _advFilters.minPhysical  = (document.getElementById('flt-min-physical')   || {}).value || '';
  _advFilters.maxPhysical  = (document.getElementById('flt-max-physical')   || {}).value || '';
  _advFilters.minStamina   = (document.getElementById('flt-min-stamina')    || {}).value || '';
  _advFilters.maxStamina   = (document.getElementById('flt-max-stamina')    || {}).value || '';
  STAT_FILTERS.forEach(stat => {
    _advFilters[stat.minKey] = (document.getElementById(`flt-${stat.minKey}`) || {}).value || '';
    _advFilters[stat.maxKey] = (document.getElementById(`flt-${stat.maxKey}`) || {}).value || '';
  });
  _advFilters.skills       = Array.from(document.querySelectorAll('#flt-skills input[type="checkbox"]:checked')).map(el => el.value).join(',');
  _advFilters.comStyle     = (document.getElementById('flt-com-style')      || {}).value || '';

  _prepareAllPlayersList();
  _allPlayersPage = 1;
  saveNavState({ view: 'players', filters: { ..._advFilters }, specialPlayers: _showSpecialPlayers, page: 1 });
  const summary = document.getElementById('active-filters-summary');
  if (summary) summary.outerHTML = _buildActiveFiltersSummary();
  const clearBtn = document.getElementById('btn-clear-filters');
  if (clearBtn) clearBtn.disabled = !_hasActiveFilters();
  document.querySelectorAll('#flt-skills .skill-check').forEach(label => {
    const input = label.querySelector('input[type="checkbox"]');
    label.classList.toggle('is-selected', !!input && input.checked);
  });
  _renderPlayersPage();
}

function resetAdvancedFilters() {
  Object.keys(_advFilters).forEach(k => { _advFilters[k] = ''; });
  // Reset all filter inputs
  ['flt-face-edited','flt-name','flt-position','flt-role','flt-nationality','flt-league','flt-club','flt-foot','flt-facescan',
   'flt-min-ovr','flt-max-ovr','flt-min-age','flt-max-age',
   'flt-min-height','flt-max-height','flt-min-weight','flt-max-weight',
   'flt-playing-style','flt-com-style',
   'flt-min-speed','flt-max-speed','flt-min-shooting','flt-max-shooting',
   'flt-min-passing','flt-max-passing','flt-min-dribbling','flt-max-dribbling',
   'flt-min-defense','flt-max-defense','flt-min-physical','flt-max-physical',
   'flt-min-stamina','flt-max-stamina',
   ...STAT_FILTERS.flatMap(stat => [`flt-${stat.minKey}`, `flt-${stat.maxKey}`])].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.querySelectorAll('#flt-skills input[type="checkbox"]').forEach(el => { el.checked = false; });
  window.LAQPCountryFilter.sync(document.querySelector('#players-view [data-country-filter]'));
  _advancedFiltersOpen = false;
  _playerFiltersOpen = false;
  onAdvFilterChange();
}

function togglePlayerFilters() {
  _playerFiltersOpen = !_playerFiltersOpen;
  const body = document.getElementById('player-filter-body');
  const btn = document.getElementById('btn-toggle-player-filters');
  if (body) body.hidden = !_playerFiltersOpen;
  if (btn) btn.textContent = _playerFiltersOpen ? t('filters.hide') : t('filters.show');
}

function toggleAdvancedFilters() {
  _advancedFiltersOpen = !_advancedFiltersOpen;
  const section = document.getElementById('advanced-filter-section');
  const btn = document.getElementById('btn-toggle-advanced-filters');
  if (section) {
    section.hidden = !_advancedFiltersOpen;
    section.classList.toggle('is-open', _advancedFiltersOpen);
  }
  if (btn) btn.textContent = _advancedFiltersOpen ? t('filters.hideAdvanced') : t('filters.showAdvanced');
}
function toggleSpecialPlayers() {
  _showSpecialPlayers = !_showSpecialPlayers;
  const btn = document.getElementById('btn-toggle-special');
  if (btn) btn.classList.toggle('active', _showSpecialPlayers);
  _prepareAllPlayersList();
  _allPlayersPage = 1;
  saveNavState({ view: 'players', filters: { ..._advFilters }, specialPlayers: _showSpecialPlayers, page: 1 });
  _renderPlayersPage();
}

/** Internal: render all-players view without saving nav state. */
function _showAllPlayersInternal(resetPage) {
  markDirectory('players');

  hideAllViews();
  const view = document.getElementById('players-view');
  view.classList.add('active');
  if (resetPage !== false) _allPlayersPage = 1;
  _prepareAllPlayersList();
  const total = _allPlayersList.length;

  if (_hasActiveAdvancedFilters()) _advancedFiltersOpen = true;
  if (_hasActiveFilters()) _playerFiltersOpen = true;

  // Render skeleton: header + filter panel + table + pagination placeholder
  view.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">${t('db.allPlayers')}</h1>
        <div class="view-subtitle" id="all-players-subtitle">${t('db.playersPage', { count: total, page: 1, pages: Math.ceil(total / PLAYERS_PAGE_SIZE) || 1 })}</div>
      </div>
      <div class="view-header-actions">
        <button id="btn-toggle-special" class="adv-filter-toggle${_showSpecialPlayers ? ' active' : ''}" onclick="toggleSpecialPlayers()">${t('db.specialPlayers')}</button>
      </div>
    </div>
    ${_buildFilterPanel()}
    <div class="mobile-sort-controls" aria-label="${t('sort.players')}">
      <label for="mobile-player-sort-key">${t('sort.sort')}</label>
      <select id="mobile-player-sort-key" onchange="setMobilePlayerSort(this.value)">
        <option value="">${t('sort.original')}</option>
        <option value="ovr">OVR</option>
        <option value="name">${t('common.name')}</option>
        <option value="age">${t('common.age')}</option>
        <option value="position">${t('common.position')}</option>
        <option value="team">${t('common.teams')}</option>
        <option value="nationality">${t('common.nationality')}</option>
        <option value="rit">Ritmo</option>
        <option value="dri">Regate</option>
        <option value="tir">Tiro</option>
        <option value="pas">Pase</option>
        <option value="fis">Fisico</option>
        <option value="def">Defensa</option>
      </select>
      <button type="button" id="mobile-player-sort-dir" onclick="toggleMobilePlayerSortDir()">${t('sort.directionDesc')}</button>
      <button type="button" onclick="resetMobilePlayerSort()">${t('sort.reset')}</button>
    </div>
    <div class="table-responsive">
      <table class="players-table players-table--directory">
        ${_buildPlayerTableHead()}
        <tbody id="all-players-tbody"></tbody>
      </table>
    </div>
    <div id="all-players-pagination"></div>`;

  window.LAQPCountryFilter.mount(view.querySelector('[data-country-filter]'), () => onAdvFilterChange());
  // Render the first page
  _renderPlayersPage();
}

function showAllPlayers(resetPage) {
  if (resetPage !== false) _allPlayersPage = 1;
  saveNavState({ view: 'players', filters: { ..._advFilters }, specialPlayers: _showSpecialPlayers, page: _allPlayersPage });
  _showAllPlayersInternal(resetPage);
}

// ─── Team / Players view ──────────────────────────────────────────────────────

let currentTeam = null;

function selectTeam(teamId) {
  const team = DB.teams.find(t => t.id === String(teamId));
  window.location.href = typeof laqpTeamUrl === 'function'
    ? laqpTeamUrl(teamId, team && team.slugName)
    : `team.html?id=${encodeURIComponent(teamId)}`;
}

function renderPlayersList(team) {
  hideAllViews();

  const view = document.getElementById('players-view');
  view.classList.add('active');

  const typeLabel = teamTypeLabel(team.type);

  view.innerHTML = `
    <div class="view-header">
      <a href="${typeof laqpTeamUrl === 'function' ? laqpTeamUrl(team.id, team.slugName) : `team.html?id=${team.id}`}">
        <img class="team-crest" src="img/teams/${team.id}.webp"
          onerror="this.onerror=null;this.src='img/teams/default.webp'"
          alt="${team.displayName}" title="${t('db.viewSquad')}">
      </a>
      <div>
        <a class="view-title-link" href="${typeof laqpTeamUrl === 'function' ? laqpTeamUrl(team.id, team.slugName) : `team.html?id=${team.id}`}">${team.displayName}</a>
        <div class="view-subtitle">${typeLabel}</div>
      </div>
    </div>
    <table class="players-table">
      <thead>
        <tr>
          <th></th>
          <th></th>
          <th>${t('common.name')}</th>
          <th>${t('common.nationalityShort')}</th>
          <th>${t('common.positionShort')}</th>
          <th>OVR</th>
          <th>${i18nLookup('radar', 'RIT', 'RIT')}</th>
          <th>${i18nLookup('radar', 'DRI', 'DRI')}</th>
          <th>${i18nLookup('radar', 'TIR', 'TIR')}</th>
          <th>${i18nLookup('radar', 'PAS', 'PAS')}</th>
          <th>${i18nLookup('radar', 'FIS', 'FIS')}</th>
          <th>${i18nLookup('radar', 'DEF', 'DEF')}</th>
          <th class="fav-col"></th>
        </tr>
      </thead>
      <tbody>
        ${team.players.map(p => renderPlayerRow(p, team)).join('')}
      </tbody>
    </table>`;
}

function renderPlayerRow(player, team) {
  const ovr = player.Overall || '–';
  const ovrColor = statColor(ovr);
  const ovrTextColor = statTextColor(ovrColor);
  const posDisplay = translatePosition(player.Position);
  const radarAttrs = computeRadarAttributes(player);
  const nationalNote = player._playsForNational
    ? `<span class="national-team-badge" title="${t('player.alsoNational')}">🌍</span>`
    : '';
  const fav = isFavorite(player.ID, team.id);

  return `<tr onclick="selectPlayer('${player.ID}', '${team.id}')">
    <td>
      <img class="player-row-photo"
        src="${LAQPMinifaces.sourceFor(player.ID)}" data-player-id="${player.ID}"
        loading="lazy"
        onerror="handleMinifaceError(this,'${player.ID}')"
        alt="${player.Name}">
    </td>
    <td class="team-crest-cell desktop-stat">
      <a href="${typeof laqpTeamUrl === 'function' ? laqpTeamUrl(team.id, team.slugName) : `team.html?id=${team.id}`}" onclick="event.stopPropagation()">
        <img class="player-row-team-crest"
          src="img/teams/${team.id}.webp"
          loading="lazy"
          onerror="this.onerror=null;this.src='img/teams/default.webp'"
          alt="${team.displayName}"
          title="${team.displayName}">
      </a>
    </td>
    <td><strong>${player.Name || '–'}</strong>${window.LAQPEditedFaces.playerBadge(player)}${nationalNote}</td>
    <td>
      <img class="player-flag"
        src="${flagSrc(player.Nationality)}"
        onerror="this.onerror=null;this.src='img/flags/default.webp'"
        onclick="event.stopPropagation();applyQuickPlayerFilter('nationality','${player.Nationality}')"
        title="${nationalityName(player.Nationality)}"
        alt="${nationalityName(player.Nationality)}">
    </td>
    <td><span class="position-badge quick-filter-chip" onclick="event.stopPropagation();applyQuickPlayerFilter('position','${player.Position}')" style="${positionBadgeStyle(player.Position)}">${posDisplay || '–'}</span></td>
    <td class="mobile-team-col"><button type="button" class="row-team-filter" onclick="event.stopPropagation();applyQuickPlayerFilter('club','${team.id}')">${team.displayName}</button></td>
    <td><span class="overall-badge" style="background:${ovrColor};color:${ovrTextColor}">${ovr}</span></td>
    <td class="desktop-stat">${radarAttrs.RIT}</td>
    <td class="desktop-stat">${radarAttrs.DRI}</td>
    <td class="desktop-stat">${radarAttrs.TIR}</td>
    <td class="desktop-stat">${radarAttrs.PAS}</td>
    <td class="desktop-stat">${radarAttrs.FIS}</td>
    <td class="desktop-stat">${radarAttrs.DEF}</td>
    <td class="fav-col" onclick="event.stopPropagation()">
      <button class="fav-btn${fav ? ' is-fav' : ''}"
        onclick="toggleFavoriteFromBtn(this,'${player.ID}','${team.id}')"
        title="${fav ? t('favorites.remove') : t('favorites.add')}"
        aria-label="${t('common.favorites')}">
        ${fav ? '★' : '☆'}
      </button>
    </td>
  </tr>`;
}

// ─── Player profile ───────────────────────────────────────────────────────────

function selectPlayer(playerId, teamId) {
  const player = DB.playersByKey[getPlayerKey(teamId, playerId)] || DB.players.find(p => p.ID === String(playerId) && p._team && p._team.id === String(teamId));
  window.location.href = typeof laqpPlayerUrl === 'function'
    ? laqpPlayerUrl(playerId, teamId, player && player.Name)
    : `player.html?id=${encodeURIComponent(playerId)}&team=${encodeURIComponent(teamId)}`;
}

/**
 * Compute the 6 radar chart attributes from raw player CSV stats.
 */
function computeRadarAttributes(player) {
  const avg = (...keys) => {
    const vals = keys.map(k => parseInt(player[k], 10)).filter(v => !isNaN(v));
    if (!vals.length) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  };
  const isGK = (player.Position || '') === 'GK';

  return {
    PAS: avg('Low Pass', 'Lofted Pass', 'Controlled Spin', 'Place Kicking'),
    TIR: avg('Finishing', 'Attacking Prowess'),
    FIS: isGK ? avg('Physical Contact') : avg('Physical Contact', 'Stamina'),
    DEF: avg('Defensive Prowess'),
    RIT: isGK ? avg('Speed') : avg('Speed', 'Explosive Power'),
    DRI: avg('Dribbling', 'Ball Control'),
  };
}

/**
 * Compute average OVR of top 16 players on a team.
 */
function teamAvgOvr(team) {
  const ovrs = (team.players || [])
    .map(p => parseInt(p.Overall, 10))
    .filter(v => !isNaN(v) && v > 0)
    .sort((a, b) => b - a)
    .slice(0, 16);
  if (!ovrs.length) return null;
  return Math.round(ovrs.reduce((a, b) => a + b, 0) / ovrs.length);
}

function renderPlayerProfile(player, team) {
  hideAllViews();
  const view = document.getElementById('player-view');
  view.classList.add('active');

  const appearance = team.appearanceMap ? team.appearanceMap[player.ID] : null;
  const radarAttrs = computeRadarAttributes(player);
  const typeLabel = TYPE_LABELS[team.type] || '';
  const posDisplay = translatePosition(player.Position);

  const statsHtml = Object.entries(STAT_LABELS).map(([csvCol]) => {
    const label = translateStat(csvCol);
    const val = player[csvCol] || '0';
    const v = parseInt(val, 10) || 0;
    // Special attributes: bar scaled to their own range
    if (SPECIAL_ATTRS[csvCol]) {
      const max = SPECIAL_ATTRS[csvCol].max;
      const pct = Math.max(0, Math.min(100, (v / max) * 100));
      const barColor = v >= max * 0.75 ? '#a8ff00' : v >= max * 0.5 ? '#e59f01' : '#d33d35';
      const textColor = statTextColor(barColor);
      return `<div class="stat-row">
        <span class="stat-name">${label}</span>
        <span class="stat-value" style="background:${barColor};color:${textColor}">${v}</span>
        <div class="stat-bar-container">
          <div class="stat-bar" style="width:${pct}%;background:${barColor}"></div>
        </div>
      </div>`;
    }
    const barColor = statColor(val);
    const textColor = statTextColor(barColor);
    const pct = Math.max(0, Math.min(100, ((v - STAT_MIN) / (STAT_MAX - STAT_MIN)) * 100));
    return `<div class="stat-row">
      <span class="stat-name">${label}</span>
      <span class="stat-value" style="background:${barColor};color:${textColor}">${val}</span>
      <div class="stat-bar-container">
        <div class="stat-bar" style="width:${pct}%;background:${barColor}"></div>
      </div>
    </div>`;
  }).join('');

  view.innerHTML = `
    <button class="back-btn" onclick="goBackToTeam()">◀ ${t('player.backToTeam', { team: team.displayName })}</button>

    <div class="player-profile">
      <!-- LEFT: photo + info -->
      <div class="player-left">
        <div class="player-photo-container">
          <img class="player-photo"
            id="profile-photo"
            src="${LAQPMinifaces.sourceFor(player.ID)}" data-player-id="${player.ID}"
            onerror="handleMinifaceError(this,'${player.ID}')"
            alt="${player.Name}">
        </div>
        <div class="player-info-card">
          <div class="player-info-row">
            <span class="info-label">${t('common.nationality')}</span>
            <img src="${flagSrc(player.Nationality)}"
              onerror="this.onerror=null;this.src='img/flags/default.webp'"
              alt="">
            <span>${nationalityName(player.Nationality) || '–'}</span>
          </div>
          <div class="player-info-row">
            <span class="info-label">${t('common.team')}</span>
            <a href="${typeof laqpTeamUrl === 'function' ? laqpTeamUrl(team.id, team.slugName) : `team.html?id=${team.id}`}" class="team-crest-link">
              <img class="team-crest-sm"
                src="img/teams/${team.id}.webp"
                onerror="this.onerror=null;this.src='img/teams/default.webp'"
                alt="${team.displayName}">
              <span>${team.displayName}</span>
            </a>
          </div>
          <div class="player-info-row">
            <span class="info-label">${t('common.category')}</span>
            <span>${typeLabel}</span>
          </div>
          ${player._playsForNational ? `<div class="national-team-note">🌍 ${t('player.alsoNational')}</div>` : ''}
        </div>
      </div>

      <!-- CENTER: ability settings -->
      <div class="player-center">
        <div class="player-name-line">${player.Name || t('player.unknown')}</div>
        <div class="player-position-overall">
          <span class="position-badge">${posDisplay || '–'}</span>
          <span class="overall-large">${player.Overall || '–'}</span>
        </div>
        <div class="ability-title">${t('player.stats')}</div>
        <div class="stats-list">
          ${statsHtml}
        </div>
      </div>

      <!-- RIGHT: radar -->
      <div class="player-right">
        <div class="radar-card">
          <h3>${t('player.attributeRadar')}</h3>
          <canvas id="radar-canvas" width="260" height="260"></canvas>
        </div>
      </div>
    </div>`;

  requestAnimationFrame(() => drawRadar('radar-canvas', radarAttrs));
}

function goBackToTeam() {
  if (currentTeam) renderPlayersList(currentTeam);
  else showAllPlayers();
}

// ─── Radar Chart ─────────────────────────────────────────────────────────────

function drawRadar(canvasId, attrs) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const cx = W / 2;
  const cy = H / 2;
  const maxR = Math.min(cx, cy) - 42;
  const MAX_VAL = 99;
  const labels = Object.keys(attrs);
  const values = Object.values(attrs);
  const n = labels.length;

  ctx.clearRect(0, 0, W, H);

  // Grid rings (5 levels)
  const ringLevels = [20, 40, 60, 80, 99];
  for (let ring = 1; ring <= 5; ring++) {
    const r = (maxR * ring) / 5;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
      const x = cx + r * Math.cos(angle);
      const y = cy + r * Math.sin(angle);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = ring === 5 ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.15)';
    ctx.lineWidth = ring === 5 ? 1.5 : 1;
    ctx.stroke();
    // Ring value label at top
    ctx.font = '9px Segoe UI, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(String(ringLevels[ring - 1]), cx, cy - r - 2);
  }

  // Axis lines
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + maxR * Math.cos(angle), cy + maxR * Math.sin(angle));
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Data polygon fill
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    const r = (values[i] / MAX_VAL) * maxR;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath();
    ctx.fillStyle = 'rgba(48, 223, 196, 0.22)';
  ctx.fill();
  ctx.strokeStyle = '#e74c3c';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Data points
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    const r = (values[i] / MAX_VAL) * maxR;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, 2 * Math.PI);
    ctx.fillStyle = '#e74c3c';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Labels: attribute name + value outside each axis
  ctx.textAlign = 'center';
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    const labelR = maxR + 26;
    const lx = cx + labelR * Math.cos(angle);
    const ly = cy + labelR * Math.sin(angle);

    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.fillStyle = '#eaeaea';
    ctx.textBaseline = 'middle';
    ctx.fillText(i18nLookup('radar', labels[i], labels[i]), lx, ly - 6);

    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.fillStyle = '#e74c3c';
    ctx.fillText(String(values[i]), lx, ly + 8);
  }
}

// ─── Favorites ────────────────────────────────────────────────────────────────

/**
 * Updates the favorites count badge in the sidebar.
 */
function _updateFavoritesCount() {
  const el = document.getElementById('nav-fav-count');
  if (!el) return;
  const count = getFavoritesCount();
  el.textContent = count > 0 ? String(count) : '';
}

/**
 * Called by the inline ☆/★ button in each player row.
 * Toggles the favorite state and updates the button's appearance.
 * @param {HTMLButtonElement} btn
 * @param {string} playerId
 * @param {string} teamId
 */
function toggleFavoriteFromBtn(btn, playerId, teamId) {
  const added = toggleFavorite(playerId, teamId);
  btn.textContent = added ? '★' : '☆';
  btn.classList.toggle('is-fav', added);
  btn.title = added ? t('favorites.remove') : t('favorites.add');
  _updateFavoritesCount();
  // Keep home stat updated if visible
  const statFav = document.getElementById('stat-favorites');
  if (statFav) {
    const count = getFavoritesCount();
    statFav.textContent = formatDbNumber(count);
  }
  renderHomeFavoritesPanel();
}

/** Internal: render the favorites view without pushing nav state. */
function _showFavoritesViewInternal() {
  markDirectory('favorites');
  hideAllViews();
  const view = document.getElementById('favorites-view');
  if (!view) return;
  view.classList.add('active');

  const favs = getFavorites();
  if (!favs.length) {
    view.innerHTML = `
      <div class="view-header">
        <div class="view-title">${t('favorites.emptyTitle')}</div>
      </div>
      <div class="empty-state">
        <div class="empty-state-icon">⭐</div>
        <p>${t('favorites.empty1')}</p>
        <p>${t('favorites.empty2')}</p>
      </div>`;
    return;
  }

  // Look up actual player objects from in-memory index
  const playerEntries = favs
    .map(f => DB.playersByKey[getPlayerKey(f.teamId, f.playerId)])
    .filter(Boolean);

  // Notify user if some favorited players are no longer in the DB
  const missingCount = favs.length - playerEntries.length;
  const missingNote = missingCount > 0
    ? `<div class="favorites-missing-note">${t('favorites.missing', { count: missingCount })}</div>`
    : '';

  const rowsHtml = playerEntries.map(p => renderPlayerRow(p, p._team)).join('');

  view.innerHTML = `
    <div class="view-header">
      <div>
        <div class="view-title">${t('favorites.emptyTitle')}</div>
        <div class="view-subtitle">${t('db.playerCount', { count: playerEntries.length })}</div>
      </div>
      <div class="view-header-actions">
        <button class="adv-filter-toggle btn-danger" onclick="clearAllFavorites()">✕ ${t('favorites.clear').replace(/^×\s*/, '')}</button>
      </div>
    </div>
    ${missingNote}
    <div class="table-responsive">
      <table class="players-table">
        <thead>
          <tr>
            <th></th><th></th><th>Nombre</th><th>Nac</th><th>Pos</th>
            <th>OVR</th>${['RIT', 'DRI', 'TIR', 'PAS', 'FIS', 'DEF'].map(key => `<th>${i18nLookup('radar', key, key)}</th>`).join('')}
            <th class="fav-col"></th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>`;
}

/** Public: navigate to the favorites view and save state. */
function showFavoritesView() {
  saveNavState({ view: 'favorites' });
  _showFavoritesViewInternal();
}

/**
 * Clears all favorites after user confirmation, then re-renders the view.
 */
function clearAllFavorites() {
  if (!confirm(t('favorites.confirmClear'))) return;
  clearFavorites();
  _updateFavoritesCount();
  _showFavoritesViewInternal();
  // Update home stat if visible
  const statFav = document.getElementById('stat-favorites');
  if (statFav) statFav.textContent = '0';
  renderHomeFavoritesPanel();
}

// ─── Search ───────────────────────────────────────────────────────────────────

let searchTimeout = null;

function onSearchInput(event) {
  const query = event.target.value.trim();
  clearTimeout(searchTimeout);
  if (!query) {
    if (currentTeam) renderPlayersList(currentTeam);
    else showAllPlayers();
    return;
  }
  searchTimeout = setTimeout(() => runSearch(query), 200);
}

// Legacy player search callers stay inside the contextual directory.
function runSearch(query) {
  _advFilters.name = String(query || ''); showAllPlayers(true);
}
let _generalQuery = '', _generalPage = 1, _generalType = 'all', _generalResults = [], _generalCandidates = null;
function runGeneralSearch(query, save = true, page = 1) {
  _generalQuery = String(query || '').trim(); _generalPage = page; _generalType = 'all';
  _generalResults = findGeneralMatches(_generalQuery);
  hideAllViews(); document.getElementById('search-view').classList.add('active');
  if (save) saveNavState({view:'search',query:_generalQuery,page:_generalPage});
  renderGeneralResults();
}

function setupHomeSuggestions(homeView) {
  const host = homeView.querySelector('.db-home-search');
  if (!host || host.querySelector('.sp-suggestions')) return;
  const icons = [
    '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>',
    '<path d="M12 2 3 5v6q0 6 9 11 9-5 9-11V5Z"/>',
    '<path d="M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7M12 15v6m-5 0h10"/>'
  ];
  homeView.querySelectorAll('.db-stat-tile').forEach((tile,i) => {
    if (icons[i]) tile.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke-width="1.8" aria-hidden="true">${icons[i]}</svg>`);
  });
  const extras = homeView.querySelector('.db-explore-links');
  if (extras) {
    extras.append(homeView.querySelector('.db-stat-gold'));
    homeView.querySelector('.db-dashboard').append(extras);
  }
  const title = homeView.querySelector('.db-hero-copy h1');
  if (title?.textContent.trim() === 'Spider Patch DB') {
    const mark = document.createElement('span');
    mark.style.color = 'var(--sp-orange)';
    mark.textContent = 'DB';
    title.replaceChildren('Spider Patch ',mark);
  }
  const input = host.querySelector('input');
  input.setAttribute('aria-label', t('db.searchEverything'));
  const results = document.createElement('div');
  results.className = 'sp-suggestions';
  results.hidden = true;
  host.append(results);
  let timer;
  const dismiss = () => { clearTimeout(timer); results.hidden = true; };
  input.addEventListener('input', () => {
    dismiss();
    const value = input.value.trim();
    if (value.length < 2) return;
    timer = setTimeout(() => {
      results.innerHTML = findGeneralMatches(value).slice(0,5).map(generalResultMarkup).join('');
      results.hidden = !results.children.length;
    },180);
  });
  host.addEventListener('focusout', e => { if (!host.contains(e.relatedTarget)) dismiss(); });
  host.addEventListener('keydown', e => {
    if (e.key === 'Enter') dismiss();
    if (e.key === 'Escape') { dismiss(); input.focus(); }
    if (results.hidden || !['ArrowDown','ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const options = [input,...results.children];
    const i = options.indexOf(e.target);
    options[(i+options.length+(e.key==='ArrowDown'?1:-1))%options.length].focus();
  });
}

function findGeneralMatches(query) {
  const engine = window.LAQPDatabaseSearch, prepared = engine.prepare(query);
  if (!_generalCandidates) {
    const seen = new Map();
    for (const player of DB.players) {
      const old = seen.get(player.ID);
      if (!old || (old._team.type === '2' && player._team.type !== '2')) seen.set(player.ID, player);
    }
    _generalCandidates = [
      ...[...seen.values()].map(p => ({type:'player',label:t('common.player'),name:p.Name,faceBadge:window.LAQPEditedFaces.playerBadge(p),context:p._team.displayName,id:p.ID,url:laqpPlayerUrl(p.ID,p._team.id,p.Name),player:p})),
      ...DB.teams.map(team => ({type:'team',label:t('common.team'),name:team.displayName,names:team.searchNames,faceBadge:window.LAQPEditedFaces.badge(window.LAQPEditedFaces.full(team.players),true),context:t('team.players',{count:team.players?.length || 0}),id:team.id,url:laqpTeamUrl(team.id, team.slugName)})),
      ...DB.leagues.map(league => ({type:'league',label:t('common.competition'),name:league.name,faceBadge:window.LAQPEditedFaces.badge(window.LAQPEditedFaces.fullLeague(league,DB.teams),true),context:t('db.teamCount',{count:league.teamIds?.length || 0}),id:league.id,url:laqpLeagueUrl(league.id,league.name)})),
    ].map(item => ({...item, prepared:[].concat(item.names || item.name).map(engine.prepare)}));
    _generalCandidates = [...new Map(_generalCandidates.map(item => [item.type + ':' + item.id,item])).values()];
  }
  return _generalCandidates.map(item => ({item,score:Math.max(...item.prepared.map(name => engine.score(name,prepared)))}))
    .filter(item => item.score > 0).sort((a,b) => b.score-a.score || a.item.name.localeCompare(b.item.name, document.documentElement.lang) || a.item.type.localeCompare(b.item.type))
    .map(match => match.item);
}
const GENERAL_SEARCH_TYPES = [['all','common.allMasc'],['player','common.players'],['team','common.teams'],['league','common.competitions']];
function generalResultThumb(item) {
  const alt = escapeHtml(item.name);
  if (item.type === 'player') return '<img class="db-search-face" src="'+LAQPMinifaces.sourceFor(item.id)+'" data-player-id="'+escapeHtml(item.id)+'" loading="lazy" onerror="handleMinifaceError(this)" alt="'+alt+'">';
  const folder = item.type === 'team' ? 'teams' : 'leagues';
  return '<img src="img/'+folder+'/'+escapeHtml(item.id)+'.webp" loading="lazy" onerror="this.onerror=null;this.src=\'img/'+folder+'/default.webp\'" alt="'+alt+'">';
}
function generalResultMarkup(item) {
  const p = item.player;
  let meta = '';
  if (p) {
    const ovr = p.Overall || '-', color = statColor(ovr);
    meta = '<span class="db-search-meta"><span class="db-search-pos" style="'+positionBadgeStyle(p.Position)+'">'+escapeHtml(translatePosition(p.Position) || p.Position || '-')+'</span>'+
      '<span class="db-search-ovr" style="background:'+color+';color:'+statTextColor(color)+'">'+escapeHtml(ovr)+'</span></span>';
  }
  const context = p
    ? '<img src="img/teams/'+escapeHtml(p._team.id)+'.webp" loading="lazy" onerror="this.onerror=null;this.src=\'img/teams/default.webp\'" alt="">'+escapeHtml(item.context)
    : escapeHtml(item.context || '');
  return '<a class="db-search-result" data-entity-type="'+item.type+'" href="'+escapeHtml(item.url)+'">'+
    '<span class="db-search-thumb">'+generalResultThumb(item)+'</span>'+
    '<span class="db-search-body"><span class="db-search-type">'+item.label+'</span><strong>'+escapeHtml(item.name)+'</strong>'+
    (context ? '<small>'+context+'</small>' : '')+(item.faceBadge || '')+'</span>'+meta+'</a>';
}
function renderGeneralResults() {
  const view = document.getElementById('search-view'), start = (_generalPage-1)*60;
  const counts = {all:_generalResults.length};
  _generalResults.forEach(item => { counts[item.type] = (counts[item.type] || 0) + 1; });
  const results = _generalType === 'all' ? _generalResults : _generalResults.filter(item => item.type === _generalType);
  const total = _generalResults.length;
  view.innerHTML = '<header class="db-search-head"><div><h1 class="view-title">'+escapeHtml(t('common.results'))+'</h1>'+
    '<p class="db-search-query">'+t('common.resultsCount',{count:total})+' · <strong>“'+escapeHtml(_generalQuery)+'”</strong></p></div>'+
    '<button type="button" class="db-search-return" onclick="showDatabaseHome()">'+escapeHtml(t('common.home'))+'</button></header>'+
    '<form class="db-search-refine" role="search" onsubmit="event.preventDefault();runGeneralSearch(this.q.value)">'+
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'+
    '<input name="q" type="search" value="'+escapeHtml(_generalQuery)+'" placeholder="'+escapeHtml(t('db.searchEverything'))+'" aria-label="'+escapeHtml(t('db.searchEverything'))+'" autocomplete="off">'+
    '<button type="submit">'+t('common.search')+'</button></form>'+
    (total ? '<div class="db-search-filters" role="group" aria-label="'+escapeHtml(t('common.results'))+'">'+GENERAL_SEARCH_TYPES.filter(([key]) => counts[key]).map(([key,label]) =>
      '<button type="button" aria-pressed="'+(key === _generalType)+'" onclick="setGeneralSearchType(\''+key+'\')">'+t(label)+' <span>'+counts[key]+'</span></button>').join('')+'</div>' : '')+
    '<div class="db-search-results">'+results.slice(start,start+60).map(generalResultMarkup).join('')+'</div>'+
    (total ? _buildPaginationControls(results.length,_generalPage,60,'goToGeneralSearchPage') : '<p class="db-search-empty" role="status">'+escapeHtml(t('team.noFilterResults'))+'</p>');
}
function setGeneralSearchType(type) {
  _generalType = type; _generalPage = 1; renderGeneralResults();
}
function goToGeneralSearchPage(page) {
  const total = _generalType === 'all' ? _generalResults.length : _generalResults.filter(item => item.type === _generalType).length;
  _generalPage=Math.max(1,Math.min(page,Math.ceil(total/60)||1));
  saveNavState({view:'search',query:_generalQuery,page:_generalPage});renderGeneralResults();
}

// ─── Entry point ──────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  // Attach search handler
  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.addEventListener('input', onSearchInput);
  }

  // Handle browser back/forward navigation
  window.addEventListener('popstate', (event) => {
    if (!DB.loaded) return;
    const state = (event.state && event.state.view) ? event.state : _urlToState();
    // Update _lastPushedView to prevent duplicate pushState on the restored view
    if (state) _lastPushedView = state.view;
    _applyNavState(state || { view: 'players' });
  });

  // Boot the indexer
  boot().catch(err => {
    showError(t('errors.unexpectedStart', { message: err.message }));
    console.error(err);
  });
});

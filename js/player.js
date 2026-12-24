/**
 * Base de datos Option File PES 2018–2026
 * Player Profile Page Script
 *
 * Loads a single player's full data from generated HTML or URL params:
 *   /spider-patch-db/players/player-slug-ID/ (y /en|pt|it|ar/...)
 *   player.html?id=PLAYERID&team=TEAMID
 */

'use strict';

// Orden de los valores de #spdb-look; el generador (spider_patch_db.look_columns) lee esta misma lista.
const LOOK_COLS = 'Id;Neck Length;Neck Size;Shoulder Height;Shoulder Width;Chest Measurement;Waist Size;Arm Size;Thigh Size;Calf Size;Leg Length;Arm Length;Skin Colour;Head Length;Head Width;Head Depth;Face Height;Face Size;Upper Eyelid Type;Bottom Eyelid Type;Eye Height;Horizontal Eye Position;Iris Colour;Pupil Size;Upper Eyelid Ht. (Inner);Upper Eyelid Wd. (Inner);Upper Eyelid Ht. (Outer);Upper Eyelid Wd. (Outer);Inner Eye Height;Inner Eye Position;Eye Corner Height;Outer Eye Position;Bottom Eyelid Height;Eye Depth;Forehead;Eyebrow Type;Eyebrow Thickness;Eyebrow Style;Eyebrow Density;Eyebrow Colour R;Eyebrow Colour G;Eyebrow Colour B;Inner Eyebrow Height;Brow Width;Outer Edyebrow Height;Temple Width;Eyebrow Depth;Nose Type;Laughter Lines;Nose Height;Nostril Width;Nose Width;Nose Tip Depth;Nose Depth;Upper Lip Type;Lower Lip Type;Mouth Position;Lip Size;Lip Width;Mouth Corner Height;Mouth Depth;Facial Hair Type;Facial Hair Colour R;Facial Hair Colour G;Facial Hair Colour B;Thickness;Cheek Type;Neck Line Type;Cheekbones;Chin Height;Chin Width;Jaw Height;Jawline;Chin Depth;Ear Length;Ear Width;Ear Angle;Overall - Style;Overall - Length;Overall - Wave Level;Overall - Hair Variation;Font - Style;Font - Parted;Font - Hairline;Font - Forehead Width;Side/Back - Style;Side/Back - Cropped;Hair Colour R;Hair Colour G;Hair Colour B;Accessory Colour;Hair Colour;Accessories;Wrist taping;Wrist Tape Colou;Ankle Taping;Player Gloves;Colour;Undershorts;Sleeves;Shirttail;Sock Length;Long-Sleeved Inners;ValueAp1;ValueAp2;ValueAp3;ValueAp4;ValueAp5;ValueAp6;ValueAp7;ValueAp8;ValueAp9;ValueAp10;ValueAp11;ValueAp12;ValueAp13;ValueAp14;ValueAp15;ValueAp16;ValueAp17;ValueAp18;ValueAp19;ValueAp20;ValueAp21;Id_Face;Boots;Gloves;Edit_Face;Edit_Hair;Edit_Physique;Edit_Strip;ValueA'.split(';');

// ─── Utilities ────────────────────────────────────────────────────────────────

function handleMinifaceError(img, playerId) {
  img.onerror = null;
  img.src = 'img/players/default.webp';
}

// Profile miniface (outside card): hides the element instead of falling back to default
function handleProfileMinifaceError(img, playerId) {
  img.onerror = null;
  img.style.display = 'none';
}

function parseCSV(text) {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().split('\n');
  if (!lines[0]) return { headers: [], rows: [] };
  const headers = lines[0].split(';').map(h => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const values = line.split(';').map(v => v.trim());
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = values[idx] !== undefined ? values[idx] : '';
    });
    rows.push(obj);
  }
  return { headers, rows };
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

async function fetchText(url, options) {
  try {
    const resp = await fetch(url, options);
    if (!resp.ok) return null;
    return await resp.text();
  } catch {
    return null;
  }
}

function flagSrc(countryId) {
  if (!countryId) return 'img/flags/default.webp';
  return `img/flags/${countryId}.webp`;
}

function statColorClass(value) {
  return window.LAQPRating.classFor(value);
}

function statColor(value) {
  return window.LAQPRating.colorFor(value);
}

function statTextColor(hexColor) {
  return ['#e5dc00', '#a8ff00', '#62ff51', '#00ff87'].includes(hexColor) ? '#111' : '#fff';
}

function overallColor(value) {
  return window.LAQPRating.classFor(value);
}

function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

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

function nationalityName(countryId) {
  if (!countryId) return '–';
  const translated = typeof i18nLookup === 'function' ? i18nLookup('countries', String(countryId), '') : '';
  return (translated && translated !== String(countryId) ? translated : '')
    || NATIONALITY_NAMES[String(countryId)]
    || countryId;
}

function applyPlayerContext(teamRow, hasPublicClub) {
  const root = document.body;
  root.classList.toggle('player-context', !!hasPublicClub);
  for (const key of ['--db-context-primary', '--db-context-secondary', '--db-accent']) root.style.removeProperty(key);
  if (!hasPublicClub) return;
  const color = number => Math.round(number * 255 / 63);
  const pesColor = prefix => {
    const parts = ['R', 'G', 'B'].map(channel => Number(teamRow[`${prefix} ${channel}`]));
    return parts.every(value => Number.isInteger(value) && value >= 0 && value <= 63) ? parts.map(color) : null;
  };
  const primary = pesColor('Team Color 1') || [174, 187, 201];
  const secondary = pesColor('Team Color 2') || primary;
  const saturation = value => Math.max(...value) - Math.min(...value);
  const channel = value => { const linear = value / 255; return linear <= .04045 ? linear / 12.92 : ((linear + .055) / 1.055) ** 2.4; };
  const luminance = value => value.reduce((sum, part, index) => sum + channel(part) * [.2126, .7152, .0722][index], 0);
  const contrast = (a, b) => { const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (light + .05) / (dark + .05); };
  let accent = saturation(primary) < 24 && saturation(secondary) > saturation(primary) + 20 ? secondary : primary;
  if (contrast(accent, [22, 27, 34]) < 2 && contrast(secondary, [22, 27, 34]) > contrast(accent, [22, 27, 34])) accent = secondary;
  const accentSource = accent;
  for (let step = 0; step <= 100; step++) {
    const adjusted = accentSource.map(value => Math.round(value + (255 - value) * step / 100));
    if (contrast(adjusted, [22, 27, 34]) >= 4.5) { accent = adjusted; break; }
  }
  const rgb = value => `rgb(${value.join(', ')})`;
  root.style.setProperty('--db-context-primary', rgb(primary));
  root.style.setProperty('--db-context-secondary', rgb(secondary));
  root.style.setProperty('--db-accent', rgb(accent));
}

// Team type → Spanish label
const TYPE_LABELS = {
  '0': 'Clubes',
  '1': 'Equipos especiales',
  '2': 'Selecciones',
};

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

function pairLabel(group, code, fallback) {
  const pairs = typeof i18nPairs === 'function' ? i18nPairs(group) : [];
  return (pairs.find(([key]) => key === code) || [null, fallback || code])[1];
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
  const color = positionGroupColor(pesPos);
  return `color:${color};border-color:${color};background:${color}18`;
}

// ─── Boot mapping (boot ID → { pesNumber, brand }) ───────────────────────────
// PES numbers are as defined in the game. Note that boot ID 0 and PES boot 62
// intentionally share PES number 47 per the official game equivalence table.

const BOOT_MAPPING = {
  // Adidas
  '0':    { pesNumber: 47, brand: 'Adidas' },
  '1053': { pesNumber: 1,  brand: 'Adidas' },
  '1052': { pesNumber: 2,  brand: 'Adidas' },
  '1051': { pesNumber: 3,  brand: 'Adidas' },
  '1063': { pesNumber: 4,  brand: 'Adidas' },
  '1064': { pesNumber: 5,  brand: 'Adidas' },
  '1062': { pesNumber: 6,  brand: 'Adidas' },
  '1061': { pesNumber: 7,  brand: 'Adidas' },
  '1073': { pesNumber: 8,  brand: 'Adidas' },
  '1072': { pesNumber: 9,  brand: 'Adidas' },
  '1071': { pesNumber: 10, brand: 'Adidas' },
  // Joma
  '6011': { pesNumber: 11, brand: 'Joma' },
  '6021': { pesNumber: 12, brand: 'Joma' },
  // Mizuno
  '5013': { pesNumber: 13, brand: 'Mizuno' },
  '5012': { pesNumber: 14, brand: 'Mizuno' },
  '5011': { pesNumber: 15, brand: 'Mizuno' },
  '5032': { pesNumber: 16, brand: 'Mizuno' },
  '5033': { pesNumber: 17, brand: 'Mizuno' },
  '5031': { pesNumber: 18, brand: 'Mizuno' },
  // New Balance
  '7012': { pesNumber: 19, brand: 'New Balance' },
  '7011': { pesNumber: 20, brand: 'New Balance' },
  '7022': { pesNumber: 21, brand: 'New Balance' },
  '7021': { pesNumber: 22, brand: 'New Balance' },
  // Nike
  '2013': { pesNumber: 23, brand: 'Nike' },
  '2012': { pesNumber: 24, brand: 'Nike' },
  '2011': { pesNumber: 25, brand: 'Nike' },
  '2024': { pesNumber: 26, brand: 'Nike' },
  '2023': { pesNumber: 27, brand: 'Nike' },
  '2021': { pesNumber: 28, brand: 'Nike' },
  '2022': { pesNumber: 29, brand: 'Nike' },
  '2053': { pesNumber: 30, brand: 'Nike' },
  '2052': { pesNumber: 31, brand: 'Nike' },
  '2051': { pesNumber: 32, brand: 'Nike' },
  '2063': { pesNumber: 33, brand: 'Nike' },
  '2062': { pesNumber: 34, brand: 'Nike' },
  '2061': { pesNumber: 35, brand: 'Nike' },
  // Puma
  '3043': { pesNumber: 36, brand: 'Puma' },
  '3042': { pesNumber: 37, brand: 'Puma' },
  '3041': { pesNumber: 38, brand: 'Puma' },
  '3053': { pesNumber: 39, brand: 'Puma' },
  '3052': { pesNumber: 40, brand: 'Puma' },
  '3051': { pesNumber: 41, brand: 'Puma' },
  // Umbro
  '4012': { pesNumber: 42, brand: 'Umbro' },
  '4011': { pesNumber: 43, brand: 'Umbro' },
  '4032': { pesNumber: 44, brand: 'Umbro' },
  '4031': { pesNumber: 45, brand: 'Umbro' },
  // PES
  '61': { pesNumber: 46, brand: 'PES' },
  '62': { pesNumber: 47, brand: 'PES' },
  '63': { pesNumber: 48, brand: 'PES' },
  '64': { pesNumber: 49, brand: 'PES' },
  '65': { pesNumber: 50, brand: 'PES' },
  '66': { pesNumber: 51, brand: 'PES' },
  '71': { pesNumber: 52, brand: 'PES' },
  '72': { pesNumber: 53, brand: 'PES' },
  '73': { pesNumber: 54, brand: 'PES' },
  '81': { pesNumber: 55, brand: 'PES' },
  '82': { pesNumber: 56, brand: 'PES' },
  '83': { pesNumber: 57, brand: 'PES' },
  '84': { pesNumber: 58, brand: 'PES' },
  '51': { pesNumber: 59, brand: 'PES' },
  '52': { pesNumber: 60, brand: 'PES' },
};

// ─── Gloves mapping (gloves ID → { pesNumber }) ───────────────────────────────
// IDs match the CSV values; pesNumber is the internal index shown to the user.
// ID 1 is stored as '1' in the CSV but the image file is named '001.webp'.

const GLOVES_MAPPING = {
  '101': { pesNumber: 1  },
  '102': { pesNumber: 2  },
  '901': { pesNumber: 3  },
  '201': { pesNumber: 4  },
  '211': { pesNumber: 5  },
  '311': { pesNumber: 6  },
  '301': { pesNumber: 7  },
  '601': { pesNumber: 8  },
  '701': { pesNumber: 9  },
  '801': { pesNumber: 10 },
  '1':   { pesNumber: 11 },
};

// ─── Equipment mapping helper ─────────────────────────────────────────────────

function getEquipmentData(type, id) {
  if (type === 'boots')  return BOOT_MAPPING[id];
  if (type === 'gloves') return GLOVES_MAPPING[id];
  return null;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const PES_POSITIONS = ['GK', 'CB', 'LB', 'RB', 'DMF', 'CMF', 'LMF', 'RMF', 'AMF', 'LWF', 'RWF', 'SS', 'CF'];

// Position rating columns (same order as PES_POSITIONS)
const POSITION_RATING_COLS = ['GK', 'CB', 'LB', 'RB', 'DMF', 'CMF', 'LMF', 'RMF', 'AMF', 'LWF', 'RWF', 'SS', 'CF'];

const POSITION_DISPLAY = [
  { pos: 'CF',  abbr: 'CD',   name: 'Centro delantero', category: 'forward' },
  { pos: 'SS',  abbr: 'SD',   name: 'Segundo delantero', category: 'forward' },
  { pos: 'LWF', abbr: 'EXI',  name: 'Extremo izquierdo', category: 'forward' },
  { pos: 'RWF', abbr: 'EXD',  name: 'Extremo derecho', category: 'forward' },
  { pos: 'AMF', abbr: 'MO',   name: 'Mediocampista ofensivo', category: 'midfielder' },
  { pos: 'LMF', abbr: 'MCI',  name: 'Mediocampista izquierdo', category: 'midfielder' },
  { pos: 'CMF', abbr: 'MC',   name: 'Mediocampista central', category: 'midfielder' },
  { pos: 'RMF', abbr: 'MCD',  name: 'Mediocampista derecho', category: 'midfielder' },
  { pos: 'DMF', abbr: 'MCD', name: 'Mediocampista contencion', category: 'midfielder' },
  { pos: 'LB',  abbr: 'LI',   name: 'Lateral izquierdo', category: 'defender' },
  { pos: 'CB',  abbr: 'DFC',  name: 'Defensa central', category: 'defender' },
  { pos: 'RB',  abbr: 'LD',   name: 'Lateral derecho', category: 'defender' },
  { pos: 'GK',  abbr: 'PT',   name: 'Portero', category: 'goalkeeper' },
];

const POSITION_KEYS_BY_LEGACY_LABEL = Object.fromEntries(
  POSITION_DISPLAY.flatMap(item => [[item.abbr, item.pos], [POSITION_LABELS[item.pos], item.pos]])
);

function normalizePositionKey(value) {
  const raw = String(value || '').trim();
  return PES_POSITIONS.includes(raw) ? raw : (POSITION_KEYS_BY_LEGACY_LABEL[raw] || raw);
}

const POSITION_GRID_LAYOUT = {
  'LWF': { col: 1, row: 1 },
  'CF':  { col: 2, row: 1 },
  'RWF': { col: 3, row: 1 },
  'SS':  { col: 2, row: 2 },
  'AMF': { col: 2, row: 3 },
  'LMF': { col: 1, row: 4 },
  'CMF': { col: 2, row: 4 },
  'RMF': { col: 3, row: 4 },
  'DMF': { col: 2, row: 5 },
  'LB':  { col: 1, row: 6 },
  'CB':  { col: 2, row: 6 },
  'RB':  { col: 3, row: 6 },
  'GK':  { col: 2, row: 7 },
};

// Ordered stat columns for the Habilidades section (exact game order)
const STAT_COLUMNS_ORDERED = [
  'Attacking Prowess', 'Ball Control', 'Dribbling',
  'Low Pass', 'Lofted Pass', 'Finishing',
  'Place Kicking', 'Controlled Spin', 'Header',
  'Defensive Prowess', 'Ball Winning', 'Kicking Power',
  'Speed', 'Explosive Power', 'Body Control',
  'Physical Contact', 'Jump', 'Goalkeeping',
  'Catching', 'Clearing', 'Reflexes',
  'Coverage', 'Stamina',
  'Weak Foot Usage', 'Weak Foot Acc.', 'Form', 'Injury Resistance',
];

// Playing style numeric index → Spanish label
const PLAYING_STYLE_LABELS = {
  '0':  '-',
  '1':  'Cazagoles',
  '2':  'Señuelo',
  '3':  'Hombre de área',
  '4':  'Extremo prolífico',
  '5':  'Diez clásico',
  '6':  'Jugador de huecos',
  '7':  'Omnipresente',
  '8':  'Medio escudo',
  '9':  'El destructor',
  '10': 'Atacante extra',
  '11': 'Lateral ofensivo',
  '12': 'Lateral defensivo',
  '13': 'Referente',
  '14': 'Creador de jugadas',
  '15': 'Creación',
  '16': 'Portero ofensivo',
  '17': 'Portero defensivo',
  '18': '-',
};

// Player skills S01–S28 (True/False) — Habilidades de jugador
const PLAYER_SKILLS = [
  { col: 'S01', label: 'Tijera' },
  { col: 'S02', label: 'Gambeta' },
  { col: 'S03', label: 'Marsellesa' },
  { col: 'S04', label: 'Sombrerito' },
  { col: 'S05', label: 'Amago por detrás y giro' },
  { col: 'S06', label: 'Rebote interior' },
  { col: 'S07', label: 'Cabeceador' },
  { col: 'S08', label: 'Cañonero' },
  { col: 'S09', label: 'Tiro con empeine' },
  { col: 'S10', label: 'Finaliz. acrobática' },
  { col: 'S11', label: 'Taconazo' },
  { col: 'S12', label: 'Remate primer toque' },
  { col: 'S13', label: 'Pase al primer toque' },
  { col: 'S14', label: 'Pase a profundidad' },
  { col: 'S15', label: 'Pase cruzado' },
  { col: 'S16', label: 'Centro con rosca' },
  { col: 'S17', label: 'Rabona' },
  { col: 'S18', label: 'Pase bombeado bajo' },
  { col: 'S19', label: 'Trayect. en picada' },
  { col: 'S20', label: 'Saque largo de banda' },
  { col: 'S21', label: 'Saq. meta largo' },
  { col: 'S22', label: 'Malicia' },
  { col: 'S23', label: 'Marcar hombre' },
  { col: 'S24', label: 'Delantero atrasado' },
  { col: 'S25', label: 'Despeje acrobático' },
  { col: 'S26', label: 'Capitanía' },
  { col: 'S27', label: 'Super refuerzo' },
  { col: 'S28', label: 'Espíritu de lucha' },
];

// COM playing styles P01–P07 (True/False) — Estilos de juego COM
const COM_PLAYING_STYLES = [
  { col: 'P01', label: 'Mago del balón' },
  { col: 'P02', label: 'Esquivo' },
  { col: 'P03', label: 'Misil con el balón' },
  { col: 'P04', label: 'Llegador' },
  { col: 'P05', label: 'Experto pases largos' },
  { col: 'P06', label: 'Centrador' },
  { col: 'P07', label: 'Cañonero' },
];

// ─── Appearance section/subsection definitions ────────────────────────────────

// Fields with image: path is img/appearance/{imageKey}/{value}.webp
// Fields with enum: numeric/bool value → Spanish label
// Fields with source:'player': read from the players CSV row, not appearances
// Fields with conditionalDash: show '-' when another col matches a value
// Fields with dashIfZero: show '-' when the field value is '0'
// Fields with showImageIf: show image only when value is not '0' (and not empty)

const APPEARANCE_SECTIONS = [
  {
    title: 'Cara',
    subsections: [
      {
        title: 'Color de piel / Proporción de cabeza',
        fields: [
          { col: 'Skin Colour',  label: 'Color de piel',          imageKey: 'skin_colour' },
          { col: 'Head Length',  label: 'Altura de la cabeza' },
          { col: 'Head Width',   label: 'Anchura de la cabeza' },
          { col: 'Head Depth',   label: 'Profundidad de la cabeza' },
          { col: 'Face Height',  label: 'Largo de la cara' },
          { col: 'Face Size',    label: 'Tamaño de la cara' },
        ],
      },
      {
        title: 'Ojos',
        fields: [
          { col: 'Upper Eyelid Type',        label: 'Tipo de párpado superior',   imageKey: 'upper_eyelid' },
          { col: 'Bottom Eyelid Type',       label: 'Tipo de párpado inferior',   imageKey: 'bottom_eyelid' },
          { col: 'Eye Height',               label: 'Altura de los ojos' },
          { col: 'Horizontal Eye Position',  label: 'Posición horizontal ojos' },
          { col: 'Iris Colour',              label: 'Color del iris',             imageKey: 'iris_colour' },
          { col: 'Pupil Size',               label: 'Tamaño del iris' },
          { col: 'Upper Eyelid Ht. (Inner)', label: 'Alt. Párpado sup. (I.)' },
          { col: 'Upper Eyelid Wd. (Inner)', label: 'Ancho Párpado sup. (I.)' },
          { col: 'Upper Eyelid Ht. (Outer)', label: 'Alt. Párpado sup. (E.)' },
          { col: 'Upper Eyelid Wd. (Outer)', label: 'Ancho Párpado sup. (E.)' },
          { col: 'Inner Eye Height',         label: 'Altura interior ojos' },
          { col: 'Inner Eye Position',       label: 'Posición interior de ojos' },
          { col: 'Eye Corner Height',        label: 'Altura exterior ojos' },
          { col: 'Outer Eye Position',       label: 'Posición exterior de ojos' },
          { col: 'Bottom Eyelid Height',     label: 'Altura Párpado Inferior' },
          { col: 'Eye Depth',                label: 'Prof. de los ojos' },
        ],
      },
      {
        title: 'Frente / Cejas',
        fields: [
          { col: 'Forehead',            label: 'Frente',               imageKey: 'forehead' },
          { col: 'Eyebrow Type',        label: 'Estilo de cejas',      imageKey: 'eyebrow_type' },
          { col: 'Eyebrow Thickness',   label: 'Espesor de cejas' },
          { col: 'Eyebrow Style',       label: 'Tipo de cejas',        enum: { '0': 'Fina', '1': 'Normal', '2': 'Gruesa' } },
          { col: 'Eyebrow Density',     label: 'Densidad de cejas' },
          { col: 'Eyebrow Colour R',    label: 'Color de cejas R',   noPlus: true },
          { col: 'Eyebrow Colour G',    label: 'Color de cejas V',   noPlus: true },
          { col: 'Eyebrow Colour B',    label: 'Color de cejas A',   noPlus: true },
          { col: 'Inner Eyebrow Height',label: 'Altura interior cejas' },
          { col: 'Brow Width',          label: 'Ancho del entrecejo' },
          { col: 'Outer Edyebrow Height',label: 'Altura exterior cejas' },
          { col: 'Temple Width',        label: 'Ancho de la sien' },
          { col: 'Eyebrow Depth',       label: 'Profundidad de las cejas' },
        ],
      },
      {
        title: 'Nariz',
        fields: [
          { col: 'Nose Type',      label: 'Tipo de nariz',         imageKey: 'nose_type' },
          { col: 'Laughter Lines', label: 'Arrugas',               imageKey: 'laughter_lines' },
          { col: 'Nose Height',    label: 'Altura de la nariz' },
          { col: 'Nostril Width',  label: 'Tamaño fosas nasales' },
          { col: 'Nose Width',     label: 'Grosor de la nariz' },
          { col: 'Nose Tip Depth', label: 'Profundidad punta nariz' },
          { col: 'Nose Depth',     label: 'Profundidad nariz' },
        ],
      },
      {
        title: 'Boca',
        fields: [
          { col: 'Upper Lip Type',     label: 'Tipo labio sup.',    imageKey: 'upper_lip' },
          { col: 'Lower Lip Type',     label: 'Tipo labio inf.',    imageKey: 'lower_lip' },
          { col: 'Mouth Position',     label: 'Posición de la boca' },
          { col: 'Lip Size',           label: 'Tamaño labios' },
          { col: 'Lip Width',          label: 'Ancho de labio' },
          { col: 'Mouth Corner Height',label: 'Alt. comisuras lab.' },
          { col: 'Mouth Depth',        label: 'Profundidad de boca' },
        ],
      },
      {
        title: 'Vello Facial',
        fields: [
          { col: 'Facial Hair Type',    label: 'Tipo vello fac.',          imageKey: 'facial_hair', conditionalLabel: { value: '1', label: 'No' } },
          { col: 'Facial Hair Colour R',label: 'Color del vello facial R', noPlus: true, conditionalDash: { col: 'Facial Hair Type', value: '1' } },
          { col: 'Facial Hair Colour G',label: 'Color del vello facial V', noPlus: true, conditionalDash: { col: 'Facial Hair Type', value: '1' } },
          { col: 'Facial Hair Colour B',label: 'Color del vello facial A', noPlus: true, conditionalDash: { col: 'Facial Hair Type', value: '1' } },
          { col: 'Thickness',           label: 'Espesura',                              conditionalDash: { col: 'Facial Hair Type', value: '1' } },
        ],
      },
      {
        title: 'Mejillas / Maxilar / Mentón',
        fields: [
          { col: 'Cheek Type',    label: 'Tipo mejillas',              imageKey: 'cheek_type' },
          { col: 'Neck Line Type',label: 'Tipo de línea del cuello',   imageKey: 'neck_line' },
          { col: 'Cheekbones',    label: 'Pómulos' },
          { col: 'Chin Height',   label: 'Altura del mentón' },
          { col: 'Chin Width',    label: 'Ancho del mentón' },
          { col: 'Jaw Height',    label: 'Altura del maxilar' },
          { col: 'Jawline',       label: 'Línea del maxilar' },
          { col: 'Chin Depth',    label: 'Profundidad del mentón' },
        ],
      },
      {
        title: 'Orejas',
        fields: [
          { col: 'Ear Length', label: 'Largo de orejas' },
          { col: 'Ear Width',  label: 'Ancho de orejas' },
          { col: 'Ear Angle',  label: 'Ángulo de la oreja' },
        ],
      },
    ],
  },
  {
    title: 'Peinado',
    subsections: [
      {
        title: 'General',
        fields: [
          { col: 'Overall - Style',         label: 'Estilo',    enum: { '0': '-', '1': 'Normal', '2': 'Seco', '3': 'Mohicano', '4': 'Afro', '5': 'Rastas', '6': 'Trenzado', '7': 'Especial' } },
          { col: 'Overall - Length',        label: 'Longitud',  enum: { '0': '-', '1': 'Afeitado', '2': 'Muy corto', '3': 'Corto', '4': 'Mediano', '5': 'Largo' }, notApplicableWhen: { col: 'Overall - Style', value: '7' } },
          { col: 'Overall - Wave Level',    label: 'Ondulado',  notApplicableWhen: { col: 'Overall - Style', value: '7' } },
          { col: 'Overall - Hair Variation',label: 'Variación del pelo', imageKey: 'hair_variation' },
        ],
      },
      {
        title: 'Delante',
        fields: [
          { col: 'Font - Style',          label: 'Estilo',        enum: { '0': '-', '1': 'Arriba', '2': 'Abajo', '3': 'Hacia atrás' }, conditionalDash: { col: 'Overall - Style', value: '7' } },
          { col: 'Font - Parted',         label: 'Con raya',      enum: { '0': '-', '1': 'No', '2': 'Izquierda 2', '3': 'Izquierda 1', '4': 'Centro', '5': 'Derecha 1', '6': 'Derecha 2' }, conditionalDash: { col: 'Overall - Style', value: '7' } },
          { col: 'Font - Hairline',       label: 'A raíz',        enum: { '0': '-', '1': 'Tipo 1', '2': 'Tipo 2', '3': 'Tipo 3' }, conditionalDash: { col: 'Overall - Style', value: '7' } },
          { col: 'Font - Forehead Width', label: 'Ancho de frente', enum: { '0': '-', '1': 'Estrecha', '2': 'Normal', '3': 'Amplia' }, conditionalDash: { col: 'Overall - Style', value: '7' } },
        ],
      },
      {
        title: 'Lateral / Atrás',
        fields: [
          { col: 'Side/Back - Style',   label: 'Estilo',    enum: { '0': '-', '1': 'Normal', '2': 'Menos volumen', '3': 'Menos lateral', '4': 'Recortado' }, conditionalDash: { col: 'Overall - Style', value: '7' } },
          { col: 'Side/Back - Cropped', label: 'Recortado', showImageIf: true, imageKey: 'hair_cropped', conditionalDash: { col: 'Overall - Style', value: '7' } },
        ],
      },
      {
        title: 'Color de pelo / Accesorios',
        fields: [
          { col: 'Hair Colour',    label: 'Color de pelo',    imageKey: 'hair_colour' },
          { col: 'Hair Colour R',  label: 'Color de pelo R',  noPlus: true },
          { col: 'Hair Colour G',  label: 'Color de pelo V',  noPlus: true },
          { col: 'Hair Colour B',  label: 'Color de pelo A',  noPlus: true },
          { col: 'Accessories',    label: 'Accesorios',       enum: { 'False': 'No', 'True': 'Sí' } },
          { col: 'Accessory Colour',label: 'Color de accesorio', noPlus: true },
        ],
      },
    ],
  },
  {
    title: 'Físico',
    subsections: [
      {
        title: null,
        fields: [
          { col: 'Height',            label: 'Altura (cm)',          source: 'player', noPlus: true },
          { col: 'Weight',            label: 'Peso (kg)',            source: 'player', noPlus: true },
          { col: 'Neck Length',       label: 'Longitud del cuello' },
          { col: 'Neck Size',         label: 'Anchura del cuello' },
          { col: 'Shoulder Height',   label: 'Altura de hombros' },
          { col: 'Shoulder Width',    label: 'Anchura de hombros' },
          { col: 'Chest Measurement', label: 'Medida del pecho' },
          { col: 'Waist Size',        label: 'Grosor cintura' },
          { col: 'Arm Size',          label: 'Medida de brazos' },
          { col: 'Thigh Size',        label: 'Grosor muslos' },
          { col: 'Calf Size',         label: 'Grosor pantorrillas' },
          { col: 'Leg Length',        label: 'Longitud de piernas' },
          { col: 'Arm Length',        label: 'Longitud del brazo' },
        ],
      },
    ],
  },
  {
    title: 'Forma de vestir',
    subsections: [
      {
        title: null,
        fields: [
          { col: 'Boots',              label: 'Calzado',                       imageKey: 'boots', imagePath: 'img/boots', bootDisplay: true, zeroLabel: 'Botines por defecto' },
          { col: 'Wrist taping',       label: 'Vendaje',                       enum: { '0': 'No', '1': 'Derecha', '2': 'Izquierda', '3': 'Ambos' } },
          { col: 'Wrist Tape Colou',   label: 'Color vendaje muñeca',          conditionalDash: { col: 'Wrist taping', value: '0' }, enum: { '0': 'Color uniforme', '1': 'Blanco', '2': 'Negro', '3': 'Beige' } },
          { col: 'Ankle Taping',       label: 'Vendaje tobillo',               enum: { '0': 'No', '1': 'Sí' } },
          { col: 'Player Gloves',      label: 'Guantes',                       enum: { '0': 'No', '1': 'Para invierno' } },
          { col: 'Colour',             label: 'Color de guantes',              conditionalDash: { col: 'Player Gloves', value: '0' } },
          { col: 'Gloves',             label: 'Guantes portero',               imageKey: 'gloves', bootDisplay: true, zeroLabel: 'Guantes por defecto', gkOnly: true },
          { col: 'Undershorts',        label: 'Calentadores',                  enum: { '0': 'V: No / I: No', '1': 'V: No / I: Largo', '2': 'V: Corto / I: Corto', '3': 'V: Corto / I: Largo' } },
          { col: 'Shirttail',          label: 'Estilo de la camiseta',         enum: { '0': 'Dentro', '1': 'Fuera' } },
          { col: 'Sock Length',        label: 'Largo de las calcetas',         enum: { '0': 'Normal', '1': 'Corto', '2': 'Largo' } },
          { col: 'Long-Sleeved Inners',label: 'Playera interior manga larga',  enum: { '0': 'No', '1': 'Normal', '2': 'Cuello tortuga' } },
        ],
      },
    ],
  },
  {
    title: 'Movimiento',
    subsections: [
      {
        title: 'Drible',
        fields: [
          { col: 'Drib. Hunching', label: 'Encorvadura', source: 'player', noPlus: true },
          { col: 'Drib. Arm Move.',label: 'Mov. de brazo', source: 'player', noPlus: true },
        ],
      },
      {
        title: 'Animación de carrera',
        fields: [
          { col: 'Run. Hunching', label: 'Encorvadura', source: 'player', noPlus: true },
          { col: 'Run. Arm Move.',label: 'Mov. de brazo', source: 'player', noPlus: true },
        ],
      },
      {
        title: 'Animación de disparo',
        fields: [
          { col: 'Corner Kicks', label: 'Tiro de esquina', source: 'player', noPlus: true },
          { col: 'Free Kicks',   label: 'Tiro libre',      source: 'player', noPlus: true },
          { col: 'Penalty Kick', label: 'Penal',           source: 'player', noPlus: true },
        ],
      },
      {
        title: 'Celebración de goles',
        fields: [
          { col: 'Celebration 1', label: 'Celebración de goles 1', source: 'player', noPlus: true, zeroLabel: 'No' },
          { col: 'Celebration 2', label: 'Celebración de goles 2', source: 'player', noPlus: true, zeroLabel: 'No' },
        ],
      },
    ],
  },
];

// ─── Radar chart ─────────────────────────────────────────────────────────────

function computeRadarAttributes(player) {
  const avg = (...keys) => {
    const vals = keys.map(k => parseInt(player[k], 10)).filter(v => !isNaN(v));
    if (!vals.length) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  };
  const posIdx = parseInt(player['POS'], 10);
  const isGK = posIdx === 0;
  if (isGK) {
    return {
      PAS: avg('Low Pass', 'Lofted Pass', 'Controlled Spin', 'Place Kicking'),
      TIR: avg('Finishing', 'Attacking Prowess'),
      FIS: avg('Physical Contact'),
      DEF: avg('Defensive Prowess'),
      VEL: avg('Speed'),
      DRI: avg('Dribbling', 'Ball Control'),
      POR: avg('Goalkeeping', 'Catching', 'Clearing', 'Reflexes', 'Coverage'),
    };
  }
  return {
    PAS: avg('Low Pass', 'Lofted Pass', 'Controlled Spin', 'Place Kicking'),
    TIR: avg('Finishing', 'Attacking Prowess'),
    FIS: avg('Physical Contact', 'Stamina'),
    DEF: avg('Defensive Prowess'),
    RIT: avg('Speed', 'Explosive Power'),
    DRI: avg('Dribbling', 'Ball Control'),
    POR: avg('Goalkeeping', 'Catching', 'Clearing', 'Reflexes', 'Coverage'),
  };
}

function drawRadar(canvasId, attrs) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const cx = W / 2;
  const cy = H / 2;
  const maxR = Math.min(cx, cy) - 42;
  const MIN_VAL = 40;
  const MAX_VAL = 99;
  const labels = Object.keys(attrs);
  const values = Object.values(attrs);
  const n = labels.length;

  ctx.clearRect(0, 0, W, H);

  // Grid rings (5 levels, center = MIN_VAL)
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

  // Data polygon fill (center = MIN_VAL)
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    const r = Math.max(0, (values[i] - MIN_VAL) / (MAX_VAL - MIN_VAL)) * maxR;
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
    const r = Math.max(0, (values[i] - MIN_VAL) / (MAX_VAL - MIN_VAL)) * maxR;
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

  // Labels: attribute name only (no numeric value)
  ctx.textAlign = 'center';
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    const labelR = maxR + 24;
    const lx = cx + labelR * Math.cos(angle);
    const ly = cy + labelR * Math.sin(angle);

    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.fillStyle = '#eaeaea';
    ctx.textBaseline = 'middle';
    ctx.fillText(i18nLookup('radar', labels[i], labels[i]), lx, ly);
  }
}

// ─── Special attribute configuration ─────────────────────────────────────────

// Stat bar range for standard attributes (PES stats go from 40 to 99)
const STAT_MIN = 40;
const STAT_MAX = 99;

// Attributes that use special ranges and should NOT use standard 40-99 bars
const SPECIAL_ATTRS = {
  'Weak Foot Usage':   { max: 4 },
  'Weak Foot Acc.':    { max: 4 },
  'Form':              { max: 8 },
  'Injury Resistance': { max: 3 },
};

// ─── Rendering helpers ────────────────────────────────────────────────────────

function renderStatRow(label, value, col) {
  const v = parseInt(value, 10) || 0;
  // Special attributes: render as bar scaled to their own range
  if (col && SPECIAL_ATTRS[col]) {
    const { max } = SPECIAL_ATTRS[col];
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
  // Normal stat: scale bar from STAT_MIN to STAT_MAX
  const barColor = statColor(value);
  const textColor = statTextColor(barColor);
  const pct = Math.max(0, Math.min(100, ((v - STAT_MIN) / (STAT_MAX - STAT_MIN)) * 100));
  return `<div class="stat-row">
    <span class="stat-name">${label}</span>
    <span class="stat-value" style="background:${barColor};color:${textColor}">${value || '–'}</span>
    <div class="stat-bar-container">
      <div class="stat-bar" style="width:${pct}%;background:${barColor}"></div>
    </div>
  </div>`;
}

function renderPositionGrid(player) {
  const cells = POSITION_RATING_COLS.map(pos => {
    const val = parseInt(player[pos], 10);
    let profDisplay, profClass;
    if (isNaN(val)) {
      profDisplay = '–';
      profClass = '';
    } else if (val === 0) {
      profDisplay = 'C';
      profClass = 'pos-prof-c';
    } else if (val === 1) {
      profDisplay = 'B';
      profClass = 'pos-prof-b';
    } else {
      profDisplay = 'A';
      profClass = 'pos-prof-a';
    }
    return `<div class="pos-rating-cell">
      <div class="pos-rating-label">${translatePosition(pos)}</div>
      <div class="pos-rating-value ${profClass}">${profDisplay}</div>
    </div>`;
  }).join('');
  return `<div class="pos-rating-grid">${cells}</div>`;
}

function renderHabilidades(player) {
  const rows = STAT_COLUMNS_ORDERED
    .filter(col => player[col] !== undefined && player[col] !== '')
    .map(col => renderStatRow(translateStat(col), player[col], col))
    .join('');
  return `<div class="player-section">
    <div class="sp-stat-mode">
      <button type="button" aria-pressed="true" data-i18n="spdb.order">${t('spdb.order')}</button>
      <button type="button" aria-pressed="false" data-i18n="spdb.categories">${t('spdb.categories')}</button>
    </div>
    <div class="stats-list">${rows}</div>
  </div>`;
}

function setupStatViews(content, player) {
  const list = content.querySelector('#tab-stats .stats-list');
  const buttons = content.querySelectorAll('.sp-stat-mode button');
  const rows = [...list.children];
  const columns = STAT_COLUMNS_ORDERED.filter(col => player[col] !== undefined && player[col] !== '');
  const categories = {
    attack: STAT_COLUMNS_ORDERED.slice(0,9),
    defence: ['Defensive Prowess','Ball Winning'],
    physical: [...STAT_COLUMNS_ORDERED.slice(11,17),'Stamina'],
    keeper: STAT_COLUMNS_ORDERED.slice(17,22),
    other: STAT_COLUMNS_ORDERED.slice(23)
  };
  buttons.forEach((button,index) => button.onclick = () => {
    buttons.forEach(b => b.setAttribute('aria-pressed', b === button));
    if (!index) return list.replaceChildren(...rows);
    const blocks = [];
    for (const [key, fields] of Object.entries(categories)) {
      const selected = rows.filter((_,i)=>fields.includes(columns[i]));
      if (!selected.length) continue;
      const block = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = t('spdb.'+key);
      block.append(title,...selected);
      blocks.push(block);
    }
    list.replaceChildren(...blocks);
  });
}

function renderEstiloDeJuego(player) {
  const val = player['PlayingStyle'] || '';
  const styleName = playingStyleLabel(val) || (val ? `${t('filters.playingStyle')} ${val}` : '-');
  const isEmpty = !val || val === '0' || val === '18' || styleName === '-';
  return `<div class="player-section">
    <h3 class="player-section-title">${t('player.roles')}</h3>
    <div class="skill-items-list">
      <div class="skill-item-row${isEmpty ? ' skill-item-empty' : ''}">${isEmpty ? '-' : styleName}</div>
    </div>
  </div>`;
}

function renderHabilidadesJugador(player) {
  const active = PLAYER_SKILLS.filter(s => player[s.col] === 'True');
  const content = active.length
    ? `<div class="skill-items-list">${active.map(s => `<div class="skill-item-row">${pairLabel('playerSkills', s.col, s.label)}</div>`).join('')}</div>`
    : `<div class="skill-items-list"><div class="skill-item-row skill-item-empty">-</div></div>`;
  return `<div class="player-section">
    <h3 class="player-section-title">${t('player.playerSkills')}</h3>
    ${content}
  </div>`;
}

function renderEstilosJuegoCOM(player) {
  const active = COM_PLAYING_STYLES.filter(s => player[s.col] === 'True');
  const content = active.length
    ? `<div class="skill-items-list">${active.map(s => `<div class="skill-item-row">${pairLabel('comStyles', s.col, s.label)}</div>`).join('')}</div>`
    : `<div class="skill-items-list"><div class="skill-item-row skill-item-empty">-</div></div>`;
  return `<div class="player-section">
    <h3 class="player-section-title">${t('player.comStyles')}</h3>
    ${content}
  </div>`;
}

function appearanceImagePath(imageKey, value) {
  if (imageKey === 'boots')  return `img/boots/${value}.webp`;
  if (imageKey === 'gloves') return `img/gloves/${String(value).padStart(3, '0')}.webp`;
  return `img/appearance/${imageKey}/${value}.webp`;
}

function appearanceSectionTitle(title) {
  return title ? i18nLookup('appearanceSections', title, title) : '';
}

function appearanceFieldLabel(field) {
  const label = field.label || field.col;
  // Match the static editor fallback when a language lacks a PES entry.
  return I18N_MAPS.appearanceFields?.[getCurrentLanguage()]?.[field.col] || label;
}

function appearanceEnumLabel(value) {
  return i18nLookup('appearanceEnums', value, value);
}

function renderAppearanceField(field, appearance, player) {
  const source = field.source === 'player' ? player : appearance;
  const rawVal = source ? (source[field.col] !== undefined ? source[field.col] : '') : '';
  const fieldLabel = appearanceFieldLabel(field);

  // Conditional dash: show '-' when a dependency column matches a specific value
  if (field.conditionalDash) {
    const depVal = appearance ? (appearance[field.conditionalDash.col] || '') : '';
    if (depVal === field.conditionalDash.value) {
      return renderAppearanceRow(fieldLabel, '-', null, null);
    }
  }

  // gkOnly: show '-' if player is not a GK (POS index 0 = GK)
  if (field.gkOnly) {
    const posIdx = parseInt(player ? (player['POS'] || '') : '', 10);
    if (isNaN(posIdx) || posIdx !== 0) {
      return renderAppearanceRow(fieldLabel, '-', null, null);
    }
  }

  // notApplicableWhen: show '*' when a dependency column matches a specific value
  if (field.notApplicableWhen) {
    const depVal = appearance ? (appearance[field.notApplicableWhen.col] || '') : '';
    if (depVal === field.notApplicableWhen.value) {
      return renderAppearanceRow(fieldLabel, '*', null, null);
    }
  }

  // conditionalLabel: show a specific label when rawVal matches the given value (takes priority over imageKey)
  if (field.conditionalLabel && rawVal === field.conditionalLabel.value) {
    return renderAppearanceRow(fieldLabel, appearanceEnumLabel(field.conditionalLabel.label), null, null);
  }

  // zeroLabel: show a custom label (e.g. "No") when value is '0'
  if (field.zeroLabel !== undefined && rawVal === '0') {
    return renderAppearanceRow(fieldLabel, appearanceEnumLabel(field.zeroLabel), null, null);
  }

  // dashIfZero: show '-' if value is '0'
  if (field.dashIfZero && rawVal === '0') {
    return renderAppearanceRow(fieldLabel, '-', null, null);
  }

  const displayVal = rawVal !== undefined && rawVal !== '' ? rawVal : '-';

  // Enum translation
  if (field.enum) {
    const translated = field.enum[rawVal];
    const label = translated !== undefined ? appearanceEnumLabel(translated) : displayVal;
    return renderAppearanceRow(fieldLabel, label, null, null);
  }

  // imageKey with bootDisplay: show equipment image using ID, display 2-digit PES number
  if (field.imageKey && field.bootDisplay && rawVal) {
    const imgPath = appearanceImagePath(field.imageKey, rawVal);
    const info = getEquipmentData(field.imageKey, rawVal);
    let displayText;
    if (info) {
      displayText = String(info.pesNumber).padStart(2, '0');
    } else {
      displayText = rawVal;
    }
    return renderAppearanceRow(fieldLabel, displayText, imgPath, field.imageKey);
  }

  // imageKey: always show image for the field when value is present
  if (field.imageKey && rawVal) {
    const imgPath = appearanceImagePath(field.imageKey, rawVal);
    return renderAppearanceRow(fieldLabel, rawVal, imgPath, field.imageKey);
  }

  // showImageIf: show image only when value is non-zero and non-empty (e.g. Side/Back - Cropped)
  if (field.showImageIf && rawVal && rawVal !== '0') {
    const imgPath = appearanceImagePath(field.imageKey, rawVal);
    return renderAppearanceRow(fieldLabel, rawVal, imgPath, field.imageKey);
  }

  const numVal = Number(displayVal);
  const isNumeric = !isNaN(numVal) && displayVal !== '' && displayVal !== '-';
  let formattedVal;
  if (isNumeric && !field.noPlus) {
    formattedVal = numVal >= 0 ? '+' + numVal : String(numVal);
  } else {
    formattedVal = displayVal;
  }
  return renderAppearanceRow(fieldLabel, formattedVal, null, null);
}

function renderAppearanceRow(label, value, imgPath, imageKey) {
  let valueHtml;
  if (imgPath) {
    const fallback = `img/appearance/placeholder.webp`;
    valueHtml = `<span class="face-data-value face-data-with-img">
      <img loading="lazy" width="42" height="42" class="appearance-thumb" src="${imgPath}"
        onerror="this.onerror=null;this.src='${fallback}'"
        alt="${imageKey || ''}" title="${value}">
      <span class="appearance-thumb-val">${value}</span>
    </span>`;
  } else {
    const VALUE_EXTRA_CLASS = { '-': ' face-data-dash', '*': ' face-data-na' };
    const extraClass = VALUE_EXTRA_CLASS[value] || '';
    valueHtml = `<span dir="auto" class="face-data-value${extraClass}">${value}</span>`;
  }
  return `<div class="face-data-row">
    <span class="face-data-label">${escapeHtml(label)}</span>
    ${valueHtml}
  </div>`;
}

function renderFaceData(appearance, player, baseCopyPlayerName, isScanned) {
  if (!appearance && !player) {
    return `<div class="appearance-empty">${t('player.noAppearance')}</div>`;
  }

  // Check if the player has a scanned face (Id_Face ≠ 0)
  const idFace = appearance ? (appearance['Id_Face'] || '0') : '0';
  const hasScannedFace = idFace !== '0';

  // Determine which sections to show:
  // - Scanned player (in-game scan) or player using another's face: skip Cara and Peinado
  // - Normal player: show all sections
  const sectionsToShow = (isScanned || hasScannedFace)
    ? APPEARANCE_SECTIONS.slice(2)
    : APPEARANCE_SECTIONS;

  // Build notice HTML
  let noticeHtml = '';
  if (isScanned) {
    noticeHtml = `<div class="scanned-face-notice">
        <span class="scanned-face-icon">i</span>
        ${t('player.scanned')}
      </div>`;
  } else if (hasScannedFace) {
    noticeHtml = `<div class="scanned-face-notice">
        <span class="scanned-face-icon">i</span>
        ${baseCopyPlayerName
          ? t('player.usesBaseFace', { name: escapeHtml(baseCopyPlayerName) })
          : t('player.usesBaseFaceUnknown')}
      </div>`;
  }

  const navButtons = sectionsToShow.map((section, i) =>
    `<button class="appearance-section-btn${i === 0 ? ' active' : ''}" onclick="switchAppearanceSection(${i})">${appearanceSectionTitle(section.title)}</button>`
  ).join('');

  const sectionsHtml = sectionsToShow.map((section, i) => {
    const subsectionsHtml = section.subsections.map(sub => {
      const fieldsHtml = sub.fields
        .map(field => renderAppearanceField(field, appearance, player))
        .join('');
      if (!fieldsHtml) return '';
      const subTitle = sub.title
        ? `<h3 class="face-subsection-title">${appearanceSectionTitle(sub.title)}</h3>`
        : '';
      return `<div class="face-subsection">${subTitle}<div class="face-data-grid">${fieldsHtml}</div></div>`;
    }).join('');

    if (!subsectionsHtml) return '';
    return `<div class="face-section${i === 0 ? ' active' : ''}" id="appearance-section-${i}">
      ${subsectionsHtml}
    </div>`;
  }).join('');

  return `${noticeHtml}
<div class="appearance-section-nav">${navButtons}</div>
<div class="appearance-section-panels">${sectionsHtml}</div>`;
}

// ─── Tab switching ────────────────────────────────────────────────────────────

function switchAppearanceSection(idx) {
  document.querySelectorAll('.appearance-section-btn').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
  document.querySelectorAll('.face-section').forEach((panel, i) => {
    panel.classList.toggle('active', i === idx);
  });
}

// A narrow desktop or a touch-enabled laptop is not a phone.
function isEditorPhone() {
  if (!navigator.maxTouchPoints) return false;
  if (navigator.userAgentData) return navigator.userAgentData.mobile;
  return /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent);
}

// The guide reuses the rendered rows, including equipment numbers and dependent fields.
function setupRecreation(content, player) {
  const root = content.querySelector('#tab-appearance');
  const nav = root.querySelector('.appearance-section-nav');
  if (!nav) return;
  const panels = [...root.querySelectorAll('.face-section')];
  const buttons = [...nav.children];
  const zoom = document.createElement('dialog');
  zoom.className = 'sp-kit-preview';
  root.append(zoom);
  function enlarge(image, label) {
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.textContent = t('spdb.close');
    dismiss.onclick = () => zoom.close();
    const preview = image.cloneNode();
    preview.removeAttribute('class');
    preview.removeAttribute('width');
    preview.removeAttribute('height');
    preview.alt = label;
    zoom.replaceChildren(preview, document.createTextNode(label), dismiss);
    zoom.showModal();
  }
  const refs = document.createElement('aside');
  refs.className = 'sp-references';
  const layout = document.createElement('div');
  layout.className = 'sp-editor';
  nav.before(layout);
  layout.append(nav, root.querySelector('.appearance-section-panels'), refs);
  const groups = [];
  const select = document.createElement('select');
  select.className = 'sp-index';
  select.setAttribute('aria-label', t('spdb.index'));
  layout.before(select);
  panels.forEach((panel, section) => {
    const button = buttons[section];
    const name = button.textContent.trim();
    const index = document.createElement('div');
    button.after(index);
    button.removeAttribute('onclick');
    const first = groups.length;
    button.onclick = () => { activate(first); linkToGroup(first); };
    panel.querySelectorAll('.face-subsection').forEach((sub, n) => {
      const title = sub.querySelector('h3')?.textContent || name;
      const id = groups.length;
      const rows = [...sub.querySelectorAll('.face-data-row')];
      const link = document.createElement('button');
      link.type = 'button';
      link.textContent = title;
      link.onclick = () => { activate(id); linkToGroup(id); };
      if (title !== name) index.append(link);
      select.add(new Option(title === name ? name : name+' / '+title, id));
      groups.push({section, sub, rows, link, key: 'pes-'+section+'-'+n});
      rows.forEach(row => {
        row.tabIndex = 0;
        row.setAttribute('role','button');
        row.onclick = () => focusRow(row);
        row.onkeydown = e => {
          if (['Enter',' '].includes(e.key)) { e.preventDefault(); row.click(); }
        };
      });
    });
  });
  let current = 0, offset = 0;
  const key = 'spdb:guide:v5:'+player.Id;
  // Share a subsection without hardcoding the language or slug.
  const linkToGroup = id => {
    const url = new URL(location.href);
    url.hash = groups[id].key;
    history.replaceState(history.state, '', url);
    layout.scrollIntoView({block:'start'});
  };

  const guide = document.createElement('dialog');
  guide.className = 'sp-guide';
  guide.setAttribute('aria-label',t('spdb.recreate'));
  guide.innerHTML = `<header><strong>${escapeHtml(player.Name)} · ${t('spdb.recreate')}</strong>
    <button type="button" aria-label="${t('spdb.close')}">×</button></header>
    <progress></progress><div class="sp-steps"></div>
    <footer><output aria-live="polite"></output><button type="button">${t('spdb.prev')}</button><button class="sp-action" type="button"></button></footer>`;
  if (isEditorPhone()) root.append(guide);
  if (navigator.wakeLock) {
    const option = document.createElement('label');
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    option.append(toggle, ' '+t('spdb.awake'));
    guide.append(option);
    let lock;
    toggle.onchange = async () => {
      if (!toggle.checked) return lock?.release();
      try {
        lock = await navigator.wakeLock.request('screen');
        if (!guide.open || !toggle.checked) return lock.release();
        lock.addEventListener('release', () => { toggle.checked = false; });
      } catch { toggle.checked = false; }
    };
    guide.addEventListener('close', () => { toggle.checked = false; lock?.release(); });
  }
  const steps = guide.querySelector('.sp-steps');
  const picker = select.cloneNode(true);
  picker.classList.remove('sp-index');
  steps.before(picker);
  const [close,prev,next] = guide.querySelectorAll('button');
  function focusRow(row) {
    const group = groups[current];
    offset = group.rows.indexOf(row);
    group.rows.forEach(r => r.setAttribute('aria-pressed', r === row));
    if (guide.open) {
      const active = steps.children[offset];
      [...steps.children].forEach(r => r.setAttribute('aria-pressed', r === active));
      active.scrollIntoView({block:'nearest'});
      const progress = guide.querySelector('progress');
      progress.max = groups.reduce((sum,g)=>sum+g.rows.length,0);
      progress.value = groups.slice(0,current).reduce((sum,g)=>sum+g.rows.length,offset+1);
      guide.querySelector('output').textContent = (offset+1)+' / '+group.rows.length;
      prev.disabled = progress.value === 1;
      next.textContent = t(progress.value === progress.max ? 'spdb.finish':'spdb.next');
      try { localStorage.setItem(key, JSON.stringify([current,offset])); } catch {}
    }
  }
  function activate(id, start = 0) {
    current = id;
    const group = groups[id];
    select.selectedIndex = picker.selectedIndex = id;
    switchAppearanceSection(group.section);
    buttons.forEach((b,i) => {
      b.nextElementSibling.hidden = i !== group.section;
      b.setAttribute('aria-expanded', i === group.section);
    });
    groups.forEach(g => {
      g.sub.hidden = g !== group;
      g.link.setAttribute('aria-current',g === group);
    });
    refs.innerHTML = `<h3>${t('spdb.reference')}</h3>`;
    for (const row of group.rows) {
      const image = row.querySelector('img');
      if (!image) continue;
      const figure = document.createElement('figure');
      const caption = document.createElement('figcaption');
      caption.textContent = row.textContent.trim().replace(/\s+/g,' ');
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.setAttribute('aria-label',caption.textContent);
      trigger.append(image.cloneNode());
      trigger.onclick = () => enlarge(image,caption.textContent);
      figure.append(trigger, caption);
      refs.append(figure);
    }
    layout.classList.toggle('no-images',refs.children.length === 1);
    if (guide.open) {
      steps.replaceChildren(...group.rows.map(row => {
        const clone = row.cloneNode(true);
        clone.onclick = e => {
          row.click();
          if (e.target.matches('img')) enlarge(e.target, row.textContent.trim().replace(/\s+/g,' '));
        };
        clone.onkeydown = row.onkeydown;
        return clone;
      }));
    }
    focusRow(group.rows[start] || group.rows[0]);
  }
  select.onchange = () => { activate(select.selectedIndex); linkToGroup(current); };
  picker.onchange = () => activate(picker.selectedIndex);
  close.onclick = () => guide.close();
  guide.addEventListener('close', () => {
    if (location.hash.startsWith('#pes-')) {
      const url = new URL(location.href);
      url.hash = groups[current].key;
      history.replaceState(history.state,'',url);
    }
  });
  prev.onclick = () => offset ? focusRow(groups[current].rows[offset-1]) :
    activate(current-1,groups[current-1].rows.length-1);
  next.onclick = () => {
    const row = groups[current].rows[offset+1];
    if (row) return focusRow(row);
    if (current+1 < groups.length) return activate(current+1);
    try { localStorage.removeItem(key); } catch {}
    guide.close();
    activate(0);
  };
  content.querySelectorAll('[data-recreate]').forEach(btn => btn.onclick = () => {
    guide.showModal();
    activate(current,offset);
  });
  let saved;
  if (isEditorPhone()) { try { saved = JSON.parse(localStorage.getItem(key)); } catch {} }
  const linked = groups.findIndex(group => '#'+group.key === location.hash);
  if (linked >= 0) {
    activate(linked);
    requestAnimationFrame(() => layout.scrollIntoView({block:'start'}));
  } else if (groups[saved?.[0]]?.rows[saved[1]]) activate(saved[0],saved[1]);
  else activate(0);
}
let playerNavAbortController;
function initPlayerPageNavigation(content) {
  playerNavAbortController?.abort();
  playerNavAbortController = new AbortController();
  const { signal } = playerNavAbortController;
  const nav = content.querySelector('.player-page-nav');
  if (!nav) return;
  const links = [...nav.querySelectorAll('a[href^="#"]')];
  const sections = links.map(link => document.getElementById(link.hash.slice(1)));
  const header = document.getElementById('header');
  const offset = () => (header?.getBoundingClientRect().height || 0) + nav.getBoundingClientRect().height + 12;
  const setActive = id => {
    links.forEach(link => {
      const active = link.hash === `#${id}`;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  };
  const updateActive = () => {
    const threshold = Math.max(offset() + 16, window.innerHeight * .35);
    let current = sections[0]?.id;
    sections.forEach(section => {
      if (section && section.getBoundingClientRect().top <= threshold) current = section.id;
    });
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4 && sections.at(-1)?.getBoundingClientRect().top < window.innerHeight) {
      current = sections.at(-1).id;
    }
    if (current) setActive(current);
  };
  let scheduled = false;
  window.addEventListener('scroll', () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; updateActive(); });
  }, { passive: true, signal });
  window.addEventListener('resize', updateActive, { signal });
  nav.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || !nav.contains(link)) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target) return;
    event.preventDefault();
    if (target.tagName === 'DETAILS') target.open = true;
    setActive(target.id);
    const top = window.scrollY + target.getBoundingClientRect().top - offset();
    window.scrollTo({ top: Math.max(0, top), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    history.replaceState(null, '', window.location.pathname + window.location.search + link.hash);
  }, { signal });
  updateActive();
  if (location.hash && links.some(link => link.hash === location.hash)) {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.tagName === 'DETAILS') target.open = true;
    requestAnimationFrame(() => {
      if (!target) return;
      window.scrollTo({ top: Math.max(0, window.scrollY + target.getBoundingClientRect().top - offset()), behavior: 'instant' });
      setActive(target.id);
    });
  }
}

function selectPlayerPosition(pos) {
  if (!pos) return;
  document.querySelectorAll('.position-cell').forEach(cell => {
    cell.classList.toggle('is-selected', cell.dataset.position === pos);
  });
}

function setPositionViewMode(mode) {
  const nextMode = mode === 'letters' ? 'letters' : 'colors';
  const section = document.querySelector('.position-map-section');
  if (!section) return;
  section.dataset.viewMode = nextMode;
  try {
    localStorage.setItem('positionViewMode', nextMode);
  } catch {}
  document.querySelectorAll('.position-view-toggle').forEach(btn => {
    const active = btn.dataset.mode === nextMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function getPositionViewMode() {
  try {
    return localStorage.getItem('positionViewMode') === 'letters' ? 'letters' : 'colors';
  } catch {
    return 'colors';
  }
}

// ─── Main render ─────────────────────────────────────────────────────────────

function renderPositionPitchLegacy(player) {
  const rawPos = player['POS'] || '';
  const posIdx = parseInt(rawPos, 10);
  const primaryPos = /^\d+$/.test(rawPos) && posIdx >= 0 && posIdx < PES_POSITIONS.length
    ? PES_POSITIONS[posIdx] : rawPos;

  const markers = [];

  PES_POSITIONS.forEach(pos => {
    const coords = POSITION_FIELD_COORDS[pos];
    if (!coords) return;

    const val = parseInt(player[pos], 10);
    const color = positionGroupColor(pos);
    const isPrimary = pos === primaryPos;

    let bgStyle, borderStyle, textColor, zIdx;

    if (isNaN(val)) {
      // No rating data – show very faintly
      bgStyle = 'background:rgba(0,0,0,0.25)';
      borderStyle = `border-color:rgba(255,255,255,0.12)`;
      textColor = 'rgba(255,255,255,0.25)';
      zIdx = 1;
    } else if (val === 0) {
      // Grade C – transparent fill, visible border and text
      bgStyle = 'background:transparent';
      borderStyle = `border-color:${color}`;
      textColor = color;
      zIdx = 3;
    } else if (val === 1) {
      // Grade B – medium opacity fill
      bgStyle = `background:${hexToRgba(color, 0.40)}`;
      borderStyle = `border-color:${color}`;
      textColor = color;
      zIdx = 4;
    } else {
      // Grade A – fully filled
      bgStyle = `background:${color}`;
      borderStyle = `border-color:${color}`;
      textColor = '#111';
      zIdx = 5;
    }

    if (isPrimary && !isNaN(val)) zIdx = 10;

    markers.push(`
      <div class="field-pos-marker" style="${bgStyle};${borderStyle};color:${textColor};z-index:${zIdx}${isPrimary && !isNaN(val) ? ';box-shadow:0 0 6px rgba(0,0,0,0.5)' : ''};left:${coords.left}%;top:${coords.top}%">
        <span class="field-pos-label">${pos}</span>
      </div>`);
  });

  if (!markers.length) return '';

  return `
    <div class="player-section" style="margin-bottom:0">
      <h2 class="player-section-title">Posiciones en el campo</h2>
      <div class="position-field-wrap">
        <div class="position-field">
          <div class="position-field-line pf-halfway"></div>
          <div class="position-field-line pf-penalty-bottom"></div>
          <div class="position-field-line pf-goal-bottom"></div>
          <div class="position-field-line pf-penalty-top"></div>
          <div class="position-field-line pf-goal-top"></div>
          <div class="position-field-center-circle"></div>
          ${markers.join('')}
        </div>
      </div>
    </div>`;
}

function getPositionGrade(value, isPrimary = false) {
  const raw = String(value ?? '').trim().toUpperCase();
  if (raw === 'A' || raw === '3' || raw === '2') return 'A';
  if (raw === 'B' || raw === '1') return 'B';
  if (raw === 'C' || raw === '0') return isPrimary ? 'A' : 'C';
  return null;
}

function getPositionValueClass(grade) {
  if (grade === 'A') return 'value-a';
  if (grade === 'B') return 'value-b';
  if (grade === 'C') return 'value-c';
  return '';
}

function getPositionCategoryClass(category) {
  return `position-${category || 'unknown'}`;
}

function getPositionCellState(grade, isPrimary) {
  if (isPrimary) return 'is-primary';
  if (grade === 'A') return 'is-strong';
  if (grade === 'B') return 'is-medium';
  if (grade === 'C') return 'is-low';
  return 'is-disabled';
}

function renderPositionPitch(player) {
  const rawPos = player['POS'] || '';
  const posIdx = parseInt(rawPos, 10);
  const primaryPos = /^\d+$/.test(rawPos) && posIdx >= 0 && posIdx < PES_POSITIONS.length
    ? PES_POSITIONS[posIdx] : rawPos;

  const positions = POSITION_DISPLAY.map(item => ({
    ...item,
    abbr: translatePosition(item.pos),
    grade: getPositionGrade(player[item.pos], item.pos === primaryPos),
  }));
  const selectedPos = (positions.find(item => item.pos === primaryPos) || positions.find(item => item.grade) || positions[0]).pos;
  const viewMode = getPositionViewMode();

  const cells = positions.map(item => {
    const layout = POSITION_GRID_LAYOUT[item.pos];
    if (!layout) return '';
    const isPrimary = item.pos === primaryPos;
    const state = getPositionCellState(item.grade, isPrimary);
    const color = positionGroupColor(item.pos);
    return `
      <button class="position-cell ${getPositionCategoryClass(item.category)} ${state}${item.pos === selectedPos ? ' is-selected' : ''}"
        type="button"
        data-position="${item.pos}"
        style="--position-color:${color};grid-column:${layout.col};grid-row:${layout.row};"
        title="${item.abbr} - ${i18nLookup('positionNames', item.pos, item.name)}: ${item.grade}"
        aria-label="${item.abbr} ${i18nLookup('positionNames', item.pos, item.name)} ${item.grade}"
        onclick="selectPlayerPosition('${item.pos}')">
        <span class="position-code">${item.abbr}</span>
        ${item.grade ? `<span class="position-grade">${item.grade}</span>` : ''}
      </button>`;
  }).join('');

  return `
    <div class="player-section position-map-section" data-view-mode="${viewMode}" style="margin-bottom:0">
      <div class="position-map-header">
        <h2 class="player-section-title">${t('player.suitablePositions')}</h2>
        <div class="position-view-switch" aria-label="${t('player.positionView')}">
          <button class="position-view-toggle${viewMode === 'colors' ? ' is-active' : ''}" type="button" data-mode="colors" aria-pressed="${viewMode === 'colors' ? 'true' : 'false'}" onclick="setPositionViewMode('colors')">${t('player.colors')}</button>
          <button class="position-view-toggle${viewMode === 'letters' ? ' is-active' : ''}" type="button" data-mode="letters" aria-pressed="${viewMode === 'letters' ? 'true' : 'false'}" onclick="setPositionViewMode('letters')">${t('player.letters')}</button>
        </div>
      </div>
      <div class="positions-map" aria-label="${t('player.positionMap')}">
        <div class="positions-grid">
          ${cells}
        </div>
      </div>
    </div>`;
}

function getPesPosition(player) {
  const rawPos = player['POS'] || '';
  const posIdx = parseInt(rawPos, 10);
  return /^\d+$/.test(rawPos) && posIdx >= 0 && posIdx < PES_POSITIONS.length
    ? PES_POSITIONS[posIdx]
    : rawPos;
}

function playerStatValue(player, key) {
  const value = parseInt(player[key], 10);
  return Number.isFinite(value) ? value : 0;
}

function topPlayerStrengths(player, limit = 4) {
  const candidates = [
    'Speed', 'Explosive Power', 'Finishing', 'Attacking Prowess', 'Ball Control',
    'Dribbling', 'Low Pass', 'Lofted Pass', 'Kicking Power', 'Header', 'Defensive Prowess',
    'Ball Winning', 'Physical Contact', 'Jump', 'Stamina', 'Goalkeeping', 'Reflexes', 'Coverage',
  ];
  return candidates
    .map(key => ({ key, label: translateStat(key), value: playerStatValue(player, key) }))
    .filter(item => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

function tacticalProfileText(player, pesPosition, team) {
  const strengths = topPlayerStrengths(player, 5);
  const names = strengths.map(item => item.label);
  const ovr = player['OverallStats'] || '';
  const age = player['Age'] || '';
  const style = playingStyleLabel(player['PlayingStyle'] || '');
  const pos = translatePosition(pesPosition);
  const teamName = team && team.displayName ? team.displayName : '-';
  const base = [t('player.analysisText', {
    name: player['Name'] || t('player.unknown'), position: pos || '-', team: teamName,
    strengths: names.slice(0, 3).join(', ') || '-',
  })];
  const context = [];
  if (ovr) context.push(t('player.analysisRating', { overall: ovr, impact: t(parseInt(ovr, 10) >= 80 ? 'player.highImpact' : 'player.interesting') }));
  if (age) context.push(t(parseInt(age, 10) <= 23 ? 'player.analysisYoung' : 'player.analysisExperienced'));
  if (style && style !== player['PlayingStyle']) context.push(t('player.analysisStyle', { style }));
  return [...base, ...context].join(' ');
}

function renderPlayerEditorial(player, team, pesPosition, similarPlayers) {
  const strengths = topPlayerStrengths(player, 5);
  const family = positionFamily(pesPosition);
  const scoutingLink = typeof laqpPageUrl === 'function' ? laqpPageUrl('/tools/scouting-master-league/') : '/tools/scouting-master-league/';
  const similarNames = (similarPlayers || []).slice(0, 3).map(item => item.player && item.player.Name).filter(Boolean);

  return `
    <section class="player-section player-editorial-section">
      <h2 class="player-section-title">${t('player.analysis')}</h2>
      <p>${escapeHtml(tacticalProfileText(player, pesPosition, team))}</p>
      ${strengths.length ? `
        <div class="player-strength-tags">
          ${strengths.map(item => `<span>${escapeHtml(item.label)} <strong>${item.value}</strong></span>`).join('')}
        </div>` : ''}
      <div class="player-context-links">
        <a href="${scoutingLink}">${t('player.openScouting')}</a>
        <a href="${typeof laqpArticleUrl === 'function' ? laqpArticleUrl('sistema-medias-pes-2018', 'Como interpretar medias') : '/guides/?id=sistema-medias-pes-2018'}">${t('player.interpretRatings')}</a>
        <a href="${typeof laqpPageUrl === 'function' ? laqpPageUrl('/spider-patch-db/') : '/spider-patch-db/'}">${t('player.explorePlayers')}</a>
      </div>
      ${similarNames.length ? `<p class="player-editorial-note">${escapeHtml(t('player.similarNote', { players: similarNames.join(', ') }))}</p>` : ''}
    </section>`;
}

function positionFamily(pos) {
  if (pos === 'GK') return 'GK';
  if (isDefensivePosition(pos)) return 'DEF';
  if (['DMF', 'CMF', 'LMF', 'RMF', 'AMF'].includes(pos)) return 'MID';
  if (['LWF', 'RWF', 'SS', 'CF'].includes(pos)) return 'FWD';
  return 'UNK';
}

const SIMILARITY_PROFILE_STATS = {
  GK: [
    ['Goalkeeping', 1.8], ['Catching', 1.7], ['Clearing', 1.5], ['Reflexes', 1.8], ['Coverage', 1.6],
    ['Jump', 0.8], ['OverallStats', 0.7],
  ],
  CB: [
    ['Defensive Prowess', 1.8], ['Ball Winning', 1.7], ['Physical Contact', 1.5], ['Jump', 1.2], ['Header', 1.2],
    ['Speed', 0.7], ['OverallStats', 0.7],
  ],
  FB: [
    ['Speed', 1.5], ['Stamina', 1.5], ['Defensive Prowess', 1.2], ['Ball Winning', 1.2], ['Low Pass', 1.0],
    ['Lofted Pass', 1.0], ['Dribbling', 0.9], ['OverallStats', 0.7],
  ],
  DMCM: [
    ['Low Pass', 1.5], ['Ball Control', 1.3], ['Defensive Prowess', 1.2], ['Ball Winning', 1.2],
    ['Physical Contact', 1.0], ['Stamina', 1.1], ['OverallStats', 0.7],
  ],
  AMW: [
    ['Ball Control', 1.5], ['Dribbling', 1.5], ['Body Control', 1.1], ['Low Pass', 1.1],
    ['Speed', 1.2], ['Explosive Power', 1.2], ['Finishing', 0.9], ['OverallStats', 0.7],
  ],
  ST: [
    ['Finishing', 1.8], ['Attacking Prowess', 1.6], ['Kicking Power', 1.2], ['Speed', 1.0],
    ['Physical Contact', 1.0], ['Header', 0.9], ['OverallStats', 0.8],
  ],
};

function similarityProfile(pos) {
  if (pos === 'GK') return 'GK';
  if (pos === 'CB') return 'CB';
  if (pos === 'LB' || pos === 'RB') return 'FB';
  if (pos === 'DMF' || pos === 'CMF') return 'DMCM';
  if (['AMF', 'LMF', 'RMF', 'LWF', 'RWF', 'SS'].includes(pos)) return 'AMW';
  if (pos === 'CF') return 'ST';
  return 'DMCM';
}

function weightedStatDistance(a, b, profile) {
  const stats = SIMILARITY_PROFILE_STATS[profile] || SIMILARITY_PROFILE_STATS.DMCM;
  let sum = 0;
  let weightSum = 0;
  stats.forEach(([col, weight]) => {
    const va = parseFloat(a[col]);
    const vb = parseFloat(b[col]);
    if (isNaN(va) || isNaN(vb)) return;
    const diff = (va - vb) / 99;
    sum += diff * diff * weight;
    weightSum += weight;
  });
  if (!weightSum) return null;
  return 1 - Math.sqrt(sum / weightSum);
}

function positionCompatibility(currentPos, candidatePos) {
  if (currentPos === candidatePos) return 0.1;
  if (similarityProfile(currentPos) === similarityProfile(candidatePos)) return 0.06;
  if (positionFamily(currentPos) === positionFamily(candidatePos)) return 0.03;
  return -0.14;
}

function playerSkillSet(player) {
  return new Set(PLAYER_SKILLS.filter(skill => player[skill.col] === 'True').map(skill => skill.col));
}

function sharedSkillScore(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  a.forEach(skill => { if (b.has(skill)) shared++; });
  return Math.min(0.04, shared * 0.008);
}

function findSimilarPlayers(currentPlayer, currentTeamId, playerRows, teamRows, squadRows, validTeamIds) {
  const currentPos = getPesPosition(currentPlayer);
  const profile = similarityProfile(currentPos);

  const teamMap = {};
  teamRows.forEach(row => {
    if (!row['Id'] || !String(row['Name'] || '').trim() || row['Name'] === '-') return;
    if (validTeamIds && !validTeamIds.has(row['Id'])) return;
    teamMap[row['Id']] = {
      id: row['Id'],
      rawName: row['Name'],
      displayName: toTitleCaseName(row['Name']),
      type: row['Type'] || '0',
    };
  });

  const playerMap = {};
  playerRows.forEach(row => {
    if (row['Id']) playerMap[row['Id']] = row;
  });

  const byPlayerId = new Map();
  squadRows.forEach(squad => {
    if (validTeamIds && !validTeamIds.has(squad['Id'])) return;
    const team = teamMap[squad['Id']];
    if (!team) return;
    for (let i = 1; i <= 32; i++) {
      const playerId = squad[`Player ${i}`];
      if (!playerId || playerId === '0' || playerId === currentPlayer['Id']) continue;
      const player = playerMap[playerId];
      if (!player) continue;
      const candidate = { ...player };
      const previous = byPlayerId.get(playerId);
      if (!previous || (previous.team.type === '2' && team.type !== '2')) {
        byPlayerId.set(playerId, { player: candidate, team });
      }
    }
  });

  const currentSkills = playerSkillSet(currentPlayer);

  return Array.from(byPlayerId.values()).map(entry => {
    const base = weightedStatDistance(currentPlayer, entry.player, profile);
    if (base === null) return null;

    const pos = getPesPosition(entry.player);
    let score = base + positionCompatibility(currentPos, pos);
    if ((currentPlayer['PlayingStyle'] || '') && currentPlayer['PlayingStyle'] === entry.player['PlayingStyle']) score += 0.04;
    score += sharedSkillScore(currentSkills, playerSkillSet(entry.player));

    return {
      ...entry,
      pos,
      score,
    };
  })
    .filter(Boolean)
    .filter(item => positionFamily(item.pos) === positionFamily(currentPos) || item.score >= 0.9)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

function renderSimilarPlayers(similarPlayers) {
  if (!similarPlayers || !similarPlayers.length) {
    return `
      <section class="player-section similar-players-section">
        <h2 class="player-section-title">${t('player.similar')}</h2>
        <p class="similar-players-empty">${t('player.noSimilar')}</p>
      </section>`;
  }

  return `
    <section class="player-section similar-players-section">
      <h2 class="player-section-title">${t('player.similar')}</h2>
      <div class="similar-players-grid">
        ${similarPlayers.map(({ player, team, pos }) => {
          const ovr = player['OverallStats'] || '-';
          const ovrColor = statColor(ovr);
          const posStyle = positionBadgeStyle(pos);
          return `
            <article class="similar-player-card">
              <div class="similar-player-main">
                <img class="similar-player-photo"
                  data-player-id="${escapeHtml(player['Id'])}"
                  data-miniface-current-src="${LAQPMinifaces.sourceFor(player['Id'])}"
                  alt="${escapeHtml(player['Name'] || '')}">
                <div>
                  <h3 class="similar-player-name">${escapeHtml(player['Name'] || t('player.unknown'))}</h3>
                  <div class="similar-player-team">${escapeHtml(team.displayName || '')}</div>
                </div>
              </div>
              <div class="similar-player-meta">
                <span class="similar-player-position" style="${posStyle}">${escapeHtml(translatePosition(pos))}</span>
                <span style="background:${ovrColor};color:${statTextColor(ovrColor)}">${escapeHtml(ovr)}</span>
              </div>
              <a class="similar-player-link" href="${typeof laqpPlayerUrl === 'function' ? laqpPlayerUrl(player['Id'], team.id, player['Name']) : `player.html?id=${encodeURIComponent(player['Id'])}&team=${encodeURIComponent(team.id)}`}">${t('player.openCard')}</a>
              <button type="button" class="similar-player-compare" onclick="openPlayerComparison('${escapeHtml(player['Id'])}')">${t('common.compare')}</button>
            </article>`;
        }).join('')}
      </div>
    </section>`;
}

function renderPlayerStrengths(player) {
  const strengths = STAT_COLUMNS_ORDERED.slice(0, 23)
    .map((key, order) => ({ key, order, value: Number(player[key]) }))
    .filter(item => Number.isFinite(item.value))
    .sort((a, b) => b.value - a.value || a.order - b.order)
    .slice(0, 3);
  if (!strengths.length) return '';
  return `<section class="player-strength-summary db-section" id="player-strengths">
    <h2 class="player-section-title">${t('player.strengths')}</h2>
    <div class="player-strength-list">${strengths.map(item => `<div><span>${escapeHtml(translateStat(item.key))}</span><strong class="db-rating ${statColorClass(item.value)}">${item.value}</strong></div>`).join('')}</div>
  </section>`;
}

function renderPesProfile(player, footDisplay, favBtnHtml, playsForNational, minifacePlayerName) {
  const style = playingStyleLabel(player['PlayingStyle'] || '');
  const fields = [
    [t('player.playingStyle'), style && style !== '-' ? style : ''],
    [t('player.form'), player['Form'] ? `${player['Form']} / 8` : ''],
    [t('player.weakFootUsage'), player['Weak Foot Usage'] ? `${player['Weak Foot Usage']} / 4` : ''],
    [t('player.weakFootAccuracy'), player['Weak Foot Acc.'] ? `${player['Weak Foot Acc.']} / 4` : ''],
    [t('player.injuryResistance'), player['Injury Resistance'] ? `${player['Injury Resistance']} / 3` : ''],
    [t('player.dominantFoot'), footDisplay !== '–' ? footDisplay : ''],
  ].filter(([, value]) => value);
  return `<div class="player-header-card player-info-card db-module">
    <h2 class="player-header-card-title">${t('player.profilePes')}</h2>
    <dl class="player-pes-profile">${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
    ${playsForNational ? `<p class="player-profile-note">${t('player.alsoNational')}</p>` : ''}
    ${minifacePlayerName ? `<p class="player-profile-note">${t('player.miniface', { name: minifacePlayerName })}</p>` : ''}
    ${favBtnHtml}
  </div>`;
}

function renderSquadContext(team, context, clubUrl) {
  if (!team.hasPublicPage || !context || !context.rank) return '';
  const status = context.starter === true ? `<span>${t('player.starterInitial')}</span>`
    : context.starter === false ? `<span>${t('player.notStarter')}</span>` : '';
  const contextPosition = translatePosition(normalizePositionKey(context.position));
  const peers = (context.competition || []).map(peer => `<li><a href="${escapeHtml(peer.url)}">${escapeHtml(peer.name)}</a><span>${escapeHtml(translatePosition(normalizePositionKey(peer.position)))}</span><strong class="db-rating ${statColorClass(peer.overall)}">${escapeHtml(peer.overall)}</strong></li>`).join('');
  return `<section class="player-squad-context db-section" id="player-squad-context">
    <h2 class="player-section-title">${t('player.squadContext')}</h2>
    <div class="player-squad-main"><strong>${escapeHtml(team.displayName)}</strong>${status}
      ${context.positionRank ? `<span>${escapeHtml(t('player.positionRank', { rank: context.positionRank, position: contextPosition }))}</span>` : ''}
      <span>${escapeHtml(t('player.squadRank', { rank: context.rank }))}</span></div>
    <div class="player-context-links"><a href="${escapeHtml(clubUrl)}#plantilla">${t('player.viewSquad')}</a><a href="${escapeHtml(clubUrl)}#formacion">${t('player.viewFormation')}</a></div>
    ${peers ? `<div class="player-context-competition"><h3>${t('player.positionCompetition')}</h3><ul>${peers}</ul></div>` : ''}
  </section>`;
}

function renderPesTechnical(player, appearance) {
  const fields = [
    ['Player ID', player['Id']], ['Face ID', appearance?.['Id_Face']], ['Commentary ID', player['Commentary']],
    ['Boots ID', appearance?.['Boots']], ['Gloves ID', appearance?.['Gloves']],
    [i18nLookup('appearanceFields', 'Celebration 1', 'Celebration 1'), player['Celebration 1']],
    [i18nLookup('appearanceFields', 'Celebration 2', 'Celebration 2'), player['Celebration 2']],
    [i18nLookup('appearanceFields', 'Drib. - Hunching', 'Drib. - Hunching'), player['Drib. Hunching']],
    [i18nLookup('appearanceFields', 'Drib. - Arm Move.', 'Drib. - Arm Move.'), player['Drib. Arm Move.']],
    [i18nLookup('appearanceFields', 'Run. - Hunching', 'Run. - Hunching'), player['Run. Hunching']],
    [i18nLookup('appearanceFields', 'Run. - Arm Move.', 'Run. - Arm Move.'), player['Run. Arm Move.']],
    [i18nLookup('appearanceFields', 'Corner Kicks', 'Corner Kicks'), player['Corner Kicks']],
    [i18nLookup('appearanceFields', 'Free Kicks', 'Free Kicks'), player['Free Kicks']],
    [i18nLookup('appearanceFields', 'Penalty Kick', 'Penalty Kick'), player['Penalty Kick']],
  ].filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '');
  return `<details class="player-tech-details db-section" id="player-technical"><summary>${t('player.technicalData')}</summary>
    <dl>${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl></details>`;
}

let playerComparisonData = null;
function openPlayerComparison(peerId) {
  if (!playerComparisonData?.peers.length) return;
  const section = document.getElementById('player-comparison');
  const select = document.getElementById('player-compare-select');
  if (!section || !select) return;
  if (peerId && playerComparisonData.peers.some(item => item.player['Id'] === peerId)) select.value = peerId;
  section.hidden = false;
  updatePlayerComparison();
  section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function updatePlayerComparison() {
  const select = document.getElementById('player-compare-select');
  const output = document.getElementById('player-compare-result');
  const source = playerComparisonData?.source;
  const peer = playerComparisonData?.peers.find(item => item.player['Id'] === select?.value)?.player;
  if (!output || !source || !peer) return;
  const a = computeRadarAttributes(source);
  const b = computeRadarAttributes(peer);
  const metrics = ['RIT', 'DRI', 'TIR', 'PAS', 'FIS', 'DEF'];
  if (getPesPosition(source) === 'GK' || getPesPosition(peer) === 'GK') metrics.push('POR');
  output.innerHTML = `<div class="player-compare-head"><strong>${escapeHtml(source['Name'])}</strong><span>vs</span><strong>${escapeHtml(peer['Name'])}</strong></div>
    <div class="player-compare-metrics">
      <div><strong>${escapeHtml(source['OverallStats'])}</strong><span>OVR</span><strong>${escapeHtml(peer['OverallStats'])}</strong></div>
      <div><strong>${escapeHtml(translatePosition(getPesPosition(source)))}</strong><span>POS</span><strong>${escapeHtml(translatePosition(getPesPosition(peer)))}</strong></div>
      ${metrics.map(key => `<div><strong>${a[key] ?? '–'}</strong><span>${i18nLookup('radar', key, key)}</span><strong>${b[key] ?? '–'}</strong></div>`).join('')}
    </div><div class="player-compare-radars"><canvas id="compare-radar-a" width="240" height="240" aria-label="Radar de ${escapeHtml(source['Name'])}"></canvas><canvas id="compare-radar-b" width="240" height="240" aria-label="Radar de ${escapeHtml(peer['Name'])}"></canvas></div>`;
  drawRadar('compare-radar-a', a);
  drawRadar('compare-radar-b', b);
}

// origin: laqp | generated | scanned | copied | none (js/edited-faces.js); null = registry unavailable.
function renderEditedFaceStatus(origin) {
  const key = origin ? window.LAQPEditedFaces.STATUS_KEYS[origin] : 'player.faceStatus.unavailable';
  const classes = origin ? ` is-${origin}${origin === 'laqp' ? ' is-edited' : ''}` : '';
  return `<p class="player-face-status${classes}" data-face-origin="${origin || ''}" title="${escapeHtml(t('player.faceStatusHelp'))}">${escapeHtml(origin ? window.LAQPEditedFaces.label(origin) : t(key))}</p>`;
}

function renderPlayerPage(player, team, appearance, typeLabel, playsForNational, baseCopyPlayerName, minifacePlayerName, isScanned, dorsal, similarPlayers = [], faceEdited = null) {
  const ovr = player['OverallStats'] || '–';

  const rawPos = player['POS'] || '';
  const posIdx = parseInt(rawPos, 10);
  const pesPosition = /^\d+$/.test(rawPos) && posIdx >= 0 && posIdx < PES_POSITIONS.length
    ? PES_POSITIONS[posIdx]
    : rawPos;
  const posDisplay = translatePosition(pesPosition);

  const radarAttrs = computeRadarAttributes(player);

  const footVal = player['Foot'];
  let footDisplay;
  if (footVal === 'True') footDisplay = t('filters.left');
  else if (footVal === 'False') footDisplay = t('filters.right');
  else footDisplay = footVal || '–';

  // Position pitch rendered in header (removed from stats tab)
  const positionPitchHtml = renderPositionPitch(player);

  const statsHtml = renderHabilidades(player);
  const skillsHtml = `<section class="player-extra-skills db-section" id="player-skills">
    <h2 class="player-nav-section-title">${t('player.abilities')}</h2>
    ${renderEstiloDeJuego(player)}${renderHabilidadesJugador(player)}${renderEstilosJuegoCOM(player)}
  </section>`;

  const recreateAction = isEditorPhone() ? `<button type="button" class="sp-action" data-recreate>${t("spdb.recreate")}</button>` : '';
  const appearanceHtml = renderFaceData(appearance, player, baseCopyPlayerName, isScanned);

  const content = document.getElementById('player-content');
  const clubUrl = typeof laqpTeamUrl === 'function' ? laqpTeamUrl(team.id, team.displayName) : `team.html?id=${team.id}`;
  const clubName = team.hasPublicPage
    ? `<a href="${clubUrl}">${escapeHtml(team.displayName)}</a>`
    : `<span>${escapeHtml(team.displayName)}</span>`;
  let squadContext = {};
  try { squadContext = JSON.parse(document.body.dataset.playerContext || '{}'); } catch (_) { squadContext = {}; }
  const heroFacts = [player['Age'] && `${player['Age']} ${t('common.years')}`, player['Height'] && `${player['Height']} cm`,
    player['Weight'] && `${player['Weight']} kg`, footDisplay !== '–' && footDisplay].filter(Boolean);
  const crest = team.hasPublicPage ? `<img class="player-hero-crest" src="img/teams/${escapeHtml(team.id)}.webp" alt="" onerror="this.onerror=null;this.src='img/teams/default.webp'">` : '';

  // Favorites button state for this player
  const favActive = (typeof isFavorite === 'function') && isFavorite(player['Id'], team.id);
  const favBtnHtml = (typeof isFavorite === 'function')
    ? `<button id="profile-fav-btn" class="profile-fav-btn${favActive ? ' is-fav' : ''}"
         onclick="toggleProfileFavorite('${player['Id']}','${team.id}')"
         title="${favActive ? t('favorites.remove') : t('favorites.add')}">
         ${favActive ? `★ ${t('favorites.in')}` : `☆ ${t('favorites.add')}`}
       </button>`
    : '';

  content.innerHTML = `
    <div class="breadcrumb-row"><a class="back-btn spdb-back" href="${escapeHtml(team.hasPublicPage ? clubUrl : (typeof laqpDatabaseUrl === 'function' ? laqpDatabaseUrl('players') : '/spider-patch-db/'))}" data-spdb-back>${t('common.back')}</a></div>

    <article class="player-profile-page">
      <header class="player-hero db-hero" id="player-summary">
        <div class="player-hero-face-wrap"><img class="player-hero-face" data-player-id="${escapeHtml(player['Id'])}" data-miniface-current-src="${LAQPMinifaces.sourceFor(player['Id'])}" alt="${escapeHtml(t('player.faceAlt', { name: player['Name'] || '' }))}" width="112" height="124"></div>
        <div class="player-hero-identity">
          <p class="db-eyebrow">${t('player.databaseProfile')}</p>
          <h1>${escapeHtml(player['Name'] || t('player.unknown'))}</h1>
          ${renderEditedFaceStatus(faceEdited)}
          <p class="player-hero-context">${crest}${clubName}<span><img class="player-hero-flag" src="${flagSrc(player['Country'])}" alt="" onerror="this.onerror=null;this.src='img/flags/default.webp'">${escapeHtml(nationalityName(player['Country']) || '')}</span>${dorsal ? `<span>#${escapeHtml(dorsal)}</span>` : ''}</p>
          <p class="player-hero-facts">${heroFacts.map(value => `<span>${escapeHtml(value)}</span>`).join('')}</p>
          ${squadContext.starter === true || squadContext.positionRank || squadContext.rank ? `<p class="player-hero-ranks">${squadContext.starter === true ? `<span>${t('player.starter')}</span>` : ''}${squadContext.positionRank ? `<span>${escapeHtml(t('player.positionRank', { rank: squadContext.positionRank, position: translatePosition(normalizePositionKey(squadContext.position)) }))}</span>` : ''}${squadContext.rank ? `<span>${escapeHtml(t('player.squadRank', { rank: squadContext.rank }))}</span>` : ''}</p>` : ''}
          ${typeLabel ? `<p class="player-hero-type">${escapeHtml(typeLabel)}</p>` : ''}
        </div>
        <div class="player-hero-rating"><strong class="db-rating ${statColorClass(ovr)}">${escapeHtml(ovr)}</strong><span style="${positionBadgeStyle(pesPosition)}">${escapeHtml(posDisplay || '–')}</span></div>
        <div class="player-hero-tools">${recreateAction}<div data-miniface-control-host></div>${similarPlayers.length ? `<button type="button" class="player-compare-trigger" onclick="openPlayerComparison()">${t('player.comparePlayer')}</button>` : ''}</div>
      </header>

      <nav class="player-page-nav" aria-label="${t('player.summary')}"><a href="#player-summary">${t('player.summary')}</a><a href="#player-statistics">${t('player.stats')}</a><a href="#player-skills">${t('player.abilities')}</a><a href="#player-appearance">${t('player.appearance')}</a><a href="#player-technical">${t('player.pesData')}</a></nav>
      <div class="player-profile-header db-module-grid">
        <div class="player-header-info-col">
          ${renderPesProfile(player, footDisplay, favBtnHtml, playsForNational, minifacePlayerName)}
        </div>

        <!-- Column 2: Radar chart card -->
        <div class="player-header-card player-radar-card db-module">
          <h2 class="player-header-card-title">${t('player.stats')}</h2>
          <div class="player-header-radar-wrap">
            <canvas id="radar-canvas" width="240" height="240"></canvas>
          </div>
        </div>

        <!-- Column 3: Secondary positions pitch card -->
        <div class="player-header-card player-positions-card db-module">
          ${positionPitchHtml}
        </div>

      </div>

      ${renderPlayerStrengths(player)}


      <section class="profile-tabs" id="player-statistics" aria-labelledby="player-statistics-title">
        <h2 class="player-nav-section-title" id="player-statistics-title">${t('player.stats')}</h2>
        <div id="tab-stats" class="profile-tab-panel active">
          ${statsHtml}
        </div>
      </section>
      ${skillsHtml}
      <section class="profile-tabs" id="player-appearance" aria-labelledby="player-appearance-title">
        <h2 class="player-nav-section-title" id="player-appearance-title">${t('player.appearance')}</h2>
        <div id="tab-appearance" class="profile-tab-panel active">
          ${recreateAction}<div class="appearance-info">
            ${t('player.appearanceInfo')}
          </div>
          ${appearanceHtml}
        </div>
      </section>
      ${renderSquadContext(team, squadContext, clubUrl)}
      ${renderPlayerEditorial(player, team, pesPosition, similarPlayers)}
      <section class="player-compare-section db-section" id="player-comparison" hidden>
        <h2 class="player-section-title">${t('player.comparePlayer')}</h2>
        <label>${t('player.playerB')} <select id="player-compare-select" onchange="updatePlayerComparison()">${similarPlayers.map(({player: peer}) => `<option value="${escapeHtml(peer['Id'])}">${escapeHtml(peer['Name'])}</option>`).join('')}</select></label>
        <div id="player-compare-result"></div>
      </section>

      ${renderSimilarPlayers(similarPlayers)}
      ${renderPesTechnical(player, appearance)}

    </article>`;

  playerComparisonData = { source: player, peers: similarPlayers };
  const control = document.querySelector('.miniface-mode-control');
  const controlHost = content.querySelector('[data-miniface-control-host]');
  if (control && controlHost) controlHost.append(control);
  window.LAQPMinifaces?.refresh(content);
  initPlayerPageNavigation(content);
  setupRecreation(content, player);
  setupStatViews(content, player);

  document.documentElement.classList.add('laqp-hydrated');
  content.style.display = 'block';
  const loadingOverlay = document.getElementById('loading-overlay');
  if (loadingOverlay) {
    loadingOverlay.classList.remove('js-hydration-loader');
    loadingOverlay.style.display = 'none';
  }

  // Update page title
  // Spider Patch DB ya trae el título SEO localizado desde el generador.
  if (!(typeof laqpIsSpdbPage === 'function' && laqpIsSpdbPage())) document.title = `${player['Name'] || t('player.unknown')} - ${t('common.database')} PES`;
  const playerPath = typeof laqpPlayerUrl === 'function'
    ? laqpPlayerUrl(player['Id'], team.id, player['Name'])
    : `/player.html?id=${encodeURIComponent(player['Id'])}&team=${encodeURIComponent(team.id)}`;
  const playerUrl = typeof laqpAbsoluteUrl === 'function' ? laqpAbsoluteUrl(playerPath) : `https://laqp.website${playerPath}`;
  const playerDescription = `${player['Name'] || 'Jugador'} para PES 2018 actualizado: media ${player['OverallStats'] || '-'}, posicion ${posDisplay || '-'}, equipo ${team.displayName}, stats, apariencia, cara/miniface y jugadores similares para editar el juego.`;
  const canonical = document.querySelector('link[rel="canonical"]');
  const metaDescription = document.querySelector('meta[name="description"]');
  const ogTitle = document.querySelector('meta[property="og:title"]');
  const ogDescription = document.querySelector('meta[property="og:description"]');
  const ogUrl = document.querySelector('meta[property="og:url"]');
  const ogImage = document.querySelector('meta[property="og:image"]');
  if (canonical) canonical.setAttribute('href', playerUrl);
  if (metaDescription) metaDescription.setAttribute('content', playerDescription);
  if (ogTitle) ogTitle.setAttribute('content', `${player['Name'] || t('player.unknown')} PES 2018 Actualizado - Stats y cara`);
  if (ogDescription) ogDescription.setAttribute('content', playerDescription);
  if (ogUrl) ogUrl.setAttribute('content', playerUrl);
  if (ogImage) ogImage.setAttribute('content', `https://laqp.website/${LAQPMinifaces.sourceFor(player['Id'])}`);
  if (window.location.pathname !== playerPath && typeof history.replaceState === 'function') {
    history.replaceState(null, '', playerPath + window.location.hash);
  }

  document.querySelectorAll('script[data-dynamic-schema="player"]').forEach(el => el.remove());
  const schema = document.createElement('script');
  schema.type = 'application/ld+json';
  schema.dataset.dynamicSchema = 'player';
  schema.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    name: `${player['Name'] || 'Jugador'} - PES 2018`,
    description: playerDescription,
    url: playerUrl,
    about: {
      '@type': 'Person',
      name: player['Name'] || 'Jugador',
      nationality: nationalityName(player['Country']),
      memberOf: { '@type': 'SportsTeam', name: team.displayName },
    },
  });
  document.head.appendChild(schema);

  requestAnimationFrame(() => drawRadar('radar-canvas', radarAttrs));
}

// ─── Back navigation ─────────────────────────────────────────────────────────

/**
 * Toggles a favorite directly from the player profile page.
 * Updates the button text/style in place.
 * @param {string} playerId
 * @param {string} teamId
 */
function toggleProfileFavorite(playerId, teamId) {
  if (typeof toggleFavorite !== 'function') return;
  const added = toggleFavorite(playerId, teamId);
  const btn = document.getElementById('profile-fav-btn');
  if (btn) {
    btn.textContent = added ? `★ ${t('favorites.in')}` : `☆ ${t('favorites.add')}`;
    btn.classList.toggle('is-fav', added);
    btn.title = added ? t('favorites.remove') : t('favorites.add');
  }
}

function goBack() {
  if (document.referrer && new URL(document.referrer).hostname === window.location.hostname) {
    history.back();
  } else {
    window.location.href = typeof laqpPageUrl === 'function' ? laqpPageUrl('/spider-patch-db/') : '/spider-patch-db/';
  }
}

// ─── Boot ─────────────────────────────────────────────────────────────────────

async function boot() {
  await import('/js/edited-faces.js');
  await window.LAQPEnsurePes2018Overall();
  const params = new URLSearchParams(window.location.search);
  const embeddedPlayerId = document.querySelector('meta[name="laqp-player-id"]')?.content || '';
  const embeddedTeamId = document.querySelector('meta[name="laqp-team-id"]')?.content || '';
  const playerId = embeddedPlayerId || params.get('id');
  const teamId = embeddedTeamId || params.get('team');

  if (!playerId || !teamId) {
    const content = document.getElementById('player-content');
    if (content?.querySelector('.js-prerender-fallback')) {
      const loadingOverlay = document.getElementById('loading-overlay');
      if (loadingOverlay) loadingOverlay.style.display = 'none';
      content.style.display = 'block';
      return;
    }
    showError(t('errors.noPlayerParams'));
    return;
  }

  // Load all global CSV files in parallel (including optional override files)
  const [playersText, teamsText, squadsText, appearancesText, originalPlayersText, scannedPlayersText, leaguesText, editedFacesText, generatedFacesText] = await Promise.all([
    fetchText('database/spdb/players.csv'),
    fetchText('database/All teams exported.csv'),
    fetchText('database/All squads exported.csv'),
    document.getElementById('spdb-look') ? '' : fetchText('database/spdb/appearances.csv'),
    fetchText('database/spdb/players_original.csv'),
    fetchText('database/scanned_players.csv'),
    fetchText('database/All leagues exported.csv'),
    fetchText('database/caras_editadas.csv', { cache: 'no-cache' }),
    fetchText('database/caras_generadas.csv', { cache: 'no-cache' }),
  ]);

  if (!playersText || !teamsText) {
    showError(t('errors.databaseLoad'));
    return;
  }

  const { rows: playerRows } = parseCSV(playersText);
  playerRows.forEach(row => window.PES2018Overall.assignOverall(row));
  const { rows: teamRows } = parseCSV(teamsText);
  const { rows: appearanceRows } = appearancesText ? parseCSV(appearancesText) : { rows: [] };
  const { rows: squadRows } = squadsText ? parseCSV(squadsText) : { rows: [] };
  const { rows: leagueRows } = leaguesText ? parseCSV(leaguesText) : { rows: [] };
  const publicTeamIds = new Set(leagueRows.flatMap(row => (row['team_ids'] || '').split(',').map(id => id.trim()).filter(Boolean)));
  const validTeamIds = new Set(teamRows
    .filter(row => publicTeamIds.has(row['Id']) && String(row['Name'] || '').trim() && row['Name'] !== '-')
    .map(row => row['Id']));

  const teamSquadRow = squadRows.find(r => r['Id'] === teamId);
  const playerIsAssignedToRequestedTeam = !!teamSquadRow && Array.from({ length: 32 }, (_, idx) => teamSquadRow[`Player ${idx + 1}`])
    .some(pid => pid && pid !== '0' && pid === playerId);

  if (!playerIsAssignedToRequestedTeam) {
    showError(t('errors.playerNotPublished'));
    return;
  }

  // Build original players map (id → name) for face ID lookups
  const originalPlayersMap = {};
  if (originalPlayersText) {
    const { rows: origRows } = parseCSV(originalPlayersText);
    origRows.forEach(r => {
      const id = r['Id'] || '';
      const name = r['Name'] || '';
      if (id) originalPlayersMap[id] = name;
    });
  }

  // Build scanned players set
  const scannedPlayerIds = new Set();
  if (scannedPlayersText) {
    const { rows: scannedRows } = parseCSV(scannedPlayersText);
    scannedRows.forEach(r => {
      const id = r['Id'] || '';
      if (id) scannedPlayerIds.add(id);
    });
  }

  // Find the player
  const player = playerRows.find(p => p['Id'] === playerId);
  if (!player) {
    showError(t('errors.playerNotFound', { id: playerId }));
    return;
  }

  // Find the team
  const teamRow = teamRows.find(t => t['Id'] === teamId);
  if (!teamRow || !String(teamRow['Name'] || '').trim() || teamRow['Name'] === '-') {
    showError(t('errors.teamNotFound', { id: teamId }));
    return;
  }

  const team = {
    id: teamId,
    rawName: teamRow['Name'] || teamId,
    displayName: toTitleCaseName(teamRow['Name'] || teamId),
    type: teamRow['Type'] || '0',
    hasPublicPage: validTeamIds.has(teamId) && teamRow['Type'] !== '2',
  };
  applyPlayerContext(teamRow, team.hasPublicPage);
  const typeLabel = teamTypeLabel(team.type);

  // Build appearance map and find this player's appearance data
  const appearanceMap = {};
  appearanceRows.forEach(a => {
    const pid = a['Id'];
    if (pid) appearanceMap[pid] = a;
  });
  const embedded = document.getElementById('spdb-look');
  const lookValues = embedded?.textContent.split(';');
  const appearance = embedded ? Object.fromEntries(LOOK_COLS.map((column, i) => [column, lookValues[i]])) : appearanceMap[playerId] || null;

  // Miniface: always determined from the player's own ID in players_original.csv.
  const minifacePlayerName = originalPlayersMap[playerId] || null;

  // Base copy: only when Id_Face is set (non-zero), look up that player's name.
  const idFace = appearance ? (appearance['Id_Face'] || '0') : '0';
  let baseCopyPlayerName = null;
  if (idFace !== '0') {
    baseCopyPlayerName = originalPlayersMap[idFace] || null;
    if (!baseCopyPlayerName) {
      const facePlayer = playerRows.find(p => p['Id'] === idFace);
      if (facePlayer) baseCopyPlayerName = facePlayer['Name'] || null;
    }
  }

  // Determine if player is scanned in the game
  const isScanned = scannedPlayerIds.has(playerId);

  // Check if player also plays for a national team (type '2')
  const teamTypeMap = {};
  teamRows.forEach(t => { teamTypeMap[t['Id']] = t['Type'] || '0'; });
  const currentTeamType = teamTypeMap[teamId] || '0';
  let playsForNational = false;
  if (currentTeamType !== '2') {
    for (const squadRow of squadRows) {
      const sqTeamId = squadRow['Id'];
      if (sqTeamId === teamId) continue;
      if ((teamTypeMap[sqTeamId] || '0') !== '2') continue;
      for (let i = 1; i <= 32; i++) {
        if (squadRow[`Player ${i}`] === playerId) {
          playsForNational = true;
          break;
        }
      }
      if (playsForNational) break;
    }
  }

  // Find the player's jersey number (dorsal) in the selected team's squad
  let dorsal = null;
  if (teamSquadRow) {
    for (let i = 1; i <= 32; i++) {
      if (teamSquadRow[`Player ${i}`] === playerId) {
        const shirtNum = teamSquadRow[`Shirt number ${i}`];
        if (shirtNum && shirtNum !== '0') dorsal = shirtNum;
        break;
      }
    }
  }

  const similarPlayers = findSimilarPlayers(player, teamId, playerRows, teamRows, squadRows, validTeamIds);
  const csvRows = text => text ? parseCSV(text.replace(/^\uFEFF/, '')) : null;
  const editedParsed = csvRows(editedFacesText);
  const registryOk = Boolean(editedParsed?.headers?.includes('Id') && editedParsed.headers.includes('Edited') && scannedPlayersText);
  window.LAQPEditedFaces.configure(registryOk ? editedParsed : null, csvRows(scannedPlayersText), csvRows(generatedFacesText),
    idFace !== '0' ? [{ Id: playerId, Id_Face: idFace }] : []);
  // The generated page already states the origin; the live CSVs win when they load correctly.
  const generatedOrigin = document.body.dataset.faceOrigin || null;
  const faceOrigin = registryOk ? window.LAQPEditedFaces.origin(playerId)
    : (window.LAQPEditedFaces.ORIGINS.includes(generatedOrigin) ? generatedOrigin : null);
  renderPlayerPage(player, team, appearance, typeLabel, playsForNational, baseCopyPlayerName, minifacePlayerName, isScanned, dorsal, similarPlayers, faceOrigin);
}

// ─── Error display ────────────────────────────────────────────────────────────

function showError(message) {
  document.documentElement.classList.add('laqp-hydrated');
  const loadingOverlay = document.getElementById('loading-overlay');
  if (loadingOverlay) {
    loadingOverlay.classList.remove('js-hydration-loader');
    loadingOverlay.style.display = 'none';
  }
  const content = document.getElementById('player-content');
  content.textContent = '';

  const errorDiv = document.createElement('div');
  errorDiv.className = 'error-message';
  errorDiv.textContent = message;

  const backLink = document.createElement('p');
  backLink.style.marginTop = '16px';
  const anchor = document.createElement('a');
  anchor.href = typeof laqpPageUrl === 'function' ? laqpPageUrl('/spider-patch-db/') : '/spider-patch-db/';
  anchor.style.color = 'var(--color-highlight)';
  anchor.textContent = t('common.backToDatabase');
  backLink.appendChild(anchor);

  content.appendChild(errorDiv);
  content.appendChild(backLink);
  content.style.display = 'block';
}

// ─── Entry point ──────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  boot().catch(err => {
    showError(t('errors.unexpected', { message: err.message }));
    console.error(err);
  });
});

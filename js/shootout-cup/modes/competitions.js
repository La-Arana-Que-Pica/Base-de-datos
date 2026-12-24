/**
 * Competiciones de Shootout Cup: definiciones, equipos elegibles y nivel de los equipos.
 *
 * El usuario sólo juega tandas de penales. Las fases de grupos / liga y las clasificaciones
 * previas se simulan (modes/formats.js). Cada cruce del cuadro se define con una tanda.
 *
 * Los participantes NUNCA se listan a mano: salen de la base (database/penales/equipos.json)
 * según país (`team.country`, código FIFA), división (`team.div`: 1 primera, 2 ascenso) y
 * confederación (`team.conf`, selecciones). Un club argentino guardado en «Otros
 * latinoamericanos» juega la Copa Argentina; cuando se publiquen más clubes de segunda de
 * Inglaterra o España (ligas 29 y 30 del generador) entran solos a la FA Cup y la Copa del Rey.
 *
 * El cruce país → copa es siempre automático: si la próxima base suma o quita clubes, los participantes cambian
 * solos. Shootout-cup-competiciones.test.mjs comprueba que cada copa tenga sólo a quienes corresponde.
 */
import { usualLineup } from '../core/lineup.js';
import { penaltyRating } from '../core/penalty-rating.js';

export const CONMEBOL = Object.freeze(['ARG', 'BRA', 'BOL', 'CHI', 'COL', 'ECU', 'PAR', 'PER', 'URU', 'VEN']);
export const UEFA_CLUB_COUNTRIES = Object.freeze(['ENG', 'ESP', 'ITA', 'GER', 'FRA', 'NED', 'POR', 'TUR', 'POL',
  'AUT', 'BEL', 'CRO', 'CZE', 'DEN', 'GRE', 'HUN', 'MDA', 'NOR', 'ROU', 'SCO', 'SRB', 'SWE', 'SUI', 'UKR']);   // los rusos están suspendidos por la UEFA: sólo amistosos
export const CONCACAF_CLUB_COUNTRIES = Object.freeze(['MEX', 'USA']);
export const AFC_CLUB_COUNTRIES = Object.freeze(['KSA']);
export const BIG_FIVE = Object.freeze(['ENG', 'ESP', 'ITA', 'GER', 'FRA']);

/** Confederación de un club según su país. */
export function clubConf(country) {
  if (UEFA_CLUB_COUNTRIES.includes(country)) return 'UEFA';
  if (CONMEBOL.includes(country)) return 'CONMEBOL';
  if (CONCACAF_CLUB_COUNTRIES.includes(country)) return 'CONCACAF';
  if (AFC_CLUB_COUNTRIES.includes(country)) return 'AFC';
  return null;
}

/**
 * Categorías del selector: 'national' (selecciones), 'international' (copas internacionales de
 * clubes) y 'domestic' (copas nacionales). `hidden`: no aparece en el selector (Finalissima:
 * se juega desde la Eurocopa o la Copa América).
 */
export const CATEGORIES = Object.freeze([
  { id: 'national', label: 'Selecciones' },
  { id: 'international', label: 'Copas internacionales', group: 'clubs' },
  { id: 'domestic', label: 'Copas nacionales', group: 'clubs' },
]);

const C = (o) => Object.freeze(o);
export const COMPETITIONS = Object.freeze([
  /* ── Selecciones ── */
  C({ id: 'mundial', category: 'national', name: 'Copa del Mundo', short: 'Mundial', format: 'world-cup',
    theme: { from: '#0b6e4f', to: '#f2c94c', accent: '#ffe08a' },
    tagline: 'Selecciones de todo el planeta', summary: '48 selecciones · 12 grupos simulados · Ronda de 32 a la final' }),
  C({ id: 'copa-america', category: 'national', name: 'Copa América', short: 'Copa América', format: 'copa-america', finalissima: true,
    theme: { from: '#0b2a6b', to: '#d4a017', accent: '#ffe7a0' },
    tagline: 'Sudamérica y sus invitados', summary: '16 selecciones · 4 grupos simulados · cuartos a la final' }),
  C({ id: 'euro', category: 'national', name: 'UEFA Eurocopa', short: 'Eurocopa', format: 'euro', finalissima: true,
    theme: { from: '#06246b', to: '#2fb5e8', accent: '#d6f2ff' },
    tagline: 'El trono de las selecciones europeas', summary: '16 selecciones · 4 grupos simulados · cuartos a la final' }),
  C({ id: 'nations-league', category: 'national', name: 'UEFA Nations League', short: 'Nations League', format: 'nations-league',
    theme: { from: '#1c1c3c', to: '#5b6ee8', accent: '#dfe4ff' },
    tagline: 'Liga A: la élite de Europa', summary: '16 selecciones · 4 grupos ida y vuelta · cuartos y Final Four' }),
  /* ── Copas internacionales de clubes ── */
  C({ id: 'champions', category: 'international', name: 'UEFA Champions League', short: 'Champions', format: 'uefa-league', variant: 'champions',
    theme: { from: '#0a1f6b', to: '#3a6df0', accent: '#c9d8ff' },
    tagline: 'Los gigantes de Europa', summary: '36 clubes · fase de liga simulada (8 partidos) · play-offs u octavos a la final' }),
  C({ id: 'europa', category: 'international', name: 'UEFA Europa League', short: 'Europa League', format: 'uefa-league', variant: 'europa',
    theme: { from: '#3a1c00', to: '#ff7a1a', accent: '#ffd0a3' },
    tagline: 'El otro camino a la gloria europea', summary: '36 clubes · fase de liga simulada (8 partidos) · play-offs u octavos a la final' }),
  C({ id: 'conference', category: 'international', name: 'UEFA Conference League', short: 'Conference', format: 'uefa-league', variant: 'conference',
    theme: { from: '#0b3d2e', to: '#2ee59d', accent: '#c8ffe8' },
    tagline: 'La tercera copa de Europa', summary: '36 clubes · fase de liga simulada (6 partidos, 6 bombos) · play-offs u octavos' }),
  C({ id: 'libertadores', category: 'international', name: 'Copa Libertadores', short: 'Libertadores', format: 'libertadores',
    theme: { from: '#7a4b00', to: '#f5b335', accent: '#ffe3a3' },
    tagline: 'La gloria eterna de América', summary: '32 clubes · 8 grupos simulados · octavos a la final' }),
  C({ id: 'sudamericana', category: 'international', name: 'Copa Sudamericana', short: 'Sudamericana', format: 'sudamericana',
    theme: { from: '#0d3b66', to: '#e63946', accent: '#ffd6da' },
    tagline: 'La otra copa del continente', summary: '32 clubes · 8 grupos simulados · play-offs con terceros de la Libertadores' }),
  C({ id: 'mundial-clubes', category: 'international', name: 'Mundial de Clubes', short: 'Mundial de Clubes', format: 'club-world-cup',
    theme: { from: '#3b2a00', to: '#c9a227', accent: '#fff1b8' },
    tagline: 'Los campeones de cada continente', summary: '32 clubes · 8 grupos simulados · octavos a la final' }),
  C({ id: 'leagues-cup', category: 'international', name: 'Leagues Cup', short: 'Leagues Cup', format: 'leagues-cup',
    theme: { from: '#111827', to: '#16a34a', accent: '#d1fae5' },
    tagline: 'Liga MX contra la MLS', summary: 'Clubes de México y EE. UU. · fase cruzada simulada · cuartos a la final' }),
  /* ── Copas nacionales ── */
  C({ id: 'copa-argentina', category: 'domestic', name: 'Copa Argentina', short: 'Copa Argentina', format: 'national-cup', country: 'ARG', draw: 'seeded',
    theme: { from: '#2f8fd6', to: '#bfe3ff', accent: '#ffffff' },
    tagline: 'Primera y ascenso, todos contra todos', summary: 'Clubes de Primera y del ascenso · eliminación directa desde 32avos' }),
  C({ id: 'copa-brasil', category: 'domestic', name: 'Copa de Brasil', short: 'Copa de Brasil', format: 'national-cup', country: 'BRA', draw: 'seeded',
    theme: { from: '#0b7a3b', to: '#f4d03f', accent: '#2453c7' },
    tagline: 'Jogo bonito desde los once metros', summary: 'Série A y Série B · eliminación directa desde la quinta fase' }),
  C({ id: 'copa-chile', category: 'domestic', name: 'Copa Chile', short: 'Copa Chile', format: 'national-groups', country: 'CHI',
    theme: { from: '#0b2f6b', to: '#d52b1e', accent: '#ffffff' },
    tagline: 'Fase de grupos y eliminatorias', summary: 'Primera y ascenso · grupos ida y vuelta simulados · eliminación directa' }),
  C({ id: 'fa-cup', category: 'domestic', name: 'FA Cup', short: 'FA Cup', format: 'national-cup', country: 'ENG', draw: 'open',
    theme: { from: '#4a0d12', to: '#c8102e', accent: '#ffd9de' },
    tagline: 'La copa más antigua del mundo', summary: 'Premier y Championship · sorteo abierto, sin cabezas de serie' }),
  C({ id: 'copa-del-rey', category: 'domestic', name: 'Copa del Rey', short: 'Copa del Rey', format: 'national-cup', country: 'ESP', draw: 'seeded',
    theme: { from: '#5c0a0a', to: '#e8b100', accent: '#fff2b3' },
    tagline: 'El modesto contra el grande', summary: 'Primera y Segunda · los de menor categoría contra los de mayor' }),
  C({ id: 'coppa-italia', category: 'domestic', name: 'Coppa Italia', short: 'Coppa Italia', format: 'national-cup', country: 'ITA', draw: 'fixed',
    theme: { from: '#003b2a', to: '#2e9e5b', accent: '#e8fff1' },
    tagline: 'Cuadro fijo por ranking', summary: 'Serie A y Serie B · cabezas de serie directo a octavos' }),
  C({ id: 'coupe-de-france', category: 'domestic', name: 'Coupe de France', short: 'Coupe de France', format: 'national-cup', country: 'FRA', draw: 'open',
    theme: { from: '#0b1f5c', to: '#4169e1', accent: '#ffffff' },
    tagline: 'Sorteo abierto en toda Francia', summary: 'Clubes de Francia · sorteo abierto, sin cabezas de serie' }),
  C({ id: 'dfb-pokal', category: 'domestic', name: 'DFB-Pokal', short: 'DFB-Pokal', format: 'national-cup', country: 'GER', draw: 'division-pots',
    theme: { from: '#1a1a1a', to: '#d00000', accent: '#ffce00' },
    tagline: 'Copa de Alemania', summary: 'Clubes de la Bundesliga · primera ronda por bombos y sorteo abierto' }),
  C({ id: 'kings-cup', category: 'domestic', name: "King's Cup", short: "King's Cup", format: 'national-cup', country: 'KSA', draw: 'seeded',
    theme: { from: '#0b3d24', to: '#1f9d55', accent: '#f3e3a1' },
    tagline: 'La copa del rey de Arabia Saudita', summary: 'Saudi Pro League · los mejores, directo a octavos' }),
  /* ── Especial (desde la Eurocopa o la Copa América) ── */
  C({ id: 'finalissima', category: 'special', hidden: true, name: 'Finalissima', short: 'Finalissima', format: 'finalissima',
    theme: { from: '#2b0b4f', to: '#b38b2d', accent: '#fff0c2' },
    tagline: 'Campeón de Europa contra campeón de América', summary: 'Una sola tanda de penales' }),
]);

/** Las competiciones del selector (sin la Finalissima). */
export const PLAYABLE = Object.freeze(COMPETITIONS.filter(c => !c.hidden));

export function competitionById(id) {
  return COMPETITIONS.find(c => c.id === id) || null;
}

/** Equipos elegibles (país y división reales de la base). */
export function eligibleTeams(roster, competition) {
  const c = typeof competition === 'string' ? competitionById(competition) : competition;
  if (!c) return [];
  return roster.teams.filter(team => {
    const club = !team.national && team.div === 1;
    switch (c.format) {
      case 'world-cup': return team.national && !!team.conf;
      // 10 de CONMEBOL + invitados (CONCACAF y, como en 1999/2019, selecciones de Asia).
      case 'copa-america': return team.national && ['CONMEBOL', 'CONCACAF', 'AFC'].includes(team.conf);
      case 'euro': case 'nations-league': return team.national && team.conf === 'UEFA';
      case 'uefa-league': return club && UEFA_CLUB_COUNTRIES.includes(team.country);
      case 'libertadores': case 'sudamericana': return club && CONMEBOL.includes(team.country);
      case 'club-world-cup': return club && !!clubConf(team.country);
      case 'leagues-cup': return club && CONCACAF_CLUB_COUNTRIES.includes(team.country);
      // Copas nacionales: TODOS los clubes del país (primera y ascenso), estén en la liga que estén.
      case 'national-cup': case 'national-groups': return !team.national && team.country === c.country;
      case 'finalissima': return team.national && ['UEFA', 'CONMEBOL'].includes(team.conf);
      default: return false;
    }
  });
}

/** Compatibilidad con la etapa anterior (selector «Ver equipos»). */
export const competitionTeams = eligibleTeams;

const ratingCache = new WeakMap();

/** Calidad general del equipo (≈ media de la base, 60-85): la media de su once titular, con el arquero pesando doble. */
export function teamRating(roster, team) {
  let cache = ratingCache.get(roster);
  if (!cache) { cache = new Map(); ratingCache.set(roster, cache); }
  if (cache.has(team.id)) return cache.get(team.id);
  const xi = usualLineup(team, roster).xi.map(id => roster.player(id)).filter(Boolean);
  const field = xi.filter(p => p.pos !== 0).map(p => p.overall);
  const gk = xi.find(p => p.pos === 0)?.overall ?? 65;
  const value = Math.round(((field.reduce((s, v) => s + v, 0) + 2 * gk) / Math.max(1, field.length + 2)) * 10) / 10;
  cache.set(team.id, value);
  return value;
}

/** Fuerza para penales (pateadores + arquero titular). */
export function teamStrength(roster, team) {
  const kickers = team.kickers.slice(0, 5).map(id => roster.player(id)).filter(Boolean);
  const keeper = roster.player(team.keepers[0]);
  const kick = kickers.reduce((s, p) => s + penaltyRating(p), 0) / Math.max(1, kickers.length);
  const gk = keeper ? (0.4 * keeper.st.ref + 0.3 * keeper.st.cov + 0.3 * keeper.st.gk) : 60;
  return Math.round((0.6 * kick + 0.4 * gk) * 10) / 10;
}

/** Equipos suficientes para el formato. */
export function competitionAvailability(roster, competition) {
  const teams = eligibleTeams(roster, competition).length;
  const min = { 'world-cup': 32, 'uefa-league': 36, libertadores: 32, sudamericana: 32, 'club-world-cup': 32,
    'copa-america': 16, euro: 16, 'nations-league': 16, 'leagues-cup': 8, 'national-cup': 8, 'national-groups': 8 }[competition.format] ?? 2;
  return { teams, min, ok: teams >= min };
}

/** Competiciones que se pueden armar con los clubes de la base actual: las demás no se ofrecen. */
export const playableWith = roster => PLAYABLE.filter(c => competitionAvailability(roster, c).ok);

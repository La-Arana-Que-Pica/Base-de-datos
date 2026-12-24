/**
 * Formatos de las competiciones: selección de participantes, fase previa simulada y armado
 * del cuadro eliminatorio. Un único motor (draw.js + groups.js + match-sim.js) con reglas
 * particulares por torneo. Todo determinístico a partir de `seed`.
 *
 *  Selecciones   Mundial 2026 · Copa América (2024, 16) · Eurocopa (16, adaptada) ·
 *                Nations League (Liga A) · Finalissima (especial).
 *  Clubes int.   Champions / Europa (fase de liga de 8 partidos) · Conference (6 partidos,
 *                6 bombos) · Libertadores · Sudamericana (2.º vs 3.º de Libertadores) ·
 *                Mundial de Clubes 2025 · Leagues Cup (MLS vs Liga MX).
 *  Nacionales    Copa Argentina, Copa de Brasil, Copa del Rey (cabezas de serie) · Coppa Italia
 *                (cuadro fijo) · FA Cup, Coupe de France (sorteo abierto) · DFB-Pokal (bombos
 *                por división) · Copa Chile (grupos + eliminación, formato 2025).
 *
 *  Copa del Mundo (2026)   48 selecciones · 12 grupos de 4 · pasan 1.º, 2.º y los 8 mejores 3.º
 *                          → Ronda de 32 con el cuadro fijo del calendario FIFA 2026.
 *  Champions / Europa      36 clubes · fase de liga (8 partidos, 4 bombos) · 1-8 a octavos,
 *                          9-24 a play-offs (9/10 vs 23/24 … 15/16 vs 17/18) · cuadro fijo.
 *  Libertadores            32 clubes (cupos por país + campeones + fase previa) · 8 grupos de
 *                          4 (ida y vuelta) · primeros vs segundos en octavos.
 *  Copa Argentina / Brasil Todos los clubes del país de la base (primera y ascenso) · cuadro
 *                          con pases directos hasta la potencia de 2 siguiente.
 *
 * El equipo del usuario siempre participa y siempre llega a la fase eliminatoria: la fase
 * previa se vuelve a simular (misma semilla, resultados nuevos) hasta que clasifica, así su
 * posición final es plausible para su nivel. Nunca se elige un rival fácil a propósito.
 */
import { createRng } from '../core/rng.js';
import { BIG_FIVE, CONMEBOL, clubConf, competitionById, eligibleTeams, teamRating } from './competitions.js';
import { champion, createBracket, createKnockout, shuffle } from './draw.js';
import { drawGroups, leaguePairings, potPairings, simulateGroup, simulateLeague, sortTable } from './groups.js';
import { simulateMatch, simulateShootout } from './match-sim.js';
import { simulateToEnd } from './tournament.js';

/** Reintentos de la fase previa hasta que el equipo del usuario clasifica. */
export const QUALIFY_TRIES = 300;

/* ── Utilidades ─────────────────────────────────────── */
function weightedPick(items, weight, rng) {
  const ws = items.map(weight);
  const total = ws.reduce((s, w) => s + w, 0);
  if (!(total > 0)) return items[0] ?? null;
  let x = rng.next() * total;
  for (let i = 0; i < items.length; i += 1) { x -= ws[i]; if (x <= 0) return items[i]; }
  return items[items.length - 1];
}

/** «Tabla de la liga» de cada país: calidad + ruido (cada temporada ficticia cambia). */
function countryOrder(teams, rating, rng, sigma) {
  const map = new Map();
  for (const t of teams) {
    if (!map.has(t.country)) map.set(t.country, []);
    map.get(t.country).push({ team: t, key: rating(t.id) + rng.gauss() * sigma });
  }
  for (const list of map.values()) list.sort((a, b) => b.key - a.key);
  return new Map([...map].map(([c, list]) => [c, list.map(e => e.team)]));
}

function moveToFront(order, team) {
  if (!team) return;
  const list = order.get(team.country);
  if (!list) return;
  const i = list.indexOf(team);
  if (i > 0) { list.splice(i, 1); list.unshift(team); }
}

/** Nombre propio de algunas rondas (clave: equipos que la juegan). */
const STAGE_NAMES = {
  // Copa do Brasil 2026: la quinta fase es la de 32 equipos (entran los de la Série A).
  'copa-brasil': { 32: 'Quinta fase', 64: 'Cuarta fase', 128: 'Tercera fase' },
  // FA Cup: la Premier y la Championship entran en la tercera ronda (64 equipos).
  'fa-cup': { 64: 'Tercera ronda', 32: 'Cuarta ronda', 16: 'Quinta ronda' },
  'copa-del-rey': { 128: 'Primera ronda', 64: 'Segunda ronda', 32: 'Dieciseisavos de final' },
  'dfb-pokal': { 64: 'Primera ronda', 32: 'Segunda ronda' },
  // Coupe de France: la Ligue 1 entra en los 32es de finale (64 equipos), que en español son los 32avos.
};

function stageNames(rounds, comp) {
  const generic = ['Final', 'Semifinal', 'Cuartos de final', 'Octavos de final', '16avos de final', '32avos de final', '64avos de final', '128avos de final'];
  const names = generic.slice(0, rounds).reverse();
  const own = STAGE_NAMES[comp?.id];
  return own ? names.map((n, r) => own[2 ** (rounds - r)] || n) : names;
}

/** Repite la fase previa hasta que el usuario clasifica (con un empujón mínimo si no lo logra). */
function untilQualified(run, userId, rating) {
  for (let i = 0; i < QUALIFY_TRIES; i += 1) {
    // Tras muchos intentos, un pequeño «buen momento» para equipos muy débiles (nunca a los rivales).
    const boost = i < 100 ? 0 : 1.5 * Math.floor((i - 100) / 20 + 1);
    const result = run((id) => rating(id) + (id === userId ? boost : 0));
    if (!userId || result.qualified.includes(userId)) return { ...result, tries: i + 1, boost };
  }
  throw new Error('El equipo del usuario no pudo clasificar en la fase previa.');
}

/* ── Copas nacionales ───────────────────────────────── */
export const NATIONAL_CUP = Object.freeze({
  divisionBonus: 4,   // la primera división tiene prioridad para los pases directos
  sigma: 1.5,         // variación del sorteo de cabezas de serie
  exceptionRate: 0.05,
});

function buildNationalCup(roster, comp, rng, userTeamId) {
  const teams = eligibleTeams(roster, comp);
  const rating = (id) => teamRating(roster, roster.team(id));
  const entries = teams.map(t => ({
    id: t.id,
    strength: rating(t.id),
    div: t.div,
    key: rating(t.id) + (t.div === 1 ? NATIONAL_CUP.divisionBonus : 0) + rng.gauss() * NATIONAL_CUP.sigma,
  }));
  const style = comp.draw || 'seeded';
  const bracket = createBracket(entries, { rng, seedKey: (e) => e.key, exceptionRate: NATIONAL_CUP.exceptionRate, style });
  const byes = bracket.rounds[0].filter(t => t.bye).length;
  return {
    participants: teams.map(t => ({ id: t.id, rating: rating(t.id), via: t.div === 1 ? 'primera' : 'ascenso' })),
    pre: { type: 'none', byes, draw: style, divisions: { primera: teams.filter(t => t.div === 1).length, ascenso: teams.filter(t => t.div === 2).length } },
    stages: stageNames(bracket.rounds.length, comp),
    bracket,
    userTeamId,
  };
}

/* ── Copa Libertadores ──────────────────────────────── */
export const LIBERTADORES = Object.freeze({
  // Fase de grupos directa (2026): ARG y BRA 5 cada uno, el resto 2. Más los dos campeones
  // vigentes (Libertadores y Sudamericana) y 4 clubes que llegan desde la fase previa.
  direct: { ARG: 5, BRA: 5, default: 2 },
  holders: 2,
  qualifiers: 4,
  // Candidatos a la fase previa por país (ARG6, BRA6-7, y X3-X4 del resto).
  qualifyingPool: { ARG: 1, BRA: 2, default: 2 },
  sigma: 2.5,
});

function selectLibertadores(roster, comp, rng, userTeamId, { exclude = new Set() } = {}) {
  const rating = (id) => teamRating(roster, roster.team(id));
  const teams = eligibleTeams(roster, comp).filter(t => !exclude.has(t.id));
  const order = countryOrder(teams, rating, rng, LIBERTADORES.sigma);
  moveToFront(order, roster.team(userTeamId));
  const via = new Map();
  for (const c of CONMEBOL) {
    const n = LIBERTADORES.direct[c] ?? LIBERTADORES.direct.default;
    for (const t of (order.get(c) || []).slice(0, n)) via.set(t.id, 'direct');
  }
  const remaining = () => teams.filter(t => !via.has(t.id));
  for (let i = 0; i < LIBERTADORES.holders; i += 1) {
    const t = weightedPick(remaining(), (x) => Math.exp((rating(x.id) - 74) / 3), rng);
    if (t) via.set(t.id, 'holder');
  }
  // Fase previa: candidatos «siguientes» de cada país; pasan 4 (los mejores tienen ventaja).
  const pool = [];
  for (const c of CONMEBOL) {
    const k = LIBERTADORES.qualifyingPool[c] ?? LIBERTADORES.qualifyingPool.default;
    pool.push(...(order.get(c) || []).filter(t => !via.has(t.id)).slice(0, k));
  }
  for (let i = 0; i < LIBERTADORES.qualifiers && pool.length; i += 1) {
    const t = weightedPick(pool, (x) => Math.exp((rating(x.id) - 70) / 4), rng);
    via.set(t.id, 'qualifier');
    pool.splice(pool.indexOf(t), 1);
  }
  // Si a algún país le faltan clubes en la base, se completa con los mejores restantes.
  while (via.size < 32 && remaining().length) {
    const t = remaining().sort((a, b) => rating(b.id) - rating(a.id))[0];
    via.set(t.id, 'qualifier');
  }
  return [...via].map(([id, v]) => ({ id, rating: rating(id), via: v, country: roster.team(id).country }));
}

function buildLibertadores(roster, comp, rng, userTeamId) {
  const participants = selectLibertadores(roster, comp, rng, userTeamId);
  const byId = new Map(participants.map(p => [p.id, p]));
  const baseRating = (id) => byId.get(id).rating;
  const holder = participants.find(p => p.via === 'holder');
  const others = participants.filter(p => p.via !== 'qualifier' && p !== holder).sort((a, b) => b.rating - a.rating);
  const qualifiers = participants.filter(p => p.via === 'qualifier').map(p => p.id);
  const ordered = [holder?.id, ...others.map(p => p.id)].filter(Boolean);
  const pots = [ordered.slice(0, 8), ordered.slice(8, 16), ordered.slice(16, 24), [...ordered.slice(24), ...qualifiers]];
  // Reglamento: no hay dos clubes del mismo país en un grupo, salvo los que vienen de la fase previa.
  const allowed = (group, id) => byId.get(id).via === 'qualifier' || !group.some(o => byId.get(o).via !== 'qualifier' && byId.get(o).country === byId.get(id).country);
  const groups = drawGroups(pots, 8, allowed, rng);
  const letters = 'ABCDEFGH';
  const sim = untilQualified((rating) => {
    const tables = groups.map(g => simulateGroup(g, rating, rng, { double: true }).table);
    return { tables, qualified: tables.flatMap(t => [t[0].id, t[1].id]) };
  }, userTeamId, baseRating);
  const winners = sim.tables.map((t, i) => ({ id: t[0].id, group: i }));
  const runners = sim.tables.map((t, i) => ({ id: t[1].id, group: i }));
  // Octavos: primeros contra segundos (sorteo), evitando rivales del mismo grupo.
  let pairs = null;
  for (let attempt = 0; attempt < 200 && !pairs; attempt += 1) {
    const w = shuffle(winners, rng), r = shuffle(runners, rng);
    if (w.every((x, i) => x.group !== r[i].group)) pairs = w.map((x, i) => ({ a: x.id, b: r[i].id }));
  }
  if (!pairs) pairs = winners.map((x, i) => ({ a: x.id, b: runners[(i + 1) % 8].id }));
  const bracket = createKnockout(pairs);
  const userGroup = groups.findIndex(g => g.includes(userTeamId));
  return {
    participants: participants.map(p => ({ ...p, group: letters[groups.findIndex(g => g.includes(p.id))] })),
    pre: {
      type: 'groups',
      title: 'Fase de grupos',
      groups: sim.tables.map((table, i) => ({ name: `Grupo ${letters[i]}`, table, qualify: 2 })),
      user: userGroup >= 0 ? { group: `Grupo ${letters[userGroup]}`, position: sim.tables[userGroup].findIndex(r => r.id === userTeamId) + 1, row: sim.tables[userGroup].find(r => r.id === userTeamId) } : null,
      tries: sim.tries,
    },
    stages: stageNames(bracket.rounds.length, comp),
    bracket,
    userTeamId,
  };
}

/* ── Copa del Mundo 2026 ────────────────────────────── */
export const WORLD_CUP = Object.freeze({
  // Plazas reales 2026 (incluye anfitriones) + 2 del repechaje intercontinental.
  quotas: { UEFA: 16, CAF: 9, AFC: 8, CONMEBOL: 6, CONCACAF: 6, OFC: 1 },
  playoff: 2,
  hosts: ['MEX', 'CAN', 'USA'], // grupos A, B y D
  sigma: 1.5,
});

/**
 * Ronda de 32 del calendario FIFA 2026 (partidos 73-88), ordenada para que los ganadores de
 * cruces vecinos se enfrenten en octavos (89-96), cuartos (97-100) y semifinales (101-102).
 * '3' + grupos = tercero de alguno de esos grupos (asignado según los grupos que clasifiquen).
 */
export const WC_R32 = Object.freeze([
  ['1E', '3ABCDF'], ['1I', '3CDFGH'], ['2A', '2B'], ['1F', '2C'],
  ['2K', '2L'], ['1H', '2J'], ['1D', '3BEFIJ'], ['1G', '3AEHIJ'],
  ['1C', '2F'], ['2E', '2I'], ['1A', '3CEFHI'], ['1L', '3EHIJK'],
  ['1J', '2H'], ['2D', '2G'], ['1B', '3EFGIJ'], ['1K', '3DEIJL'],
]);

/** Asigna los 8 terceros clasificados a los partidos que los admiten (búsqueda con retroceso). */
export function assignThirds(groupsWithThird) {
  const slots = [];
  WC_R32.forEach((m, i) => m.forEach((s, side) => { if (s[0] === '3') slots.push({ i, side, allowed: s.slice(1) }); }));
  const used = new Set();
  const out = new Array(slots.length);
  const solve = (k) => {
    if (k === slots.length) return true;
    for (const g of [...groupsWithThird].sort()) {
      if (used.has(g) || !slots[k].allowed.includes(g)) continue;
      used.add(g); out[k] = g;
      if (solve(k + 1)) return true;
      used.delete(g);
    }
    return false;
  };
  if (!solve(0)) return null;
  return slots.map((s, k) => ({ ...s, group: out[k] }));
}

function selectWorldCup(roster, comp, rng, userTeamId) {
  const rating = (id) => teamRating(roster, roster.team(id));
  const teams = eligibleTeams(roster, comp);
  if (teams.length <= 48) return teams;
  const key = new Map(teams.map(t => [t.id, rating(t.id) + rng.gauss() * WORLD_CUP.sigma]));
  const chosen = new Set(userTeamId ? [userTeamId] : []);
  for (const [conf, n] of Object.entries(WORLD_CUP.quotas)) {
    const list = teams.filter(t => t.conf === conf && !chosen.has(t.id)).sort((a, b) => key.get(b.id) - key.get(a.id));
    const have = teams.filter(t => t.conf === conf && chosen.has(t.id)).length;
    list.slice(0, Math.max(0, n - have)).forEach(t => chosen.add(t.id));
  }
  const rest = teams.filter(t => !chosen.has(t.id)).sort((a, b) => key.get(b.id) - key.get(a.id));
  for (const t of rest) { if (chosen.size >= 48) break; chosen.add(t.id); }
  return teams.filter(t => chosen.has(t.id));
}

function buildWorldCup(roster, comp, rng, userTeamId) {
  const teams = selectWorldCup(roster, comp, rng, userTeamId);
  const byId = new Map(teams.map(t => [t.id, t]));
  const baseRating = (id) => teamRating(roster, byId.get(id));
  const big = teams.length >= 48;
  const groupCount = big ? 12 : 8;
  const letters = 'ABCDEFGHIJKL'.slice(0, groupCount);
  const ids = teams.map(t => t.id);
  const hosts = big ? WORLD_CUP.hosts.map(c => teams.find(t => t.country === c)).filter(Boolean).map(t => t.id) : [];
  const ranked = ids.filter(id => !hosts.includes(id)).sort((a, b) => baseRating(b) - baseRating(a));
  const ordered = [...hosts, ...ranked];
  const pots = [0, 1, 2, 3].map(k => ordered.slice(k * groupCount, (k + 1) * groupCount));
  // Máximo una selección por confederación en cada grupo (UEFA: hasta dos).
  const allowed = (group, id) => {
    const conf = byId.get(id).conf;
    const n = group.filter(o => byId.get(o).conf === conf).length;
    return conf === 'UEFA' ? n < 2 : n < 1;
  };
  let groups = drawGroups(pots, groupCount, allowed, rng);
  // Anfitriones en sus grupos (México A, Canadá B, Estados Unidos D): sólo se renombran grupos.
  if (hosts.length) {
    const target = { MEX: 0, CAN: 1, USA: 3 };
    for (const h of hosts) {
      const from = groups.findIndex(g => g.includes(h));
      const to = target[byId.get(h).country];
      [groups[from], groups[to]] = [groups[to], groups[from]];
    }
  }
  const sim = untilQualified((rating) => {
    const tables = groups.map(g => simulateGroup(g, rating, rng).table);
    if (!big) return { tables, qualified: tables.flatMap(t => [t[0].id, t[1].id]) };
    const thirds = tables.map((t, i) => ({ ...t[2], group: letters[i] }));
    const tiebreak = new Map(thirds.map(r => [r.id, rating(r.id) * 0.02 + rng.next()]));
    const bestThirds = sortTable(thirds, tiebreak).slice(0, 8);
    return { tables, bestThirds, qualified: [...tables.flatMap(t => [t[0].id, t[1].id]), ...bestThirds.map(r => r.id)] };
  }, userTeamId, baseRating);
  const pos = (spec) => sim.tables[letters.indexOf(spec[1])][Number(spec[0]) - 1].id;
  let pairs;
  if (big) {
    const thirdGroups = sim.bestThirds.map(r => r.group);
    const assignment = assignThirds(thirdGroups);
    const thirdAt = new Map(assignment.map(s => [`${s.i}-${s.side}`, sim.tables[letters.indexOf(s.group)][2].id]));
    pairs = WC_R32.map((m, i) => {
      const [x, y] = m.map((s, side) => (s[0] === '3' ? thirdAt.get(`${i}-${side}`) : pos(s)));
      return { a: x, b: y };
    });
  } else {
    // Formato de 32 (8 grupos): 1A-2B, 1C-2D, … (como Qatar 2022).
    const order = [['1A', '2B'], ['1C', '2D'], ['1E', '2F'], ['1G', '2H'], ['1B', '2A'], ['1D', '2C'], ['1F', '2E'], ['1H', '2G']];
    pairs = order.map(([x, y]) => ({ a: pos(x), b: pos(y) }));
  }
  const bracket = createKnockout(pairs);
  const userGroup = groups.findIndex(g => g.includes(userTeamId));
  const stages = big ? ['Ronda de 32', 'Octavos de final', 'Cuartos de final', 'Semifinal', 'Final'] : stageNames(bracket.rounds.length, comp);
  return {
    participants: teams.map(t => ({ id: t.id, rating: baseRating(t.id), conf: t.conf, group: letters[groups.findIndex(g => g.includes(t.id))] })),
    pre: {
      type: 'groups',
      title: 'Fase de grupos',
      groups: sim.tables.map((table, i) => ({ name: `Grupo ${letters[i]}`, table, qualify: 2, third: big ? sim.bestThirds.some(r => r.id === table[2].id) : false })),
      thirds: big ? sim.bestThirds.map(r => r.id) : [],
      user: userGroup >= 0 ? { group: `Grupo ${letters[userGroup]}`, position: sim.tables[userGroup].findIndex(r => r.id === userTeamId) + 1, row: sim.tables[userGroup].find(r => r.id === userTeamId) } : null,
      tries: sim.tries,
    },
    stages,
    bracket,
    userTeamId,
  };
}

/* ── Champions League y Europa League ──────────────── */
export const UEFA = Object.freeze({
  sigma: 2,  // variación de las «tablas de liga» de cada temporada ficticia
  champions: {
    // Lugares de la fase de liga por país (adaptado: la base no tiene clubes de Bélgica,
    // Escocia, Austria, etc., así que sus plazas se reparten por la fase previa simulada).
    base: { ENG: 4, ESP: 4, ITA: 4, GER: 4, FRA: 3, POR: 2, NED: 2, TUR: 1 },
    performanceSpots: 2,  // «European Performance Spots» para dos de las cinco grandes ligas
    holders: 2,           // campeones vigentes de Champions y Europa League
    // Topes: dejan clubes portugueses, neerlandeses, turcos y polacos para la Europa League.
    caps: { ENG: 7, ESP: 6, ITA: 6, GER: 6, FRA: 5, POR: 2, NED: 2, TUR: 2, POL: 1 },
    qualifierCenter: 74, qualifierScale: 3, otherLeagueBonus: 1.6,
  },
  europa: {
    base: { ENG: 2, ESP: 2, ITA: 2, GER: 2, FRA: 2, POR: 1, NED: 1, TUR: 1, POL: 1 },
    // La suma de topes supera 36 para no depender del relleno sin topes.
    caps: { ENG: 7, ESP: 7, ITA: 7, GER: 7, FRA: 7, POR: 2, NED: 2, TUR: 3, POL: 2 },
    qualifierCenter: 72, qualifierScale: 4, otherLeagueBonus: 1.8,
  },
  conference: {
    // Los clubes que no juegan Champions ni Europa en esa temporada (la base no tiene ligas
    // chicas: entran sobre todo los de mitad de tabla de las grandes y el resto de Portugal,
    // Países Bajos, Turquía y Polonia). Fase de liga: 6 partidos, 6 bombos de 6.
    base: {},
    caps: { ENG: 6, ESP: 6, ITA: 6, GER: 6, FRA: 6, POR: 3, NED: 3, TUR: 3, POL: 2 },
    qualifierCenter: 70, qualifierScale: 4, otherLeagueBonus: 2.5,
    pots: 6,
  },
});

function pickNext(order, country, taken) {
  return (order.get(country) || []).find(t => !taken.has(t.id)) || null;
}

/** Selección de 36 clubes para `variant` ('champions' | 'europa'), excluyendo `exclude`. */
function selectUefaVariant(order, variant, rating, rng, { exclude = new Set(), userTeam = null } = {}) {
  const cfg = UEFA[variant];
  const taken = new Set(exclude);
  const via = new Map();
  const perCountry = {};
  const take = (t, why) => { taken.add(t.id); via.set(t.id, why); perCountry[t.country] = (perCountry[t.country] || 0) + 1; };
  if (userTeam) { taken.delete(userTeam.id); take(userTeam, 'league'); }
  for (const [c, n] of Object.entries(cfg.base)) {
    while ((perCountry[c] || 0) < n) { const t = pickNext(order, c, taken); if (!t) break; take(t, 'league'); }
  }
  const capOk = (c) => (perCountry[c] || 0) < (cfg.caps[c] ?? 0);
  if (cfg.performanceSpots) {
    for (let i = 0; i < cfg.performanceSpots; i += 1) {
      const options = BIG_FIVE.filter(c => capOk(c) && pickNext(order, c, taken));
      const strength = (c) => { const top = (order.get(c) || []).slice(0, 5); return top.reduce((s, t) => s + rating(t.id), 0) / Math.max(1, top.length); };
      const c = weightedPick(options, (x) => Math.exp((strength(x) - 76) / 1.5), rng);
      if (c) take(pickNext(order, c, taken), 'performance');
    }
  }
  for (let i = 0; i < (cfg.holders || 0); i += 1) {
    const pool = [...order.values()].flat().filter(t => !taken.has(t.id) && capOk(t.country));
    const t = weightedPick(pool, (x) => Math.exp((rating(x.id) - 78) / 2.5), rng);
    if (t) take(t, 'holder');
  }
  while (via.size < 36) {
    const candidates = [...order.keys()].filter(capOk).map(c => pickNext(order, c, taken)).filter(Boolean);
    if (!candidates.length) break;
    const t = weightedPick(candidates, (x) => Math.exp((rating(x.id) - cfg.qualifierCenter) / cfg.qualifierScale) * (BIG_FIVE.includes(x.country) ? 1 : cfg.otherLeagueBonus), rng);
    take(t, 'qualifier');
  }
  // Si los cupos no alcanzan (base muy chica), se completa sin topes por país.
  while (via.size < 36) {
    const t = [...order.values()].flat().find(x => !taken.has(x.id));
    if (!t) break;
    take(t, 'qualifier');
  }
  return via;
}

function buildUefa(roster, comp, rng, userTeamId, seed) {
  const rating = (id) => teamRating(roster, roster.team(id));
  const teams = eligibleTeams(roster, comp);
  // La «temporada» (tablas de cada liga) sale de la semilla: Champions y Europa de una misma
  // temporada ficticia comparten tablas y nunca repiten clubes.
  const seasonRng = createRng((seed ^ 0x2545f491) >>> 0);
  const order = countryOrder(teams, rating, seasonRng, UEFA.sigma);
  const userTeam = roster.team(userTeamId);
  const variant = comp.variant || comp.id;
  let via;
  if (variant === 'europa') {
    const ucl = selectUefaVariant(order, 'champions', rating, seasonRng);
    ucl.delete(userTeamId);
    via = selectUefaVariant(order, 'europa', rating, rng, { exclude: new Set(ucl.keys()), userTeam });
  } else if (variant === 'conference') {
    const ucl = selectUefaVariant(order, 'champions', rating, seasonRng);
    const uel = selectUefaVariant(order, 'europa', rating, createRng((seed ^ 0x6a09e667) >>> 0), { exclude: new Set(ucl.keys()) });
    const busy = new Set([...ucl.keys(), ...uel.keys()]);
    busy.delete(userTeamId);
    via = selectUefaVariant(order, 'conference', rating, rng, { exclude: busy, userTeam });
  } else {
    via = selectUefaVariant(order, 'champions', rating, seasonRng, { userTeam });
  }
  const ids = [...via.keys()];
  const holder = ids.find(id => via.get(id) === 'holder');
  const ranked = ids.filter(id => id !== holder).sort((a, b) => rating(b) - rating(a));
  const potIds = holder ? [holder, ...ranked] : ranked;
  const potCount = UEFA[variant]?.pots || 4;
  const potSize = ids.length / potCount;
  const pots = Array.from({ length: potCount }, (_, k) => potIds.slice(k * potSize, (k + 1) * potSize));
  const country = (id) => roster.team(id).country;
  const pairing = potCount === 6 ? potPairings(pots, country, rng) : leaguePairings(pots, country, rng);
  const sim = untilQualified((r) => {
    const { table } = simulateLeague(ids, pairing.edges, r, rng);
    return { table, qualified: table.slice(0, 24).map(x => x.id) };
  }, userTeamId, rating);
  const P = (k) => sim.table[k - 1].id;
  // Play-offs: 9/10 vs 23/24, 11/12 vs 21/22, 13/14 vs 19/20, 15/16 vs 17/18 (sorteo dentro de cada par).
  const playoff = [[9, 10, 23, 24], [11, 12, 21, 22], [13, 14, 19, 20], [15, 16, 17, 18]].map(([s1, s2, u1, u2]) => {
    const [x, y] = rng.chance(0.5) ? [u1, u2] : [u2, u1];
    return [{ a: P(s1), b: P(x) }, { a: P(s2), b: P(y) }];
  });
  // Octavos: 1/2 contra ganadores de 15/16-17/18, 3/4 de 13/14-19/20, 5/6 de 11/12-21/22,
  // 7/8 de 9/10-23/24. Cada par de cabezas de serie se reparte en mitades opuestas.
  const seedPairs = [[1, 2, 3], [7, 8, 0], [3, 4, 2], [5, 6, 1]]; // [s1, s2, grupo de play-off]
  const halves = [[], []];
  for (const [s1, s2, g] of seedPairs) {
    const [h0, h1] = rng.chance(0.5) ? [s1, s2] : [s2, s1];
    const [t0, t1] = rng.chance(0.5) ? playoff[g] : [playoff[g][1], playoff[g][0]];
    halves[0].push({ a: P(h0), b: null }, t0);
    halves[1].push({ a: P(h1), b: null }, t1);
  }
  const bracket = createKnockout([...halves[0], ...halves[1]]);
  const position = sim.table.findIndex(r => r.id === userTeamId) + 1;
  return {
    participants: ids.map(id => ({ id, rating: rating(id), via: via.get(id), country: country(id), pot: pots.findIndex(p => p.includes(id)) + 1 })),
    pre: {
      type: 'league',
      title: 'Fase de liga',
      table: sim.table,
      zones: { direct: 8, playoff: 24 },
      matchesPerTeam: potCount === 6 ? 6 : 8,
      user: position ? { position, row: sim.table[position - 1] } : null,
      tries: sim.tries,
    },
    stages: ['Play-offs', 'Octavos de final', 'Cuartos de final', 'Semifinal', 'Final'],
    bracket,
    userTeamId,
  };
}

/* ── Utilidades de torneos con grupos ───────────────── */
const LETTERS = 'ABCDEFGHIJKL';

/** Sorteo de grupos + simulación (repetida hasta que el usuario clasifica). */
function groupStage({ pots, groupCount, allowed = () => true, rng, userTeamId, rating, double = false, qualified }) {
  const groups = drawGroups(pots, groupCount, allowed, rng);
  const sim = untilQualified((r) => {
    const tables = groups.map(g => simulateGroup(g, r, rng, { double }).table);
    return { tables, qualified: qualified(tables) };
  }, userTeamId, rating);
  return { groups, sim };
}

/** Fase previa «groups» para la vista y el resumen inicial. */
function groupsPre(groups, sim, userTeamId, { title = 'Fase de grupos', qualify = 2, names = null, legendQ = null, legendPo = null, extra = null, where = null, note = null } = {}) {
  const gi = groups.findIndex(g => g.includes(userTeamId));
  const name = (i) => (names ? names[i] : `Grupo ${LETTERS[i]}`);
  const pos = gi >= 0 ? sim.tables[gi].findIndex(r => r.id === userTeamId) + 1 : 0;
  return {
    type: 'groups',
    title,
    groups: sim.tables.map((table, i) => ({ name: name(i), table, qualify, third: !!legendPo })),
    legendQ, legendPo, extra,
    user: gi >= 0 ? { group: name(gi), where: where ? where(gi) : null, position: pos, row: sim.tables[gi][pos - 1], note: note ? note(pos) : null } : null,
    tries: sim.tries,
  };
}

const posId = (tables, spec) => tables[LETTERS.indexOf(spec[1])][Number(spec[0]) - 1].id;

/** Cruces fijos «1A-2B»… a partir de las tablas. */
function fixedPairs(tables, specs) {
  return specs.map(([x, y]) => ({ a: posId(tables, x), b: posId(tables, y) }));
}

/** Cruces 1.º-2.º de cada par de grupos: 1A-2B, 1B-2A, 1C-2D, 1D-2C… */
function crossGroupSpecs(groupCount) {
  const out = [];
  for (let g = 0; g < groupCount; g += 2) {
    const [x, y] = [LETTERS[g], LETTERS[g + 1]];
    out.push([`1${x}`, `2${y}`], [`1${y}`, `2${x}`]);
  }
  return out;
}

/** Sorteo de primeros contra segundos de otro grupo (Libertadores, Nations League). */
function winnersVsRunners(tables, rng) {
  const winners = tables.map((t, i) => ({ id: t[0].id, group: i }));
  const runners = tables.map((t, i) => ({ id: t[1].id, group: i }));
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const w = shuffle(winners, rng), r = shuffle(runners, rng);
    if (w.every((x, i) => x.group !== r[i].group)) return w.map((x, i) => ({ a: x.id, b: r[i].id }));
  }
  return winners.map((x, i) => ({ a: x.id, b: runners[(i + 1) % runners.length].id }));
}

const ratingOf = (roster) => (id) => teamRating(roster, roster.team(id));
const byRating = (rating) => (a, b) => rating(b) - rating(a);
const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, k) => list.slice(k * size, (k + 1) * size));
const top2 = (tables) => tables.flatMap(t => [t[0].id, t[1].id]);

/* ── Copa América (formato 2024) ───────────────────── */
export const COPA_AMERICA = Object.freeze({
  size: 16,
  // 10 de CONMEBOL + 6 invitados de CONCACAF. La base tiene 3 de CONCACAF (EE. UU., México,
  // Panamá): las plazas que faltan van a invitados de Asia, como Japón (1999, 2019) y Qatar (2019).
  guests: { CONCACAF: 6 },
  guestCenter: 70, guestScale: 3,
  qf: [['1A', '2B'], ['1B', '2A'], ['1C', '2D'], ['1D', '2C']],
});

function buildCopaAmerica(roster, comp, rng, userTeamId) {
  const rating = ratingOf(roster);
  const teams = eligibleTeams(roster, comp);
  const via = new Map();
  for (const t of teams.filter(x => x.conf === 'CONMEBOL')) via.set(t.id, 'conmebol');
  const user = roster.team(userTeamId);
  if (user && !via.has(user.id)) via.set(user.id, 'invitado');
  const concacaf = teams.filter(t => t.conf === 'CONCACAF' && !via.has(t.id)).sort((a, b) => rating(b.id) - rating(a.id));
  for (const t of concacaf) {
    if ([...via.values()].filter(v => v === 'invitado').length >= COPA_AMERICA.guests.CONCACAF || via.size >= COPA_AMERICA.size) break;
    via.set(t.id, 'invitado');
  }
  while (via.size < COPA_AMERICA.size) {
    const pool = teams.filter(t => !via.has(t.id));
    if (!pool.length) break;
    const t = weightedPick(pool, (x) => Math.exp((rating(x.id) - COPA_AMERICA.guestCenter) / COPA_AMERICA.guestScale), rng);
    via.set(t.id, 'invitado');
  }
  const ids = [...via.keys()];
  const conf = (id) => roster.team(id).conf;
  const pots = chunk([...ids].sort(byRating(rating)), 4);
  // Como mucho dos invitados por grupo.
  const allowed = (group, id) => conf(id) === 'CONMEBOL' || group.filter(o => conf(o) !== 'CONMEBOL').length < 2;
  const { groups, sim } = groupStage({ pots, groupCount: 4, allowed, rng, userTeamId, rating, qualified: top2 });
  const bracket = createKnockout(fixedPairs(sim.tables, COPA_AMERICA.qf));
  return {
    participants: ids.map(id => ({ id, rating: rating(id), via: via.get(id), conf: conf(id), group: LETTERS[groups.findIndex(g => g.includes(id))] })),
    pre: groupsPre(groups, sim, userTeamId),
    stages: stageNames(bracket.rounds.length, comp),
    bracket,
    userTeamId,
  };
}

/* ── Eurocopa (adaptada: formato de 16, 1996-2012) ─── */
export const EURO = Object.freeze({
  // La Euro 2024/2028 tiene 24 selecciones; la base tiene 17 de la UEFA. Se usa el formato de
  // 16 (Euro 1996-2012): 4 grupos, pasan los dos primeros a cuartos. Las que sobran quedan
  // afuera en una eliminatoria simulada (las más débiles tienen más riesgo, nunca el usuario).
  size: 16,
  qualifyingScale: 2.5,
  qf: [['1A', '2B'], ['1C', '2D'], ['1B', '2A'], ['1D', '2C']], // Euro 2012: SF = QF1-QF3 y QF2-QF4
});

function buildEuro(roster, comp, rng, userTeamId) {
  const rating = ratingOf(roster);
  const teams = eligibleTeams(roster, comp);
  const out = new Set();
  while (teams.length - out.size > EURO.size) {
    const pool = teams.filter(t => !out.has(t.id) && t.id !== userTeamId);
    const t = weightedPick(pool, (x) => Math.exp((70 - rating(x.id)) / EURO.qualifyingScale), rng);
    out.add(t.id);
  }
  const ids = teams.filter(t => !out.has(t.id)).map(t => t.id);
  const pots = chunk([...ids].sort(byRating(rating)), 4);
  const { groups, sim } = groupStage({ pots, groupCount: 4, rng, userTeamId, rating, qualified: top2 });
  const bracket = createKnockout(fixedPairs(sim.tables, EURO.qf));
  return {
    participants: ids.map(id => ({ id, rating: rating(id), via: 'clasificada', group: LETTERS[groups.findIndex(g => g.includes(id))] })),
    pre: groupsPre(groups, sim, userTeamId, { extra: out.size ? { title: 'Quedaron afuera en la eliminatoria simulada', ids: [...out] } : null }),
    stages: stageNames(bracket.rounds.length, comp),
    bracket,
    userTeamId,
  };
}

/* ── UEFA Nations League, Liga A ───────────────────── */
export const NATIONS_LEAGUE = Object.freeze({
  // Liga A 2024-25: 16 selecciones (las mejores del ranking, con ascensos y descensos), 4 grupos
  // de 4 a ida y vuelta, los dos primeros a cuartos (sorteo: primeros contra segundos de otro
  // grupo) y Final Four. La CONCACAF Nations League es otra competición: no se mezcla.
  size: 16,
  sigma: 1.2,
});

function buildNationsLeague(roster, comp, rng, userTeamId) {
  const rating = ratingOf(roster);
  const teams = eligibleTeams(roster, comp);
  const key = new Map(teams.map(t => [t.id, rating(t.id) + rng.gauss() * NATIONS_LEAGUE.sigma]));
  const ranked = [...teams].sort((a, b) => key.get(b.id) - key.get(a.id)).map(t => t.id);
  let ids = ranked.slice(0, NATIONS_LEAGUE.size);
  // Si el usuario eligió una selección de la Liga B, juega la Liga A «ascendida» (reemplaza a la última).
  if (userTeamId && !ids.includes(userTeamId)) ids = [...ids.slice(0, NATIONS_LEAGUE.size - 1), userTeamId];
  const pots = chunk([...ids].sort((a, b) => key.get(b) - key.get(a)), 4);
  const { groups, sim } = groupStage({ pots, groupCount: 4, rng, userTeamId, rating, double: true, qualified: top2 });
  const qf = winnersVsRunners(sim.tables, rng);
  // Final Four: el sorteo de cuartos fija también las semifinales.
  const bracket = createKnockout(qf);
  return {
    participants: ids.map(id => ({ id, rating: rating(id), via: 'liga-a', group: LETTERS[groups.findIndex(g => g.includes(id))] })),
    pre: groupsPre(groups, sim, userTeamId, { title: 'Fase de grupos (Liga A)' }),
    stages: ['Cuartos de final', 'Semifinal (Final Four)', 'Final'],
    bracket,
    userTeamId,
  };
}

/* ── Mundial de Clubes (formato 2025) ──────────────── */
export const CLUB_WORLD_CUP = Object.freeze({
  // Plazas reales 2025: UEFA 12, CONMEBOL 6, CONCACAF 4 + anfitrión, AFC 4, CAF 4, OFC 1.
  official: { UEFA: 12, CONMEBOL: 6, CONCACAF: 5, AFC: 4, CAF: 4, OFC: 1 },
  // Plazas sin clubes en la base (África, Oceanía y parte de Asia): se reasignan por ranking,
  // alternando UEFA y CONMEBOL (las dos confederaciones con más clubes).
  refill: ['UEFA', 'CONMEBOL'],
  perCountry: { UEFA: 2, CONMEBOL: 2, CONCACAF: 3, AFC: 2 },   // reglamento: máx. 2 por país (salvo excepciones)
  perGroup: { UEFA: 2, CONMEBOL: 2 },                          // el resto: 1 por grupo
  sigma: 2,
  r16: [['1A', '2B'], ['1C', '2D'], ['1B', '2A'], ['1D', '2C'], ['1E', '2F'], ['1G', '2H'], ['1F', '2E'], ['1H', '2G']],
});

function buildClubWorldCup(roster, comp, rng, userTeamId) {
  const rating = ratingOf(roster);
  const teams = eligibleTeams(roster, comp);
  const conf = (id) => clubConf(roster.team(id).country);
  const key = new Map(teams.map(t => [t.id, rating(t.id) + rng.gauss() * CLUB_WORLD_CUP.sigma]));
  const chosen = new Set();
  const perCountry = {};
  const take = (t) => { chosen.add(t.id); perCountry[t.country] = (perCountry[t.country] || 0) + 1; };
  const user = roster.team(userTeamId);
  if (user) take(user);
  const candidates = (c) => teams.filter(t => clubConf(t.country) === c && !chosen.has(t.id) && (perCountry[t.country] || 0) < (CLUB_WORLD_CUP.perCountry[c] ?? 2))
    .sort((a, b) => key.get(b.id) - key.get(a.id));
  const count = (c) => [...chosen].filter(id => conf(id) === c).length;
  for (const [c, n] of Object.entries(CLUB_WORLD_CUP.official)) {
    while (count(c) < n) { const t = candidates(c)[0]; if (!t) break; take(t); }
  }
  let k = 0;
  while (chosen.size < 32) {
    const order = CLUB_WORLD_CUP.refill;
    let added = false;
    for (let j = 0; j < order.length && !added; j += 1) {
      const t = candidates(order[(k + j) % order.length])[0];
      if (t) { take(t); added = true; }
    }
    k += 1;
    if (!added) { // sin topes por país, como último recurso
      const t = teams.filter(x => !chosen.has(x.id)).sort((a, b) => key.get(b.id) - key.get(a.id))[0];
      if (!t) break;
      take(t);
    }
  }
  const ids = [...chosen];
  const pots = chunk([...ids].sort(byRating(rating)), 8);
  const allowed = (group, id) => {
    const c = conf(id), country = roster.team(id).country;
    if (group.some(o => roster.team(o).country === country)) return false;
    return group.filter(o => conf(o) === c).length < (CLUB_WORLD_CUP.perGroup[c] ?? 1);
  };
  const { groups, sim } = groupStage({ pots, groupCount: 8, allowed, rng, userTeamId, rating, qualified: top2 });
  const bracket = createKnockout(fixedPairs(sim.tables, CLUB_WORLD_CUP.r16));
  return {
    participants: ids.map(id => ({ id, rating: rating(id), conf: conf(id), country: roster.team(id).country, group: LETTERS[groups.findIndex(g => g.includes(id))] })),
    pre: groupsPre(groups, sim, userTeamId),
    stages: stageNames(bracket.rounds.length, comp),
    bracket,
    userTeamId,
  };
}

/* ── Copa Sudamericana (formato 2026) ──────────────── */
export const SUDAMERICANA = Object.freeze({
  // Grupos: ARG 6, BRA 6 y 2 de cada otro país + 4 que llegan de la Libertadores (eliminados de
  // su fase previa). Sin compatriotas en un grupo. Pasa el 1.º directo a octavos; el 2.º juega
  // play-offs contra un 3.º de grupo de la Libertadores de la misma temporada.
  direct: { ARG: 6, BRA: 6, default: 2 },
  fromLibertadores: 4,
  // Máx. por país. El reglamento no admite compatriotas en un grupo (8 por país como mucho), pero
  // a Bolivia, Uruguay y Venezuela no les quedan clubes en la base después de la Libertadores:
  // esas plazas pasan a Argentina, Brasil y Chile, y entonces se permiten 2 compatriotas por grupo.
  cap: 12,
  sigma: 2.5,
});

function libertadoresGroups(roster, participants, rng) {
  const byId = new Map(participants.map(p => [p.id, p]));
  const holder = participants.find(p => p.via === 'holder');
  const others = participants.filter(p => p.via !== 'qualifier' && p !== holder).sort((a, b) => b.rating - a.rating);
  const qualifiers = participants.filter(p => p.via === 'qualifier').map(p => p.id);
  const ordered = [holder?.id, ...others.map(p => p.id)].filter(Boolean);
  const pots = [ordered.slice(0, 8), ordered.slice(8, 16), ordered.slice(16, 24), [...ordered.slice(24), ...qualifiers]];
  const allowed = (group, id) => byId.get(id).via === 'qualifier' || !group.some(o => byId.get(o).via !== 'qualifier' && byId.get(o).country === byId.get(id).country);
  return drawGroups(pots, 8, allowed, rng);
}

function buildSudamericana(roster, comp, rng, userTeamId, seed) {
  const rating = ratingOf(roster);
  // Temporada: la Libertadores de esa misma temporada (sin el club del usuario) aporta los
  // terceros de grupo y define qué clubes NO pueden estar en la Sudamericana.
  const season = createRng((seed ^ 0x51ed270b) >>> 0);
  const lib = selectLibertadores(roster, competitionById('libertadores'), season, null, { exclude: new Set([userTeamId]) });
  const libGroups = libertadoresGroups(roster, lib, season);
  const libTables = libGroups.map(g => simulateGroup(g, rating, season, { double: true }).table);
  const thirds = libTables.map(t => t[2].id);
  const inLib = new Set(lib.map(p => p.id));
  const teams = eligibleTeams(roster, comp).filter(t => !inLib.has(t.id));
  const order = countryOrder(teams, rating, rng, SUDAMERICANA.sigma);
  moveToFront(order, roster.team(userTeamId));
  const via = new Map();
  const per = {};
  const take = (t, why) => { via.set(t.id, why); per[t.country] = (per[t.country] || 0) + 1; };
  for (const c of CONMEBOL) {
    const n = SUDAMERICANA.direct[c] ?? SUDAMERICANA.direct.default;
    for (const t of (order.get(c) || []).slice(0, n)) take(t, 'direct');
  }
  const user = roster.team(userTeamId);
  if (user && !via.has(user.id)) take(user, 'direct');
  // Los 4 de la Libertadores y las plazas de países sin más clubes en la base: los mejores
  // restantes (con ventaja de calidad), respetando el máximo por país.
  while (via.size < 32) {
    const pool = teams.filter(t => !via.has(t.id) && (per[t.country] || 0) < SUDAMERICANA.cap);
    if (!pool.length) break;
    // Repartir: la plaza va al país con menos representantes que todavía tenga clubes en la
    // base y, dentro de ese país, se elige por calidad.
    const least = Math.min(...pool.map(x => per[x.country] || 0));
    const t = weightedPick(pool.filter(x => (per[x.country] || 0) === least), (x) => Math.exp((rating(x.id) - 70) / 4), rng);
    take(t, via.size >= 32 - SUDAMERICANA.fromLibertadores ? 'libertadores' : 'plaza');
  }
  const ids = [...via.keys()];
  const country = (id) => roster.team(id).country;
  const pots = chunk([...ids].sort(byRating(rating)), 8);
  const perCountry = {};
  for (const id of ids) perCountry[country(id)] = (perCountry[country(id)] || 0) + 1;
  const allowed = (group, id) => group.filter(o => country(o) === country(id)).length < (perCountry[country(id)] > 8 ? 2 : 1);
  const { groups, sim } = groupStage({ pots, groupCount: 8, allowed, rng, userTeamId, rating, double: true, qualified: top2 });
  const winners = shuffle(sim.tables.map(t => t[0].id), rng);
  const runners = shuffle(sim.tables.map(t => t[1].id), rng);
  const third = shuffle(thirds, rng);
  // Play-offs (2.º vs 3.º de Libertadores) y octavos (1.º vs ganador de play-off), fijados por sorteo.
  const first = [];
  for (let k = 0; k < 8; k += 1) first.push({ a: winners[k], b: null }, { a: runners[k], b: third[k] });
  const bracket = createKnockout(first);
  return {
    participants: [
      ...ids.map(id => ({ id, rating: rating(id), via: via.get(id), country: country(id), group: LETTERS[groups.findIndex(g => g.includes(id))] })),
      ...thirds.map((id, i) => ({ id, rating: rating(id), via: 'libertadores-3', country: country(id), group: `Libertadores ${LETTERS[i]}` })),
    ],
    pre: groupsPre(groups, sim, userTeamId, {
      qualify: 1, legendQ: '1.º: octavos', legendPo: '2.º: play-offs',
      extra: { title: 'Terceros de grupo de la Copa Libertadores (juegan los play-offs)', ids: thirds },
      note: (pos) => (pos === 1 ? 'pasó directo a octavos' : 'juega los play-offs contra un tercero de la Libertadores'),
    }),
    stages: ['Play-offs', 'Octavos de final', 'Cuartos de final', 'Semifinal', 'Final'],
    bracket,
    userTeamId,
  };
}

/* ── Leagues Cup (adaptada) ────────────────────────── */
export const LEAGUES_CUP = Object.freeze({
  // 2025: 18 de la MLS y 18 de la Liga MX; primera fase sólo con cruces MLS-Liga MX (3 partidos
  // cada uno), tablas separadas por liga (victoria 3, empate + penales 2/1) y los 4 mejores de
  // cada liga a cuartos: 1.º MLS vs 4.º Liga MX, 2.º vs 3.º, 3.º vs 2.º y 4.º vs 1.º.
  // La base tiene 7 y 7: mismo sistema con 14 (crece solo si se agregan clubes).
  matches: 3,
  qualify: 4,
  leagues: [['USA', 'MLS'], ['MEX', 'Liga MX']],
});

function buildLeaguesCup(roster, comp, rng, userTeamId) {
  const rating = ratingOf(roster);
  const teams = eligibleTeams(roster, comp);
  const [[cu, nameU], [cm, nameM]] = LEAGUES_CUP.leagues;
  const us = shuffle(teams.filter(t => t.country === cu).map(t => t.id), rng);
  const mx = shuffle(teams.filter(t => t.country === cm).map(t => t.id), rng);
  const n = Math.max(us.length, mx.length);
  const pairs = new Set();
  const edges = [];
  for (let k = 0; k < LEAGUES_CUP.matches; k += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = us[i % us.length], b = mx[(i + k) % mx.length];
      if (!pairs.has(`${a}-${b}`)) { pairs.add(`${a}-${b}`); edges.push([a, b]); }
    }
  }
  const table = (r) => {
    const rows = new Map([...us, ...mx].map(id => [id, { id, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0 }]));
    for (const [a, b] of edges) {
      const res = simulateMatch(r(a), r(b), rng, { home: rng.chance(0.5) ? 'a' : 'b' });
      const ra = rows.get(a), rb = rows.get(b);
      ra.pj += 1; rb.pj += 1; ra.gf += res.a; ra.gc += res.b; rb.gf += res.b; rb.gc += res.a;
      if (res.a !== res.b) {
        const [w, l] = res.a > res.b ? [ra, rb] : [rb, ra];
        w.g += 1; l.p += 1; w.pts += 3;
      } else {
        // Empate: tanda de penales (2 puntos al ganador, 1 al perdedor).
        ra.e += 1; rb.e += 1;
        const so = simulateShootout(roster, roster.team(a), roster.team(b), rng);
        (so.winner === a ? ra : rb).pts += 2;
        (so.winner === a ? rb : ra).pts += 1;
      }
    }
    const tiebreak = new Map([...rows.keys()].map(id => [id, r(id) * 0.02 + rng.next()]));
    return [sortTable(us.map(id => rows.get(id)), tiebreak), sortTable(mx.map(id => rows.get(id)), tiebreak)];
  };
  const q = Math.min(LEAGUES_CUP.qualify, us.length, mx.length);
  const sim = untilQualified((r) => {
    const tables = table(r);
    return { tables, qualified: tables.flatMap(t => t.slice(0, q).map(x => x.id)) };
  }, userTeamId, rating);
  const [tu, tm] = sim.tables;
  // Cuartos: 1 MLS-4 MX, 4 MLS-1 MX (misma mitad no: se reparten), 2-3 y 3-2.
  const qf = [{ a: tu[0].id, b: tm[3].id }, { a: tu[1].id, b: tm[2].id }, { a: tm[0].id, b: tu[3].id }, { a: tm[1].id, b: tu[2].id }];
  const bracket = createKnockout(qf);
  const groups = [us, mx];
  return {
    participants: [...us, ...mx].map(id => ({ id, rating: rating(id), country: roster.team(id).country, group: us.includes(id) ? nameU : nameM })),
    pre: groupsPre(groups, sim, userTeamId, {
      title: 'Primera fase', qualify: q, names: [`Tabla de la ${nameU}`, `Tabla de la ${nameM}`],
      legendQ: `1.º a ${q}.º de cada liga: cuartos`,
      where: (gi) => `de los clubes de la ${gi === 0 ? nameU : nameM}`,
    }),
    stages: ['Cuartos de final', 'Semifinal', 'Final'],
    bracket,
    userTeamId,
  };
}

/* ── Copa Chile (formato 2025: grupos + eliminación) ─ */
export const COPA_CHILE = Object.freeze({
  // 2025: 32 clubes (16 de Primera y 16 de Primera B), 8 grupos de 4 a ida y vuelta, los dos
  // primeros a octavos. Con los clubes de la base: la mayor cantidad de grupos de (al menos) 4.
  divisionBonus: 4,
  sigma: 1.5,
});

function buildNationalGroups(roster, comp, rng, userTeamId) {
  const rating = ratingOf(roster);
  const teams = eligibleTeams(roster, comp);
  let groupCount = 2;
  while (groupCount * 2 * 4 <= teams.length) groupCount *= 2;
  const key = new Map(teams.map(t => [t.id, rating(t.id) + (t.div === 1 ? COPA_CHILE.divisionBonus : 0) + rng.gauss() * COPA_CHILE.sigma]));
  const ids = teams.map(t => t.id);
  const pots = chunk([...ids].sort((a, b) => key.get(b) - key.get(a)), groupCount);
  const { groups, sim } = groupStage({ pots, groupCount, rng, userTeamId, rating, double: true, qualified: top2 });
  const bracket = createKnockout(fixedPairs(sim.tables, crossGroupSpecs(groupCount)));
  return {
    participants: teams.map(t => ({ id: t.id, rating: rating(t.id), via: t.div === 1 ? 'primera' : 'ascenso', group: LETTERS[groups.findIndex(g => g.includes(t.id))] })),
    pre: groupsPre(groups, sim, userTeamId),
    stages: stageNames(bracket.rounds.length, comp),
    bracket,
    userTeamId,
  };
}

/* ── Finalissima ───────────────────────────────────── */
export const FINALISSIMA = Object.freeze({ from: { euro: 'copa-america', 'copa-america': 'euro' }, salt: 0x5f3759df });

/**
 * Rival de la Finalissima: SIEMPRE el campeón del torneo contrario (Eurocopa ↔ Copa América).
 *  1. Si ese torneo ya se jugó en este dispositivo, vale su campeón (`known`: { teamId }).
 *  2. Si no, se arma y se simula entero, con sus selecciones reales.
 * La Copa América admite invitados (Japón, Qatar…), pero a la Finalissima va la CONMEBOL: si en la
 * simulación gana un invitado, se simula otra edición (semilla siguiente) hasta que gane una sudamericana.
 */
const FINALISSIMA_CONF = Object.freeze({ euro: 'UEFA', 'copa-america': 'CONMEBOL' });

export function finalissimaRival(roster, fromId, seed, userTeamId, known = null) {
  const otherId = FINALISSIMA.from[fromId];
  if (!otherId) return null;
  const valid = (id) => !!id && id !== userTeamId && roster.team(id)?.conf === FINALISSIMA_CONF[otherId];
  if (valid(known?.teamId)) return { otherId, rivalId: known.teamId, played: true };
  for (let i = 0; i < 40; i += 1) {
    const built = buildCompetition(roster, otherId, { userTeamId: null, seed: ((seed ^ FINALISSIMA.salt) + Math.imul(i, 0x9e3779b1)) >>> 0 });
    const state = { ...built, level: 'normal', status: 'playing', champion: null, pending: null, lastRound: null };
    simulateToEnd(state, roster);
    const rivalId = champion(state.bracket);
    if (valid(rivalId)) return { otherId, rivalId, played: false };
  }
  return null;
}

export function buildFinalissima(roster, { userTeamId, rivalId, fromId, seed }) {
  const rating = ratingOf(roster);
  const bracket = createKnockout([{ a: userTeamId, b: rivalId }]);
  return {
    competitionId: 'finalissima',
    seed,
    participants: [userTeamId, rivalId].map(id => ({ id, rating: rating(id), via: id === userTeamId ? fromId : FINALISSIMA.from[fromId] })),
    pre: { type: 'none', title: 'Finalissima', note: `Campeón de la ${competitionById(fromId).name} contra el campeón de la ${competitionById(FINALISSIMA.from[fromId]).name}: una sola tanda de penales.`, origin: { fromId, otherId: FINALISSIMA.from[fromId] } },
    stages: ['Finalissima'],
    bracket,
    userTeamId,
  };
}

/* ── Punto de entrada ───────────────────────────────── */

/**
 * Arma una competición completa lista para jugar.
 * Devuelve { competitionId, seed, userTeamId, participants, pre, stages, bracket }.
 */
const BUILDERS = {
  'national-cup': buildNationalCup,
  'national-groups': buildNationalGroups,
  libertadores: buildLibertadores,
  sudamericana: buildSudamericana,
  'world-cup': buildWorldCup,
  'copa-america': buildCopaAmerica,
  euro: buildEuro,
  'nations-league': buildNationsLeague,
  'club-world-cup': buildClubWorldCup,
  'leagues-cup': buildLeaguesCup,
  'uefa-league': buildUefa,
};

/**
 * Arma una competición completa lista para jugar.
 * Devuelve { competitionId, seed, userTeamId, participants, pre, stages, bracket }.
 * `userTeamId: null` arma el torneo sin equipo del usuario (sólo para simularlo entero, p. ej.
 * el rival de la Finalissima).
 */
export function buildCompetition(roster, competitionId, { userTeamId, seed = Date.now() >>> 0 } = {}) {
  const comp = competitionById(competitionId);
  if (!comp) throw new Error(`Competición desconocida: ${competitionId}`);
  const builder = BUILDERS[comp.format];
  if (!builder) throw new Error(`Formato desconocido: ${comp.format}`);
  if (userTeamId !== null) {
    const team = roster.team(userTeamId);
    if (!team || !eligibleTeams(roster, comp).includes(team)) throw new Error('Ese equipo no puede jugar esta competición.');
  }
  const rng = createRng(seed);
  return { competitionId, seed, ...builder(roster, comp, rng, userTeamId, seed) };
}

/** Rondas y cantidad de equipos de un torneo con la base actual (para las tarjetas del menú). */
export function formatPreview(roster, competitionId) {
  const comp = competitionById(competitionId);
  const teams = eligibleTeams(roster, comp);
  const groupsPre = 'Fase de grupos (simulada)';
  const ko = (n) => stageNames(Math.log2(n), comp);
  switch (comp.format) {
    case 'national-cup': {
      const size = 2 ** Math.ceil(Math.log2(Math.max(2, teams.length)));
      return { eligible: teams.length, participants: teams.length, pre: null, stages: stageNames(Math.log2(size), comp), byes: size - teams.length };
    }
    case 'national-groups': {
      let g = 2;
      while (g * 2 * 4 <= teams.length) g *= 2;
      return { eligible: teams.length, participants: teams.length, pre: 'Fase de grupos ida y vuelta (simulada)', stages: ko(2 * g) };
    }
    case 'libertadores':
      return { eligible: teams.length, participants: 32, pre: groupsPre, stages: ko(16) };
    case 'sudamericana':
      return { eligible: teams.length, participants: 32, extra: 8, pre: groupsPre, stages: ['Play-offs', ...ko(16)] };
    case 'club-world-cup':
      return { eligible: teams.length, participants: 32, pre: groupsPre, stages: ko(16) };
    case 'copa-america': case 'euro':
      return { eligible: teams.length, participants: Math.min(16, teams.length), pre: groupsPre, stages: ko(8) };
    case 'nations-league':
      return { eligible: teams.length, participants: 16, pre: 'Fase de grupos ida y vuelta (simulada)', stages: ['Cuartos de final', 'Semifinal (Final Four)', 'Final'] };
    case 'leagues-cup':
      return { eligible: teams.length, participants: teams.length, pre: 'Primera fase MLS vs Liga MX (simulada)', stages: ko(8) };
    case 'world-cup':
      return teams.length >= 48
        ? { eligible: teams.length, participants: 48, pre: groupsPre, stages: ['Ronda de 32', 'Octavos de final', 'Cuartos de final', 'Semifinal', 'Final'] }
        : { eligible: teams.length, participants: 32, pre: groupsPre, stages: ko(16) };
    case 'uefa-league':
      return { eligible: teams.length, participants: 36, pre: `Fase de liga de ${comp.variant === 'conference' ? 6 : 8} partidos (simulada)`, stages: ['Play-offs', 'Octavos de final', 'Cuartos de final', 'Semifinal', 'Final'] };
    case 'finalissima':
      return { eligible: teams.length, participants: 2, pre: null, stages: ['Finalissima'] };
    default: return null;
  }
}

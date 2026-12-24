/**
 * Simulación de lo que el usuario no juega.
 *
 * 1) Partidos de fase de grupos / fase de liga (fútbol «normal»): goles con distribución de
 *    Poisson cuya media depende de la diferencia de calidad (teamRating). Sirve sólo para
 *    armar tablas creíbles; el usuario nunca juega esos partidos.
 * 2) Tandas de penales entre equipos de la CPU: remate por remate con los pateadores y el
 *    arquero REALES de cada equipo y las reglas oficiales (core/shootout.js): 5 remates,
 *    definición anticipada y muerte súbita. Por eso los resultados siempre son posibles
 *    (3-2, 4-3, 5-4, 7-6…) y nunca cifras arbitrarias.
 *
 * Todo es configurable (MATCH_SIM, SHOOTOUT_SIM) y determinístico con un rng con semilla.
 */
import { createShootout } from '../core/shootout.js';
import { defaultLineup, keeperOf, kickerAt } from '../core/lineup.js';
import { penaltyRating } from '../core/penalty-rating.js';
import { teamRating } from './competitions.js';

export const MATCH_SIM = Object.freeze({
  baseGoals: 1.3,     // goles esperados entre equipos parejos
  ratingK: 0.055,     // sensibilidad a la diferencia de calidad (por punto de media)
  homeEdge: 0.12,     // ventaja de local (log-goles)
  maxGoals: 9,
});

export const SHOOTOUT_SIM = Object.freeze({
  // Conversión, pateador y arquero: ajustados a lo que pasa en la cancha del juego (CPU contra CPU en Normal,
  // Herramientas/Pruebas/shootout-cup-simulacion.test.mjs lo vigila): 62 % con un pateador de 50 … 82 % con uno de 90.
  base: 0.735,
  kickerRef: 74, kickerK: 0.0045,
  keeperRef: 82, keeperK: 0.003,
  // Jerarquía: la distancia de nivel entre los equipos (media de sus once). Es lo que hace que una sorpresa sea eso:
  // ganarle a uno 5 puntos mejor pasa 1 de cada 3 veces; a uno 15 puntos mejor, 1 de cada 8.
  teamK: 0.007,
  edgeMax: 15,         // tope de esa distancia: ni el rival más chico queda sin chances
  suddenDeath: -0.03,  // presión de la muerte súbita
  min: 0.4,
  max: 0.95,
  savedShare: 0.68,    // de los fallos, cuántos ataja el arquero (el resto se va afuera / palo)
});

function poisson(lambda, rng, max = MATCH_SIM.maxGoals) {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k += 1; p *= rng.next(); } while (p > L && k <= max + 1);
  return Math.min(max, k - 1);
}

/** Partido simulado entre dos equipos con calidad `ra` y `rb`. */
export function simulateMatch(ra, rb, rng, { home = 'a' } = {}) {
  const edge = (side) => (home === side ? MATCH_SIM.homeEdge : 0);
  const la = MATCH_SIM.baseGoals * Math.exp(MATCH_SIM.ratingK * (ra - rb) + edge('a'));
  const lb = MATCH_SIM.baseGoals * Math.exp(MATCH_SIM.ratingK * (rb - ra) + edge('b'));
  return { a: poisson(la, rng), b: poisson(lb, rng) };
}

export const keeperSkill = (g) => 0.4 * g.st.ref + 0.3 * g.st.cov + 0.3 * g.st.gk;

/** Probabilidad de gol de un remate (pateador real contra arquero real). */
export function goalProbability(kicker, keeper, { teamEdge = 0, suddenDeath = false } = {}) {
  const S = SHOOTOUT_SIM;
  const p = S.base
    + S.kickerK * (penaltyRating(kicker) - S.kickerRef)
    - S.keeperK * (keeperSkill(keeper) - S.keeperRef)
    + S.teamK * Math.max(-S.edgeMax, Math.min(S.edgeMax, teamEdge))
    + (suddenDeath ? S.suddenDeath : 0);
  return Math.max(S.min, Math.min(S.max, p));
}

/**
 * Tanda completa entre `teamA` y `teamB` (objetos del roster).
 * Devuelve { winner: id, score: { a, b }, kicks: { a: [...], b: [...] }, first: 'a' | 'b' }.
 */
export function simulateShootout(roster, teamA, teamB, rng) {
  const so = createShootout({ first: rng.chance(0.5) ? 'home' : 'away' });
  const side = { home: teamA, away: teamB };
  // mismo once y orden que en las tandas jugadas (arquero en el remate 11, sin repetidos por ciclo)
  const orders = { home: defaultLineup(teamA, roster), away: defaultLineup(teamB, roster) };
  const keepers = {
    home: roster.player(keeperOf(orders.home, roster) || teamA.keepers[0]),
    away: roster.player(keeperOf(orders.away, roster) || teamB.keepers[0]),
  };
  const ratings = { home: teamRating(roster, teamA), away: teamRating(roster, teamB) };
  let guard = 0;
  while (!so.finished && guard < 200) {
    guard += 1;
    const s = so.nextSide();
    const other = s === 'home' ? 'away' : 'home';
    const kicker = roster.player(kickerAt(orders[s], so.kicks[s].length));
    const p = goalProbability(kicker, keepers[other], { teamEdge: ratings[s] - ratings[other], suddenDeath: so.suddenDeath });
    let result = 'goal';
    if (!rng.chance(p)) result = rng.chance(SHOOTOUT_SIM.savedShare) ? 'saved' : 'missed';
    so.record(s, result);
  }
  const score = so.score();
  return {
    winner: so.winner === 'home' ? teamA.id : teamB.id,
    score: { a: score.home, b: score.away },
    kicks: { a: [...so.kicks.home], b: [...so.kicks.away] },
    first: so.order[0] === 'home' ? 'a' : 'b',
  };
}

/** ¿El detalle de remates es una tanda válida? (para pruebas y para validar guardados) */
export function isValidShootout(kicks, first = 'a') {
  if (!kicks || !Array.isArray(kicks.a) || !Array.isArray(kicks.b)) return false;
  const so = createShootout({ first: first === 'a' ? 'home' : 'away' });
  const seq = [];
  const n = Math.max(kicks.a.length, kicks.b.length);
  const order = first === 'a' ? ['a', 'b'] : ['b', 'a'];
  for (let i = 0; i < n; i += 1) for (const s of order) if (i < kicks[s].length) seq.push([s, kicks[s][i]]);
  try {
    for (const [s, r] of seq) so.record(s === 'a' ? 'home' : 'away', r);
  } catch { return false; }
  return so.finished;
}

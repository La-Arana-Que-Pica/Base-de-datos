/**
 * Fases previas simuladas: grupos (Mundial, Copa América, Libertadores…) y fases de liga
 * (Champions, Europa: 8 partidos; Conference: 6 partidos).
 *
 * El usuario no juega estos partidos: se simulan con modes/match-sim.js para obtener tablas
 * creíbles. Los sorteos respetan las restricciones de cada torneo (confederación / país).
 * Tabla: { id, pj, g, e, p, gf, gc, pts } ordenada por puntos, diferencia, goles a favor y,
 * como último criterio, un sorteo (ponderado levemente por calidad, como el ranking).
 */
import { simulateMatch } from './match-sim.js';
import { shuffle } from './draw.js';

const emptyRow = (id) => ({ id, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0 });

function apply(rows, a, b, ga, gb) {
  const ra = rows.get(a), rb = rows.get(b);
  ra.pj += 1; rb.pj += 1;
  ra.gf += ga; ra.gc += gb; rb.gf += gb; rb.gc += ga;
  if (ga > gb) { ra.g += 1; rb.p += 1; ra.pts += 3; }
  else if (gb > ga) { rb.g += 1; ra.p += 1; rb.pts += 3; }
  else { ra.e += 1; rb.e += 1; ra.pts += 1; rb.pts += 1; }
}

export function sortTable(rows, tiebreak) {
  return [...rows].sort((x, y) => (y.pts - x.pts) || ((y.gf - y.gc) - (x.gf - x.gc)) || (y.gf - x.gf) || (tiebreak.get(y.id) - tiebreak.get(x.id)));
}

/**
 * Sorteo de grupos por bombos. `pots`: arrays de ids (cada bombo, en orden de sorteo).
 * `allowed(groupIds, id)` decide si un equipo puede entrar en un grupo. Usa búsqueda con
 * retroceso y, si una restricción es imposible, la relaja antes que fallar.
 */
export function drawGroups(pots, groupCount, allowed, rng) {
  const tryDraw = (strict) => {
    const groups = Array.from({ length: groupCount }, () => []);
    for (const pot of pots) {
      const teams = shuffle(pot, rng);
      const order = shuffle(groups.map((_, i) => i), rng);
      // Asignación con retroceso de este bombo (un equipo por grupo y por bombo).
      const used = new Set();
      const assign = new Array(teams.length);
      const solve = (k) => {
        if (k === teams.length) return true;
        for (const g of order) {
          if (used.has(g) || groups[g].length >= pots.length) continue;
          if (strict && !allowed(groups[g], teams[k])) continue;
          used.add(g); assign[k] = g;
          if (solve(k + 1)) return true;
          used.delete(g);
        }
        return false;
      };
      if (!solve(0)) return null;
      teams.forEach((t, k) => groups[assign[k]].push(t));
    }
    return groups;
  };
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const g = tryDraw(true);
    if (g) return g;
  }
  return tryDraw(false);
}

/** Todos contra todos (ida o ida y vuelta) en un grupo. Devuelve tabla y partidos. */
export function simulateGroup(ids, rating, rng, { double = false } = {}) {
  const rows = new Map(ids.map(id => [id, emptyRow(id)]));
  const matches = [];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const legs = double ? [[ids[i], ids[j]], [ids[j], ids[i]]] : [rng.chance(0.5) ? [ids[i], ids[j]] : [ids[j], ids[i]]];
      for (const [h, a] of legs) {
        const r = simulateMatch(rating(h), rating(a), rng, { home: double ? 'a' : null });
        apply(rows, h, a, r.a, r.b);
        matches.push({ h, a, gh: r.a, ga: r.b });
      }
    }
  }
  const tiebreak = new Map(ids.map(id => [id, rating(id) * 0.02 + rng.next()]));
  return { table: sortTable([...rows.values()], tiebreak), matches };
}

/**
 * Emparejamientos de la fase de liga (Champions / Europa desde 2024-25): 36 equipos, 4 bombos
 * de 9, 8 rivales por equipo (2 de cada bombo), sin rivales del mismo país y como máximo 2 del
 * mismo país. Construcción: un ciclo dentro de cada bombo y dos emparejamientos perfectos entre
 * cada par de bombos; se reintenta minimizando las violaciones de país.
 */
export function leaguePairings(pots, country, rng, { tries = 400 } = {}) {
  const ids = pots.flat();
  let best = null;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const opp = new Map(ids.map(id => [id, []]));
    const edges = [];
    const add = (x, y) => { opp.get(x).push(y); opp.get(y).push(x); edges.push([x, y]); };
    pots.forEach((pot) => {
      const p = shuffle(pot, rng);
      for (let k = 0; k < p.length; k += 1) add(p[k], p[(k + 1) % p.length]);
    });
    for (let i = 0; i < pots.length; i += 1) {
      for (let j = i + 1; j < pots.length; j += 1) {
        const a = shuffle(pots[i], rng), b = shuffle(pots[j], rng);
        for (let k = 0; k < a.length; k += 1) { add(a[k], b[k]); add(a[k], b[(k + 1) % b.length]); }
      }
    }
    let bad = 0;
    for (const id of ids) {
      const c = country(id);
      const counts = {};
      for (const o of opp.get(id)) {
        const oc = country(o);
        if (oc === c) bad += 2;
        counts[oc] = (counts[oc] || 0) + 1;
      }
      for (const n of Object.values(counts)) if (n > 2) bad += n - 2;
    }
    if (!best || bad < best.bad) best = { bad, edges, opp };
    if (bad === 0) break;
  }
  return best;
}

/**
 * Emparejamientos de la fase de liga de la Conference League (desde 2024-25): 36 equipos,
 * 6 bombos de 6, 6 rivales por equipo, UNO de cada bombo (incluido el propio). Construcción:
 * un emparejamiento perfecto dentro de cada bombo y otro entre cada par de bombos; se reintenta
 * minimizando rivales del mismo país.
 */
export function potPairings(pots, country, rng, { tries = 400 } = {}) {
  const ids = pots.flat();
  let best = null;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const opp = new Map(ids.map(id => [id, []]));
    const edges = [];
    const add = (x, y) => { opp.get(x).push(y); opp.get(y).push(x); edges.push([x, y]); };
    for (const pot of pots) {
      const p = shuffle(pot, rng);
      for (let k = 0; k + 1 < p.length; k += 2) add(p[k], p[k + 1]);
    }
    for (let i = 0; i < pots.length; i += 1) {
      for (let j = i + 1; j < pots.length; j += 1) {
        const a = shuffle(pots[i], rng), b = shuffle(pots[j], rng);
        for (let k = 0; k < Math.min(a.length, b.length); k += 1) add(a[k], b[k]);
      }
    }
    let bad = 0;
    for (const id of ids) for (const o of opp.get(id)) if (country(o) === country(id)) bad += 1;
    if (!best || bad < best.bad) best = { bad, edges, opp };
    if (bad === 0) break;
  }
  return best;
}

/** Simula la fase de liga con los emparejamientos dados. */
export function simulateLeague(ids, edges, rating, rng) {
  const rows = new Map(ids.map(id => [id, emptyRow(id)]));
  const matches = [];
  for (const [x, y] of edges) {
    const [h, a] = rng.chance(0.5) ? [x, y] : [y, x];
    const r = simulateMatch(rating(h), rating(a), rng, { home: 'a' });
    apply(rows, h, a, r.a, r.b);
    matches.push({ h, a, gh: r.a, ga: r.b });
  }
  const tiebreak = new Map(ids.map(id => [id, rating(id) * 0.02 + rng.next()]));
  return { table: sortTable([...rows.values()], tiebreak), matches };
}

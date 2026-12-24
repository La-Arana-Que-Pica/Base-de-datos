/**
 * Once titular y orden de pateadores de la tanda (Shootout Cup).
 *
 * Una alineación es { xi, order }:
 *   xi     quién ocupa cada uno de los once lugares de la formación ORIGINAL del equipo en la base
 *          (lugar 0 = arquero). Cada jugador tiene que dominar ese puesto, como principal o secundario.
 *   order  los mismos once en el orden en que patean. Los cinco primeros abren la tanda; si sigue, patean
 *          los demás y nadie repite hasta que pasaron todos, el arquero incluido (regla real).
 *
 * Tres maneras de armarla:
 *   usualLineup  el once que el equipo tiene guardado en la base, ordenado para la tanda (CPU y punto de partida)
 *   autoLineup   «Selección automática»: la mejor combinación posible de pateadores que respeta la formación
 *   la del usuario, validada por normalizeLineup (la de un guardado viejo o dañado se repara o se reemplaza)
 *
 * Planteles incompletos: si nadie domina un puesto entra el jugador de campo del puesto más cercano; si no hay
 * once futbolistas, el ciclo se acorta (nunca se duplica a nadie).
 */

import { penaltyRating } from './penalty-rating.js';

export const FIRST_KICKERS = 5;

/** Puestos de PES: 0 arquero … 12 centrodelantero. Coordenadas aproximadas para saber cuáles se parecen. */
const PLACE = [[0, 0], [1, 0], [1.2, -2], [1.2, 2], [2, 0], [3, 0], [3, -2], [3, 2], [4, 0], [5, -2], [5, 2], [5, 0], [6, 0]];
const DEFAULT_FORM = [[0, 3, 52], [1, 12, 38], [1, 12, 66], [2, 14, 16], [3, 14, 88], [5, 25, 36], [5, 25, 68], [4, 20, 52], [9, 38, 22], [10, 38, 82], [12, 42, 52]];

const isKeeper = (p) => p?.pos === 0;

/** Puntaje de pateador: su «Penales». La pegada sólo desempata entre dos iguales. */
export function kickScore(p) {
  return penaltyRating(p) + (p?.st?.kp || 0) / 1000;
}
export function keepScore(p) {
  const st = p?.st || {};
  return 0.4 * (st.ref || 0) + 0.3 * (st.cov || 0) + 0.3 * (st.gk || 0);
}

/** Los once lugares de la formación: { index, pos, x, y } (x: del arco propio al rival; y: de izquierda a derecha). */
export function slotsOf(team) {
  return (team?.form || DEFAULT_FORM).map(([pos, x, y], index) => ({ index, pos, x, y }));
}

/** ¿Domina el puesto? (principal o secundario). Los arqueros sólo atajan. */
export function canPlay(player, pos) {
  if (!player) return false;
  if (pos === 0 || isKeeper(player)) return pos === player.pos;
  return player.pos === pos || !!player.alt?.includes(pos);
}

/** Plantel disponible del equipo (jugadores cargados), sin repetidos. */
export function squadOf(team, roster) {
  const ids = [...(team.squadIds?.length ? team.squadIds : []), ...(team.xi || []), ...(team.kickers || []), ...(team.keepers || [])];
  const seen = new Set();
  const out = [];
  for (const id of ids.map(String)) {
    if (seen.has(id)) continue;
    seen.add(id);
    const p = roster.player(id);
    if (p) out.push(p);
  }
  return out;
}

const awayFrom = (player, pos) => Math.min(...[player.pos, ...(player.alt || [])].filter(Boolean).map(own => Math.hypot(PLACE[own][0] - PLACE[pos][0], PLACE[own][1] - PLACE[pos][1])));

/** Reparto óptimo (método húngaro): cada fila con una columna distinta, costo total mínimo. */
function assign(cost) {
  const n = cost.length, m = cost[0].length;
  const u = new Float64Array(n + 1), v = new Float64Array(m + 1), match = new Int32Array(m + 1), way = new Int32Array(m + 1);
  for (let i = 1; i <= n; i += 1) {
    match[0] = i;
    let j0 = 0;
    const low = new Float64Array(m + 1).fill(Infinity), used = new Uint8Array(m + 1);
    do {
      used[j0] = 1;
      const i0 = match[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= m; j += 1) {
        if (used[j]) continue;
        const c = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < low[j]) { low[j] = c; way[j] = j0; }
        if (low[j] < delta) { delta = low[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j += 1) if (used[j]) { u[match[j]] += delta; v[j] -= delta; } else low[j] -= delta;
      j0 = j1;
    } while (match[j0]);
    do { const j1 = way[j0]; match[j0] = match[j1]; j0 = j1; } while (j0);
  }
  const out = new Array(n).fill(-1);
  for (let j = 1; j <= m; j += 1) if (match[j]) out[match[j] - 1] = j - 1;
  return out;
}

const NEVER = 1e6, FORCED = 5000;

/**
 * Llena la formación con `players`. `fixed` = ids ya ubicados por lugar (null = a completar). Devuelve ids por lugar.
 * Primero que cada puesto lo ocupe quien lo domina; entre ellos, los mejores pateadores (y, a igualdad, su puesto principal).
 */
function fill(team, players, fixed = []) {
  const slots = slotsOf(team);
  const xi = slots.map(s => fixed[s.index] || null);
  const taken = new Set(xi.filter(Boolean));
  const open = slots.filter(s => !xi[s.index]);
  const pool = players.filter(p => !taken.has(p.id));
  if (!open.length) return xi;
  const cost = open.map(slot => {
    const row = pool.map(p => {
      if (slot.pos === 0) return isKeeper(p) ? 200 - keepScore(p) : NEVER;
      if (isKeeper(p)) return NEVER;
      const value = kickScore(p) + (p.pos === slot.pos ? 1.5 : 0);
      return canPlay(p, slot.pos) ? 200 - value : FORCED + awayFrom(p, slot.pos) * 60 - value;
    });
    while (row.length < open.length) row.push(NEVER);     // plantel corto: el lugar queda vacío
    return row;
  });
  assign(cost).forEach((j, i) => { if (pool[j] && cost[i][j] < NEVER) xi[open[i].index] = pool[j].id; });
  return xi;
}

/** De mejor a peor pateador, con el arquero al final. `first`: el designado del club, si se lo quiere respetar. */
export function suggestedOrder(team, roster, ids, { designated = true } = {}) {
  const players = ids.map(id => roster.player(id)).filter(Boolean);
  const first = p => designated && String(p.id) === String(team.pk);
  const field = players.filter(p => !isKeeper(p)).sort((a, b) => first(b) - first(a) || kickScore(b) - kickScore(a));
  return [...field, ...players.filter(isKeeper)].map(p => String(p.id));
}

const usualCache = new WeakMap();
/** El once guardado en la base, tal cual. Lo que falte (lugar vacío, repetido) se completa respetando los puestos. */
export function usualLineup(team, roster) {
  let own = usualCache.get(team);
  if (own?.roster !== roster) {
    const squad = squadOf(team, roster), valid = new Map(squad.map(p => [p.id, p])), seen = new Set();
    const fixed = slotsOf(team).map(({ index, pos }) => {
      const id = team.formXi?.[index], p = valid.get(id);
      if (!p || seen.has(id) || isKeeper(p) !== (pos === 0)) return null;
      seen.add(id);
      return id;
    });
    const xi = fill(team, squad, fixed);
    own = { roster, xi, order: suggestedOrder(team, roster, xi.filter(Boolean)) };
    usualCache.set(team, own);
  }
  return { xi: [...own.xi], order: [...own.order] };
}

/** Selección automática: el mejor arquero y los mejores pateadores posibles sin sacar a nadie de sus puestos. */
export function autoLineup(team, roster) {
  const xi = fill(team, squadOf(team, roster));
  return { xi, order: suggestedOrder(team, roster, xi.filter(Boolean), { designated: false }) };
}

/** Jugadores que pueden ocupar un lugar: los que dominan el puesto, el titular de la base y, si no hay nadie, todos los de campo. */
export function slotCandidates(team, roster, index) {
  const slot = slotsOf(team)[index], squad = squadOf(team, roster), usual = usualLineup(team, roster).xi[index];
  const list = squad.filter(p => canPlay(p, slot.pos) || p.id === usual);
  const from = list.length ? list : squad.filter(p => isKeeper(p) === (slot.pos === 0));
  const score = slot.pos === 0 ? keepScore : kickScore;
  return from.sort((a, b) => score(b) - score(a));
}

/**
 * Pone a `playerId` en el lugar `index`. Si ya jugaba en otro, los dos se cambian; cuando el que sale no puede
 * ocupar ese otro lugar, entra el mejor disponible. El que entra hereda el turno de remate del que sale.
 */
export function placePlayer(team, roster, lineup, index, playerId) {
  const xi = [...lineup.xi], id = String(playerId), out = xi[index], from = xi.indexOf(id);
  if (from === index) return { xi, order: [...lineup.order] };
  const order = [...lineup.order];
  const fits = (pid, i) => slotCandidates(team, roster, i).some(p => p.id === pid);
  xi[index] = id;
  if (from >= 0) {
    if (out && fits(out, from)) xi[from] = out;
    else {
      const next = slotCandidates(team, roster, from).find(p => !xi.includes(p.id) && p.id !== out) || squadOf(team, roster).filter(p => !isKeeper(p) && !xi.includes(p.id)).sort((a, b) => kickScore(b) - kickScore(a))[0];
      xi[from] = next?.id || null;
      const turn = order.indexOf(out);
      if (turn >= 0) { if (next) order[turn] = next.id; else order.splice(turn, 1); }
    }
  } else {
    const turn = order.indexOf(out);
    if (turn >= 0) order[turn] = id; else order.push(id);
  }
  return { xi, order };
}

/** Alineación válida a partir de lo que venga: { xi, order }, una lista de orden (formato anterior) o nada. */
export function normalizeLineup(team, roster, value) {
  if (!value) return usualLineup(team, roster);
  const valid = new Map(squadOf(team, roster).map(p => [p.id, p]));
  const size = usualLineup(team, roster).order.length;
  const ids = (Array.isArray(value) ? value : value.xi || []).map(id => (id ? String(id) : null));
  const used = ids.filter(Boolean);
  if (used.length !== size || new Set(used).size !== size || used.some(id => !valid.has(id)) || used.filter(id => isKeeper(valid.get(id))).length !== 1) return usualLineup(team, roster);
  const xi = Array.isArray(value) ? fill(team, used.map(id => valid.get(id))) : ids;
  const fits = (id, i) => !id || slotCandidates(team, roster, i).some(p => p.id === id) || autoLineup(team, roster).xi[i] === id;   // plantel corto: vale el improvisado
  if (xi.length !== 11 || !xi.every(fits)) return usualLineup(team, roster);
  const wanted = (Array.isArray(value) ? value : value.order || []).map(String).filter((id, i, all) => used.includes(id) && all.indexOf(id) === i);
  const missing = used.filter(id => !wanted.includes(id));
  return { xi, order: [...wanted, ...suggestedOrder(team, roster, missing)] };
}

/** Orden de remate del once habitual / de lo que haya elegido el usuario (lo que usan el partido y las simulaciones). */
export const defaultLineup = (team, roster) => usualLineup(team, roster).order;
export const resolveLineup = (team, roster, value) => normalizeLineup(team, roster, value).order;

/** Pateador del remate n.º `index` (0 = primero) de un equipo: nadie repite hasta que patearon todos. */
export function kickerAt(order, index) {
  return order.length ? order[index % order.length] : null;
}

/** Arquero de la alineación (patee cuando patee). */
export function keeperOf(order, roster) {
  return order.find(id => isKeeper(roster.player(id))) || null;
}

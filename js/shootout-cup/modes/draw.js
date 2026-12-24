/**
 * Cuadro de eliminación directa (motor común a todas las competiciones).
 *
 * Estructura (se guarda tal cual):
 *   { size, rounds: [[tie]] }   size = potencia de 2 (lugares del cuadro)
 *   tie = { a, b, winner, score: { a, b } | null, kicks: { a: [], b: [] } | null,
 *           bye: bool, by: 'user' | 'sim' | 'bye' | null }
 * El ganador del cruce i de la ronda r ocupa el cruce i >> 1 de la ronda r + 1
 * (lado a si i es par, lado b si es impar).
 *
 * Pases directos (byes): un cruce con `b = null` se resuelve al crearse (pasa `a`). Así una
 * copa con 37 equipos usa un cuadro de 64 con 27 pases directos sin inventar rivales.
 *
 * Reglas:
 *  - El cuadro queda fijado al crearse; un resultado nunca se reescribe.
 *  - Un eliminado no vuelve a aparecer (lo garantiza la estructura del árbol).
 *  - Todo es determinístico con un rng con semilla (core/rng.js).
 */

/** Posiciones clásicas de cabezas de serie en un cuadro de `n` cruces (n potencia de 2). */
export function seedSlots(n) {
  let order = [0];
  while (order.length < n) {
    const m = order.length * 2;
    order = order.flatMap(i => [i, m - 1 - i]);
  }
  const pos = new Array(n);
  order.forEach((seed, slot) => { pos[seed] = slot; });
  return pos;
}

export function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Baraja dentro de escalones 1-2, 3-4, 5-8, 9-16… (el sorteo varía sin romper el reparto). */
export function tierShuffle(list, rng) {
  const out = [];
  let start = 0, size = 2;
  while (start < list.length) {
    out.push(...shuffle(list.slice(start, start + size), rng));
    start += size;
    if (start >= 2) size = start;
  }
  return out;
}

export const nextPow2 = (n) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));

const emptyTie = () => ({ a: null, b: null, winner: null, score: null, kicks: null, bye: false, by: null });

/**
 * Cuadro a partir de los cruces de la primera ronda, ya ubicados: [{ a, b }] (b = null → pase
 * directo). La cantidad de cruces debe ser potencia de 2.
 */
export function createKnockout(firstRound) {
  const ties = firstRound.length;
  if (ties < 1 || (ties & (ties - 1)) !== 0) throw new Error(`El cuadro necesita una potencia de 2 de cruces (hay ${ties}).`);
  const rounds = [firstRound.map(({ a, b }) => ({ ...emptyTie(), a, b: b ?? null }))];
  for (let size = ties / 2; size >= 1; size /= 2) rounds.push(Array.from({ length: size }, emptyTie));
  const bracket = { size: ties * 2, rounds };
  rounds[0].forEach((tie, i) => {
    if (tie.b === null) {
      if (!tie.a) throw new Error('Cruce vacío en la primera ronda.');
      tie.bye = true;
      tie.by = 'bye';
      tie.winner = tie.a;
      advance(bracket, 0, i, tie.a);
    }
  });
  return bracket;
}

function advance(bracket, round, index, winner) {
  const next = bracket.rounds[round + 1];
  if (!next) return;
  const slot = next[index >> 1];
  if (index % 2 === 0) slot.a = winner; else slot.b = winner;
}

/**
 * Sorteo de una copa por eliminación directa (copas nacionales y pruebas).
 * participants: [{ id, strength, div? }] (cualquier cantidad ≥ 2). `seedKey` ordena (por
 * defecto, strength). Con menos equipos que la potencia de 2 siguiente hay pases directos.
 *
 * Estilos (`style`), según el reglamento de cada copa:
 *  'seeded'        Cabezas de serie: los mejores reciben los pases directos; el resto se cruza
 *                  bombo A (fuertes) contra bombo B (débiles). Con probabilidad `exceptionRate`
 *                  (≈ 5 % de los cruces) se cruzan A-A y B-B, sólo entre los cabezas de serie
 *                  más bajos. Favoritos repartidos por el cuadro (escalones 1-2, 3-4, 5-8…).
 *                  Copa Argentina, Copa de Brasil, Copa del Rey.
 *  'fixed'         Cuadro fijo por ranking («tabellone»): pases directos a los mejores, el
 *                  mejor del bombo A contra el peor del bombo B y posiciones clásicas sin
 *                  sorteo. Coppa Italia.
 *  'open'          Sorteo abierto, sin cabezas de serie: cruces y pases directos al azar.
 *                  FA Cup, Coupe de France.
 *  'division-pots' Primera ronda por bombos: primera división contra ascenso mientras haya
 *                  (pases directos al azar entre los de primera); el resto, abierto. DFB-Pokal.
 */
export function createBracket(participants, { rng, exceptionRate = 0.05, seedKey = (p) => p.strength, style = 'seeded' } = {}) {
  const n = participants.length;
  if (n < 2) throw new Error('Hacen falta al menos 2 equipos.');
  const slots = nextPow2(n);
  const ties = slots / 2;
  const byes = slots - n;
  const ranked = [...participants].sort((x, y) => seedKey(y) - seedKey(x));
  const pos = seedSlots(ties);
  let pairs;
  if (style === 'open' || style === 'division-pots') {
    let pool = shuffle(ranked, rng);
    let byeTeams;
    if (style === 'division-pots') {
      const top = pool.filter(p => (p.div ?? 1) === 1);
      byeTeams = top.slice(0, byes);
      if (byeTeams.length < byes) byeTeams.push(...pool.filter(p => !byeTeams.includes(p)).slice(0, byes - byeTeams.length));
    } else byeTeams = pool.slice(0, byes);
    pool = pool.filter(p => !byeTeams.includes(p));
    pairs = byeTeams.map(t => ({ a: t.id, b: null }));
    if (style === 'division-pots') {
      const potA = pool.filter(p => (p.div ?? 1) === 1), potB = pool.filter(p => (p.div ?? 1) !== 1);
      while (potA.length && potB.length) pairs.push({ a: potA.shift().id, b: potB.shift().id });
      pool = [...potA, ...potB];
    }
    for (let i = 0; i + 1 < pool.length; i += 2) pairs.push({ a: pool[i].id, b: pool[i + 1].id });
    // Ubicación al azar en el cuadro (sorteo abierto en todas las rondas).
    const order = shuffle(pairs.map((_, i) => i), rng);
    const first = new Array(ties);
    order.forEach((pairIndex, k) => { first[k] = pairs[pairIndex]; });
    return createKnockout(first);
  }
  const playing = n - byes;               // equipos que juegan la primera ronda (par)
  const byeTeams = ranked.slice(0, byes);
  const potA = ranked.slice(byes, byes + playing / 2);
  const restB = ranked.slice(byes + playing / 2);
  // Cuadro fijo: el mejor del bombo A contra el peor del B. Con sorteo: rival del B al azar.
  const potB = style === 'fixed' ? [...restB].reverse() : shuffle(restB, rng);
  pairs = [...byeTeams.map(t => ({ a: t.id, b: null })), ...potA.map((a, i) => ({ a: a.id, b: potB[i].id }))];
  if (style !== 'fixed') {
    // Excepciones (A-A / B-B) sólo en la mitad baja de los cruces disputados.
    const firstPlayed = byes + Math.max(0, Math.floor(potA.length / 2));
    for (let i = firstPlayed; i + 1 < pairs.length; i += 2) {
      if (rng.chance(Math.min(1, exceptionRate * 2))) {
        const [p, q] = [pairs[i], pairs[i + 1]];
        pairs[i] = { a: p.a, b: q.a };
        pairs[i + 1] = { a: p.b, b: q.b };
      }
    }
  }
  // Ubicación: posiciones clásicas de cabezas de serie (escalones barajados si hay sorteo).
  const order = style === 'fixed' ? pairs.map((_, i) => i) : tierShuffle(pairs.map((_, i) => i), rng);
  const first = new Array(ties);
  order.forEach((pairIndex, rank) => { first[pos[rank]] = pairs[pairIndex]; });
  return createKnockout(first);
}

/** Registra un resultado y adelanta al ganador. No permite reescribir resultados. */
export function recordTie(bracket, round, index, { winner, score = null, kicks = null, by = null }) {
  const tie = bracket.rounds[round]?.[index];
  if (!tie) throw new Error('Cruce inexistente.');
  if (tie.winner) throw new Error('Ese cruce ya tiene resultado.');
  if (!tie.a || !tie.b) throw new Error('El cruce todavía no está definido.');
  if (winner !== tie.a && winner !== tie.b) throw new Error('El ganador no juega ese cruce.');
  tie.winner = winner;
  tie.score = score;
  tie.kicks = kicks;
  tie.by = by;
  advance(bracket, round, index, winner);
  return bracket;
}

/** Ronda actual (la primera con cruces sin resultado) o null si terminó. */
export function currentRound(bracket) {
  const i = bracket.rounds.findIndex(r => r.some(t => !t.winner));
  return i === -1 ? null : i;
}

export function champion(bracket) {
  return bracket.rounds[bracket.rounds.length - 1][0].winner;
}

/** Primer cruce sin resultado del equipo (o null si fue eliminado o el torneo terminó). */
export function userTie(bracket, teamId) {
  for (let r = 0; r < bracket.rounds.length; r += 1) {
    const index = bracket.rounds[r].findIndex(t => (t.a === teamId || t.b === teamId) && !t.winner);
    if (index !== -1) return { round: r, index, tie: bracket.rounds[r][index] };
    const lost = bracket.rounds[r].some(t => (t.a === teamId || t.b === teamId) && t.winner && t.winner !== teamId);
    if (lost) return null;
  }
  return null;
}

/** ¿Sigue vivo el equipo? */
export function isAlive(bracket, teamId) {
  for (const round of bracket.rounds) {
    for (const t of round) if ((t.a === teamId || t.b === teamId) && t.winner && t.winner !== teamId) return false;
  }
  return true;
}

/** Ronda (índice) en la que el equipo juega su primer cruce real (no cuenta pases directos). */
export function entryRound(bracket, teamId) {
  for (let r = 0; r < bracket.rounds.length; r += 1) {
    if (bracket.rounds[r].some(t => !t.bye && (t.a === teamId || t.b === teamId))) return r;
  }
  return null;
}

/** Ronda en la que quedó eliminado (o null). */
export function eliminatedIn(bracket, teamId) {
  for (let r = 0; r < bracket.rounds.length; r += 1) {
    if (bracket.rounds[r].some(t => (t.a === teamId || t.b === teamId) && t.winner && t.winner !== teamId)) return r;
  }
  return null;
}

/** Todos los ids del cuadro. */
export function bracketTeams(bracket) {
  return bracket.rounds[0].flatMap(t => [t.a, t.b]).filter(Boolean);
}
